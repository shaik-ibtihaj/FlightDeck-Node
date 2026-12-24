// Supabase HTTP test double. Used only by tests; production always calls Supabase.
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHandler} from '../lib/handler.js';
export const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
export function fixture(){
 const f={now:Date.now(),papers:new Map(),attempts:new Map(),questions:new Map(),media:new Map(),imports:new Map(),calls:[],profiles:new Map()};
 for(const [id,name] of [[A,'Alice Student'],[B,'Bob Student']])f.profiles.set(id,{id,full_name:name,email:id===A?'alice@example.test':'bob@example.test',avatar_url:'',preferences:{theme:'light',minutes:30,plus:3,minus:1},created_at:new Date(f.now).toISOString()});
 const reply=(data,status=200)=>Response.json(data,{status});
 const userFor=token=>token==='access-a'?A:token==='access-b'?B:null;
 const session=id=>({access_token:id===A?'access-a':'access-b',refresh_token:id===A?'refresh-a':'refresh-b',expires_in:3600});
 const owned=(map,id,user)=>{const row=map.get(id);if(!row||row.user_id!==user)throw Error('Record not found.');return row};
 const finish=a=>{
  a.correct_answers=a.snapshot.filter((q,i)=>a.draft_answers[i].pick===q.key).length;
  a.incorrect_answers=a.snapshot.filter((q,i)=>a.draft_answers[i].pick!==null&&a.draft_answers[i].pick!==q.key).length;
  a.attempted_questions=a.correct_answers+a.incorrect_answers;a.skipped_questions=a.total_questions-a.attempted_questions;
  a.total_score=a.correct_answers*a.positive_marks-a.incorrect_answers*a.negative_marks;a.accuracy=a.attempted_questions?a.correct_answers/a.attempted_questions*100:0;
  a.status='completed';a.submitted_at=new Date(Math.min(f.now,Date.parse(a.expires_at))).toISOString();a.duration_seconds=Math.max(0,Math.floor((Date.parse(a.submitted_at)-Date.parse(a.started_at))/1000));return a;
 };
 f.fetch=async(input,options={})=>{
  const url=new URL(input),payload=options.body?JSON.parse(options.body):{},token=options.headers?.Authorization?.replace('Bearer ',''),user=userFor(token);f.calls.push({path:url.pathname,token,payload});
  if(url.pathname==='/auth/v1/token'){
   if(url.searchParams.get('grant_type')==='pkce')return /^[\w-]{64}$/.test(payload.code_verifier)&&payload.auth_code==='test-code'?reply(session(A)):reply({},401);
   if(payload.refresh_token==='refresh-a')return reply(session(A));if(payload.refresh_token==='refresh-b')return reply(session(B));return reply({},401);
  }
  if(url.pathname==='/auth/v1/logout')return new Response(null,{status:204});
  if(!user)return reply({},401);
  if(url.pathname==='/auth/v1/user')return reply({id:user,email:f.profiles.get(user)?.email,user_metadata:{full_name:f.profiles.get(user)?.full_name}});
  const name=url.pathname.split('/').pop();
  if(url.pathname.includes('/rpc/')){
   try{
    if(name==='fd_profile')return reply(f.profiles.get(user));
    if(name==='fd_settle'){let count=0;for(const a of f.attempts.values())if(a.user_id===user&&a.status==='in_progress'&&Date.parse(a.expires_at)<=f.now){finish(a);count++}return reply(count)}
    if(name==='fd_update_profile'){Object.assign(f.profiles.get(user),{full_name:payload.p_name,preferences:payload.p_preferences});return reply(f.profiles.get(user))}
    if(name==='fd_save_paper'){
     if(f.papers.has(payload.p_id))owned(f.papers,payload.p_id,user);
     const p=payload.p_payload;
     for(const [hash,asset] of Object.entries(p.media||{}))f.media.set(user+hash,{user_id:user,hash,mime:asset.type,bytes:'\\x'+Buffer.from(asset.data,'base64').toString('hex')});
     const row={id:payload.p_id,user_id:user,title:p.name,subject:p.subject||'',description:p.description||'',total_questions:p.count,duration_minutes:p.minutes,positive_marks:p.plus,negative_marks:p.minus,created_at:new Date(f.now).toISOString(),updated_at:new Date(f.now).toISOString()};f.papers.set(row.id,row);
     f.questions.set(row.id,p.bank.map((q,i)=>({id:randomUUID(),paper_id:row.id,question_text:q.text,option_a:q.opts[0],option_b:q.opts[1],option_c:q.opts[2],option_d:q.opts[3],correct_answer:q.key,explanation:q.explanation||'',question_order:i,question_image:q.image,option_images:q.optionImages})));return reply(row);
    }
    if(name==='fd_start_attempt'){
     if(f.attempts.has(payload.p_id)){const a=owned(f.attempts,payload.p_id,user);if(a.paper_id!==payload.p_paper_id)throw Error('Record not found.');return reply(a)}
     const p=owned(f.papers,payload.p_paper_id,user),snapshot=f.questions.get(p.id).slice(0,p.total_questions).map(q=>({id:q.id,text:q.question_text,opts:[q.option_a,q.option_b,q.option_c,q.option_d],key:q.correct_answer,explanation:q.explanation,image:q.question_image,optionImages:q.option_images,order:[2,0,3,1]}));
     const a={id:payload.p_id,user_id:user,paper_id:p.id,paper_title:p.title,subject:p.subject,total_questions:p.total_questions,positive_marks:p.positive_marks,negative_marks:p.negative_marks,maximum_score:p.total_questions*p.positive_marks,total_score:0,accuracy:0,correct_answers:0,incorrect_answers:0,attempted_questions:0,skipped_questions:p.total_questions,duration_seconds:0,started_at:new Date(f.now).toISOString(),expires_at:new Date(f.now+p.duration_minutes*60000).toISOString(),snapshot,draft_answers:snapshot.map(()=>({pick:null,flag:false,seconds:0})),revision:0,position:0,status:'in_progress',is_imported:false};f.attempts.set(a.id,a);return reply(a);
    }
    if(name==='fd_progress'){
     const a=owned(f.attempts,payload.p_id,user);if(a.status==='completed')return reply(a);
     if(f.now<Date.parse(a.expires_at)&&payload.p_revision>a.revision){a.draft_answers=payload.p_answers;a.revision=payload.p_revision;a.position=payload.p_position}
     if(payload.p_submit||f.now>=Date.parse(a.expires_at))finish(a);return reply(a);
    }
    if(name==='fd_delete_paper'){owned(f.papers,payload.p_id,user);f.papers.delete(payload.p_id);f.questions.delete(payload.p_id);for(const a of f.attempts.values())if(a.paper_id===payload.p_id)a.paper_id=null;return reply({ok:true})}
    if(name==='fd_delete_attempt'){owned(f.attempts,payload.p_id,user);f.attempts.delete(payload.p_id);return reply({ok:true})}
    if(name==='fd_import'){
     const key=user+':'+payload.p_source_key;if(f.imports.has(key))return reply({id:f.imports.get(key),already_imported:true});
     const id=randomUUID();f.imports.set(key,id);return reply({id,already_imported:false});
    }
    if(name==='fd_delete_data'){for(const [id,p] of f.papers)if(p.user_id===user){f.papers.delete(id);f.questions.delete(id)}for(const [id,a] of f.attempts)if(a.user_id===user)f.attempts.delete(id);f.profiles.delete(user);return reply({ok:true})}
    return reply({code:'P0001',message:'Unknown function.'},400);
   }catch(error){return reply({code:'P0001',message:error.message},400)}
  }
  let rows=name==='exam_media'?[...f.media.values()].filter(v=>v.user_id===user):name==='question_papers'?[...f.papers.values()].filter(p=>p.user_id===user):name==='exam_attempts'?[...f.attempts.values()].filter(a=>a.user_id===user):name==='profiles'?[f.profiles.get(user)]:name==='questions'?[...f.questions.values()].flat().filter(q=>f.papers.get(q.paper_id)?.user_id===user):[];
  for(const key of ['id','paper_id','user_id','hash'])if(url.searchParams.has(key))rows=rows.filter(row=>row?.[key]===url.searchParams.get(key).slice(3));
  const offset=Number(url.searchParams.get('offset'))||0,limit=Number(url.searchParams.get('limit'))||1000;return reply(rows.slice(offset,offset+limit));
 };
 return f;
}
export async function testServer({configured=true}={}){
 const f=fixture();let handler;
 const server=createServer((req,res)=>handler(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 handler=createHandler({NODE_ENV:'test',APP_URL:origin,...(configured?{SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'}:{})},f.fetch);
 const client=(who='a')=>{
  const jar=new Map(who?[['fd_access','access-'+who],['fd_refresh','refresh-'+who]]:[]);
  const send=async(path,{method='GET',data,origin:requestOrigin=origin,headers={},redirect='manual'}={})=>{
   const response=await fetch(origin+path,{method,headers:{Cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),...(method!=='GET'?{Origin:requestOrigin}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(data!==undefined?{body:JSON.stringify(data)}:{}),redirect});
   for(const entry of response.headers.getSetCookie()){const [pair]=entry.split(';'),index=pair.indexOf('='),key=pair.slice(0,index),value=pair.slice(index+1);if(entry.includes('Max-Age=0'))jar.delete(key);else jar.set(key,value)}
   return response;
  };return {jar,send};
 };
 return {f,server,origin,client,close:()=>new Promise((resolve,reject)=>{server.closeAllConnections();server.close(error=>error?reject(error):resolve())})};
}
