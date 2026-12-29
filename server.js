const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA = path.resolve(process.env.DATA_DIR || "./data");
const UPLOADS = path.join(DATA, "uploads");
fs.mkdirSync(UPLOADS, { recursive: true });
const db = new Database(path.join(DATA, "fierromods.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS files (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
 filename TEXT NOT NULL, original_name TEXT NOT NULL, cover TEXT,
 created_at TEXT NOT NULL, downloads INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS missions (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
 url TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL DEFAULT 0
);
`);
const adminUser = process.env.ADMIN_USER || "admin";
const adminPassword = process.env.ADMIN_PASSWORD || "";
if (!adminPassword || adminPassword === "CAMBIA_ESTA_CONTRASENA_LARGA") {
  console.warn("ADVERTENCIA: configura ADMIN_PASSWORD antes de publicar.");
}
const passwordHash = adminPassword ? bcrypt.hashSync(adminPassword, 12) : "";
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({limit:"1mb"}));
app.use(express.urlencoded({extended:true}));
app.use(session({
 secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
 resave:false, saveUninitialized:false,
 cookie:{ httpOnly:true, sameSite:"lax", secure: process.env.NODE_ENV === "production", maxAge: 1000*60*60*8 }
}));
app.use("/api/login", rateLimit({windowMs:15*60*1000, max:10, standardHeaders:true, legacyHeaders:false}));
app.use(express.static(path.join(__dirname,"public")));
const storage = multer.diskStorage({
 destination: (_,__,cb)=>cb(null,UPLOADS),
 filename: (_,file,cb)=>cb(null,crypto.randomBytes(12).toString("hex")+path.extname(file.originalname).toLowerCase())
});
const upload = multer({storage, limits:{fileSize:300*1024*1024}, fileFilter:(_,file,cb)=>{
 const ext=path.extname(file.originalname).toLowerCase();
 const allowed=[".zip",".7z",".rar",".pdf",".txt",".png",".jpg",".jpeg",".webp",".apk"];
 cb(allowed.includes(ext)?null:new Error("Tipo de archivo no permitido."),allowed.includes(ext));
}});
const isAdmin=(req,res,next)=>req.session.admin?next():res.status(401).json({error:"Inicia sesión como administrador."});
const clean=(v,max=3000)=>String(v||"").trim().slice(0,max);
const validUrl=(s)=>{try{const u=new URL(s);return ["http:","https:"].includes(u.protocol)}catch{return false}};
app.get("/api/files",(req,res)=>{
 const rows=db.prepare("SELECT id,title,description,cover,created_at,downloads FROM files ORDER BY created_at DESC").all();
 res.json(rows);
});
app.get("/api/files/:id",(req,res)=>{
 const row=db.prepare("SELECT id,title,description,cover,created_at,downloads FROM files WHERE id=?").get(req.params.id);
 if(!row)return res.status(404).json({error:"Archivo no encontrado."});
 res.json(row);
});
app.get("/api/files/:id/missions",(req,res)=>{
 const row=db.prepare("SELECT id FROM files WHERE id=?").get(req.params.id);
 if(!row)return res.status(404).json({error:"Archivo no encontrado."});
 res.json(db.prepare("SELECT id,title,description,url FROM missions WHERE active=1 ORDER BY position,id").all());
});
app.post("/api/files/:id/unlock",(req,res)=>{
 const row=db.prepare("SELECT id FROM files WHERE id=?").get(req.params.id);
 if(!row)return res.status(404).json({error:"Archivo no encontrado."});
 const missions=db.prepare("SELECT id FROM missions WHERE active=1").all();
 const completed=Array.isArray(req.body.completed)?req.body.completed:[];
 const ok=missions.every(m=>completed.includes(m.id));
 if(!ok)return res.status(400).json({error:"Completa todas las misiones primero."});
 const token=crypto.randomBytes(24).toString("hex");
 req.session.unlocks=req.session.unlocks||{};
 req.session.unlocks[req.params.id]={token,expires:Date.now()+10*60*1000};
 res.json({token,expiresIn:600});
});
app.get("/api/download/:id",(req,res)=>{
 const row=db.prepare("SELECT * FROM files WHERE id=?").get(req.params.id);
 const grant=req.session.unlocks&&req.session.unlocks[req.params.id];
 if(!row)return res.status(404).send("Archivo no encontrado.");
 if(!grant || grant.token!==req.query.token || grant.expires<Date.now())return res.status(403).send("Completa las misiones para desbloquear esta descarga.");
 delete req.session.unlocks[req.params.id];
 db.prepare("UPDATE files SET downloads=downloads+1 WHERE id=?").run(req.params.id);
 res.download(path.join(UPLOADS,row.filename),row.original_name);
});
app.post("/api/login",(req,res)=>{
 const user=clean(req.body.username,100), pass=String(req.body.password||"");
 if(!passwordHash||user!==adminUser||!bcrypt.compareSync(pass,passwordHash))return res.status(401).json({error:"Usuario o contraseña incorrectos."});
 req.session.regenerate(err=>{if(err)return res.status(500).json({error:"No se pudo iniciar sesión."});req.session.admin=true;res.json({ok:true});});
});
app.post("/api/logout",isAdmin,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/admin/me",(req,res)=>res.json({admin:!!req.session.admin}));
app.get("/api/admin/files",isAdmin,(req,res)=>res.json(db.prepare("SELECT * FROM files ORDER BY created_at DESC").all()));
app.post("/api/admin/files",isAdmin,upload.fields([{name:"file",maxCount:1},{name:"cover",maxCount:1}]),(req,res)=>{
 try{
  if(!req.files?.file?.[0])return res.status(400).json({error:"Selecciona un archivo."});
  const title=clean(req.body.title,120), description=clean(req.body.description,3000);
  if(!title||!description)return res.status(400).json({error:"Agrega nombre y descripción."});
  const id=crypto.randomBytes(9).toString("base64url");
  const f=req.files.file[0], c=req.files.cover?.[0];
  db.prepare("INSERT INTO files(id,title,description,filename,original_name,cover,created_at) VALUES(?,?,?,?,?,?,?)")
   .run(id,title,description,f.filename,f.originalname,c?"/uploads/"+c.filename:"",new Date().toISOString());
  res.json({ok:true,id});
 }catch(e){res.status(500).json({error:e.message||"Error al guardar."})}
});
app.delete("/api/admin/files/:id",isAdmin,(req,res)=>{
 const f=db.prepare("SELECT filename,cover FROM files WHERE id=?").get(req.params.id);
 if(!f)return res.status(404).json({error:"No encontrado."});
 db.prepare("DELETE FROM files WHERE id=?").run(req.params.id);
 [f.filename,f.cover?.replace("/uploads/","")].filter(Boolean).forEach(n=>{try{fs.unlinkSync(path.join(UPLOADS,n))}catch{}});
 res.json({ok:true});
});
app.get("/api/admin/missions",isAdmin,(req,res)=>res.json(db.prepare("SELECT * FROM missions ORDER BY position,id").all()));
app.post("/api/admin/missions",isAdmin,(req,res)=>{
 const title=clean(req.body.title,120),description=clean(req.body.description,500),url=clean(req.body.url,1000);
 if(!title||!validUrl(url))return res.status(400).json({error:"Escribe un nombre y un enlace http o https válido."});
 const id=crypto.randomBytes(8).toString("hex");
 db.prepare("INSERT INTO missions(id,title,description,url,active,position) VALUES(?,?,?,?,1,?)").run(id,title,description,url,Date.now());
 res.json({ok:true,id});
});
app.patch("/api/admin/missions/:id",isAdmin,(req,res)=>{
 const m=db.prepare("SELECT * FROM missions WHERE id=?").get(req.params.id);
 if(!m)return res.status(404).json({error:"Misión no encontrada."});
 db.prepare("UPDATE missions SET active=? WHERE id=?").run(req.body.active?1:0,req.params.id);res.json({ok:true});
});
app.delete("/api/admin/missions/:id",isAdmin,(req,res)=>{db.prepare("DELETE FROM missions WHERE id=?").run(req.params.id);res.json({ok:true})});
app.get("/api/admin/stats",isAdmin,(req,res)=>res.json({
 files:db.prepare("SELECT COUNT(*) n FROM files").get().n,
 downloads:db.prepare("SELECT COALESCE(SUM(downloads),0) n FROM files").get().n,
 missions:db.prepare("SELECT COUNT(*) n FROM missions WHERE active=1").get().n
}));
app.use("/uploads",express.static(UPLOADS,{fallthrough:false}));
app.use((err,req,res,next)=>{console.error(err);res.status(400).json({error:err.message||"Solicitud no válida."})});
app.listen(PORT,()=>console.log(`FIERROMODS listo en puerto ${PORT}`));
