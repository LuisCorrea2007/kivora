require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const crypto = require("node:crypto");
const { pool, query } = require("./db");
const { sign, setCookie, clearCookie, requireAdmin } = require("./auth");
const { orderSchema, productSchema, supplierSchema, quoteSchema, shippingSchema, trackingSchema, storeSettingsSchema, sendificoQuoteSchema } = require("./validation");

const app = express();
const PORT = Number(process.env.PORT || 4000);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error("JWT_SECRET debe tener al menos 32 caracteres.");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL es obligatorio.");

app.disable("x-powered-by");
app.set("trust proxy", 1); // Render terminates TLS and forwards one trusted proxy hop.
app.use(helmet());
const allowed = (process.env.FRONTEND_ORIGIN || "").split(",").map(value => value.trim()).filter(Boolean);
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && !allowed.includes(origin)) {
    return res.status(403).json({ error: "Origen no autorizado." });
  }
  next();
});
app.use(cors({
  origin(origin, callback) {
    return callback(null, !origin || allowed.includes(origin));
  },
  credentials: true
}));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use("/api/admin/login", rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));
app.use("/api/orders", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));
app.use("/api/orders/track", rateLimit({ windowMs: 15 * 60 * 1000, limit: 6, standardHeaders: true, legacyHeaders: false }));

const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const statusSet = ["pending", "stock_confirmed", "awaiting_payment", "paid", "processing", "shipped", "delivered", "cancelled", "incident"];
let sendificoTerritoriesCache = null;
let sendificoTerritoriesCachedAt = 0;

function sendificoConfig() {
  const apiKey = process.env.SENDIFICO_API_KEY;
  const senderTerritoryId = process.env.SENDIFICO_SENDER_TERRITORY_ID;
  if (!apiKey || !senderTerritoryId) {
    throw Object.assign(new Error("Sendifico no está configurado. Añade SENDIFICO_API_KEY y SENDIFICO_SENDER_TERRITORY_ID en las variables privadas de Render."), { status: 503 });
  }
  return {
    apiKey,
    senderTerritoryId,
    version: process.env.SENDIFICO_API_VERSION || "2026-01-01",
    country: process.env.SENDIFICO_COUNTRY || "EC"
  };
}

async function sendificoFetch(path, body) {
  const config = sendificoConfig();
  const response = await fetch("https://api.sendifico.com/api/public" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
      "x-sendifico-api-version": config.version,
      "x-sendifico-country": config.country
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Sendifico API HTTP status:", response.status);
    throw Object.assign(new Error("Sendifico no pudo completar la consulta. Verifica la cuenta, la API key y los parámetros del envío."), { status: response.status === 401 ? 502 : 502 });
  }
  return data;
}

async function getSendificoTerritories() {
  if (sendificoTerritoriesCache && Date.now() - sendificoTerritoriesCachedAt < 60 * 60 * 1000) {
    return sendificoTerritoriesCache;
  }
  const data = await sendificoFetch("/territory");
  const rows = data && data.payload && Array.isArray(data.payload.data) ? data.payload.data : [];
  if (!rows.length) throw Object.assign(new Error("Sendifico no devolvió territorios para el país configurado."), { status: 502 });
  sendificoTerritoriesCache = rows;
  sendificoTerritoriesCachedAt = Date.now();
  return rows;
}

const transitions = {
  pending: ["stock_confirmed", "cancelled", "incident"],
  stock_confirmed: ["cancelled", "incident"],
  awaiting_payment: ["cancelled", "incident"],
  paid: ["processing", "incident"],
  processing: ["shipped", "incident"],
  shipped: ["delivered", "incident"],
  delivered: [],
  cancelled: [],
  incident: ["processing", "shipped", "delivered", "cancelled"]
};

async function ensureOperationalSchema() {
  const statements = [
    "ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS website TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS provider_type VARCHAR(24) NOT NULL DEFAULT 'local'",
    "ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS fulfillment_mode VARCHAR(32) NOT NULL DEFAULT 'manual'",
    "ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS dropship_supported BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS shipping_policy VARCHAR(1000) NOT NULL DEFAULT ''",
    "ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS returns_policy VARCHAR(1000) NOT NULL DEFAULT ''",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_id BIGINT REFERENCES suppliers(id) ON DELETE SET NULL",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier_sku VARCHAR(120) NOT NULL DEFAULT ''",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12,2)",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS source_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS shipping_days SMALLINT NOT NULL DEFAULT 0",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS sourcing_status VARCHAR(20) NOT NULL DEFAULT 'unverified'",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_checked_at TIMESTAMPTZ",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS reserved_stock INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_cost NUMERIC(12,2) NOT NULL DEFAULT 0",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS quote_confirmed BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_carrier VARCHAR(120) NOT NULL DEFAULT ''",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_estimate_days SMALLINT",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_note VARCHAR(500) NOT NULL DEFAULT ''",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS stock_reserved BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS reservation_expires_at TIMESTAMPTZ",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS privacy_accepted_at TIMESTAMPTZ",
    "CREATE TABLE IF NOT EXISTS order_events (id BIGSERIAL PRIMARY KEY, order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, actor_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL, event_type VARCHAR(40) NOT NULL, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    "CREATE INDEX IF NOT EXISTS idx_products_supplier_status ON products(supplier_id, sourcing_status, active)",
    "CREATE INDEX IF NOT EXISTS idx_orders_reservation_expiry ON orders(reservation_expires_at) WHERE stock_reserved = TRUE",
    "CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id, created_at DESC)",
    "CREATE TABLE IF NOT EXISTS store_settings (id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id=1), legal_name VARCHAR(160) NOT NULL DEFAULT '', ruc VARCHAR(13) NOT NULL DEFAULT '', business_address VARCHAR(300) NOT NULL DEFAULT '', support_email VARCHAR(160) NOT NULL DEFAULT '', bank_name VARCHAR(100) NOT NULL DEFAULT '', account_type VARCHAR(16) NOT NULL DEFAULT '', account_number VARCHAR(64) NOT NULL DEFAULT '', account_holder VARCHAR(160) NOT NULL DEFAULT '', payment_note VARCHAR(500) NOT NULL DEFAULT '', updated_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    "INSERT INTO store_settings(id) VALUES(1) ON CONFLICT(id) DO NOTHING"
  ];
  for (const statement of statements) await query(statement);
}

async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("ADMIN_EMAIL y ADMIN_PASSWORD son obligatorios para crear el administrador inicial.");
  const result = await query("SELECT id FROM admin_users WHERE lower(email)=lower($1)", [email]);
  if (!result.rowCount) {
    const hash = await bcrypt.hash(password, 12);
    await query("INSERT INTO admin_users(email,password_hash,role) VALUES($1,$2,'owner')", [email, hash]);
    console.log("Admin inicial creado:", email);
  }
}

async function writeEvent(client, orderId, eventType, metadata, actorId) {
  await client.query(
    "INSERT INTO order_events(order_id,actor_id,event_type,metadata) VALUES($1,$2,$3,$4::jsonb)",
    [orderId, actorId || null, eventType, JSON.stringify(metadata || {})]
  );
}

async function releaseExpiredReservations() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const expired = await client.query(
      "SELECT id,items FROM orders WHERE stock_reserved=TRUE AND reservation_expires_at < now() AND status='awaiting_payment' ORDER BY reservation_expires_at FOR UPDATE SKIP LOCKED"
    );
    for (const order of expired.rows) {
      for (const item of order.items || []) {
        await client.query(
          "UPDATE products SET reserved_stock=GREATEST(0,reserved_stock-$1),updated_at=now() WHERE id=$2",
          [Number(item.quantity), Number(item.productId)]
        );
      }
      await client.query(
        "UPDATE orders SET status='cancelled',stock_reserved=FALSE,reservation_expires_at=NULL,shipping_note=CASE WHEN shipping_note='' THEN 'Cotización vencida; reserva liberada automáticamente.' ELSE shipping_note || ' · Cotización vencida; reserva liberada automáticamente.' END,updated_at=now() WHERE id=$1",
        [order.id]
      );
      await writeEvent(client, order.id, "reservation_expired", { released: true }, null);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function checkSupplierForProduct(data) {
  if (!data.active) return;
  const result = await query("SELECT id,status,dropship_supported FROM suppliers WHERE id=$1", [data.supplierId]);
  if (!result.rowCount || result.rows[0].status !== "active" || !result.rows[0].dropship_supported) {
    throw Object.assign(new Error("El proveedor debe estar activo y haber confirmado el servicio de dropshipping."), { status: 409 });
  }
}

function verifyOrigin(req, res, next) {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const origin = req.get("origin");
    if (origin && !allowed.includes(origin)) return res.status(403).json({ error: "Origen no autorizado para esta operación." });
  }
  next();
}

app.get("/api/health", asyncRoute(async (req, res) => {
  await query("SELECT 1");
  res.json({ ok: true, service: "kivora-api", database: "connected" });
}));

app.get("/api/products", asyncRoute(async (req, res) => {
  await releaseExpiredReservations();
  const result = await query(
    "SELECT p.id,p.name,p.category,p.description,p.price,p.emoji,p.image_url,p.shipping_days,GREATEST(p.stock-p.reserved_stock,0)::int AS stock,p.featured " +
    "FROM products p INNER JOIN suppliers s ON s.id=p.supplier_id " +
    "WHERE p.active=TRUE AND p.stock-p.reserved_stock>0 AND p.sourcing_status='confirmed' " +
    "AND p.stock_checked_at>=now()-interval '24 hours' AND s.status='active' AND s.dropship_supported=TRUE " +
    "ORDER BY p.featured DESC,p.created_at DESC"
  );
  res.set("Cache-Control", "no-store");
  res.json({ items: result.rows });
}));

app.post("/api/orders/track", asyncRoute(async (req, res) => {
  const parsed = trackingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos de seguimiento inválidos." });
  await releaseExpiredReservations();
  const result = await query(
    "SELECT order_number,status,payment_status,quote_confirmed,total,shipping_cost,shipping_carrier," +
    "shipping_estimate_days,tracking_number,items,created_at,updated_at " +
    "FROM orders WHERE upper(order_number)=upper($1) " +
    "AND regexp_replace(phone,'[^0-9]','','g')=regexp_replace($2,'[^0-9]','','g')",
    [parsed.data.orderNumber, parsed.data.phone]
  );
  if (!result.rowCount) return res.status(404).json({ error: "No encontramos un pedido con esos datos. Revisa el número y el teléfono." });
  const order = result.rows[0];
  res.set("Cache-Control", "no-store");
  res.json({
    orderNumber: order.order_number,
    status: order.status,
    paymentStatus: order.payment_status,
    quoteConfirmed: order.quote_confirmed,
    total: Number(order.total),
    shippingCost: Number(order.shipping_cost),
    shippingCarrier: order.shipping_carrier || "",
    shippingEstimateDays: order.shipping_estimate_days,
    trackingNumber: order.tracking_number || "",
    items: Array.isArray(order.items) ? order.items.map(item => ({
      name: item.name, quantity: Number(item.quantity)
    })) : [],
    createdAt: order.created_at,
    updatedAt: order.updated_at
  });
}));

app.post("/api/orders", asyncRoute(async (req, res) => {
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos de pedido inválidos", details: parsed.error.flatten() });
  const data = parsed.data;
  await releaseExpiredReservations();
  const ids = data.items.map(item => item.productId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "SELECT p.id,p.name,p.price,p.active,p.stock,p.reserved_stock,p.sourcing_status,p.stock_checked_at,s.status AS supplier_status,s.dropship_supported " +
      "FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=ANY($1::bigint[]) FOR SHARE OF p",
      [ids]
    );
    if (result.rowCount !== ids.length) throw Object.assign(new Error("Uno o más productos ya no están disponibles."), { status: 409 });
    const byId = new Map(result.rows.map(product => [Number(product.id), product]));
    let subtotal = 0;
    const lines = [];
    for (const item of data.items) {
      const product = byId.get(item.productId);
      const available = Number(product.stock) - Number(product.reserved_stock);
      const fresh = product.stock_checked_at && Date.now() - new Date(product.stock_checked_at).getTime() <= 24 * 60 * 60 * 1000;
      if (!product.active || product.sourcing_status !== "confirmed" || !fresh ||
          product.supplier_status !== "active" || !product.dropship_supported || available < item.quantity) {
        throw Object.assign(new Error("La disponibilidad de un producto cambió. Actualiza el catálogo o consulta por WhatsApp."), { status: 409 });
      }
      const unitPrice = Number(product.price);
      const lineTotal = Math.round(unitPrice * item.quantity * 100) / 100;
      subtotal += lineTotal;
      lines.push({ productId: Number(product.id), name: product.name, unitPrice, quantity: item.quantity, lineTotal });
    }
    subtotal = Math.round(subtotal * 100) / 100;
    const number = "KIV-" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + crypto.randomBytes(4).toString("hex").toUpperCase();
    const inserted = await client.query(
      "INSERT INTO orders(order_number,customer_name,email,phone,city,address,subtotal,total,shipping_cost,quote_confirmed,status,payment_status,items,privacy_accepted_at) " +
      "VALUES($1,$2,$3,$4,$5,$6,$7,$7,0,FALSE,'pending','unverified',$8::jsonb,now()) RETURNING id,order_number",
      [number, data.name, data.email, data.phone, data.city, data.address, subtotal, JSON.stringify(lines)]
    );
    await writeEvent(client, inserted.rows[0].id, "order_created", { itemCount: lines.length, subtotal }, null);
    await client.query("COMMIT");
    res.status(201).json({
      id: inserted.rows[0].id,
      orderNumber: inserted.rows[0].order_number,
      subtotal,
      message: "Solicitud recibida. KIVORA confirmará stock, transporte y total antes de solicitar el pago."
    });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

app.post("/api/admin/login", asyncRoute(async (req, res) => {
  const email = req.body && req.body.email;
  const password = req.body && req.body.password;
  if (typeof email !== "string" || typeof password !== "string" || email.length > 160 || password.length > 200) {
    return res.status(400).json({ error: "Credenciales inválidas" });
  }
  const result = await query("SELECT id,email,password_hash,role,active FROM admin_users WHERE lower(email)=lower($1)", [email]);
  if (!result.rowCount || !result.rows[0].active || !await bcrypt.compare(password, result.rows[0].password_hash)) {
    return res.status(401).json({ error: "Correo o contraseña incorrectos" });
  }
  setCookie(res, sign(result.rows[0]));
  res.json({ ok: true, email: result.rows[0].email });
}));
app.post("/api/admin/logout", (req, res) => { clearCookie(res); res.json({ ok: true }); });
app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ user: req.admin }));
app.use("/api/admin", requireAdmin, verifyOrigin);

app.get("/api/admin/settings", asyncRoute(async (req, res) => {
  const result = await query(
    'SELECT legal_name AS "legalName",ruc,business_address AS "businessAddress",support_email AS "supportEmail",' +
    'bank_name AS "bankName",account_type AS "accountType",account_number AS "accountNumber",' +
    'account_holder AS "accountHolder",payment_note AS "paymentNote" FROM store_settings WHERE id=1'
  );
  const settings = result.rows[0] || {};
  const paymentReady = Boolean(settings.bankName && settings.accountType && settings.accountNumber && settings.accountHolder);
  res.json({ settings, paymentReady });
}));

app.put("/api/admin/settings", asyncRoute(async (req, res) => {
  const parsed = storeSettingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Configuración inválida", details: parsed.error.flatten() });
  const d = parsed.data;
  const result = await query(
    'UPDATE store_settings SET legal_name=$1,ruc=$2,business_address=$3,support_email=$4,' +
    'bank_name=$5,account_type=$6,account_number=$7,account_holder=$8,payment_note=$9,updated_at=now() ' +
    'WHERE id=1 RETURNING legal_name AS "legalName",ruc,business_address AS "businessAddress",' +
    'support_email AS "supportEmail",bank_name AS "bankName",account_type AS "accountType",' +
    'account_number AS "accountNumber",account_holder AS "accountHolder",payment_note AS "paymentNote"',
    [d.legalName,d.ruc,d.businessAddress,d.supportEmail,d.bankName,d.accountType,d.accountNumber,d.accountHolder,d.paymentNote]
  );
  const settings = result.rows[0];
  const paymentReady = Boolean(settings.bankName && settings.accountType && settings.accountNumber && settings.accountHolder);
  res.json({ settings, paymentReady });
}));

app.get("/api/admin/shipping/territories", asyncRoute(async (req, res) => {
  const search = String(req.query.search || "").trim().toLocaleLowerCase("es");
  if (search.length < 2) return res.status(400).json({ error: "Escribe al menos dos letras para buscar un territorio." });
  const territories = await getSendificoTerritories();
  const matches = territories
    .filter(item => String(item.searchableText || "").toLocaleLowerCase("es").includes(search))
    .slice(0, 20)
    .map(item => ({
      territoryBaseId: item.territoryBaseId,
      label: item.searchableText
    }));
  res.set("Cache-Control", "no-store");
  res.json({ items: matches });
}));

app.post("/api/admin/orders/:id/shipping/quotes", asyncRoute(async (req, res) => {
  const parsed = sendificoQuoteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos de paquete o destino inválidos.", details: parsed.error.flatten() });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Pedido inválido." });
  const orderResult = await query("SELECT id,status,quote_confirmed,subtotal FROM orders WHERE id=$1", [id]);
  if (!orderResult.rowCount) return res.status(404).json({ error: "Pedido no encontrado." });
  const order = orderResult.rows[0];
  if (!["pending", "stock_confirmed"].includes(order.status) || order.quote_confirmed) {
    return res.status(409).json({ error: "Este pedido ya no admite cotización logística." });
  }
  const config = sendificoConfig();
  const data = parsed.data;
  const result = await sendificoFetch("/quotation", {
    senderAddress: { territoryBaseId: config.senderTerritoryId, country: config.country },
    recipientAddress: { territoryBaseId: data.destinationTerritoryId, country: config.country },
    parcel: { weight: data.weight, length: data.length, width: data.width, height: data.height },
    goodsCurrency: "USD",
    goodsCollection: 0,
    goodsInsured: 0
  });
  const rates = result && result.payload && Array.isArray(result.payload.data) ? result.payload.data : [];
  const available = rates.filter(rate => rate.available).map(rate => ({
    rateId: rate.quotationId,
    carrier: ({
      ec_laar: "LAAR Courier",
      ec_tramaco: "Tramaco",
      servientrega: "Servientrega",
      ec_delivereo: "Delivereo",
      ec_yobel: "Yobel",
      ec_urbano: "Urbano",
      ec_gintracom: "Gintracom"
    })[rate.carrierToken] || String(rate.carrierToken || "").replace(/^ec_/, "").replace(/_/g, " ").toUpperCase(),
    shippingCost: Number(rate.priceTotal),
    deliveryDays: Number(rate.estimateDays)
  })).filter(rate => rate.carrier && Number.isFinite(rate.shippingCost) && rate.shippingCost >= 0 &&
    Number.isInteger(rate.deliveryDays) && rate.deliveryDays > 0);
  res.set("Cache-Control", "no-store");
  res.json({ items: available, unavailable: rates.length - available.length });
}));

app.get("/api/admin/summary", asyncRoute(async (req, res) => {
  await releaseExpiredReservations();
  const result = await Promise.all([
    query(
      "SELECT COUNT(*)::int AS orders,COUNT(*) FILTER(WHERE status IN ('pending','stock_confirmed','awaiting_payment'))::int AS pending," +
      "COUNT(*) FILTER(WHERE payment_status='unverified' AND quote_confirmed=TRUE)::int AS \"paymentsToVerify\"," +
      "COALESCE(SUM(total) FILTER(WHERE status='delivered' AND payment_status='verified'),0)::numeric AS \"deliveredRevenue\" FROM orders"
    ),
    query(
      "SELECT (SELECT COUNT(*)::int FROM products WHERE active=TRUE) AS \"activeProducts\"," +
      "(SELECT COUNT(*)::int FROM products WHERE active=FALSE) AS \"draftProducts\"," +
      "(SELECT COUNT(*)::int FROM suppliers WHERE status='active' AND dropship_supported=TRUE) AS \"activeSuppliers\"," +
      "(SELECT COUNT(*)::int FROM suppliers WHERE status='prospect') AS \"supplierProspects\""
    )
  ]);
  res.json({ ...result[0].rows[0], readiness: result[1].rows[0] });
}));

app.get("/api/admin/orders", asyncRoute(async (req, res) => {
  await releaseExpiredReservations();
  const result = await query(
    "SELECT id,order_number,customer_name,email,phone,city,address,subtotal,total,shipping_cost,quote_confirmed," +
    "shipping_carrier,shipping_estimate_days,shipping_note,stock_reserved,reservation_expires_at,tracking_number," +
    "status,payment_status,created_at,items FROM orders ORDER BY created_at DESC LIMIT 300"
  );
  res.json({ items: result.rows });
}));

app.get("/api/admin/orders/:id/events", asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Pedido inválido." });
  const result = await query(
    "SELECT id,event_type,metadata,created_at FROM order_events WHERE order_id=$1 ORDER BY created_at DESC LIMIT 100",
    [id]
  );
  res.json({ items: result.rows });
}));

app.patch("/api/admin/orders/:id/quote", asyncRoute(async (req, res) => {
  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Cotización inválida", details: parsed.error.flatten() });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Pedido inválido." });
  const data = parsed.data;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [id]);
    if (!found.rowCount) throw Object.assign(new Error("Pedido no encontrado."), { status: 404 });
    const order = found.rows[0];
    if (!["pending", "stock_confirmed"].includes(order.status) || order.quote_confirmed) {
      throw Object.assign(new Error("Este pedido ya no admite una nueva cotización."), { status: 409 });
    }
    const ids = (order.items || []).map(item => Number(item.productId));
    const products = await client.query(
      "SELECT p.id,p.stock,p.reserved_stock,p.active,p.sourcing_status,p.stock_checked_at,s.status AS supplier_status,s.dropship_supported " +
      "FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=ANY($1::bigint[]) FOR UPDATE OF p",
      [ids]
    );
    const byId = new Map(products.rows.map(product => [Number(product.id), product]));
    for (const item of order.items || []) {
      const product = byId.get(Number(item.productId));
      const fresh = product && product.stock_checked_at && Date.now() - new Date(product.stock_checked_at).getTime() <= 24 * 60 * 60 * 1000;
      if (!product || !product.active || product.sourcing_status !== "confirmed" || !fresh ||
          product.supplier_status !== "active" || !product.dropship_supported ||
          Number(product.stock) - Number(product.reserved_stock) < Number(item.quantity)) {
        throw Object.assign(new Error("No se puede cotizar: vuelve a confirmar el stock con el proveedor."), { status: 409 });
      }
    }
    for (const item of order.items || []) {
      await client.query("UPDATE products SET reserved_stock=reserved_stock+$1,updated_at=now() WHERE id=$2", [Number(item.quantity), Number(item.productId)]);
    }
    const total = Math.round((Number(order.subtotal) + data.shippingCost) * 100) / 100;
    const updated = await client.query(
      "UPDATE orders SET shipping_cost=$1,total=$2,quote_confirmed=TRUE,shipping_carrier=$3,shipping_estimate_days=$4," +
      "shipping_note=$5,status='awaiting_payment',stock_reserved=TRUE,reservation_expires_at=now()+interval '12 hours',updated_at=now() " +
      "WHERE id=$6 RETURNING id,order_number,subtotal,shipping_cost,total,status,reservation_expires_at",
      [data.shippingCost, total, data.carrier, data.deliveryDays, data.note, id]
    );
    await writeEvent(client, id, "quote_created", { shippingCost: data.shippingCost, total, carrier: data.carrier, deliveryDays: data.deliveryDays }, req.admin.id);
    await client.query("COMMIT");
    res.json(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

app.patch("/api/admin/orders/:id/payment", asyncRoute(async (req, res) => {
  if (!req.body || req.body.paymentStatus !== "verified") return res.status(400).json({ error: "Solo se admite verificación manual." });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Pedido inválido." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [id]);
    if (!found.rowCount) throw Object.assign(new Error("Pedido no encontrado."), { status: 404 });
    const order = found.rows[0];
    if (order.payment_status === "verified") {
      await client.query("COMMIT");
      return res.json({ id, payment_status: "verified", status: order.status });
    }
    if (!order.quote_confirmed || order.status !== "awaiting_payment" || !order.stock_reserved ||
        !order.reservation_expires_at || new Date(order.reservation_expires_at).getTime() <= Date.now()) {
      throw Object.assign(new Error("Confirma cotización y reserva vigente antes de verificar el pago."), { status: 409 });
    }
    for (const item of order.items || []) {
      const update = await client.query(
        "UPDATE products SET stock=stock-$1,reserved_stock=reserved_stock-$1,updated_at=now() " +
        "WHERE id=$2 AND stock >= $1 AND reserved_stock >= $1 RETURNING id",
        [Number(item.quantity), Number(item.productId)]
      );
      if (!update.rowCount) throw Object.assign(new Error("La reserva de inventario no coincide. Revisa el pedido antes de verificar el pago."), { status: 409 });
    }
    const updated = await client.query(
      "UPDATE orders SET payment_status='verified',payment_verified_at=now(),stock_reserved=FALSE,reservation_expires_at=NULL,status='paid',updated_at=now() WHERE id=$1 RETURNING id,payment_status,status",
      [id]
    );
    await writeEvent(client, id, "payment_verified_manually", { method: "external_bank_confirmation" }, req.admin.id);
    await client.query("COMMIT");
    res.json(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

app.patch("/api/admin/orders/:id/status", asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body && req.body.status;
  if (!Number.isSafeInteger(id) || id < 1 || !statusSet.includes(status)) return res.status(400).json({ error: "Pedido o estado inválido." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [id]);
    if (!found.rowCount) throw Object.assign(new Error("Pedido no encontrado."), { status: 404 });
    const order = found.rows[0];
    if (status === order.status) {
      await client.query("COMMIT");
      return res.json({ id, status });
    }
    if (!(transitions[order.status] || []).includes(status)) throw Object.assign(new Error("Transición de estado no permitida."), { status: 409 });
    if (status === "shipped" && (!order.tracking_number || !order.shipping_carrier)) {
      throw Object.assign(new Error("Registra transportista y número de guía antes de despachar."), { status: 409 });
    }
    if (status === "cancelled" && order.stock_reserved) {
      for (const item of order.items || []) {
        await client.query("UPDATE products SET reserved_stock=GREATEST(0,reserved_stock-$1),updated_at=now() WHERE id=$2", [Number(item.quantity), Number(item.productId)]);
      }
    }
    const updated = await client.query(
      "UPDATE orders SET status=$1,stock_reserved=CASE WHEN $1='cancelled' THEN FALSE ELSE stock_reserved END," +
      "reservation_expires_at=CASE WHEN $1='cancelled' THEN NULL ELSE reservation_expires_at END,updated_at=now() WHERE id=$2 RETURNING id,status",
      [status, id]
    );
    await writeEvent(client, id, "status_changed", { from: order.status, to: status }, req.admin.id);
    await client.query("COMMIT");
    res.json(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

app.patch("/api/admin/orders/:id/shipping", asyncRoute(async (req, res) => {
  const parsed = shippingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Datos de envío inválidos", details: parsed.error.flatten() });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Pedido inválido." });
  const result = await query(
    "UPDATE orders SET shipping_carrier=$1,tracking_number=$2,updated_at=now() WHERE id=$3 AND status IN ('paid','processing','shipped') RETURNING id,shipping_carrier,tracking_number",
    [parsed.data.carrier, parsed.data.trackingNumber, id]
  );
  if (!result.rowCount) return res.status(409).json({ error: "El pedido debe estar pagado o en preparación para registrar la guía." });
  await query("INSERT INTO order_events(order_id,actor_id,event_type,metadata) VALUES($1,$2,'tracking_updated',$3::jsonb)",
    [id, req.admin.id, JSON.stringify(parsed.data)]);
  res.json(result.rows[0]);
}));

app.get("/api/admin/products", asyncRoute(async (req, res) => {
  const result = await query("SELECT p.*,s.name AS supplier_name,s.status AS supplier_status FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.created_at DESC");
  res.json({ items: result.rows });
}));

app.post("/api/admin/products", asyncRoute(async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Producto inválido", details: parsed.error.flatten() });
  const d = parsed.data;
  await checkSupplierForProduct(d);
  const result = await query(
    "INSERT INTO products(name,category,description,price,stock,emoji,active,featured,supplier_id,supplier_sku,cost_price,image_url,source_url,shipping_days,sourcing_status,stock_checked_at) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,CASE WHEN $15 THEN 'confirmed' ELSE 'unverified' END,CASE WHEN $15 THEN now() ELSE NULL END) RETURNING *",
    [d.name,d.category,d.description,d.price,d.stock,d.emoji,d.active,d.featured,d.supplierId,d.supplierSku,d.costPrice,d.imageUrl,d.sourceUrl,d.shippingDays,d.stockConfirmed]
  );
  res.status(201).json(result.rows[0]);
}));

app.put("/api/admin/products/:id", asyncRoute(async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Producto inválido", details: parsed.error.flatten() });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Producto inválido." });
  const d = parsed.data;
  await checkSupplierForProduct(d);
  const result = await query(
    "UPDATE products SET name=$1,category=$2,description=$3,price=$4,stock=$5,emoji=$6,active=$7,featured=$8," +
    "supplier_id=$9,supplier_sku=$10,cost_price=$11,image_url=$12,source_url=$13,shipping_days=$14," +
    "sourcing_status=CASE WHEN $15 THEN 'confirmed' ELSE 'unverified' END," +
    "stock_checked_at=CASE WHEN $15 THEN now() ELSE NULL END,updated_at=now() WHERE id=$16 AND $5>=reserved_stock RETURNING *",
    [d.name,d.category,d.description,d.price,d.stock,d.emoji,d.active,d.featured,d.supplierId,d.supplierSku,d.costPrice,d.imageUrl,d.sourceUrl,d.shippingDays,d.stockConfirmed,id]
  );
  if (!result.rowCount) {
    const exists = await query("SELECT id FROM products WHERE id=$1", [id]);
    if (!exists.rowCount) return res.status(404).json({ error: "Producto no encontrado." });
    return res.status(409).json({ error: "El stock no puede ser menor que las unidades reservadas en pedidos." });
  }
  res.json(result.rows[0]);
}));

app.get("/api/admin/suppliers", asyncRoute(async (req, res) => {
  const result = await query("SELECT * FROM suppliers ORDER BY created_at DESC");
  res.json({ items: result.rows });
}));

app.post("/api/admin/suppliers", asyncRoute(async (req, res) => {
  const parsed = supplierSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Proveedor inválido", details: parsed.error.flatten() });
  const d = parsed.data;
  const result = await query(
    "INSERT INTO suppliers(name,contact,phone,terms,status,website,provider_type,fulfillment_mode,dropship_supported,shipping_policy,returns_policy) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
    [d.name,d.contact,d.phone,d.terms,d.status,d.website,d.providerType,d.fulfillmentMode,d.dropshipSupported,d.shippingPolicy,d.returnsPolicy]
  );
  res.status(201).json(result.rows[0]);
}));

app.put("/api/admin/suppliers/:id", asyncRoute(async (req, res) => {
  const parsed = supplierSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Proveedor inválido", details: parsed.error.flatten() });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Proveedor inválido." });
  const d = parsed.data;
  const result = await query(
    "UPDATE suppliers SET name=$1,contact=$2,phone=$3,terms=$4,status=$5,website=$6,provider_type=$7,fulfillment_mode=$8," +
    "dropship_supported=$9,shipping_policy=$10,returns_policy=$11,updated_at=now() WHERE id=$12 RETURNING *",
    [d.name,d.contact,d.phone,d.terms,d.status,d.website,d.providerType,d.fulfillmentMode,d.dropshipSupported,d.shippingPolicy,d.returnsPolicy,id]
  );
  if (!result.rowCount) return res.status(404).json({ error: "Proveedor no encontrado." });
  res.json(result.rows[0]);
}));

app.use((error, req, res, next) => {
  console.error(error.message);
  res.status(error.status || 500).json({ error: error.status ? error.message : "Error interno del servidor" });
});

if (require.main === module) {
  (async () => {
    await ensureOperationalSchema();
    await ensureAdmin();
    app.listen(PORT, () => console.log("KIVORA API escuchando en " + PORT));
  })().catch(error => { console.error(error); process.exit(1); });
}
module.exports = { app, ensureOperationalSchema, releaseExpiredReservations };
