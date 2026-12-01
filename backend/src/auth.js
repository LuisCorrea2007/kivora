const jwt = require("jsonwebtoken");
const COOKIE = "kivora_admin";
function sign(user) { return jwt.sign({ sub: String(user.id), email: user.email, role: user.role }, process.env.JWT_SECRET, { expiresIn: "8h", issuer: "kivora-api", audience: "kivora-admin" }); }
function setCookie(res, token) { res.cookie(COOKIE, token, { httpOnly: true, secure: process.env.COOKIE_SECURE === "true", sameSite: process.env.COOKIE_SECURE === "true" ? "none" : "lax", path: "/", maxAge: 8 * 60 * 60 * 1000 }); }
function clearCookie(res) { res.clearCookie(COOKIE, { httpOnly: true, secure: process.env.COOKIE_SECURE === "true", sameSite: process.env.COOKIE_SECURE === "true" ? "none" : "lax", path: "/" }); }
function requireAdmin(req,res,next) {
  try {
    const token=req.cookies[COOKIE]; if(!token) return res.status(401).json({error:"Autenticación requerida"});
    const p=jwt.verify(token,process.env.JWT_SECRET,{issuer:"kivora-api",audience:"kivora-admin"});
    req.admin={id:Number(p.sub),email:p.email,role:p.role}; next();
  } catch { return res.status(401).json({error:"Sesión inválida o expirada"}); }
}
module.exports={sign,setCookie,clearCookie,requireAdmin};
