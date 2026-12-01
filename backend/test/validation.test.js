const test = require("node:test");
const assert = require("node:assert/strict");
const { orderSchema, productSchema, supplierSchema, quoteSchema, shippingSchema } = require("../src/validation");

const validOrder = {
  name: "Cliente de prueba",
  email: "cliente@example.com",
  phone: "0999999999",
  city: "Guayaquil, Guayas",
  address: "Av. Principal 123, referencia frente al parque",
  privacyAccepted: true,
  website: "",
  items: [{ productId: 1, quantity: 2 }]
};

test("solicitud válida con consentimiento se acepta", () => {
  assert.equal(orderSchema.safeParse(validOrder).success, true);
});

test("solicitud sin consentimiento de privacidad se rechaza", () => {
  assert.equal(orderSchema.safeParse({ ...validOrder, privacyAccepted: false }).success, false);
});

test("solicitud sin dirección se rechaza", () => {
  assert.equal(orderSchema.safeParse({ ...validOrder, address: "" }).success, false);
});

test("cantidad superior al máximo se rechaza", () => {
  const data = { ...validOrder, items: [{ productId: 1, quantity: 21 }] };
  assert.equal(orderSchema.safeParse(data).success, false);
});

test("productos duplicados en el mismo pedido se rechazan", () => {
  const data = { ...validOrder, items: [{ productId: 1, quantity: 1 }, { productId: 1, quantity: 2 }] };
  assert.equal(orderSchema.safeParse(data).success, false);
});

test("campo honeypot con contenido se rechaza", () => {
  assert.equal(orderSchema.safeParse({ ...validOrder, website: "spam" }).success, false);
});

test("precio negativo se rechaza", () => {
  assert.equal(productSchema.safeParse({ name: "Producto", category: "Hogar", price: -2, stock: 0 }).success, false);
});

test("un producto nuevo queda inactivo por defecto", () => {
  const parsed = productSchema.safeParse({ name: "Producto real", category: "Hogar", price: 20, stock: 0 });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.active, false);
});

test("no se permite activar producto sin proveedor, costo y stock verificados", () => {
  const parsed = productSchema.safeParse({
    name: "Producto real", category: "Hogar", price: 20, stock: 0, active: true
  });
  assert.equal(parsed.success, false);
});

test("producto con fuente, margen, proveedor y stock confirmado se valida", () => {
  const parsed = productSchema.safeParse({
    name: "Producto real",
    category: "Hogar",
    description: "Descripción del artículo",
    price: 20,
    costPrice: 8,
    stock: 10,
    supplierId: 1,
    supplierSku: "SKU-REAL-01",
    imageUrl: "https://example.com/product.jpg",
    sourceUrl: "https://supplier.example.com/product",
    shippingDays: 3,
    stockConfirmed: true,
    active: true
  });
  assert.equal(parsed.success, true);
});

test("proveedor prospecto puede guardarse sin aprobación", () => {
  const parsed = supplierSchema.safeParse({ name: "Proveedor candidato", status: "prospect" });
  assert.equal(parsed.success, true);
});

test("proveedor no puede marcarse activo sin confirmar dropshipping y políticas", () => {
  const parsed = supplierSchema.safeParse({
    name: "Proveedor candidato",
    status: "active",
    dropshipSupported: true
  });
  assert.equal(parsed.success, false);
});

test("proveedor activo con condiciones documentadas se valida", () => {
  const parsed = supplierSchema.safeParse({
    name: "Proveedor confirmado",
    contact: "Ventas",
    phone: "0999999999",
    website: "https://supplier.example.com",
    providerType: "local",
    fulfillmentMode: "manual",
    dropshipSupported: true,
    shippingPolicy: "Despacha directamente al cliente en cobertura nacional.",
    returnsPolicy: "Acepta devoluciones por defectos dentro del plazo pactado.",
    terms: "Precios y stock se confirman antes de cada pedido.",
    status: "active"
  });
  assert.equal(parsed.success, true);
});

test("cotización requiere importe, transportista y plazo válidos", () => {
  assert.equal(quoteSchema.safeParse({ shippingCost: 3.5, carrier: "Courier local", deliveryDays: 3 }).success, true);
  assert.equal(quoteSchema.safeParse({ shippingCost: -1, carrier: "", deliveryDays: 0 }).success, false);
});

test("guía de envío necesita transportista y número de seguimiento", () => {
  assert.equal(shippingSchema.safeParse({ carrier: "Courier", trackingNumber: "ABC12345" }).success, true);
  assert.equal(shippingSchema.safeParse({ carrier: "", trackingNumber: "x" }).success, false);
});

const { trackingSchema } = require("../src/validation");

test("seguimiento válido requiere número KIVORA y teléfono", () => {
  assert.equal(trackingSchema.safeParse({ orderNumber: "KIV-20261201-A1B2C3D4", phone: "0999999999" }).success, true);
});

test("seguimiento no acepta número inventado ni teléfono corto", () => {
  assert.equal(trackingSchema.safeParse({ orderNumber: "OTRO-123", phone: "123" }).success, false);
});


const { storeSettingsSchema } = require("../src/validation");

test("configuración comercial vacía es válida", () => {
  assert.equal(storeSettingsSchema.safeParse({}).success, true);
});

test("configuración bancaria parcial se rechaza", () => {
  assert.equal(storeSettingsSchema.safeParse({ bankName: "Banco de prueba", accountType: "savings" }).success, false);
});

test("configuración bancaria completa se valida", () => {
  const parsed = storeSettingsSchema.safeParse({
    legalName: "Empresa de prueba",
    ruc: "0999999999001",
    businessAddress: "Guayaquil, Ecuador",
    supportEmail: "soporte@example.com",
    bankName: "Banco de prueba",
    accountType: "savings",
    accountNumber: "1234567890",
    accountHolder: "Empresa de prueba",
    paymentNote: "Envía el comprobante con el número de pedido."
  });
  assert.equal(parsed.success, true);
});

test("RUC con formato incorrecto se rechaza", () => {
  assert.equal(storeSettingsSchema.safeParse({ ruc: "1234" }).success, false);
});


const { sendificoQuoteSchema } = require("../src/validation");

test("cotización logística requiere destino oficial y medidas completas", () => {
  const parsed = sendificoQuoteSchema.safeParse({
    destinationTerritoryId: "EC|:|GUAYAS|:|GUAYAQUIL|:|GUAYAQUIL",
    weight: 1.5, length: 30, width: 20, height: 10
  });
  assert.equal(parsed.success, true);
});

test("cotización logística rechaza peso o dimensiones nulos", () => {
  const parsed = sendificoQuoteSchema.safeParse({
    destinationTerritoryId: "EC|:|GUAYAS|:|GUAYAQUIL|:|GUAYAQUIL",
    weight: 0, length: 0, width: 20, height: 10
  });
  assert.equal(parsed.success, false);
});
