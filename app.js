<<<<<<< HEAD
import {createHandler} from './lib/handler.js';
export default createHandler();
=======
import {readFileSync} from 'node:fs';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {createStore} from './storage.js';
const env=process.env;
let store;
const database=()=>store??=(createStore(env).catch(error=>{store=undefined;throw error}));
const assets={html:'text/html',js:'text/javascript',css:'text/css',csv:'text/csv'};
const files=['index.html','sample.js','app.js','polish.css','sample.csv','template.csv'];
const valid=(x)=>Number.isInteger(x)&&x>=0&&x<4;
const question=q=>typeof q.text==='string'&&Array.isArray(q.opts)&&q.opts.length===4&&q.opts.every(v=>typeof v==='string')&&valid(q.key);
const check=x=>{if(!x)throw Error('Invalid record')};
export default async function handler(req,res){
 const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Frame-Options','DENY');
 try{
  const path=req.url.split('?')[0], file=path==='/'?'index.html':path.slice(1);
  if(['GET','HEAD'].includes(req.method)&&files.includes(file)){
   const content=readFileSync(new URL('./public/'+file,import.meta.url));
   res.writeHead(200,{'Content-Type':assets[file.split('.').pop()]+'; charset=utf-8'});return res.end(content);
  }
  // Only the allowlisted frontend files above are public. Protect all stored records.
  if(env.VERCEL&&!env.APP_PASSWORD)return send(503,'Set APP_PASSWORD in Vercel environment variables, then redeploy.');
  if(env.APP_PASSWORD){
   const expected=Buffer.from('Basic '+Buffer.from('student:'+env.APP_PASSWORD).toString('base64'));
   const got=Buffer.from(req.headers.authorization||'');
   if(got.length!==expected.length||!timingSafeEqual(got,expected)){
    res.setHeader('WWW-Authenticate','Basic realm="Flight Deck", charset="UTF-8"');return send(401,'Sign in');
   }
  }else if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||''))return send(403,'Local only');
  if(req.method==='GET'&&path==='/api/list')return send(200,await (await database()).list());
  if(req.method==='GET'&&path.startsWith('/api/item/')){
   const record=await (await database()).get(path.slice(10));
   return record?send(200,record):send(404,'Missing');
  }
  if(req.method!=='POST'||!['/api/paper','/api/attempt'].includes(path))return send(404,'Missing');
  if(req.headers['content-type']!=='application/json'||req.headers['sec-fetch-site']==='cross-site')return send(403,'Denied');
  let r=req.body;
  if(r===undefined){
   let raw='';req.setEncoding('utf8');
   for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>4000000)return send(413,'Too large')}
   r=JSON.parse(raw);
  }else if(typeof r==='string'||Buffer.isBuffer(r))r=JSON.parse(r.toString());
  const kind=path.slice(5);check(r&&typeof r==='object');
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
  await (await database()).save(kind,r);
  return send(200,{id:r.id});
 }catch(e){return send(e.statusCode||(e.message==='Invalid record'||e instanceof SyntaxError?400:500),e.statusCode===503?e.message:'Could not save or read record')}
}
>>>>>>> 7b56808450f07fc9529cb9e07ecfb19c95d9e7c1
