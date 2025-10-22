import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pkg from 'whatsapp-web.js';
const { Client, LocalAuth } = pkg;
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT || 3000;
const BOT_NAME = process.env.BOT_NAME || 'PoQuickForms';

app.use(express.json());
app.use('/admin', express.static(path.join(__dirname,'public','admin')));
app.get('/admin*', (req,res)=> res.sendFile(path.join(__dirname,'public','admin','login.html')));
app.get('/health',(req,res)=>res.send('OK'));

const isRailway = !!process.env.RAILWAY;
const HEADLESS = (process.env.HEADLESS || (isRailway? 'true':'false')) === 'true';

const client = new Client({ authStrategy: new LocalAuth({ dataPath: path.join(__dirname,'session') }), puppeteer: { headless: HEADLESS, args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage'] } });
client.on('qr', qr=>{ console.log('QR saved to qr.txt'); try{ const qrcode = require('qrcode-terminal'); qrcode.generate(qr,{small:true}); }catch(e){} fs.writeFileSync(path.join(__dirname,'qr.txt'), qr); });
client.on('ready', ()=> console.log(`🤖 ${BOT_NAME} ready`));

app.listen(PORT, ()=> console.log(`🌐 Server running on port ${PORT}`));
client.initialize();
