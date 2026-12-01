const { z } = require("zod");

const orderSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(7).max(30),
  city: z.string().trim().min(2).max(100),
  address: z.string().trim().min(5).max(500),
  privacyAccepted: z.literal(true, { errorMap: () => ({ message: "Debes aceptar la política de privacidad." }) }),
  website: z.literal("").optional().default(""),
  items: z.array(z.object({
    productId: z.number().int().positive(),
    quantity: z.number().int().min(1).max(20)
  })).min(1).max(30)
}).superRefine((data, ctx) => {
  const ids = data.items.map(item => item.productId);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["items"], message: "No repitas productos en el pedido." });
  }
});

const optionalId = z.preprocess(
  value => value === "" || value === null || value === undefined ? null : Number(value),
  z.number().int().positive().nullable().default(null)
);
const optionalMoney = z.preprocess(
  value => value === "" || value === null || value === undefined ? null : Number(value),
  z.number().nonnegative().max(100000).nullable().default(null)
);
const safeUrl = z.string().trim().max(1000).optional().default("").refine(
  value => !value || /^https?:\/\/\S+$/i.test(value),
  "La URL debe comenzar con http:// o https://."
);

const productSchema = z.object({
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).optional().default(""),
  price: z.coerce.number().positive().max(100000),
  costPrice: optionalMoney,
  stock: z.coerce.number().int().min(0).max(100000).default(0),
  supplierId: optionalId,
  supplierSku: z.string().trim().max(120).optional().default(""),
  imageUrl: safeUrl,
  sourceUrl: safeUrl,
  shippingDays: z.coerce.number().int().min(0).max(90).default(0),
  stockConfirmed: z.boolean().optional().default(false),
  emoji: z.string().max(8).optional().default("✦"),
  featured: z.boolean().optional().default(false),
  active: z.boolean().optional().default(false)
}).superRefine((data, ctx) => {
  if (data.costPrice !== null && data.price <= data.costPrice) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["price"], message: "El precio de venta debe superar el costo del proveedor." });
  }
  if (data.active) {
    const checks = [
      [Boolean(data.supplierId), "Selecciona un proveedor aprobado."],
      [data.costPrice !== null && data.costPrice > 0, "Registra el costo real del proveedor."],
      [data.stock > 0, "El stock confirmado debe ser mayor que cero."],
      [data.stockConfirmed, "Confirma el stock con el proveedor antes de activar."],
      [Boolean(data.imageUrl), "Agrega una imagen real del producto."],
      [Boolean(data.sourceUrl), "Registra la fuente oficial del producto."],
      [data.shippingDays > 0, "Registra el plazo de despacho confirmado."]
    ];
    for (const [passed, message] of checks) {
      if (!passed) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["active"], message });
    }
  }
});

const supplierSchema = z.object({
  name: z.string().trim().min(2).max(160),
  contact: z.string().trim().max(160).optional().default(""),
  phone: z.string().trim().max(120).optional().default(""),
  website: safeUrl,
  providerType: z.enum(["local", "marketplace", "international", "other"]).default("local"),
  fulfillmentMode: z.enum(["manual", "jetby", "rocket", "cjdropshipping", "aliexpress", "other"]).default("manual"),
  dropshipSupported: z.boolean().optional().default(false),
  shippingPolicy: z.string().trim().max(1000).optional().default(""),
  returnsPolicy: z.string().trim().max(1000).optional().default(""),
  terms: z.string().trim().max(1000).optional().default(""),
  status: z.enum(["prospect", "verified", "active", "inactive"]).default("prospect")
}).superRefine((data, ctx) => {
  if (["verified", "active"].includes(data.status)) {
    if (!data.dropshipSupported) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dropshipSupported"], message: "El proveedor debe confirmar expresamente el dropshipping." });
    if (!data.website) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["website"], message: "Registra el sitio oficial del proveedor." });
    if (data.shippingPolicy.length < 10) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["shippingPolicy"], message: "Documenta la política de despacho." });
    if (data.returnsPolicy.length < 10) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["returnsPolicy"], message: "Documenta garantías y devoluciones." });
  }
});

const quoteSchema = z.object({
  shippingCost: z.coerce.number().min(0).max(1000),
  carrier: z.string().trim().min(2).max(120),
  deliveryDays: z.coerce.number().int().min(1).max(90),
  note: z.string().trim().max(500).optional().default("")
});

const shippingSchema = z.object({
  carrier: z.string().trim().min(2).max(120),
  trackingNumber: z.string().trim().min(3).max(120)
});

module.exports = { orderSchema, productSchema, supplierSchema, quoteSchema, shippingSchema };

const trackingSchema = z.object({
  orderNumber: z.string().trim().min(10).max(24).regex(/^KIV-\d{8}-[A-Z0-9]{6,8}$/i),
  phone: z.string().trim().min(7).max(30)
});
module.exports.trackingSchema = trackingSchema;


const optionalEmail = z.string().trim().max(160).refine(
  value => !value || z.string().email().safeParse(value).success,
  "Ingresa un correo válido."
);
const storeSettingsSchema = z.object({
  legalName: z.string().trim().max(160).optional().default(""),
  ruc: z.string().trim().max(13).optional().default("").refine(
    value => !value || /^\d{13}$/.test(value),
    "El RUC debe contener 13 dígitos."
  ),
  businessAddress: z.string().trim().max(300).optional().default(""),
  supportEmail: optionalEmail.optional().default(""),
  bankName: z.string().trim().max(100).optional().default(""),
  accountType: z.enum(["", "savings", "checking", "other"]).optional().default(""),
  accountNumber: z.string().trim().max(64).optional().default(""),
  accountHolder: z.string().trim().max(160).optional().default(""),
  paymentNote: z.string().trim().max(500).optional().default("")
}).superRefine((data, ctx) => {
  const hasAnyPaymentField = Boolean(data.bankName || data.accountType || data.accountNumber || data.accountHolder);
  if (hasAnyPaymentField) {
    const required = [
      ["bankName", data.bankName, "Selecciona el banco."],
      ["accountType", data.accountType, "Selecciona el tipo de cuenta."],
      ["accountNumber", data.accountNumber, "Ingresa el número de cuenta."],
      ["accountHolder", data.accountHolder, "Ingresa el titular de la cuenta."]
    ];
    for (const [path, value, message] of required) {
      if (!value) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    }
  }
});
module.exports.storeSettingsSchema = storeSettingsSchema;


const sendificoQuoteSchema = z.object({
  destinationTerritoryId: z.string().trim().min(8).max(200),
  weight: z.coerce.number().min(1).max(100),
  length: z.coerce.number().min(1).max(300),
  width: z.coerce.number().min(1).max(300),
  height: z.coerce.number().min(1).max(300)
});
module.exports.sendificoQuoteSchema = sendificoQuoteSchema;
