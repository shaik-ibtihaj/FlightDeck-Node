import {validateMedia} from './media.js';
import {readFileSync} from 'node:fs';
import {createSupabase,fault,uuid} from './supabase.js';
import {validatePaper,validateQuestions} from '../public/core.js';

const publicPages=new Map([['/','index.html'],['/practice','practice.html'],['/privacy','privacy.html'],['/privacy/','privacy.html']]);
const assets=new Set([...publicPages.values(),'app.js','core.js','media-format.js','media-view.js','media.css','upload.js','upload-help.js','mixed-question-paper.zip','vendor/zip-native.js','vendor/zip-LICENSE.txt','site.css','privacy-theme.js','sample.js','sample.csv','template.csv','practice.js','practice-tools.js','polish.css','logo.svg','vendor/d3-path.min.js','vendor/d3-shape.min.js','vendor/d3-path-LICENSE.txt','vendor/d3-shape-LICENSE.txt']);
const types={zip:'application/zip',html:'text/html',js:'text/javascript',css:'text/css',csv:'text/csv',svg:'image/svg+xml',txt:'text/plain'};
export function createHandler(env=process.env,request=fetch){
 const cloud=createSupabase(env,request),limits=new Map();
 const rpc=(name,body,token)=>cloud.call('/rest/v1/rpc/'+name,{method:'POST',body,token});
 const read=(table,query,token)=>cloud.call('/rest/v1/'+table+'?'+query,{token});
 const id=value=>{if(!uuid(value))throw fault(400,'Invalid record identifier.');return value};
 async function body(req,max=1_100_000){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw fault(415,'Send JSON data.');
  let value=req.body;
  if(value===undefined){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>max)throw fault(413,'Upload too large.');chunks.push(chunk)}try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw fault(400,'Invalid JSON request.')}}
  else if(typeof value==='string'||Buffer.isBuffer(value)){try{value=JSON.parse(value.toString())}catch{throw fault(400,'Invalid JSON request.')}}
  if(!value||typeof value!=='object'||Array.isArray(value))throw fault(400,'Invalid request.');
  if(Buffer.byteLength(JSON.stringify(value))>max)throw fault(413,'Upload too large.');return value;
 }
 return async function handler(req,res){
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(req.method==='HEAD'?undefined:JSON.stringify(data))};
  res.setHeader('Cache-Control','no-store, max-age=0');res.setHeader('Vary','Cookie');
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(cloud.config.app.protocol==='https:')res.setHeader('Strict-Transport-Security','max-age=31536000');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; script-src-attr 'none'; style-src 'self'; img-src 'self' blob: https://*.googleusercontent.com; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try{
   const url=new URL(req.url,'http://local'),path=url.pathname;
   const file=publicPages.get(path)??path.slice(1);
   if(path==='/auth/callback'){
    try{cloud.origin(req);await cloud.callback(req,res,url);res.writeHead(303,{Location:'/'});return res.end()}
    catch{cloud.clear(res);res.writeHead(303,{Location:'/?auth_error=signin_failed'});return res.end()}
   }
   if(path==='/visual-reasoning.zip'&&['GET','HEAD'].includes(req.method)){
    res.writeHead(302,{Location:'/mixed-question-paper.zip'});return res.end();
   }
   if(['GET','HEAD'].includes(req.method)&&assets.has(file)){
    if(file==='practice.html')res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; script-src-attr 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    const content=readFileSync(new URL('../public/'+file,import.meta.url));
    res.writeHead(200,{'Content-Type':types[file.split('.').pop()]+(file.endsWith('.zip')?'':'; charset=utf-8')});return res.end(req.method==='HEAD'?undefined:content);
   }
   if(path==='/api/health'&&req.method==='GET')return send(200,{ok:true,configured:cloud.config.ready});
   if(!path.startsWith('/api/'))return send(404,{error:'Page not found.'});
   if(!['GET','POST','PATCH','DELETE'].includes(req.method))return send(405,{error:'Method not allowed.'});
   if(req.method!=='GET')cloud.sameOrigin(req);
   const ip=env.VERCEL?(req.headers['x-forwarded-for']||'').split(',')[0]:req.socket?.remoteAddress||'local';
   const bucket=Math.floor(Date.now()/60000),imageRequest=/^\/api\/media\/[a-f0-9]{64}$/.test(path),key=ip+(imageRequest?':media:':':')+bucket;
   if(limits.size>10000)for(const k of limits.keys())if(!k.endsWith(':'+bucket))limits.delete(k);
   const count=(limits.get(key)||0)+1;limits.set(key,count);
   if(count>(imageRequest?2400:360)){res.setHeader('Retry-After','60');throw fault(429,'Too many requests. Please wait a minute.')}
   if(path==='/api/auth/login'&&req.method==='POST')return send(200,await cloud.login(req,res));
   if(path==='/api/auth/logout'&&req.method==='POST'){await cloud.logout(req,res);return send(200,{ok:true})}
   if(path==='/api/session'&&req.method==='GET'){
    if(!cloud.config.ready)return send(200,{user:null,configured:false});
    try{const {user}=await cloud.authenticate(req,res);return send(200,{user:{id:user.id,email:user.email},configured:true})}catch(error){if(error.status===401)return send(200,{user:null,configured:true});throw error}
   }
   const {user,token}=await cloud.authenticate(req,res);
   if(imageRequest&&req.method==='GET'){
    const rows=await read('exam_media',`user_id=eq.${user.id}&hash=eq.${path.slice(11)}&select=mime,bytes&limit=1`,token);
    if(!rows.length)throw fault(404,'Diagram not found.');
    res.writeHead(200,{'Content-Type':rows[0].mime,'Content-Security-Policy':"default-src 'none'; sandbox"});
    return res.end(Buffer.from(rows[0].bytes.slice(2),'hex'));
   }
   if(path==='/api/profile'){
    if(req.method==='GET')return send(200,await rpc('fd_profile',{},token));
    if(req.method==='PATCH'){
     const data=await body(req),preferences=data.preferences||{};
     if(typeof data.full_name!=='string'||data.full_name.trim().length<1||data.full_name.length>180)throw fault(400,'Enter a name of 1–180 characters.');
     const prefs={theme:['light','dark'].includes(preferences.theme)?preferences.theme:'light',minutes:Math.max(1,Math.min(1440,Number(preferences.minutes)||36)),plus:Math.max(0.01,Math.min(10000,Number(preferences.plus)||3)),minus:Math.max(0,Math.min(10000,Number(preferences.minus)||0))};
     return send(200,await rpc('fd_update_profile',{p_name:data.full_name.trim(),p_preferences:prefs},token));
    }
   }
   const offset=Number(url.searchParams.get('offset')||0);
   if(!Number.isSafeInteger(offset)||offset<0||offset>10000000)throw fault(400,'Invalid page offset.');
   if(path==='/api/papers'&&req.method==='GET')return send(200,await read('question_papers',`user_id=eq.${user.id}&select=*&order=created_at.desc&limit=100&offset=${offset}`,token));
   if(path==='/api/papers'&&req.method==='POST'){
    const data=await body(req,4_200_000);
    if(Buffer.byteLength(JSON.stringify({...data,media:undefined}))>1_100_000)throw fault(413,'Paper exceeds 1 MB.');
    let paper;
    try{
     paper=validatePaper(data.paper);
     await validateMedia(data.media,paper.bank);
     if(data.media)paper.media=data.media;
    }catch(error){throw fault(400,error.message)}
    return send(200,await rpc('fd_save_paper',{p_id:id(data.id),p_payload:paper},token));
   }
   const paperMatch=path.match(/^\/api\/papers\/([^/]+)$/);
   if(paperMatch){
    const paperId=id(paperMatch[1]);
    if(req.method==='DELETE')return send(200,await rpc('fd_delete_paper',{p_id:paperId},token));
    if(req.method==='GET'){
     const rows=await read('question_papers',`id=eq.${paperId}&user_id=eq.${user.id}&select=*`,token);if(!rows.length)throw fault(404,'Paper not found.');
     const questions=await read('questions',`paper_id=eq.${paperId}&select=*&order=question_order.asc`,token);
     return send(200,{...rows[0],bank:questions.map(q=>({image:q.question_image||undefined,optionImages:q.option_images||undefined,text:q.question_text,opts:[q.option_a,q.option_b,q.option_c,q.option_d],key:q.correct_answer,explanation:q.explanation}))});
    }
   }
   if(path==='/api/attempts'&&req.method==='GET'){
    if(offset===0)await rpc('fd_settle',{},token);
    return send(200,await read('exam_attempts',`user_id=eq.${user.id}&select=id,paper_id,paper_title,subject,total_questions,attempted_questions,correct_answers,incorrect_answers,skipped_questions,total_score,maximum_score,accuracy,duration_seconds,started_at,submitted_at,expires_at,status,is_imported&order=started_at.desc&limit=100&offset=${offset}`,token));
   }
   if(path==='/api/attempts'&&req.method==='POST'){
    const data=await body(req);return send(200,{attempt:await rpc('fd_start_attempt',{p_id:id(data.id),p_paper_id:id(data.paper_id)},token),serverTime:Date.now()});
   }
   const attemptMatch=path.match(/^\/api\/attempts\/([^/]+)$/);
   if(attemptMatch){
    const attemptId=id(attemptMatch[1]);
    if(req.method==='DELETE')return send(200,await rpc('fd_delete_attempt',{p_id:attemptId},token));
    if(req.method==='GET'){
     const rows=await read('exam_attempts',`id=eq.${attemptId}&user_id=eq.${user.id}&select=*`,token);if(!rows.length)throw fault(404,'Attempt not found.');
     const attempt=rows[0];
     return send(200,{attempt:attempt.status==='in_progress'&&Date.parse(attempt.expires_at)<=Date.now()?await rpc('fd_progress',{p_id:attemptId,p_answers:attempt.draft_answers,p_revision:attempt.revision,p_position:attempt.position,p_submit:true},token):attempt,serverTime:Date.now()});
    }
    if(req.method==='PATCH'){
     const data=await body(req);
     if(!Array.isArray(data.answers)||data.answers.length>500||!Number.isSafeInteger(data.revision)||data.revision<0||!Number.isInteger(data.position)||data.position<0)throw fault(400,'Invalid examination progress.');
     for(const answer of data.answers)if(!answer||!(answer.pick===null||Number.isInteger(answer.pick)&&answer.pick>=0&&answer.pick<4)||typeof answer.flag!=='boolean'||!Number.isInteger(answer.seconds)||answer.seconds<0||answer.seconds>86400)throw fault(400,'Invalid examination answer.');
     return send(200,{attempt:await rpc('fd_progress',{p_id:attemptId,p_answers:data.answers,p_revision:data.revision,p_position:data.position,p_submit:data.submit===true},token),serverTime:Date.now()});
    }
   }
   if(path==='/api/import'&&req.method==='POST'){
    const data=await body(req,4_200_000),record=data.record;
    if(typeof data.source_key!=='string'||!/^[\w:-]{1,160}$/.test(data.source_key)||!record||!['paper','attempt'].includes(record.kind))throw fault(400,'Invalid browser record.');
    let validated;
    try{validated=validatePaper({...record,bank:record.kind==='paper'?record.bank:record.qs});if(record.kind==='attempt'){validateQuestions(record.qs);if(record.qs.length!==record.count)throw Error('Invalid question count.');validated.qs=record.qs.map((q,i)=>{if(!(q.pick===null||Number.isInteger(q.pick)&&q.pick>=0&&q.pick<4)||!Array.isArray(q.order)||q.order.length!==4||new Set(q.order).size!==4||q.order.some(x=>!Number.isInteger(x)||x<0||x>3))throw Error('Invalid legacy answer order.');return {...validated.bank[i],pick:q.pick,flag:!!q.flag,order:q.order}});validated.seconds=Math.max(0,Math.min(record.minutes*60,Number(record.seconds)||0));validated.created=Number(record.created)||Date.now()}}
    catch(error){throw fault(400,error.message)}
    try{await validateMedia(record.media,validated.bank);if(record.media)validated.media=record.media}catch(error){throw fault(400,error.message)}
    return send(200,await rpc('fd_import',{p_source_key:data.source_key,p_kind:record.kind,p_payload:validated},token));
   }
   if(path==='/api/export'&&req.method==='GET'){
    // Assemble exports in the browser so large histories do not exceed a Vercel response.
    const sizes={exam_media:1,profiles:1,question_papers:100,questions:50,exam_attempts:2,attempt_answers:100},table=url.searchParams.get('table');
    if(!Object.hasOwn(sizes,table))throw fault(400,'Choose a supported export table.');
    const limit=sizes[table],rows=await read(table,`select=*&order=id.asc&limit=${limit}&offset=${offset}`,token);
    return send(200,{table,rows,nextOffset:rows.length===limit?offset+rows.length:null});
   }
   if(path==='/api/account/data'&&req.method==='DELETE'){
    const data=await body(req);if(data.confirm!=='DELETE MY DATA')throw fault(400,'Type DELETE MY DATA to confirm.');
    await rpc('fd_delete_data',{},token);await cloud.logout(req,res);return send(200,{ok:true});
   }
   return send(404,{error:'Endpoint not found.'});
  }catch(error){
   if(error.status===429)res.setHeader('Retry-After','60');
   if(error.message==='Four distinct nonempty options are required.')return send(503,{error:'This database still uses the text-only question validator. Ask your administrator to apply the visual-question migrations (003 and 004), then try saving again.'});
   return send(error.status||500,{error:error.status?error.message:'Something went wrong. Please retry.'});
  }
 };
}
