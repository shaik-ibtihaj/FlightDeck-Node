import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {randomUUID,timingSafeEqual} from 'node:crypto';
const env=process.env, host=env.HOST||'127.0.0.1', dir=env.DATA_DIR||'./data';
if(host!=='127.0.0.1' && !env.APP_PASSWORD)throw Error('Set APP_PASSWORD before network use');
mkdirSync(dir,{recursive:true});
const db=new DatabaseSync(dir+'/flight.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,kind TEXT,created INTEGER,body TEXT)');
const assets={html:'text/html',js:'text/javascript',css:'text/css',csv:'text/csv'};
const files=['index.html','sample.js','app.js','polish.css','sample.csv','template.csv'];
const valid=(x)=>Number.isInteger(x)&&x>=0&&x<4;
const question=q=>typeof q.text==='string'&&Array.isArray(q.opts)&&q.opts.length===4&&q.opts.every(v=>typeof v==='string')&&valid(q.key);
const check=x=>{if(!x)throw Error('Invalid record')};
const server=createServer(async(req,res)=>{
 const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Frame-Options','DENY');
 if(env.APP_PASSWORD){
  const expected=Buffer.from('Basic '+Buffer.from('student:'+env.APP_PASSWORD).toString('base64'));
  const got=Buffer.from(req.headers.authorization||'');
  if(got.length!==expected.length||!timingSafeEqual(got,expected)){
   res.setHeader('WWW-Authenticate','Basic realm="Flight Deck", charset="UTF-8"');return send(401,'Sign in');
  }
 }else if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||''))return send(403,'Local only');
 try{
  const path=req.url.split('?')[0], file=path==='/'?'index.html':path.slice(1);
  if(req.method==='GET'&&files.includes(file)){
   const content=readFileSync(new URL('./public/'+file,import.meta.url));
   res.writeHead(200,{'Content-Type':assets[file.split('.').pop()]+'; charset=utf-8'});return res.end(content);
  }
  if(req.method==='GET'&&path==='/api/list')return send(200,db.prepare(`SELECT id,kind,created,body->>'$.name' name,body->>'$.count' count,body->>'$.minutes' minutes,body->>'$.score' score,body->>'$.plus' plus,body->>'$.seconds' seconds FROM records ORDER BY rowid DESC`).all());
  if(req.method==='GET'&&path.startsWith('/api/item/')){
   const row=db.prepare('SELECT body FROM records WHERE id=?').get(path.slice(10));
   return row?send(200,JSON.parse(row.body)):send(404,'Missing');
  }
  if(req.method!=='POST'||!['/api/paper','/api/attempt'].includes(path))return send(404,'Missing');
  if(req.headers['content-type']!=='application/json'||req.headers['sec-fetch-site']==='cross-site')return send(403,'Denied');
  let raw='';req.setEncoding('utf8');
  for await(const chunk of req){raw+=chunk;if(raw.length>8000000)return send(413,'Too large')}
  const r=JSON.parse(raw),kind=path.slice(5);
  check(r.paperId==null||/^[a-f0-9-]{36}$/.test(r.paperId));
  check(typeof r.name==='string'&&Number.isInteger(r.count)&&r.count>0&&Number.isInteger(r.minutes)&&r.minutes>0&&r.minutes<=1440&&Number.isFinite(r.plus)&&r.plus>0&&Number.isFinite(r.minus)&&r.minus>=0);
  if(kind==='paper'){
   check(Array.isArray(r.bank)&&r.bank.length>=r.count&&r.bank.every(question));r.id=randomUUID();
  }else{
   check(typeof r.id==='string'&&/^[a-f0-9]{32}$/.test(r.id)&&Array.isArray(r.qs)&&r.qs.length===r.count&&Number.isInteger(r.seconds)&&r.seconds>=0);
   let points=0;
   for(const q of r.qs){
    check(question(q)&&(q.pick===null||valid(q.pick))&&Array.isArray(q.order)&&q.order.length===4&&q.order.every(valid)&&new Set(q.order).size===4);
    points+=q.pick===null?0:q.pick===q.key?r.plus:-r.minus;
   }
   r.score=+points.toFixed(2);
  }
  db.prepare('INSERT OR IGNORE INTO records VALUES(?,?,?,?)').run(r.id,kind,Date.now(),JSON.stringify(r));
  return send(200,{id:r.id});
 }catch(e){return send(e.message==='Invalid record'||e instanceof SyntaxError?400:500,'Could not save or read record')}
});
server.listen(Number(env.PORT||3000),host,()=>console.log('Flight Deck http://'+host+':'+server.address().port));
