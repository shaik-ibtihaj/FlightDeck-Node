import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
test('Upload, retake, timeout, review, restart and authentication',{timeout:30000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'flight-'));
 let server,url;
 const start=async()=>{
 server=spawn(process.execPath,['--experimental-sqlite','server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',APP_PASSWORD:'test',DATA_DIR:dir}});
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
