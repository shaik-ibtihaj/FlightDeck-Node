import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {testServer,A,B} from './fixture.js';
import {createSupabase} from '../lib/supabase.js';
const paper={name:'API practice',subject:'Aptitude',description:'A private paper',count:2,minutes:1,plus:3,minus:1,bank:[{text:'First question?',opts:['One','Two','Three','Four'],key:1},{text:'Second question?',opts:['A','B','C','D'],key:2}]};
const json=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()};
test('Public landing/practice are available without auth; private API and old shared routes stay closed',async()=>{
 const s=await testServer();try{const guest=s.client('');for(const path of ['/','/practice','/practice.js','/core.js','/site.css','/template.csv'])assert.equal((await guest.send(path)).status,200,path);
 for(const path of ['/api/profile','/api/papers','/api/attempts','/api/export','/api/list']){const response=await guest.send(path);assert.equal(response.status,401,path);assert.equal(response.headers.has('www-authenticate'),false)}
 assert.equal((await guest.send('/.env')).status,404);assert.equal((await guest.send('/storage.js')).status,404);
 const root=await guest.send('/');assert.match(root.headers.get('content-security-policy'),/script-src-attr 'none'/);assert.match(root.headers.get('cache-control'),/no-store/);
 }finally{await s.close()}
});
test('Mixed ZIP and both CSVs are served publicly, with old ZIP links resolving to the replacement',async()=>{
 const s=await testServer();
 try{
  const guest=s.client('');
  for(const [path,type] of [['/template.csv','text/csv'],['/sample.csv','text/csv'],['/mixed-question-paper.zip','application/zip']]){
   const response=await guest.send(path);
   assert.equal(response.status,200);
   assert.ok(response.headers.get('content-type').startsWith(type));
   assert.match(response.headers.get('cache-control'),/no-store/);
  }
  const old=await guest.send('/visual-reasoning.zip');
  assert.equal(old.status,302);
  assert.equal(old.headers.get('location'),'/mixed-question-paper.zip');
  assert.equal((await guest.send('/image-template.csv')).status,404);
 }finally{await s.close()}
});
test('Public footers link to a directly accessible privacy policy without contacting Supabase',async()=>{
 const s=await testServer();
 try{
  const guest=s.client('');
  for(const path of ['/','/practice']){
   const html=await (await guest.send(path)).text();
   assert.match(html,/<footer\b[^>]*>[\s\S]*?<a href="\/privacy"[^>]*>Privacy Policy/);
  }
  for(const path of ['/privacy','/privacy','/privacy/']){
   const response=await guest.send(path);
   assert.equal(response.status,200);
   assert.match(response.headers.get('content-type'),/^text\/html/);
   assert.equal(response.headers.has('set-cookie'),false);
   const html=await response.text();
   assert.match(html,/<title>Privacy Policy \| Flight Deck<\/title>/);
   assert.match(html,/<a href="\/">Back to Home<\/a>/);
   assert.doesNotMatch(html,/src="\/app.js"/);
  }
  const head=await guest.send('/privacy',{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(await head.text(),'');
  assert.equal((await guest.send('/privacy-theme.js')).status,200);
  assert.equal(s.f.calls.length,0);
 }finally{await s.close()}
});
test('Supabase PKCE exchange uses HTTP-only cookies and only Google identity scopes',async()=>{
 const s=await testServer();try{const guest=s.client('');const response=await guest.send('/api/auth/login',{method:'POST',data:{}}),data=await json(response),url=new URL(data.url),verifier=guest.jar.get('fd_verifier');
 assert.equal(url.origin,'https://fixture.supabase.co');assert.equal(url.searchParams.get('provider'),'google');assert.equal(url.searchParams.get('scopes'),'openid email profile');assert.equal(url.searchParams.get('redirect_to'),s.origin+'/auth/callback');assert.equal(url.searchParams.get('code_challenge'),createHash('sha256').update(verifier).digest('base64url'));
 assert.match(response.headers.getSetCookie()[0],/HttpOnly; SameSite=Lax/);
 const callback=await guest.send('/auth/callback?code=test-code');assert.equal(callback.status,303);assert.equal(guest.jar.get('fd_access'),'access-a');assert.equal(guest.jar.has('fd_verifier'),false);
 const session=await json(await guest.send('/api/session'));assert.equal(session.user.id,A);assert.equal('access_token' in session,false);assert.equal('refresh_token' in session,false);
 const failed=await s.client('').send('/auth/callback?code=test-code');assert.equal(failed.status,303);assert.match(failed.headers.get('location'),/auth_error/);
 }finally{await s.close()}
});
test('Session refresh and logout expire cookies without revealing private tokens',async()=>{
 const s=await testServer();try{const a=s.client('a');a.jar.set('fd_access','expired');assert.equal((await json(await a.send('/api/session'))).user.id,A);
 const response=await a.send('/api/auth/logout',{method:'POST',data:{}});assert.equal(response.status,200);assert.equal(a.jar.size,0);assert.equal((await a.send('/api/papers')).status,401);
 }finally{await s.close()}
});
test('CSRF rejects cross-origin writes and unauthorized preview hosts',async()=>{
 const s=await testServer();try{const a=s.client('a');const response=await a.send('/api/papers',{method:'POST',data:{id:randomUUID(),paper},origin:'https://attacker.example'});assert.equal(response.status,403);assert.equal(s.f.papers.size,0);
 assert.throws(()=>createSupabase({APP_URL:s.origin}).origin({headers:{host:'unapproved.vercel.app'}}),{status:403});
 }finally{await s.close()}
});
test('Two-account API boundary forwards each verified token and hides other owners known IDs',async()=>{
 const s=await testServer();try{const a=s.client('a'),b=s.client('b'),id=randomUUID();await json(await a.send('/api/papers',{method:'POST',data:{id,paper,user_id:B}}));
 assert.equal(s.f.papers.get(id).user_id,A);assert.equal((await json(await a.send('/api/papers'))).length,1);assert.deepEqual(await json(await b.send('/api/papers')),[]);
 assert.equal((await b.send('/api/papers/'+id)).status,404);assert.equal((await b.send('/api/papers/'+id,{method:'DELETE',data:{}})).status,400);assert.equal((await b.send('/api/papers',{method:'POST',data:{id,paper}})).status,400);
 assert.equal(s.f.calls.filter(c=>c.path.includes('/rest/')).every(c=>c.token==='access-a'||c.token==='access-b'),true);
 }finally{await s.close()}
});
test('Attempts preserve snapshots, shuffled option mapping, deadline and authoritative scoring across retries',async()=>{
 const s=await testServer();try{const a=s.client('a'),b=s.client('b'),paperId=randomUUID(),attemptId=randomUUID();await json(await a.send('/api/papers',{method:'POST',data:{id:paperId,paper}}));
 const start=await json(await a.send('/api/attempts',{method:'POST',data:{id:attemptId,paper_id:paperId}}));s.f.now+=10000;
 const repeat=await json(await a.send('/api/attempts',{method:'POST',data:{id:attemptId,paper_id:paperId}}));assert.equal(repeat.attempt.expires_at,start.attempt.expires_at);assert.deepEqual(start.attempt.snapshot[0].order,[2,0,3,1]);
 const answers=[{pick:1,flag:true,seconds:4},{pick:0,flag:false,seconds:5}];await json(await a.send('/api/attempts/'+attemptId,{method:'PATCH',data:{answers,revision:1,position:1}}));
 const resumed=await json(await a.send('/api/attempts/'+attemptId));assert.deepEqual(resumed.attempt.draft_answers,answers);assert.equal(resumed.attempt.expires_at,start.attempt.expires_at);
 assert.equal((await b.send('/api/attempts/'+attemptId)).status,404);assert.equal((await b.send('/api/attempts/'+attemptId,{method:'PATCH',data:{answers,revision:2,position:1,submit:true}})).status,400);
 const result=await json(await a.send('/api/attempts/'+attemptId,{method:'PATCH',data:{answers,revision:2,position:1,submit:true,total_score:99999}}));assert.equal(result.attempt.total_score,2);assert.equal(result.attempt.accuracy,50);
 await json(await a.send('/api/attempts/'+attemptId,{method:'PATCH',data:{answers,revision:2,position:1,submit:true}}));assert.equal(s.f.attempts.size,1);
 await json(await a.send('/api/papers/'+paperId,{method:'DELETE',data:{}}));const retained=await json(await a.send('/api/attempts/'+attemptId));assert.equal(retained.attempt.snapshot[0].text,'First question?');assert.equal(retained.attempt.total_score,2);
 }finally{await s.close()}
});
test('Late submissions cannot change saved answers after the original deadline',async()=>{
 const s=await testServer();try{const a=s.client('a'),paperId=randomUUID(),id=randomUUID();await json(await a.send('/api/papers',{method:'POST',data:{id:paperId,paper}}));await json(await a.send('/api/attempts',{method:'POST',data:{id,paper_id:paperId}}));
 const answers=[{pick:1,flag:false,seconds:3},{pick:null,flag:false,seconds:0}];await json(await a.send('/api/attempts/'+id,{method:'PATCH',data:{answers,revision:1,position:1}}));s.f.now+=61000;
 answers[1].pick=2;const result=await json(await a.send('/api/attempts/'+id,{method:'PATCH',data:{answers,revision:2,position:1,submit:true}}));assert.equal(result.attempt.status,'completed');assert.equal(result.attempt.total_score,3);assert.equal(result.attempt.skipped_questions,1);
 }finally{await s.close()}
});
test('Validation rejects oversized bodies and malformed settings before cloud writes',async()=>{
 const s=await testServer();try{const a=s.client('a');assert.equal((await a.send('/api/papers',{method:'POST',data:{id:randomUUID(),paper:{...paper,count:3}}})).status,400);assert.equal((await a.send('/api/papers',{method:'POST',data:{text:'x'.repeat(1_100_001)}})).status,413);assert.equal(s.f.papers.size,0)}finally{await s.close()}
});
test('Cloud account configuration can be absent without breaking public browser practice',async()=>{
 const s=await testServer({configured:false});try{const guest=s.client('');assert.equal((await guest.send('/')).status,200);assert.equal((await guest.send('/practice')).status,200);assert.deepEqual(await json(await guest.send('/api/session')),{user:null,configured:false});assert.equal((await guest.send('/api/auth/login',{method:'POST',data:{}})).status,503)}finally{await s.close()}
});

test('A separate device session retrieves the same account records; another account remains isolated',async()=>{
 const s=await testServer();try{const laptop=s.client('a'),phone=s.client('a'),other=s.client('b'),id=randomUUID();await json(await laptop.send('/api/papers',{method:'POST',data:{id,paper}}));
 const loaded=await json(await phone.send('/api/papers/'+id));assert.equal(loaded.title,paper.name);assert.equal(loaded.bank.length,2);assert.equal((await other.send('/api/papers/'+id)).status,404);
 assert.equal(s.f.calls.some(call=>call.path.endsWith('/fd_import')),false,'Loading an account must not import browser records');
 }finally{await s.close()}
});

test('Explicit legacy import is deduplicated per account and requires authentication',async()=>{
 const s=await testServer();try{const a=s.client('a'),b=s.client('b'),guest=s.client('');const payload={source_key:'flightdeck:v1:old-paper',record:{...paper,id:'old-paper',kind:'paper',created:Date.now()}};
 assert.equal((await guest.send('/api/import',{method:'POST',data:payload})).status,401);
 const first=await json(await a.send('/api/import',{method:'POST',data:payload})),retry=await json(await a.send('/api/import',{method:'POST',data:payload})),secondUser=await json(await b.send('/api/import',{method:'POST',data:payload}));
 assert.equal(first.id,retry.id);assert.equal(retry.already_imported,true);assert.notEqual(secondUser.id,first.id);
 assert.equal((await a.send('/api/account/data',{method:'DELETE',data:{confirm:'not-confirmed'}})).status,400);assert.ok(s.f.profiles.has(A));
 }finally{await s.close()}
});

test('Export pages are bounded and contain only the authenticated account records',async()=>{
 const s=await testServer();try{const a=s.client('a'),b=s.client('b'),id=randomUUID();await json(await a.send('/api/papers',{method:'POST',data:{id,paper}}));
 const own=await json(await a.send('/api/export?table=question_papers&offset=0')),foreign=await json(await b.send('/api/export?table=question_papers&offset=0'));
 assert.equal(own.rows.length,1);assert.equal(own.rows[0].id,id);assert.deepEqual(foreign.rows,[]);assert.equal(own.nextOffset,null);
 assert.equal((await a.send('/api/export?table=auth.users')).status,400);assert.equal((await a.send('/api/papers?offset=-1')).status,400);
 }finally{await s.close()}
});
