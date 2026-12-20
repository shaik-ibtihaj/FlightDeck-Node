import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createStore,createRemoteStore} from './storage.js';
test('Upload, retake, timeout, review, restart and authentication',{timeout:30000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'flight-'));
 let server,url;
 const start=async()=>{
 server=spawn(process.execPath,['--experimental-sqlite','server.js'],{env:{...process.env,VERCEL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',HOST:'127.0.0.1',PORT:'0',APP_PASSWORD:'test',DATA_DIR:dir}});
 url=(await once(server.stdout,'data'))[0].toString().trim().split(' ').pop();
 };
 const stop=async()=>{server.kill();await once(server,'exit')};
 try{
 await start();
 const request=(path,o={})=>fetch(url+path,{...o,headers:{...o.headers,Authorization:'Basic '+Buffer.from('student:test').toString('base64')}});
 assert.equal((await fetch(url)).status,401);
 assert.equal((await request('/')).status,200);
 const els={},ctx=vm.createContext({document:{getElementById:id=>els[id]??={close(){},showModal(){}}},window:{scrollTo(){}},fetch:request,crypto,setInterval:()=>1,clearInterval:()=>{},alert:assert.fail});
 const run=s=>vm.runInContext(s,ctx);
 await run(readFileSync('public/sample.js','utf8')+';\n'+readFileSync('public/app.js','utf8'));
 assert.equal(run('paper.bank.length'),30);
 run('setup()');
 els.file.files=[{name:'mock.csv',text:async()=> 'question,A,B,C,D,answer\n'+Array.from({length:100},(_,i)=>'Q'+i+',wrong,right,other,last,B').join('\n')}];
 await els.file.onchange();run("$('plus').value=3;$('minus').value=1");
 await els.settings.onsubmit({preventDefault(){}});
 run('start()');assert.equal(els.time.textContent,'02:00:00');
 assert.equal(run('qs.length'),100);
 run('markNext();skipNext();choose(1);choose(0);end=Date.now()-1;tick()');
 const wait=async()=>{for(let i=0;i<100&&run('pending');i++)await new Promise(r=>setTimeout(r,10));assert(!run('pending'))};
 await wait();run('start();choose(1);finish(false)');await wait();
 await stop();await start();
 const rows=await (await request('/api/list')).json();
 assert.deepEqual(rows.map(r=>r.kind),['attempt','attempt','paper']);
 assert.equal(rows[1].score,2);assert.equal(rows[0].score,3);
 await run("openRecord('"+rows[1].id+"',1)");
 assert.match(els.app.innerHTML,/98 skipped/);assert.match(els.app.innerHTML,/right +• Your answer/);
 await run("openRecord('"+rows[2].id+"',0)");assert.match(els.app.innerHTML,/Q99/);
 }finally{if(server.exitCode===null&&!server.killed)await stop();rmSync(dir,{recursive:true,force:true})}
});

test('Vercel entry serves assets and persists authenticated records across cold starts',{timeout:30000},async()=>{
 const keys=['VERCEL','APP_PASSWORD','TURSO_DATABASE_URL','TURSO_AUTH_TOKEN','DATA_DIR'];
 const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 const actualFetch=globalThis.fetch,db=new DatabaseSync(':memory:');
 let server,url,calls=0;
 const auth={Authorization:'Basic '+Buffer.from('student:hosted-test').toString('base64')};
 const start=async handler=>{
  // Emulate Vercel's parsed request body as well as raw Node requests.
  server=createServer(async(req,res)=>{
   if(req.method==='POST'){
    let raw='';for await(const chunk of req)raw+=chunk;
    req.body=JSON.parse(raw);
   }
   await handler(req,res);
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  url='http://127.0.0.1:'+server.address().port;
 };
 const stop=()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
 try{
  Object.assign(process.env,{VERCEL:'1',APP_PASSWORD:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',DATA_DIR:'unused-on-vercel'});
  const {default:handler}=await import('./api/index.js');
  await start(handler);
  assert.equal((await actualFetch(url)).status,503);
  process.env.APP_PASSWORD='hosted-test';
  assert.equal((await actualFetch(url)).status,401);
  for(const file of ['/', '/app.js','/sample.js','/polish.css','/template.csv','/sample.csv']){
   const response=await actualFetch(url+file,{headers:auth});assert.equal(response.status,200,file);
   if(file==='/')assert.match(await response.text(),/Flight Deck/);
  }
  let response=await actualFetch(url+'/api/list',{headers:auth});
  assert.equal(response.status,503);assert.match(await response.json(),/TURSO_DATABASE_URL/);
  Object.assign(process.env,{TURSO_DATABASE_URL:'libsql://flight.example',TURSO_AUTH_TOKEN:'fake-test-token'});
  globalThis.fetch=async(endpoint,options)=>{
   assert.equal(String(endpoint),'https://flight.example/v2/pipeline');
   assert.equal(options.headers.Authorization,'Bearer fake-test-token');
   assert.equal(options.method,'POST');
   const {requests}=JSON.parse(options.body);assert.equal(requests[1].type,'close');
   const {sql,args}=requests[0].stmt;calls++;
   const rows=db.prepare(sql).all(...args.map(arg=>arg.type==='integer'?Number(arg.value):arg.value));
   const names=Object.keys(rows[0]||{});
   const encode=value=>value===null?{type:'null'}:typeof value==='number'?(Number.isInteger(value)?{type:'integer',value:String(value)}:{type:'float',value}):{type:'text',value};
   return Response.json({results:[{type:'ok',response:{type:'execute',result:{cols:names.map(name=>({name})),rows:rows.map(row=>names.map(name=>encode(row[name])))}}},{type:'ok',response:{type:'close'}}]});
  };
  const request=(path,body)=>actualFetch(url+path,{method:body?'POST':'GET',headers:{...auth,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const paper={name:'Hosted paper',count:1,minutes:2,plus:2.5,minus:0.5,bank:[{text:'Question?',opts:['A','B','C','D'],key:1}]};
  response=await request('/api/paper',paper);assert.equal(response.status,200);
  const {id}=await response.json();
  const attempt={id:'a'.repeat(32),paperId:id,name:paper.name,count:1,minutes:2,plus:2.5,minus:0.5,seconds:5,qs:[{...paper.bank[0],pick:1,order:[3,1,0,2]}],score:999};
  assert.equal((await request('/api/attempt',attempt)).status,200);
  assert.equal((await request('/api/attempt',attempt)).status,200);
  await stop();
  await start((await import('./app.js?cold-start-test')).default);
  const rows=await (await request('/api/list')).json();
  assert.deepEqual(rows.map(row=>row.kind),['attempt','paper']);
  assert.equal(rows[0].score,2.5);assert.equal(rows[1].score,null);
  assert.deepEqual(await (await request('/api/item/'+id)).json(),{...paper,id});
  assert.equal((await request('/api/item/missing')).status,404);
  assert.ok(calls>5);
 }finally{
  globalThis.fetch=actualFetch;
  if(server?.listening)await stop();
  db.close();
  for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key]}
 }
});

test('Hosted storage rejects incomplete configuration and database failures',async()=>{
 await assert.rejects(createStore({VERCEL:'1',DATA_DIR:'unused-on-vercel'}),{statusCode:503});
 await assert.rejects(createStore({TURSO_DATABASE_URL:'libsql://flight.example'}),{statusCode:503});
 await assert.rejects(createRemoteStore('http://flight.example','test'),{statusCode:503});
 await assert.rejects(createRemoteStore('https://flight.example','test',async()=>new Response('',{status:401})),{statusCode:503});
 await assert.rejects(createRemoteStore('https://flight.example','test',async()=>Response.json({results:[{type:'error',error:{message:'private error'}}]})),{statusCode:503});
});
