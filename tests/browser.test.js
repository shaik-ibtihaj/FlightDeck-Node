import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {testServer,A} from './fixture.js';
import WebSocket from 'ws';
import {ZipWriter,TextReader,Uint8ArrayReader,Uint8ArrayWriter} from '@zip.js/zip.js';
import {refsOf} from '../public/media-format.js';
import {expectedSample,samples} from './sample-papers.js';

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
  const downloads=resolve(runDirectory,'downloads');mkdirSync(downloads);
  await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  const checkEditor=async bank=>{
   const editor=await evaluate(`Array.from(document.querySelectorAll('#question-editor details'),q=>({
    text:q.querySelector('[data-field=text]').value,
    opts:Array.from(q.querySelectorAll('.editor-option'),o=>o.querySelector('input')?.value??''),
    optionImages:Array.from(q.querySelectorAll('.editor-option'),o=>!!o.querySelector('img')),
    key:Number(q.querySelector('[data-field=key]').value),
    explanation:q.querySelector('[data-field=explanation]').value
   }))`);
   assert.deepEqual(editor,bank.map(q=>({text:q.text,opts:q.opts,
    optionImages:q.opts.map((_,j)=>!!q.optionImages?.[j]),key:q.key,explanation:q.explanation})));
   await assertImages('#question-editor img',bank.flatMap(refsOf).length);
  };
  const checkPreview=async bank=>{
   await click('[data-action=preview-editor]');await wait('document.querySelector("#preview-dialog").open');
   assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#preview-content article'),q=>({
    text:q.querySelector('h3').textContent.replace(/^\\d+\\. /,''),
    opts:Array.from(q.querySelectorAll('.answer-line'),o=>o.firstChild.textContent.slice(3).replace(/  ✓ Correct$/,'').trim()),
    key:Array.from(q.querySelectorAll('.answer-line')).findIndex(o=>o.classList.contains('correct')),
    explanation:q.querySelector('p').textContent
   }))`),bank.map(({text,opts,key,explanation})=>({text,opts,key,explanation})));
   await assertImages('#preview-content img',bank.flatMap(refsOf).length);
   await click('[data-action=close-preview]');
  };
  let practiceZip,practiceBank,protectedImage;
  for(const {file,answers} of samples){
   const name=file.replace(/\.(csv|zip)$/,'');
   await click('nav [data-action=upload]');await wait('!!document.querySelector("#csv-file")');
   assert.ok(await evaluate('document.querySelector(".upload-help summary").textContent.includes("How to prepare")'));
   assert.equal(await evaluate('document.querySelectorAll("a[download]").length'),3);
   if(file==='template.csv'){
    const invalid=resolve(runDirectory,'invalid.csv');
    writeFileSync(invalid,'question,A,B,C,D,answer\nQuestion without option C,a,b,,d,A');
    await uploadFile('#csv-file',invalid);
    await wait('document.querySelector("#upload-status").textContent.includes("Row 2: Option C is missing")');
    assert.ok(await evaluate('document.querySelector("#csv-file").getAttribute("aria-invalid")==="true"'));
    assert.ok(await evaluate('document.querySelector("#paper-form [type=submit]").disabled'));
   }
   await click(`a[download][href="/${file}"]`);
   const downloaded=resolve(downloads,file);
   for(let n=0;n<100&&!existsSync(downloaded);n++)await sleep(50);
   const bytes=readFileSync(downloaded);
   assert.deepEqual(bytes,readFileSync('public/'+file));
   const {bank,media}=await expectedSample(file,bytes);
   assert.equal(bank.map(q=>'ABCD'[q.key]).join(''),answers);
   if(file.endsWith('.zip')){
    const writer=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false});
    const options=['a','b','c','d'].map(letter=>'images/'+letter+'.png');
    await writer.add('questions.csv',new TextReader(
     'question,A,B,C,D,answer,option_a_image,option_b_image,option_c_image,option_d_image\nPick the figure,,,,,B,'+options.join(',')));
    const refs=bank[15].optionImages;
    for(const [i,path] of options.entries())await writer.add(path,new Uint8ArrayReader(Buffer.from(media[refs[i===3?0:i]].data,'base64')));
    const duplicateZip=resolve(runDirectory,'duplicate.zip');
    writeFileSync(duplicateZip,await writer.close());
    await uploadFile('#csv-file',duplicateZip);
    await wait('document.querySelector("#upload-status").textContent.includes("Question 1: Options A and D are identical")');
   }
   await uploadFile('#csv-file',downloaded);
   await wait(`document.querySelector("#upload-status").textContent.includes("${answers.length} valid questions")`);
   await checkEditor(bank);
   await checkPreview(bank);
   if(file==='template.csv'){
    await evaluate(`{
     const field=document.querySelector('[data-question="0"][data-option="2"]');
     field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));
    }`);
    await click('#paper-form [type=submit]');
    await wait('document.querySelector("#paper-error").textContent.includes("Question 1: Option C is missing")');
    assert.ok(await evaluate('document.querySelector("#question-editor details[aria-invalid=true]").open'));
    await evaluate(`{
     const field=document.querySelector('[data-question="0"][data-option="2"]');
     field.value="Formal";field.dispatchEvent(new Event('input',{bubbles:true}));
    }`);
   }
   await click('#paper-form [type=submit]');
   await wait(`document.querySelector("#paper-list")?.innerText.includes(${JSON.stringify(name)})`);
   const saved=[...s.f.papers.values()].find(p=>p.title===name);
   assert.equal(saved.total_questions,bank.length);
   for(const [id,asset] of Object.entries(media))assert.deepEqual(s.f.media.get(A+id),
    {user_id:A,hash:id,mime:asset.type,bytes:'\\x'+Buffer.from(asset.data,'base64').toString('hex')});
   await call('Page.reload');await wait('document.body?.innerText.includes("Welcome, Alice.")');
   const reopened=await evaluate(`fetch('/api/papers/${saved.id}').then(response=>response.json())`);
   assert.deepEqual(reopened.bank,bank);
   await click('nav [data-action=papers]');
   await wait(`!!document.querySelector('[data-action=edit][data-id="${saved.id}"]')`);
   await click(`[data-action=edit][data-id="${saved.id}"]`);await wait('!!document.querySelector("#question-editor details")');
   await checkEditor(bank);await checkPreview(bank);
   await evaluate('document.querySelector("#paper-form").elements.description.value="Reopened and saved"');
   await click('#paper-form [type=submit]');
   await wait('document.querySelector("#paper-list")?.innerText.includes("Reopened and saved")');
   for(const wrong of [false,true]){
    await click(`[data-action=start][data-id="${saved.id}"]`);
    await wait('document.querySelector("#confirmation").open');
    await click('#confirmation button[value=confirm]');
    await wait('!!document.querySelector("#exam-time")');
    const attempt=[...s.f.attempts.values()].find(a=>a.paper_id===saved.id&&a.status==='in_progress');
    for(const [index,q] of attempt.snapshot.entries()){
     await wait(`document.querySelector(".exam-top b")?.textContent==="QUESTION ${index+1} OF ${bank.length}"`);
     const pick=wrong&&index===0?(q.key+1)%4:q.key;
     const choice=`[data-action=choose][data-id="${pick}"]`;
     if(!wrong){
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-action=choose]'),button=>[
       Number(button.dataset.id),button.querySelector('.option-caption')?.textContent??'',
       button.querySelector('img')?.getAttribute('src')??''
      ])`),q.order.map(k=>[k,q.opts[k],q.optionImages?.[k]?'/api/media/'+q.optionImages[k]:'']));
      await assertImages('main .diagram img, main [data-action=choose] img',refsOf(q).length);
      if(q.optionImages?.every(Boolean)&&q.opts.every(v=>!v)&&!protectedImage){
       protectedImage='/api/media/'+q.optionImages[q.key];
       for(const width of [320,412,768,1366]){
        await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
        assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
        if(width===412||width===1366)await screenshot('mixed-exam-'+width);
       }
       await click(choice+' + .diagram-zoom');
       await wait('document.querySelector("#diagram-viewer img").naturalWidth>0');
       assert.equal(attempt.draft_answers[index].pick,null);
       await click('#diagram-viewer button');
      }
     }
     await click(choice+(q.optionImages?.[pick]?' img':''));
    }
    await wait('document.querySelector("#review-dialog").open');
    await click('[data-action=submit]');await wait('document.body.innerText.includes("Examination results")');
    assert.equal(attempt.total_score,bank.length*3-(wrong?4:0));
    assert.equal(attempt.correct_answers,bank.length-(wrong?1:0));
    assert.equal(attempt.incorrect_answers,wrong?1:0);
    assert.equal(await evaluate('document.querySelectorAll("main .answer-review .answer-line.correct").length'),bank.length);
    assert.equal(await evaluate('document.querySelectorAll("main .answer-review .answer-line.incorrect").length'),wrong?1:0);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('main .answer-review'),q=>q.lastElementChild.textContent.replace(/^Explanation: /,''))`),attempt.snapshot.map(q=>q.explanation));
    await assertImages('main .answer-review img',bank.flatMap(refsOf).length);
    await wait('document.querySelector("#toasts").textContent.includes("Result saved to your private history")');
    if(!wrong){
     await click('nav [data-action=papers]');
     await wait(`!!document.querySelector('#paper-list [data-action=start][data-id="${saved.id}"]')`);
    }
   }
   if(file.endsWith('.zip')){practiceZip=downloaded;practiceBank=bank}
   console.log(file+': download, '+bank.length+' saved and reopened, full marks and negative marking verified');
  }
  assert.equal((await s.client('b').send(protectedImage)).status,404);
  assert.equal((await s.client('').send(protectedImage)).status,401);
  await call('Page.navigate',{url:s.origin+'/practice'});await wait('document.body.innerText.includes("Exam dashboard")');
  await evaluate('setup()');assert.equal(await evaluate('document.querySelectorAll("a[download]").length'),3);
  await uploadFile('#file',practiceZip);
  await wait('document.querySelector("#status").textContent.includes("mixed-question-paper.zip · 30 questions")');
  await assertImages('#local-preview img',practiceBank.flatMap(refsOf).length);
  await click('#save');await wait('document.body.innerText.includes("Exam dashboard")');
  const beforeReload=await evaluate('performance.timeOrigin');
  await call('Page.reload');await wait(`performance.timeOrigin!==${beforeReload}&&document.body?.innerText.includes("mixed-question-paper.zip")`);
  await evaluate('ready();start()');
  for(let index=0;index<30;index++){
   const displayed=await evaluate('qs[pos].order.indexOf(qs[pos].key)');
   const pick=`.option-tile:nth-child(${displayed+1}) .option`;
   await click(await evaluate('Boolean(qs[pos].optionImages?.[qs[pos].key])')?pick+' img':pick);
  }
  await click('#confirmBox .primary');await wait('document.querySelector("#receipt").textContent.includes("Saved to attempt history")');
  assert.ok(await evaluate('document.querySelector("main h1").textContent.includes("90 / 90")'));
  await evaluate('archive(1)');await wait('!!document.querySelector("#records article button")');await click('#records article button');
  await assertImages('article .diagram img',practiceBank.flatMap(refsOf).length);
  assert.deepEqual(runtimeErrors,[],'Uncaught browser errors: '+runtimeErrors.join('\n'));
 }finally{
  socket?.terminate();process.kill();await sleep(500);await s.close();
  assert.ok(runDirectory.startsWith(artifacts+sep),'Refusing to delete a path outside test artifacts');
  try{rmSync(runDirectory,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{}
 }
});
