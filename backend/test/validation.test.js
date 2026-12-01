const test=require("node:test"),assert=require("node:assert/strict");
const {orderSchema,productSchema,supplierSchema}=require("../src/validation");
test("pedido válido se acepta",()=>{const r=orderSchema.safeParse({name:"Cliente Prueba",email:"cliente@example.com",phone:"0999999999",city:"Guayaquil, Guayas",address:"Av. Principal 123",items:[{productId:1,quantity:2}]});assert.equal(r.success,true)});
test("pedido sin dirección se rechaza",()=>{const r=orderSchema.safeParse({name:"Cliente",email:"a@b.com",phone:"0999999999",city:"Quito",address:"",items:[{productId:1,quantity:1}]});assert.equal(r.success,false)});
test("cantidad superior al límite se rechaza",()=>{const r=orderSchema.safeParse({name:"Cliente",email:"a@b.com",phone:"0999999999",city:"Quito",address:"Calle 1",items:[{productId:1,quantity:21}]});assert.equal(r.success,false)});
test("precio negativo se rechaza",()=>{const r=productSchema.safeParse({name:"Producto",category:"Hogar",price:-2,stock:0});assert.equal(r.success,false)});
test("estado arbitrario de proveedor se rechaza",()=>{const r=supplierSchema.safeParse({name:"Proveedor",status:"trusted-forever"});assert.equal(r.success,false)});
