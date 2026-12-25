'use strict';
const $=id=>document.getElementById(id), app=$('app'), box=$('confirmBox'), letters='ABCD';
const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
let parse,readUpload,diagram,examOptions,reviewDiagrams;
let paper,demoPaper,saved=true;
let qs,pos,end,timer,started;
const homeButton='<button onclick="home()">Main menu</button>';
function info(){return '<div class="bank"><strong>CURRENT PAPER</strong><h2>'+safe(paper.name)+'</h2>'+paper.count+' questions &nbsp; · &nbsp; '+paper.minutes+' min &nbsp; · &nbsp; +'+paper.plus+' / −'+paper.minus+'</div>'+(saved?'':'<p>Session only. Browser storage unavailable.</p>')}
function home(){
 app.innerHTML='<section class="hero"><strong>MOCK EXAM CENTRE</strong><h1>Exam dashboard</h1><p>Choose a paper or begin your timed attempt.</p><svg aria-hidden="true" viewBox="0 0 350 180" fill="none" stroke="#8ad3d0"><g opacity=".3"><circle cx="190" cy="90" r="130"/><circle cx="190" cy="90" r="90"/><circle cx="190" cy="90" r="50"/><path d="M0 90H350M190 0V180"/></g><path stroke-dasharray="5 6" d="M0 165 Q140 170 237 65"/><path transform="translate(250 52) rotate(45)" fill="#bcebe3" d="M0 -35 Q5 -34 5 -9 L34 9 V15 L5 8 L4 25 L13 32 V36 L0 33 L-13 36 V32 L-4 25 L-5 8 L-34 15 V9 L-5 -9 Q-5 -34 0 -35"/></svg></section><div class="layout"><section class="menu"><button class="option primary" onclick="ready()"><b>01</b> Take Exam</button><button class="option" onclick="setup()"><b>02</b> Upload Questions and Time</button><button class="option" onclick="archive(0)"><b>03</b> Saved papers</button><button class="option" onclick="archive(1)"><b>04</b> Attempt history</button><button class="option" onclick="leave()"><b>05</b> Exit</button></section><aside>'+info()+'<small>Questions and options shuffle each time you start.</small></aside></div>';
}
function leave(){
 app.innerHTML='<section><h1>Session ended</h1><p>You can close this tab now.</p>'+homeButton+'</section>';
 if(window.opener)window.close();
}
function setup(){
 let draft={...paper};
 app.innerHTML=`<div class="row"><h1>Upload Questions and Time</h1>${homeButton}</div>
 <div class="layout"><section><form id="settings">
 <label for="file">Question paper with answer key</label><input type="file" id="file" accept=".csv,.zip">
 <div class="bank" id="status" role="status"></div><div id="local-preview"></div>
 <div class="fields"><label>Questions to draw<input required type="number" min="1" id="count" value="${paper.count}"></label>
 <label>Time in minutes<input required type="number" min="1" max="1440" id="minutes" value="${paper.minutes}"></label>
 <label>Marks per correct<input required type="number" min="0.01" step="0.01" id="plus" value="${paper.plus}"></label>
 <label>Penalty per wrong<input required type="number" min="0" step="0.01" id="minus" value="${paper.minus}"></label></div>
 <button class="primary" id="save">Save paper & return</button></form></section>
 <aside><h2>Prepare a paper</h2><p>Use a comma-separated CSV with these columns in order.</p><code>question,A,B,C,D,answer</code><p>Use the answer column for the correct letter. For diagrams, include the CSV and an images/ folder in a ZIP (3 MB maximum). The key stays hidden until submission.</p>
 <a href="template.csv" download>Download CSV template ↓</a><p><a href="/image-template.csv" download>Image CSV template ↓</a></p><p><a href="/visual-reasoning.zip" download>10-question example ZIP ↓</a></p><hr><p>For a two-hour test, enter 120 minutes. Each save adds a separate paper to your library.</p><button id="demo">Load sample instead</button></aside></div>`;
 function update(){ $('local-preview').innerHTML=draft.bank.map((q,i)=>reviewDiagrams({...q,order:[0,1,2,3]},i,draft.media)).join('');$('status').textContent=draft.name+' · '+draft.bank.length+' questions available';$('count').max=draft.bank.length;$('save').disabled=false }
 update();
 $('demo').onclick=()=>{draft={name:'AFCAT-style practice',bank:parse(sample)};$('file').value='';$('count').value=30;$('minutes').value=36;update()};
 const file=$('file');
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  $('save').disabled=true;
  try{
   const {bank,media}=await readUpload(f,{browserPractice:true});
   if(file!==$('file')||file.files[0]!==f)return;
   draft={name:f.name,bank,media};$('count').value=bank.length;$('minutes').value=120;update();$('local-preview').querySelector('details').open=true;
  }catch(e){if(file===$('file')&&file.files[0]===f)$('status').textContent=e.message}
 };
 $('settings').onsubmit=async e=>{
  e.preventDefault();if($('save').disabled)return;
  for(const id of ['count','minutes','plus','minus'])draft[id]=Number($(id).value);
  $('save').disabled=true;
  try{const result=await api('/api/paper',draft);paper={...draft,id:result.id};home()}
  catch{alert('Paper could not be saved. Check available storage and CSV size.');if($('save'))$('save').disabled=false}
 };
}
function ready(){
 app.innerHTML='<section><strong>BEFORE YOU BEGIN</strong><h1>Take Exam</h1>'+info()+'<p>Select an option to move ahead. Use the numbered buttons to revisit answers. Skipped questions earn zero. Your paper submits automatically at zero.</p><p>Keep this tab open. Reloading clears your attempt.</p><div class="row">'+homeButton+'<button class="primary" onclick="start()">Start exam →</button></div></section>';
}
function shuffle(a){
 a=a.slice();
 for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a;
}
function start(){
 qs=shuffle(paper.bank).slice(0,paper.count).map(q=>({...q,order:shuffle([0,1,2,3]),pick:null}));
 started=Date.now();end=started+paper.minutes*60000;
 timer=setInterval(tick,250);show(0);
}
function clock(s){return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':')}
function tick(){
 const left=Math.ceil((end-Date.now())/1000);
 if(left<=0){finish(true);return false}
 $('time').textContent=clock(left);$('time').className=left<=60?'bad':'';return true;
}
const answered=()=>qs.filter(q=>q.pick!==null).length;
function show(i){
 pos=i;const q=qs[i],n=answered();
 app.innerHTML=`<section class="exam">
 <div class="row examtop"><strong>QUESTION ${i+1} OF ${qs.length}</strong><output id="time"></output></div>
 <progress value="${n}" max="${qs.length}"></progress>
 <h2>${safe(q.text)}</h2>
 ${diagram(q.image,"Question "+(i+1),paper.media)}${examOptions(q,(k,content,figure)=>`<button class="option ${figure?'with-figure':''} ${q.pick===k?'chosen':''}" aria-pressed="${q.pick===k}" onclick="choose(${k})">${content}</button>`,paper.media)}
 <div class="controls"><button onclick="show(pos-1)" ${i?'':'disabled'}>← Previous</button>
 <button onclick="choose(null,true)">Clear answer</button>
 <button class="mark" onclick="markNext()">⚑ ${q.flag?'Remove flag':'Mark for Review & Next'}</button>
 <button class="skip" onclick="skipNext()">Skip →</button>
 <button class="next" onclick="advance()">${i===qs.length-1?'Final review':'Next →'}</button></div>
 <small>Choosing an answer advances automatically. Skip keeps an existing answer. Clear answer removes it.</small>
 </section>
 <aside><div class="row"><h2>${n} of ${qs.length} answered</h2><button class="primary" onclick="review()">Review & submit</button></div>
 <div class="legend"><span>🟢 Answered</span><span>🟠 Flagged (${qs.filter(x=>x.flag).length})</span><span>🔵 Skipped</span><span>○ Unanswered</span></div>
 <div class="grid">${qs.map((x,j)=>`<button class="${x.flag?'flagged':''} ${x.pick!==null?'chosen':x.skipped?'passed':''} ${i===j?'current':''}" onclick="show(${j})">${j+1}</button>`).join('')}</div></aside>`;
 tick();window.scrollTo(0,0);
}
function choose(k,clear=false){if(!tick())return;qs[pos].pick=k;qs[pos].skipped=false;if(clear)show(pos);else advance()}
function markNext(){const q=qs[pos];q.flag=!q.flag;if(q.flag)advance();else show(pos)}
function skipNext(){if(qs[pos].pick===null)qs[pos].skipped=true;advance()}
function advance(){if(pos+1<qs.length)show(pos+1);else{show(pos);if(timer)review()}}
function review(){
 const links=fn=>qs.map((q,i)=>fn(q)?`<button onclick="box.close();show(${i})">${i+1}</button>`:'').join('')||'None';
 $('summary').innerHTML=`${answered()} answered · ${qs.length-answered()} unanswered. Timer running.
 <br><b>Flagged</b><br>${links(q=>q.flag)}<br><b>Unanswered</b><br>${links(q=>q.pick===null)}${qs.some(q=>q.image||q.optionImages)?qs.map((q,i)=>reviewDiagrams(q,i,paper.media)).join(''):''}`;
 box.showModal();
}
// Hosted practice is private to this browser profile. Local Node keeps its database.
const hosted=true;
async function api(url,body){
 if(hosted){
  const prefix='flightdeck:v1:';
  if(body){
   const kind=url.slice(5),id=kind==='paper'?crypto.randomUUID():body.id;
   const row={...body,id,kind,created:Date.now()};
   if(kind==='attempt')row.score=+row.qs.reduce((s,q)=>s+(q.pick===null?0:q.pick===q.key?row.plus:-row.minus),0).toFixed(2);
   localStorage.setItem(prefix+id,JSON.stringify(row));
   return {id};
  }
  if(url==='/api/list')return Object.keys(localStorage).filter(k=>k.startsWith(prefix))
   .map(k=>JSON.parse(localStorage.getItem(k))).filter(r=>r&&/^[a-f0-9-]{32,36}$/.test(r.id)).sort((a,b)=>b.created-a.created);
  return JSON.parse(localStorage.getItem(prefix+url.split('/').pop()));
 }
 const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 if(!r.ok){
  let message='Server error';
  try{const detail=await r.json();if(typeof detail==='string')message=detail}catch{}
  throw Error(message);
 }
 return r.json();
}
const read=id=>api('/api/item/'+id);
const date=t=>new Date(t).toLocaleString();
async function archive(attempts){
 app.innerHTML=`<section><div class="row"><h1>${attempts?'Attempt history':'Saved papers'}</h1>${homeButton}</div><div id="records">Loading…</div></section>`;
 const el=$('records');
 try{
 const rows=(await api('/api/list')).filter(x=>x.kind===(attempts?'attempt':'paper'));
 el.innerHTML=rows.map(x=>`<article class="row"><div><b>${safe(x.name)}</b><br><small>${date(x.created)} · ${x.count} questions · ${attempts?clock(x.seconds)+' used':x.minutes+' min'}</small></div>
 ${attempts?`<b>${x.score} / ${+(x.plus*x.count).toFixed(2)}</b><button onclick="openRecord('${x.id}',1)">Review attempt</button>`:`<button onclick="openRecord('${x.id}',0)">Questions & key</button><button class="primary" onclick="openRecord('${x.id}',2)">Take exam</button>`}</article>`).join('')||'<p>No records yet.</p>';
 }catch{el.textContent='Unable to load records. Check storage availability.'}
}
async function openRecord(id,mode){
 try{
 const r=await read(id);
 if(mode===1){if(r.paperId)r.media=(await read(r.paperId))?.media;return results(r)}
 if(mode===2){paper=r;return ready()}
 app.innerHTML=`<section><button onclick="archive(0)">← Saved papers</button><h1>${safe(r.name)}</h1>${r.bank.map((q,i)=>`<article><b>${i+1}. ${safe(q.text)}</b>${diagram(q.image,'Question '+(i+1),r.media)}${q.opts.map((v,j)=>`<div class="${j===q.key?'good':''}">${letters[j]}. ${safe(v)} ${diagram(q.optionImages?.[j],'Option '+letters[j],r.media)} ${j===q.key?'✓ Correct':''}</div>`).join('')}${q.explanation?'<p>'+safe(q.explanation)+'</p>':''}</article>`).join('')}</section>`;
 }catch{alert('Could not open record. Please retry.')}
}
let pending;
function finish(timeout){
 if(!timer)return;
 clearInterval(timer);timer=null;box.close();$('diagram-viewer')?.close();
 const {name,count,minutes,plus,minus}=paper;
 pending={id:Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),name,count,minutes,plus,minus,qs,paperId:paper.id||null,timeout:timeout||Date.now()>=end,seconds:Math.min(minutes*60,Math.floor((Date.now()-started)/1000))};
 results({...pending,media:paper.media});saveAttempt();
}
async function saveAttempt(){
 const el=$('receipt');el.textContent='Saving attempt…';
 try{await api('/api/attempt',pending);el.textContent='Saved to attempt history';pending=null}
 catch{el.innerHTML='<span class="bad">Not saved. Stay on this page.</span> <button onclick="saveAttempt()">Retry save</button>'}
}
function results(r){
 const correct=r.qs.filter(q=>q.pick===q.key).length,wrong=r.qs.filter(q=>q.pick!==null&&q.pick!==q.key).length;
 app.innerHTML=`<section><strong>${r.timeout?'TIME UP · AUTO-SUBMITTED':'EXAM SUBMITTED'}</strong>
 <h1>Score &nbsp; ${+(correct*r.plus-wrong*r.minus).toFixed(2)} / ${+(r.count*r.plus).toFixed(2)}</h1>
 <div class="bank row"><b>${correct} correct</b><b>${wrong} wrong</b><b>${r.count-correct-wrong} skipped</b><b>${clock(r.seconds)} used</b></div>
 <p id="receipt"></p><div class="row">${homeButton}<button onclick="archive(1)">Attempt history</button><button onclick="print()">Print results</button><button class="primary" onclick="${(typeof r.paperId==="string"&&/^[a-f0-9-]{36}$/.test(r.paperId))?"openRecord('"+r.paperId+"',2)":"paper=demoPaper;ready()"}">Try again</button></div></section>
 <section><h2>Answer review · ${safe(r.name)}</h2>${r.qs.map((q,i)=>`<article><b>${i+1}. ${safe(q.text)}</b> ${q.flag?'⚑':''}${diagram(q.image,'Question '+(i+1),r.media)}
 <p>${q.pick===null?'Skipped · 0':q.pick===q.key?'Correct · +'+r.plus:'Wrong · −'+r.minus}</p>
 ${q.order.map((k,j)=>`<div class="${k===q.key?'good':k===q.pick?'bad':''}">${letters[j]}. ${safe(q.opts[k])} ${diagram(q.optionImages?.[k],'Option '+letters[j],r.media)} ${k===q.pick?' • Your answer':''} ${k===q.key?' ✓ Correct':''}</div>`).join('')}${q.explanation?'<p>'+safe(q.explanation)+'</p>':''}</article>`).join('')}</section>`;
 window.scrollTo(0,0);
}
window.onbeforeunload=e=>{if(timer||pending){e.preventDefault();e.returnValue=''}};
async function boot(){
 const [core,upload,view]=await Promise.all([import('./core.js'),import('./upload.js'),import('./media-view.js')]);
 parse=core.parseCsv;readUpload=upload.readUpload;({diagram,examOptions,reviewDiagrams}=view);
 demoPaper={name:'AFCAT-style practice',bank:parse(sample),count:30,minutes:36,plus:3,minus:1};paper=demoPaper;
 if(hosted)document.querySelector('nav span').textContent='Saved in this browser only';
 try{const last=(await api('/api/list')).find(x=>x.kind==='paper');if(last)paper=await read(last.id);home()}
 catch(error){if(hosted){saved=false;home();return}app.innerHTML='<section><h1>Unable to load Flight Deck</h1><p>'+safe(error.message)+'</p><p>For a local copy, run npm start and open its local address. For a hosted copy, check the deployment settings.</p><button onclick="boot()">Retry</button></section>'}
}
boot();
