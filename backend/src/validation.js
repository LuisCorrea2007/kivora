const { z } = require("zod");
const orderSchema=z.object({
 name:z.string().trim().min(2).max(120),
 email:z.string().trim().email().max(160),
 phone:z.string().trim().min(7).max(30),
 city:z.string().trim().min(2).max(100),
 address:z.string().trim().min(5).max(500),
 items:z.array(z.object({productId:z.number().int().positive(),quantity:z.number().int().min(1).max(20)})).min(1).max(30)
});
const productSchema=z.object({
 name:z.string().trim().min(2).max(160),
 category:z.string().trim().min(2).max(80),
 description:z.string().trim().max(1000).optional().default(""),
 price:z.coerce.number().positive().max(100000),
 stock:z.coerce.number().int().min(0).max(100000).default(0),
 emoji:z.string().max(8).optional().default("✦"),
 active:z.boolean().optional().default(true)
});
const supplierSchema=z.object({
 name:z.string().trim().min(2).max(160),
 contact:z.string().trim().max(160).optional().default(""),
 phone:z.string().trim().max(120).optional().default(""),
 terms:z.string().trim().max(1000).optional().default(""),
 status:z.enum(["prospect","verified","active","inactive"]).default("prospect")
});
module.exports={orderSchema,productSchema,supplierSchema};
