require("dotenv").config();
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");
const OpenAI = require("openai");
const path = require("path");

const app = express();
const db = new Database("sttoai.db");
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
 password_hash TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free',
 generations INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS generations(
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, tool TEXT NOT NULL,
 prompt TEXT NOT NULL, result TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS payments(
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, provider_id TEXT UNIQUE,
 status TEXT NOT NULL DEFAULT 'pending', plan TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);
app.use(express.json({limit:"1mb"}));
app.use(express.static(path.join(__dirname,"public")));

const JWT_SECRET = process.env.JWT_SECRET || "dev-only-change-me";
const plans = {
 free: {name:"Grátis", price:0, limit:5},
 pro: {name:"Pro", price:19.90, limit:200},
 premium: {name:"Premium", price:29.90, limit:1000}
};
function auth(req,res,next){
 const token=(req.headers.authorization||"").replace(/^Bearer /,"");
 try { req.user=jwt.verify(token,JWT_SECRET); next(); }
 catch { res.status(401).json({error:"Faça login para continuar."}); }
}
function safeUser(u){return {id:u.id,name:u.name,email:u.email,plan:u.plan,generations:u.generations};}

app.get("/api/health",(req,res)=>res.json({ok:true,app:"STTOAI"}));
app.get("/api/plans",(req,res)=>res.json(plans));

app.post("/api/register",async(req,res)=>{
 const {name,email,password}=req.body||{};
 if(!name||!email||!password||password.length<8) return res.status(400).json({error:"Informe nome, e-mail e senha com pelo menos 8 caracteres."});
 try{
  const hash=await bcrypt.hash(password,12);
  const info=db.prepare("INSERT INTO users(name,email,password_hash) VALUES(?,?,?)").run(name.trim(),email.toLowerCase().trim(),hash);
  const user=db.prepare("SELECT * FROM users WHERE id=?").get(info.lastInsertRowid);
  res.json({token:jwt.sign({id:user.id,email:user.email},JWT_SECRET,{expiresIn:"7d"}),user:safeUser(user)});
 }catch(e){res.status(409).json({error:"Este e-mail já está cadastrado."});}
});
app.post("/api/login",async(req,res)=>{
 const {email,password}=req.body||{};
 const user=db.prepare("SELECT * FROM users WHERE email=?").get((email||"").toLowerCase().trim());
 if(!user||!await bcrypt.compare(password||"",user.password_hash)) return res.status(401).json({error:"E-mail ou senha inválidos."});
 res.json({token:jwt.sign({id:user.id,email:user.email},JWT_SECRET,{expiresIn:"7d"}),user:safeUser(user)});
});
app.get("/api/me",auth,(req,res)=>{
 const user=db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
 if(!user)return res.status(404).json({error:"Usuário não encontrado."});
 res.json(safeUser(user));
});
app.get("/api/history",auth,(req,res)=>{
 res.json(db.prepare("SELECT id,tool,prompt,result,created_at FROM generations WHERE user_id=? ORDER BY id DESC LIMIT 30").all(req.user.id));
});

app.post("/api/generate",auth,async(req,res)=>{
 const {tool,prompt}=req.body||{};
 if(!tool||!prompt||prompt.length>5000)return res.status(400).json({error:"Informe ferramenta e texto (até 5.000 caracteres)."});
 const user=db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
 const plan=plans[user.plan]||plans.free;
 if(user.generations>=plan.limit)return res.status(402).json({error:"Você atingiu o limite do plano. Faça upgrade para continuar."});
 if(!process.env.OPENAI_API_KEY)return res.status(503).json({error:"IA ainda não conectada. Configure OPENAI_API_KEY no servidor."});
 try{
  const client=new OpenAI({apiKey:process.env.OPENAI_API_KEY});
  const completion=await client.chat.completions.create({
   model:process.env.OPENAI_MODEL||"gpt-4.1-mini",
   messages:[
    {role:"system",content:"Você é a assistente criativa da STTOAI. Responda em português brasileiro, com clareza e conteúdo útil. Não invente fatos; peça contexto quando necessário."},
    {role:"user",content:`Ferramenta: ${tool}\nPedido: ${prompt}`}
   ],
   max_tokens:900
  });
  const result=completion.choices[0]?.message?.content||"Não foi possível gerar uma resposta.";
  db.prepare("INSERT INTO generations(user_id,tool,prompt,result) VALUES(?,?,?,?)").run(user.id,tool,prompt,result);
  db.prepare("UPDATE users SET generations=generations+1 WHERE id=?").run(user.id);
  res.json({result,used:user.generations+1,limit:plan.limit});
 }catch(e){res.status(502).json({error:"Falha ao gerar conteúdo. Verifique a configuração da IA e tente novamente."});}
});

// Cria checkout no Mercado Pago. Requer credenciais privadas apenas no servidor.
app.post("/api/checkout",auth,async(req,res)=>{
 const plan=req.body?.plan;
 if(!["pro","premium"].includes(plan))return res.status(400).json({error:"Plano inválido."});
 if(!process.env.MERCADOPAGO_ACCESS_TOKEN)return res.status(503).json({error:"Pagamento ainda não configurado. Adicione o token do Mercado Pago no servidor."});
 try{
  const response=await fetch("https://api.mercadopago.com/checkout/preferences",{
   method:"POST",headers:{"Authorization":`Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,"Content-Type":"application/json"},
   body:JSON.stringify({
    items:[{title:`STTOAI ${plans[plan].name}`,quantity:1,currency_id:"BRL",unit_price:plans[plan].price}],
    external_reference:String(req.user.id),notification_url:`${process.env.APP_URL}/api/payment-webhook`,
    back_urls:{success:`${process.env.APP_URL}/?payment=success`,failure:`${process.env.APP_URL}/?payment=failure`,pending:`${process.env.APP_URL}/?payment=pending`},
    auto_return:"approved"
   })
  });
  const data=await response.json();
  if(!response.ok)return res.status(502).json({error:"Não foi possível criar o checkout."});
  db.prepare("INSERT OR IGNORE INTO payments(user_id,provider_id,status,plan) VALUES(?,?,?,?)").run(req.user.id,String(data.id),"pending",plan);
  res.json({checkout_url:data.init_point});
 }catch(e){res.status(502).json({error:"Erro ao iniciar pagamento."});}
});

// Webhook básico: confirme o pagamento consultando a API do provedor antes de liberar plano.
// A validação completa de assinatura/identidade do webhook deve ser adicionada antes de produção.
app.post("/api/payment-webhook",async(req,res)=>{
 res.sendStatus(200);
 // TODO produção: validar assinatura, consultar payment ID no Mercado Pago,
 // conferir status=approved e external_reference; então atualizar users.plan.
});

app.post("/api/admin/upgrade",auth,(req,res)=>{
 if(req.user.email!==(process.env.ADMIN_EMAIL||"admin@sttoai.com"))return res.status(403).json({error:"Acesso negado."});
 const {userId,plan}=req.body||{};
 if(!plans[plan]||plan==="free")return res.status(400).json({error:"Plano inválido."});
 db.prepare("UPDATE users SET plan=? WHERE id=?").run(plan,userId);
 res.json({ok:true});
});

app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
const port=process.env.PORT||3000;
app.listen(port,()=>console.log(`STTOAI rodando na porta ${port}`));
