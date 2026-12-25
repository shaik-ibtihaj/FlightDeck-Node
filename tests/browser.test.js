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
 const runDirectory=resolve(artifacts,'edge-'+randomUUID()),profile=resolve(runDirectory,'profile');
 mkdirSync(runDirectory);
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
  const assertImages=async(selector,count)=>{
   const widths=await evaluate(`Promise.all(Array.from(document.querySelectorAll(${JSON.stringify(selector)}),async img=>{
    img.loading="eager";await img.decode();return img.naturalWidth;
   }))`);
   assert.equal(widths.length,count,selector);
   assert.ok(widths.every(width=>width>0),selector);
  };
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
  await wait('document.querySelector("#toasts").textContent.includes("Result saved to your private history")');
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
  const uploadFile=async(selector,path)=>{
   const {root}=await call('DOM.getDocument');
   const {nodeId}=await call('DOM.querySelector',{nodeId:root.nodeId,selector});
   await call('DOM.setFileInputFiles',{nodeId,files:[resolve(path)]});
  };
  await click('nav [data-action=upload]');await wait('!!document.querySelector("#csv-file")');
  await uploadFile('#csv-file','public/image-template.csv');
  await wait('document.querySelector("#upload-status").textContent.includes("ZIP")');
  assert.ok(await evaluate('document.querySelector("#paper-form [type=submit]").disabled'));
  const downloads=resolve(runDirectory,'downloads'),sampleZip=resolve(downloads,'visual-reasoning.zip');
  mkdirSync(downloads);
  await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  await click('a[download][href="/visual-reasoning.zip"]');
  for(let n=0;n<100&&!existsSync(sampleZip);n++)await sleep(50);
  const sampleBytes=readFileSync(sampleZip);
  assert.deepEqual(sampleBytes,readFileSync('public/visual-reasoning.zip'));
  const uploadZip=resolve(runDirectory,'visual-reasoning.zip');
  writeFileSync(uploadZip,sampleBytes);
  await uploadFile('#csv-file',uploadZip);
  await wait('document.querySelector("#upload-status").textContent.includes("10 valid questions")');
  const checkEditor=async()=>{
   assert.equal(await evaluate('document.querySelectorAll("#question-editor details").length'),10);
   assert.equal(await evaluate('document.querySelectorAll("#question-editor [data-option]").length'),0);
   await assertImages('#question-editor .editor-option img',40);
  };
  await checkEditor();
  await click('[data-action=preview-editor]');await wait('document.querySelector("#preview-dialog").open');
  assert.equal(await evaluate('document.querySelectorAll("#preview-content article").length'),10);
  await assertImages('#preview-content .answer-line img',40);
  await click('#preview-content .answer-line .diagram');await wait('document.querySelector("#diagram-viewer img").naturalWidth>0');await click('#diagram-viewer button');
  await click('[data-action=close-preview]');await click('#paper-form [type=submit]');
  await wait('document.querySelector("#paper-list")?.innerText.includes("visual-reasoning")');
  const visualPaper=[...s.f.papers.values()].find(p=>p.title==='visual-reasoning');
  const savedFigures=s.f.questions.get(visualPaper.id).map(q=>q.option_images);
  await click(`[data-action=edit][data-id="${visualPaper.id}"]`);await wait('!!document.querySelector("#question-editor details")');
  await checkEditor();
  await evaluate('document.querySelector("#paper-form").elements.description.value="Reopened and saved"');
  await click('#paper-form [type=submit]');
  await wait('document.querySelector("#paper-list")?.innerText.includes("Reopened and saved")');
  assert.deepEqual(s.f.questions.get(visualPaper.id).map(q=>q.option_images),savedFigures);
  await click(`[data-action=start][data-id="${visualPaper.id}"]`);await wait('document.querySelector("#confirmation").open');await click('#confirmation button[value=confirm]');
  await wait('!!document.querySelector(".visual-options .option img")');
  const visual=[...s.f.attempts.values()].find(a=>a.paper_id===visualPaper.id);
  const correctTile=`.visual-options .option-tile:has([data-action=choose][data-id="${visual.snapshot[0].key}"])`;
  const correctImage='/api/media/'+visual.snapshot[0].optionImages[visual.snapshot[0].key];
  assert.equal(await evaluate(`document.querySelector('${correctTile} img').getAttribute('src')`),correctImage);
  for(const width of [320,412,768,1366]){
   await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
   assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
   assert.equal(await evaluate('getComputedStyle(document.querySelector(".visual-options")).gridTemplateColumns.split(" ").length'),2);
   if(width===412||width===1366)await screenshot('visual-exam-'+width);
  }
  await click(correctTile+' .diagram-zoom');await wait('document.querySelector("#diagram-viewer img").naturalWidth>0');
  assert.equal(visual.draft_answers[0].pick,null);await click('#diagram-viewer button');
  for(const [index,q] of visual.snapshot.entries()){
   await wait(`document.querySelector(".exam-top b")?.textContent==="QUESTION ${index+1} OF 10"`);
   await assertImages('.visual-options [data-action=choose] img',4);
   assert.equal(await evaluate('document.querySelectorAll(".visual-options .option-caption").length'),0);
   const pick=index===1?(q.key+1)%4:q.key;
   const image=`[data-action=choose][data-id="${pick}"] img`;
   assert.equal(await evaluate(`document.querySelector('${image}').getAttribute('src')`),'/api/media/'+q.optionImages[pick]);
   await click(image);
   if(index===0){
    await wait('document.querySelector("#save-state").textContent.includes("Saved to")');
    await call('Page.reload');await wait('document.body.innerText.includes("Welcome, Alice.")');
    await click(`[data-action=open-attempt][data-id="${visual.id}"]`);
    assert.equal(visual.draft_answers[0].pick,pick);
   }
  }
  await wait('document.querySelector("#review-dialog").open');
  await assertImages('#review-content .answer-line img',40);
  await click('[data-action=submit]');await wait('document.body.innerText.includes("Examination results")');
  assert.equal(visual.correct_answers,9);assert.equal(visual.incorrect_answers,1);assert.equal(visual.total_score,26);
  await assertImages('.answer-review .answer-line img',40);
  assert.equal(await evaluate('document.querySelector(".answer-line.correct img").getAttribute("src")'),correctImage);
  await call('Page.reload');await wait('document.body.innerText.includes("Welcome, Alice.")');await click('nav [data-action=history]');
  await click(`[data-action=open-attempt][data-id="${visual.id}"]`);await wait('document.querySelector(".answer-line.correct img")?.naturalWidth>0');
  assert.equal((await s.client('b').send(correctImage)).status,404);assert.equal((await s.client('').send(correctImage)).status,401);
  await call('Page.navigate',{url:s.origin+'/practice'});await wait('document.body.innerText.includes("Exam dashboard")');
  await evaluate('setup()');await uploadFile('#file',uploadZip);await wait('document.querySelector("#status").textContent.includes("10 questions")');
  await assertImages('#local-preview .answer-line img',40);
  await click('#save');await wait('document.body.innerText.includes("Exam dashboard")');
  const beforeReload=await evaluate('performance.timeOrigin');
  await call('Page.reload');await wait(`performance.timeOrigin!==${beforeReload}&&document.body?.innerText.includes("visual-reasoning.zip")`);
  await evaluate('ready();start()');
  await click('.visual-options .diagram-zoom');await wait('document.querySelector("#diagram-viewer img").naturalWidth>0');await click('#diagram-viewer button');
  for(let index=0;index<10;index++){
   await assertImages('.visual-options .option img',4);
   const displayed=await evaluate('qs[pos].order.indexOf(qs[pos].key)');
   await click(`.visual-options .option-tile:nth-child(${displayed+1}) .option img`);
  }
  await click('#confirmBox .primary');await wait('document.querySelector("#receipt").textContent.includes("Saved to attempt history")');
  assert.equal(await evaluate('qs.filter(q=>q.pick===q.key).length'),10);
  assert.ok(await evaluate('document.querySelector("main h1").textContent.includes("30 / 30")'));
  await call('Page.reload');await wait('document.body.innerText.includes("Exam dashboard")');
  await evaluate('archive(1)');await wait('!!document.querySelector("#records article button")');await click('#records article button');
  await assertImages('article .diagram img[alt^="Option "]',40);
  await evaluate(`{
   const question=paper.bank[0];
   paper={...paper,count:1,bank:[{...question,opts:['','Caption','Text C','Text D'],
    optionImages:question.optionImages.map((id,i)=>i<2?id:''),key:1}]};
   start();
  }`);
  await assertImages('.visual-options .option img',2);
  assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".visual-options .option-caption"),e=>e.textContent).sort()'),['Caption','Text C','Text D']);
  await click('.visual-options .option:has(.option-caption):has(img) img');
  assert.equal(await evaluate('qs[0].pick'),1);
  await click('#confirmBox .primary');await wait('document.querySelector("#receipt").textContent.includes("Saved to attempt history")');
  assert.deepEqual(runtimeErrors,[],'Uncaught browser errors: '+runtimeErrors.join('\n'));
 }finally{
  socket?.terminate();process.kill();await sleep(500);await s.close();
  assert.ok(runDirectory.startsWith(artifacts+sep),'Refusing to delete a path outside test artifacts');
  try{rmSync(runDirectory,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{}
 }
});
