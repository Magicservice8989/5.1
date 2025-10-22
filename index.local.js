import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import qrcode from 'qrcode-terminal';
import pkg from 'whatsapp-web.js';
const { Client, LocalAuth, MessageMedia } = pkg;
import express from 'express';
import multer from 'multer';
import bodyParser from 'body-parser';
import chokidar from 'chokidar';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT || 3000;
const BOT_NAME = process.env.BOT_NAME || 'PoQuickForms';
const ADMIN_ID = (process.env.ADMIN_ID || '8460165085').trim();
const ADMIN_WHATSAPP = (process.env.ADMIN_WHATSAPP || '918460165085').trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Sushil8090@';
const BROADCAST_DELAY = parseInt(process.env.BROADCAST_DELAY_MS || '2000',10);

app.use(bodyParser.json());
app.use(express.static(path.join(__dirname,'public')));

const RULES_FILE = path.join(__dirname,'rules.json');
const USERS_FILE = path.join(__dirname,'data','users.json');
const OTPS_FILE = path.join(__dirname,'data','otps.json');
const FEEDBACK_FILE = path.join(__dirname,'data','feedback.json');
const LOG_FILE = path.join(__dirname,'logs','logs.txt');
const CONFIG_FILE = path.join(__dirname,'data','config.json');
const FORMS_DIR = path.join(__dirname,'forms');

function writeLog(line){ try{ if(!fs.existsSync(path.dirname(LOG_FILE))) fs.mkdirSync(path.dirname(LOG_FILE),{recursive:true}); const logLine = `[${new Date().toISOString()}] ${line}\n`; fs.appendFileSync(LOG_FILE, logLine); }catch(e){ console.error('writeLog',e); } }
function readJson(p){ try{ return JSON.parse(fs.readFileSync(p,'utf8')||'{}'); }catch(e){ return {}; } }
function writeJson(p,o){ fs.writeFileSync(p, JSON.stringify(o,null,2)); }

if(!fs.existsSync(FORMS_DIR)) fs.mkdirSync(FORMS_DIR,{recursive:true});
if(!fs.existsSync(path.join(__dirname,'logs'))) fs.mkdirSync(path.join(__dirname,'logs'),{recursive:true});
if(!fs.existsSync(path.join(__dirname,'data'))) fs.mkdirSync(path.join(__dirname,'data'),{recursive:true});

let formsCache = {};
function rebuildFormsCache(){ const result={}; function traverse(dir){ const entries = fs.readdirSync(dir,{withFileTypes:true}); for(const e of entries){ const full=path.join(dir,e.name); if(e.isDirectory()){ traverse(full); } else if(e.isFile()){ const ext=path.extname(e.name).toLowerCase(); if(['.pdf','.jpg','.jpeg','.png','.doc','.docx'].includes(ext)){ const cat = path.basename(path.dirname(full)) || 'root'; const key = cat.trim().toLowerCase(); if(!result[key]) result[key]={name:cat,files:[]}; const rel=path.relative(FORMS_DIR, full); result[key].files.push({name:e.name,relPath:rel}); } } } } if(fs.existsSync(FORMS_DIR)) traverse(FORMS_DIR); formsCache=result; writeLog('Forms cache rebuilt: '+Object.keys(formsCache).length); return result; }
rebuildFormsCache();
try{ chokidar.watch(FORMS_DIR,{ignoreInitial:true,depth:10}).on('all',(ev,p)=>{ rebuildFormsCache(); writeLog('Forms changed: '+ev+' '+p); }); }catch(e){ console.warn('watch failed',e); }

let rules = [];
function loadRules(){ try{ rules = JSON.parse(fs.readFileSync(RULES_FILE,'utf8')).keywords || []; writeLog('Rules loaded: '+rules.length); }catch(e){ rules = []; } }
loadRules(); fs.watch(RULES_FILE, ()=>{ loadRules(); });

// Admin endpoints
app.get('/admin', (req,res)=>{ res.sendFile(path.join(__dirname,'public','admin','login.html')); });
app.get('/admin/dashboard.html', (req,res)=>{ res.sendFile(path.join(__dirname,'public','admin','dashboard.html')); });

app.post('/api/admin/login',(req,res)=>{ const { id, password } = req.body; if(String(id)===String(ADMIN_ID) && password===ADMIN_PASSWORD){ const otps = readJson(OTPS_FILE); const otp = Math.floor(100000+Math.random()*900000).toString(); otps[ADMIN_ID]=otp; writeJson(OTPS_FILE,otps); (async ()=>{ try{ if(client && client.info && client.info.wid){ await client.sendMessage(ADMIN_WHATSAPP+'@c.us', `Your admin OTP: ${otp}`); writeLog('OTP sent'); } }catch(e){ writeLog('OTP send failed:'+String(e)); } })(); return res.json({ ok:true }); } return res.status(401).json({ ok:false }); });

app.post('/api/admin/request-otp',(req,res)=>{ const otps=readJson(OTPS_FILE); const otp=Math.floor(100000+Math.random()*900000).toString(); otps[ADMIN_ID]=otp; writeJson(OTPS_FILE,otps); (async ()=>{ try{ if(client && client.info && client.info.wid){ await client.sendMessage(ADMIN_WHATSAPP+'@c.us', `Your admin OTP: ${otp}`); writeLog('OTP sent'); } }catch(e){ writeLog('OTP send failed:'+String(e)); } })(); return res.json({ ok:true }); });

app.post('/api/admin/verify-otp',(req,res)=>{ const { otp } = req.body; const otps = readJson(OTPS_FILE); if(otps[ADMIN_ID] && String(otps[ADMIN_ID])===String(otp)){ delete otps[ADMIN_ID]; writeJson(OTPS_FILE,otps); writeLog('Admin OTP verified'); return res.json({ ok:true }); } return res.status(401).json({ ok:false }); });

app.get('/api/forms',(req,res)=>{ rebuildFormsCache(); const out=Object.keys(formsCache).map(k=>({ key:k, name:formsCache[k].name, files:formsCache[k].files })); res.json({ categories: out }); });

const upload = multer({ dest: path.join(__dirname,'tmp_uploads') });
app.post('/api/forms/upload', upload.single('formFile'), (req,res)=>{ try{ const cat=(req.body.category||'uncategorized').trim(); const catDir=path.join(FORMS_DIR,cat); if(!fs.existsSync(catDir)) fs.mkdirSync(catDir,{recursive:true}); const final=path.join(catDir, req.file.originalname); fs.renameSync(req.file.path, final); rebuildFormsCache(); return res.json({ ok:true }); }catch(e){ return res.status(500).json({ ok:false, error:String(e) }); } });

app.get('/api/logs',(req,res)=>{ try{ if(!fs.existsSync(LOG_FILE)) return res.send('No logs yet'); return res.type('text/plain').send(fs.readFileSync(LOG_FILE,'utf8')); }catch(e){ return res.send('No logs'); } });

app.post('/api/rules',(req,res)=>{ try{ writeJson(RULES_FILE, req.body); loadRules(); return res.json({ ok:true }); }catch(e){ return res.status(500).json({ ok:false }); } });

app.post('/api/broadcast', async (req,res)=>{ try{ const { message } = req.body; const users = Object.values(readJson(USERS_FILE) || {}); for(const u of users){ try{ await client.sendMessage(u.jid, message); writeLog('Broadcast sent to '+u.jid); }catch(e){ writeLog('Broadcast error to '+u.jid+': '+String(e)); } await new Promise(r=>setTimeout(r, BROADCAST_DELAY)); } return res.json({ ok:true, sent: users.length }); }catch(e){ return res.status(500).json({ ok:false, error:String(e) }); } });

app.post('/api/server/set',(req,res)=>{ try{ const { status } = req.body; writeJson(CONFIG_FILE, { server_status: status }); process.env.SERVER_STATUS = status; writeLog('Server status set to '+status); return res.json({ status }); }catch(e){ return res.status(500).json({ error:String(e) }); } });

app.post('/api/server/restart',(req,res)=>{ try{ fs.writeFileSync(path.join(__dirname,'restart.flag'), new Date().toISOString()); writeLog('Restart flag written'); return res.json({ msg:'Restart flag written' }); }catch(e){ return res.status(500).json({ ok:false }); } });

app.get('/api/status',(req,res)=>{ const cfg = readJson(CONFIG_FILE); const users = Object.keys(readJson(USERS_FILE) || {}).length; return res.json({ server: cfg.server_status || process.env.SERVER_STATUS || 'running', users, uptime: process.uptime() }); });
app.get('/api/feedback',(req,res)=>{ return res.json(readJson(FEEDBACK_FILE) || []); });

app.listen(PORT, ()=>{ console.log('Server on port', PORT); writeLog('Server started on port '+PORT); });

const client = new Client({
authStrategy: new LocalAuth(),
puppeteer: {
headless: true, // ✅ no browser window
args: [
'--no-sandbox',
'--disable-setuid-sandbox',
'--disable-dev-shm-usage',
'--disable-accelerated-2d-canvas',
'--no-first-run',
'--no-zygote',
'--single-process',
'--disable-gpu'
]
}
});

client.on('qr', qr => {
  console.clear();
  console.log('\n📱 Scan this QR Code With your Whatsapp to link your device :\n');
  qrcode.generate(qr, { small: true }); // Show QR in Powershell
});

client.on('ready', ()=>{ console.log('WhatsApp client ready'); writeLog('WhatsApp client ready'); });

function registerUser(jid,name){ try{ const users = readJson(USERS_FILE); const key = jid.replace(/\D/g,''); if(!users[key]) users[key] = { jid, name, first_seen: new Date().toISOString(), last_active: new Date().toISOString(), count:1 }; else { users[key].last_active = new Date().toISOString(); users[key].count += 1; if(name) users[key].name = name; } writeJson(USERS_FILE, users); }catch(e){ console.error('registerUser',e); } }

const userSessions = {};
client.on('message', async msg => {
  try{
    const raw = msg.body || '';
    const text = raw.trim();
    const lower = text.toLowerCase();
    const from = msg.from;
    const first = msg._data?.notifyName || msg._data?.formattedName || 'there';

    registerUser(from, first);
    writeLog('Msg from '+from+': '+raw);

    const ADMIN = ADMIN_WHATSAPP.replace(/\D/g,'');
    if(from.includes(ADMIN)){
      if(lower==='/status'){ const st = readJson(CONFIG_FILE).server_status || 'running'; await msg.reply('Server: '+st); return; }
      if(lower==='/on'){ writeJson(CONFIG_FILE,{server_status:'running'}); process.env.SERVER_STATUS='running'; await msg.reply('Server set to running'); writeLog('Admin set server on'); return; }
      if(lower==='/off'){ writeJson(CONFIG_FILE,{server_status:'maintenance'}); process.env.SERVER_STATUS='maintenance'; await msg.reply('Server set to maintenance'); writeLog('Admin set server off'); return; }
      if(lower==='/restart'){ fs.writeFileSync(path.join(__dirname,'restart.flag'), new Date().toISOString()); await msg.reply('Restart flag written'); writeLog('Admin requested restart'); return; }
      if(lower.startsWith('/broadcast ')){ const payload = raw.slice('/broadcast '.length); const users = Object.values(readJson(USERS_FILE) || {}); for(const u of users){ try{ await client.sendMessage(u.jid, payload); }catch(e){} await new Promise(r=>setTimeout(r,BROADCAST_DELAY)); } await msg.reply('Broadcast complete'); writeLog('Admin broadcast via whatsapp'); return; }
    }

    if((readJson(CONFIG_FILE).server_status || process.env.SERVER_STATUS || 'running') !== 'running'){
      await msg.reply('⚠️ Server under maintenance. Please try later.');
      return;
    }

    if(['hi','hello'].includes(lower)) { await msg.reply('👋 Hi '+first+'! Welcome to PoQuickForms. Type menu to see options.'); return; }
    if(lower === 'menu'){ await msg.reply("📋 Main Menu:\n1️⃣ Send PO Form\n2️⃣ Add Your Message\n3️⃣ Contact Support\n(Type the option number)"); userSessions[from]={awaitingMenu:true}; return; }

    if(userSessions[from]?.awaitingMenu){ userSessions[from].awaitingMenu=false; if(text==='1' || lower==='1'){ const keys = Object.keys(formsCache); if(keys.length===0){ await msg.reply('⚠️ No forms available'); } else { const list = keys.map((k,i)=>`${i+1}. ${formsCache[k].name}`).join('\n'); await msg.reply('📂 Available Categories:\n'+list+'\n\nReply with category number or name'); userSessions[from]={awaitingCategory:true}; } return; } if(text==='2' || lower==='2'){ await msg.reply('💬 Please type your message now:'); userSessions[from]={awaitingMessage:true}; return; } if(text==='3' || lower==='3'){ await msg.reply('☎ Contact Support:\nMobile: 7878258989'); return; } await msg.reply('❌ Invalid option'); return; }

    if(userSessions[from]?.awaitingCategory){ const input = msg.body.trim(); const keys = Object.keys(formsCache); let chosenKey = null; if(/^[0-9]+$/.test(input)){ const idx = parseInt(input,10)-1; if(idx>=0 && idx<keys.length) chosenKey = keys[idx]; } if(!chosenKey){ const li = input.toLowerCase(); for(const k of keys){ if(k===li || formsCache[k].name.toLowerCase()===li || formsCache[k].name.toLowerCase().includes(li)){ chosenKey=k; break; } } } if(!chosenKey){ await msg.reply('❌ Category not found. Type category number or name exactly as shown.'); return; } const files = formsCache[chosenKey].files; if(!files || files.length===0){ await msg.reply('⚠️ No forms in this category'); return; } const list = files.map((f,i)=>`${i+1}. ${f.name}`).join('\n'); await msg.reply(`📄 Forms in ${formsCache[chosenKey].name}:\n${list}\n\nType file number or exact filename to receive it.`); userSessions[from]={awaitingForm:true,cat:chosenKey}; return; }

    if(userSessions[from]?.awaitingForm){ const input = msg.body.trim(); const catKey = userSessions[from].cat; const files = (formsCache[catKey] && formsCache[catKey].files) || []; let chosenFile = null; if(/^[0-9]+$/.test(input)){ const idx = parseInt(input,10)-1; if(idx>=0 && idx<files.length) chosenFile = files[idx]; } if(!chosenFile){ const exact = files.find(f=>f.name===input); if(exact) chosenFile=exact; else chosenFile = files.find(f=>f.name.toLowerCase()===input.toLowerCase()); } if(!chosenFile){ await msg.reply('❌ Form not found. Type the file number or exact file name.'); return; } const fullPath = path.join(FORMS_DIR, chosenFile.relPath); if(!fs.existsSync(fullPath)){ await msg.reply('❌ File missing on server.'); writeLog('Missing file '+fullPath); return; } try{ const media = MessageMedia.fromFilePath(fullPath); await client.sendMessage(from, media, { caption: `📄 Here's your form: ${chosenFile.name}` }); writeLog('Sent '+chosenFile.name+' to '+from); // ask feedback
      await client.sendMessage(from, '✅ Your form was sent. Was this helpful? Reply Yes or No.'); userSessions[from]={awaitingFeedbackFor: chosenFile.name}; }catch(e){ await msg.reply('❌ Error sending file.'); writeLog('Error sending '+chosenFile.name+': '+String(e)); } delete userSessions[from].awaitingForm; return; }

    if(userSessions[from]?.awaitingMessage){ await msg.reply('✅ Thanks! I received your message. I will get back to you soon.'); delete userSessions[from].awaitingMessage; writeLog('User message stored: '+msg.body); return; }

    if(userSessions[from]?.awaitingFeedbackFor){ const resp = msg.body.trim().toLowerCase(); if(resp==='yes' || resp==='y' || resp==='👍'){ const fb = readJson(FEEDBACK_FILE); fb.push({ time:new Date().toISOString(), user: from, file: userSessions[from].awaitingFeedbackFor, feedback: 'yes' }); writeJson(FEEDBACK_FILE, fb); await msg.reply('Thanks for the feedback!'); } else { const fb = readJson(FEEDBACK_FILE); fb.push({ time:new Date().toISOString(), user: from, file: userSessions[from].awaitingFeedbackFor, feedback: 'no' }); writeJson(FEEDBACK_FILE, fb); await msg.reply('Thanks for letting us know. We will improve.'); } delete userSessions[from].awaitingFeedbackFor; return; }

    for(const r of rules){ if(!r.enabled) continue; if(r.matchType==='includes' && lower.includes(r.keyword.toLowerCase())){ await msg.reply(r.reply.replace('<BOT_NAME>', BOT_NAME)); return; } if(r.matchType==='exact' && lower===r.keyword.toLowerCase()){ await msg.reply(r.reply.replace('<BOT_NAME>', BOT_NAME)); return; } }

    await msg.reply('🤖 Thanks! I received your message. If urgent, include "urgent" in the text.');
  }catch(e){ console.error('msg handler error', e); writeLog('msg handler error '+String(e)); }
});
client.initialize();
