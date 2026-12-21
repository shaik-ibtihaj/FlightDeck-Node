import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {testServer} from './fixture.js';
import WebSocket from 'ws';

const browserPath=process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('Real browser: public landing, CSV upload, exam recovery, sync, results, mobile layout and account switching',{timeout:120000,skip:!existsSync(browserPath)},async()=>{
 const s=await testServer(),artifacts=resolve('.test-artifacts');mkdirSync(artifacts,{recursive:true});
 const profile=resolve(artifacts,'edge-'+randomUUID());
 const process=spawn(browserPath,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
 let errors='',socket;process.stderr.on('data',chunk=>errors+=chunk.toString());let spawnError;process.on('error',error=>spawnError=error);
 try{
  const file=resolve(profile,'DevToolsActivePort');for(let n=0;n<150&&!existsSync(file)&&!spawnError;n++)await sleep(100);
  if(spawnError)throw spawnError;assert.ok(existsSync(file),'Headless browser failed to start: '+errors.slice(-1500));
  console.log('Headless browser started.');
  const port=readFileSync(file,'utf8').split('\n')[0],target=await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT',signal:AbortSignal.timeout(5000)})).json();
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Browser debugging connection timed out.')),5000);socket.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(Error('Browser debugging connection failed.'))},{once:true})});
  console.log('Browser debugging connected.');
  let nextId=0;const pending=new Map(),runtimeErrors=[];
  socket.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.id){const item=pending.get(data.id);if(item){pending.delete(data.id);data.error?item.reject(Error(JSON.stringify(data.error))):item.resolve(data.result)}}if(data.method==='Runtime.exceptionThrown')runtimeErrors.push(data.params.exceptionDetails.text+' '+JSON.stringify(data.params.exceptionDetails.exception))});
  socket.addEventListener('close',event=>console.log('Browser debug socket closed:',event.code));
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++nextId,timer=setTimeout(()=>{pending.delete(id);reject(Error('Browser command timed out: '+method+'\n'+errors.slice(-5000)))},10000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value)},reject:error=>{clearTimeout(timer);reject(error)}});socket.send(JSON.stringify({id,method,params}))});
  const evaluate=async expression=>{const data=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(data.exceptionDetails)throw Error(JSON.stringify(data.exceptionDetails));return data.result.value};
  const wait=async(expression,message=expression)=>{for(let n=0;n<200;n++){if(await evaluate(expression))return;await sleep(50)}throw Error('Browser wait timed out: '+message+'\n'+await evaluate('document.body.innerText'))};
  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const screenshot=async name=>{const {data}=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(resolve(artifacts,name+'.png'),Buffer.from(data,'base64'))};
  await call('Runtime.enable');await call('Page.enable');await call('Network.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:1366,height:1000,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:s.origin});await wait('!!document.querySelector("[data-action=login]")');console.log('Landing rendered.');
  assert.ok(await evaluate('document.body.innerText.includes("Continue with Google")'));await screenshot('landing-desktop');
  await click('footer a[href="/privacy"]');
  await wait('document.title==="Privacy Policy | Flight Deck"');
  for(const width of [320,412,768,1366]){
   await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
   assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Policy exceeds viewport at '+width);
  }
  await evaluate('localStorage.setItem("fd:theme","dark")');
  await call('Page.reload');await wait('document.documentElement.dataset.theme==="dark"');
  await click('.topbar > a[href="/"]:last-child');await wait('!!document.querySelector("[data-action=login]")');
  await call('Network.setCookie',{name:'fd_access',value:'access-a',url:s.origin,httpOnly:true});await call('Network.setCookie',{name:'fd_refresh',value:'refresh-a',url:s.origin,httpOnly:true});
  await call('Page.reload');await wait('document.body.innerText.includes("Welcome, Alice.")');
  await click('nav [data-action=upload]');await wait('!!document.querySelector("#paper-form")');
  const {root}=await call('DOM.getDocument');const {nodeId}=await call('DOM.querySelector',{nodeId:root.nodeId,selector:'#csv-file'});
  await call('DOM.setFileInputFiles',{nodeId,files:[resolve('public/sample.csv')]});await wait('document.querySelector("#upload-status").textContent.includes("30 valid questions")');
  await evaluate('document.querySelector("#paper-form").elements.name.value="Browser regression exam";document.querySelector("#paper-form").elements.count.value=2;document.querySelector("#paper-form").elements.minutes.value=1;document.querySelector("#paper-form").requestSubmit()');
  await wait('!!document.querySelector("#paper-list [data-action=start]")');assert.equal(s.f.papers.size,1);const paperId=[...s.f.papers.keys()][0];
  await click('#paper-list [data-action=start]');await wait('document.querySelector("#confirmation").open');await click('#confirmation button[value=confirm]');await wait('!!document.querySelector("#exam-time")');
  assert.equal(s.f.attempts.size,1);const attemptId=[...s.f.attempts.keys()][0],deadline=s.f.attempts.get(attemptId).expires_at;
  const firstKey=s.f.attempts.get(attemptId).snapshot[0].key;await click(`[data-action=choose][data-id="${firstKey}"]`);await click('[data-action=mark]');
  await wait('document.querySelector("#save-state").textContent.includes("Saved to")');
  assert.ok(await evaluate('document.querySelector(".palette").getBoundingClientRect().top>=document.querySelector("main > section").getBoundingClientRect().bottom'));
  await screenshot('exam-desktop');await call('Page.reload');await wait('document.body.innerText.includes("Welcome, Alice.")');await click('[data-action=open-attempt]');await wait('!!document.querySelector("#exam-time")');
  assert.equal(s.f.attempts.get(attemptId).expires_at,deadline);assert.equal(s.f.attempts.get(attemptId).draft_answers[0].pick,firstKey);assert.equal(s.f.attempts.get(attemptId).draft_answers[1].flag,true);
  await call('Emulation.setDeviceMetricsOverride',{width:412,height:915,deviceScaleFactor:1,mobile:true});
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Exam overflows mobile screen');await screenshot('exam-mobile');
  await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  const secondKey=s.f.attempts.get(attemptId).snapshot[1].key;await click(`[data-action=choose][data-id="${secondKey}"]`);await sleep(650);
  assert.ok(await evaluate('Object.keys(localStorage).some(key=>key.startsWith("fd:user:")&&key.includes("attempt:"))'),'Offline answers were not queued');
  await call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:10000000,uploadThroughput:10000000});
  await click('[data-action=submit]');await wait('document.body.innerText.includes("Examination results")');assert.equal(s.f.attempts.get(attemptId).total_score,6);assert.equal(s.f.attempts.size,1);
  await click('nav [data-action=analytics]');await wait('!!document.querySelector(".chart")');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));await screenshot('analytics-mobile');
  await click('.profile-menu summary');await click('.profile-panel [data-action=logout]');await wait('!!document.querySelector("[data-action=login]")');
  assert.equal(await evaluate('Object.keys(localStorage).filter(key=>key.startsWith("fd:user:")).length'),0);assert.equal(await evaluate('document.body.innerText.includes("Browser regression exam")'),false);
  await call('Network.setCookie',{name:'fd_access',value:'access-b',url:s.origin,httpOnly:true});await call('Network.setCookie',{name:'fd_refresh',value:'refresh-b',url:s.origin,httpOnly:true});await call('Page.reload');await wait('document.body.innerText.includes("Welcome, Bob.")');
  assert.equal(await evaluate('document.body.innerText.includes("Browser regression exam")'),false);assert.equal(await evaluate(`fetch('/api/papers/${paperId}').then(r=>r.status)`),404);assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));await screenshot('dashboard-mobile');
  await call('Network.setCookie',{name:'fd_access',value:'access-a',url:s.origin,httpOnly:true});await call('Network.setCookie',{name:'fd_refresh',value:'refresh-a',url:s.origin,httpOnly:true});await call('Page.reload');await wait('document.body.innerText.includes("Welcome, Alice.")');
  await click('nav [data-action=take]');await wait('!!document.querySelector("#paper-list [data-action=start]")');await click('#paper-list [data-action=start]');await wait('document.querySelector("#confirmation").open');await click('#confirmation button[value=confirm]');await wait('!!document.querySelector("#exam-time")');
  const timed=[...s.f.attempts.values()].find(a=>a.status==='in_progress');timed.expires_at=new Date(Date.now()+1200).toISOString();s.f.now=Date.now()+2000;
  await call('Page.reload');await wait('document.body.innerText.includes("Welcome, Alice.")');
  // Open the in-progress attempt, then the real countdown reaches zero.
  await click(`[data-action=open-attempt][data-id="${timed.id}"]`);await wait('document.body.innerText.includes("Examination results")');assert.equal(timed.status,'completed');assert.equal(s.f.attempts.size,2);
  assert.deepEqual(runtimeErrors,[],'Uncaught browser errors: '+runtimeErrors.join('\n'));
 }finally{
  socket?.terminate();process.kill();await sleep(500);await s.close();
  assert.ok(profile.startsWith(artifacts+sep),'Refusing to delete a path outside test artifacts');
  try{rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{}
 }
});
