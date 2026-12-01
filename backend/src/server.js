require("dotenv").config();
const express=require("express"), helmet=require("helmet"), cors=require("cors"), cookieParser=require("cookie-parser"), rateLimit=require("express-rate-limit"), bcrypt=require("bcryptjs");
const {pool,query}=require("./db"), {sign,setCookie,clearCookie,requireAdmin}=require("./auth"), {orderSchema,productSchema,supplierSchema}=require("./validation");
const app=express();
const PORT=Number(process.env.PORT||4000);
if(!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32) throw new Error("JWT_SECRET debe tener al menos 32 caracteres.");
if(!process.env.DATABASE_URL) throw new Error("DATABASE_URL es obligatorio.");
app.disable("x-powered-by");
app.use(helmet());
const allowed=(process.env.FRONTEND_ORIGIN||"").split(",").map(x=>x.trim()).filter(Boolean);
app.use(cors({origin(origin,cb){if(!origin||allowed.includes(origin))return cb(null,true);return cb(new Error("Origen no permitido"))},credentials:true}));
app.use(express.json({limit:"100kb"})); app.use(cookieParser());
app.use("/api/admin/login",rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:true,legacyHeaders:false}));
app.use("/api/orders",rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:true,legacyHeaders:false}));
const asyncRoute=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const statusSet=["pending","stock_confirmed","awaiting_payment","paid","processing","shipped","delivered","cancelled","incident"];
async function ensureAdmin(){
 const email=process.env.ADMIN_EMAIL, pass=process.env.ADMIN_PASSWORD;
 if(!email||!pass) throw new Error("ADMIN_EMAIL y ADMIN_PASSWORD son obligatorios para crear el administrador inicial.");
 const existing=await query("SELECT id FROM admin_users WHERE lower(email)=lower($1)",[email]);
 if(!existing.rowCount){const hash=await bcrypt.hash(pass,12);await query("INSERT INTO admin_users(email,password_hash,role) VALUES($1,$2,'owner')",[email,hash]);console.log("Admin inicial creado:",email)}
}
app.get("/api/health",asyncRoute(async(req,res)=>{await query("SELECT 1");res.json({ok:true,service:"kivora-api"})}));
app.get("/api/products",asyncRoute(async(req,res)=>{const r=await query("SELECT id,name,category,description,price,emoji FROM products WHERE active=true ORDER BY featured DESC,created_at DESC");res.json({items:r.rows})}));
app.post("/api/orders",asyncRoute(async(req,res)=>{
 const parsed=orderSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Datos de pedido inválidos",details:parsed.error.flatten()});
 const data=parsed.data, ids=[...new Set(data.items.map(x=>x.productId))];
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  const pr=await client.query("SELECT id,name,price,active FROM products WHERE id=ANY($1::int[]) FOR SHARE",[ids]);
  if(pr.rowCount!==ids.length)throw Object.assign(new Error("Uno o más productos ya no están disponibles."),{status:409});
  const map=new Map(pr.rows.map(p=>[p.id,p]));
  let subtotal=0;const lines=[];
  for(const item of data.items){const p=map.get(item.productId);if(!p.active)throw Object.assign(new Error("Producto no disponible"),{status:409});subtotal+=Number(p.price)*item.quantity;lines.push({productId:p.id,name:p.name,unitPrice:Number(p.price),quantity:item.quantity,lineTotal:Number(p.price)*item.quantity})}
  const number="KIV-"+new Date().toISOString().slice(0,10).replace(/-/g,"")+"-"+Math.random().toString(36).slice(2,8).toUpperCase();
  const ins=await client.query(`INSERT INTO orders(order_number,customer_name,email,phone,city,address,subtotal,total,status,payment_status,items)
  VALUES($1,$2,$3,$4,$5,$6,$7,$7,'pending','unverified',$8::jsonb) RETURNING id,order_number`,[number,data.name,data.email,data.phone,data.city,data.address,subtotal,JSON.stringify(lines)]);
  await client.query("COMMIT");res.status(201).json({id:ins.rows[0].id,orderNumber:ins.rows[0].order_number,message:"Solicitud recibida. El envío y total final se confirmarán antes del pago."});
 }catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}
}));
app.post("/api/admin/login",asyncRoute(async(req,res)=>{
 const {email,password}=req.body||{};if(typeof email!=="string"||typeof password!=="string"||email.length>160||password.length>200)return res.status(400).json({error:"Credenciales inválidas"});
 const r=await query("SELECT id,email,password_hash,role,active FROM admin_users WHERE lower(email)=lower($1)",[email]);
 if(!r.rowCount||!r.rows[0].active||!await bcrypt.compare(password,r.rows[0].password_hash))return res.status(401).json({error:"Correo o contraseña incorrectos"});
 const user=r.rows[0];setCookie(res,sign(user));res.json({ok:true,email:user.email});
}));
app.post("/api/admin/logout",(req,res)=>{clearCookie(res);res.json({ok:true})});
app.get("/api/admin/me",requireAdmin,(req,res)=>res.json({user:req.admin}));
app.use("/api/admin",requireAdmin);
app.get("/api/admin/summary",asyncRoute(async(req,res)=>{
 const r=await query(`SELECT COUNT(*)::int orders,COUNT(*) FILTER(WHERE status IN ('pending','stock_confirmed','awaiting_payment'))::int pending,COUNT(*) FILTER(WHERE payment_status='unverified')::int "paymentsToVerify",COALESCE(SUM(total) FILTER(WHERE status='delivered'),0)::numeric "deliveredRevenue" FROM orders`);
 res.json(r.rows[0]);
}));
app.get("/api/admin/orders",asyncRoute(async(req,res)=>{const r=await query("SELECT id,order_number,customer_name,email,phone,city,address,subtotal,total,status,payment_status,created_at,items FROM orders ORDER BY created_at DESC LIMIT 300");res.json({items:r.rows})}));
app.patch("/api/admin/orders/:id/status",asyncRoute(async(req,res)=>{
 const {status}=req.body||{};if(!statusSet.includes(status))return res.status(400).json({error:"Estado inválido"});
 const r=await query("UPDATE orders SET status=$1,updated_at=now() WHERE id=$2 RETURNING id,status",[status,Number(req.params.id)]);
 if(!r.rowCount)return res.status(404).json({error:"Pedido no encontrado"});res.json(r.rows[0]);
}));
app.patch("/api/admin/orders/:id/payment",asyncRoute(async(req,res)=>{
 if(req.body?.paymentStatus!=="verified")return res.status(400).json({error:"Solo se admite verificación manual."});
 const r=await query("UPDATE orders SET payment_status='verified',payment_verified_at=now(),updated_at=now() WHERE id=$1 RETURNING id,payment_status",[Number(req.params.id)]);
 if(!r.rowCount)return res.status(404).json({error:"Pedido no encontrado"});res.json(r.rows[0]);
}));
app.get("/api/admin/products",asyncRoute(async(req,res)=>{const r=await query("SELECT * FROM products ORDER BY created_at DESC");res.json({items:r.rows})}));
app.post("/api/admin/products",asyncRoute(async(req,res)=>{
 const p=productSchema.safeParse(req.body);if(!p.success)return res.status(400).json({error:"Producto inválido",details:p.error.flatten()});
 const d=p.data,r=await query("INSERT INTO products(name,category,description,price,stock,emoji,active) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[d.name,d.category,d.description,d.price,d.stock,d.emoji,d.active]);res.status(201).json(r.rows[0]);
}));
app.put("/api/admin/products/:id",asyncRoute(async(req,res)=>{
 const p=productSchema.safeParse(req.body);if(!p.success)return res.status(400).json({error:"Producto inválido",details:p.error.flatten()});
 const d=p.data,r=await query("UPDATE products SET name=$1,category=$2,description=$3,price=$4,stock=$5,emoji=$6,active=$7,updated_at=now() WHERE id=$8 RETURNING *",[d.name,d.category,d.description,d.price,d.stock,d.emoji,d.active,Number(req.params.id)]);
 if(!r.rowCount)return res.status(404).json({error:"Producto no encontrado"});res.json(r.rows[0]);
}));
app.get("/api/admin/suppliers",asyncRoute(async(req,res)=>{const r=await query("SELECT * FROM suppliers ORDER BY created_at DESC");res.json({items:r.rows})}));
app.post("/api/admin/suppliers",asyncRoute(async(req,res)=>{
 const p=supplierSchema.safeParse(req.body);if(!p.success)return res.status(400).json({error:"Proveedor inválido",details:p.error.flatten()});
 const d=p.data,r=await query("INSERT INTO suppliers(name,contact,phone,terms,status) VALUES($1,$2,$3,$4,$5) RETURNING *",[d.name,d.contact,d.phone,d.terms,d.status]);res.status(201).json(r.rows[0]);
}));
app.put("/api/admin/suppliers/:id",asyncRoute(async(req,res)=>{
 const p=supplierSchema.safeParse(req.body);if(!p.success)return res.status(400).json({error:"Proveedor inválido",details:p.error.flatten()});
 const d=p.data,r=await query("UPDATE suppliers SET name=$1,contact=$2,phone=$3,terms=$4,status=$5,updated_at=now() WHERE id=$6 RETURNING *",[d.name,d.contact,d.phone,d.terms,d.status,Number(req.params.id)]);
 if(!r.rowCount)return res.status(404).json({error:"Proveedor no encontrado"});res.json(r.rows[0]);
}));
app.use((err,req,res,next)=>{console.error(err.message);res.status(err.status||500).json({error:err.status?err.message:"Error interno del servidor"})});
if(require.main===module){(async()=>{await ensureAdmin();app.listen(PORT,()=>console.log(`KIVORA API escuchando en ${PORT}`))})().catch(e=>{console.error(e);process.exit(1)})}
module.exports={app};
