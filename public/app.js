import {escapeHtml as e,parseCsv,validatePaper,statistics,clock,Outbox} from './core.js';

const $=id=>document.getElementById(id),app=$('app'),letters='ABCD';
const S={user:null,profile:null,papers:[],attempts:[],view:'dashboard',attempt:null,answers:[],position:0,revision:0,offset:0,dirty:false,saving:false,wantSubmit:false,editor:null,importRecords:[],epoch:0};
let interval,saveTimeout,lastViewed=performance.now(),box;
const stamp=value=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const pct=value=>`${Number(value||0).toFixed(1)}%`;
const btn=(action,label,id='',cls='')=>`<button class="${cls}" data-action="${action}" data-id="${e(id)}">${label}</button>`;
const empty=(title,message,action='')=>`<section class="empty"><h2>${e(title)}</h2><p>${e(message)}</p>${action}</section>`;
const stat=(label,value)=>`<div class="card stat"><span>${e(label)}</span><strong>${e(value)}</strong></div>`;
const heading=(title,detail='',actions='')=>`<div class="heading"><div><h1>${e(title)}</h1>${detail?`<p>${e(detail)}</p>`:''}</div><div class="actions">${actions}</div></div>`;
function toast(message,error=false){const node=document.createElement('div');node.className='toast'+(error?' error':'');node.textContent=message;$('toasts').append(node);setTimeout(()=>node.remove(),error?10000:5500)}
function confirmAction(message,phrase=''){
 const dialog=$('confirmation');$('confirmation-message').textContent=message;$('confirmation-input').value='';$('confirmation-label').hidden=!phrase;$('confirmation-phrase').textContent=phrase?`Type ${phrase} to continue`:'';
 dialog.returnValue='';dialog.showModal();
 dialog.querySelector('form').onsubmit=event=>{if(event.submitter?.value==='confirm'&&phrase&&$('confirmation-input').value!==phrase){event.preventDefault();toast(`Type ${phrase} exactly to confirm.`,true)}};
 return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'&&(!phrase||$('confirmation-input').value===phrase)),{once:true}));
}
async function api(path,{method='GET',data,keepalive=false}={}){
 const epoch=S.epoch;
 let response;try{response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:data!==undefined?{'Content-Type':'application/json'}:{},...(data!==undefined?{body:JSON.stringify(data)}:{}),keepalive})}catch{throw Error('You are offline or the connection failed. Your queued changes are retained. Retry when connected.')}
 let result;try{result=await response.json()}catch{throw Error('The server returned an unexpected response. Please retry.')}
 if(epoch!==S.epoch)throw Error('The account changed while this request was running. Please retry.');
 if(!response.ok){if(response.status===401&&S.user)resetPrivate();throw Error(result.error||'The request failed. Please retry.')}
 return result;
}
function theme(value){document.documentElement.dataset.theme=value;try{localStorage.setItem('fd:theme',value)}catch{}}
try{theme(localStorage.getItem('fd:theme')||'light')}catch{}
function queue(id,value){try{box.put(id,value);return true}catch{toast('Local recovery storage is unavailable or full. Keep this tab open until cloud saving succeeds.',true);return false}}
function resetPrivate(clear=false){
 if(clear)try{box?.clear()}catch{}
 clearInterval(interval);clearTimeout(saveTimeout);S.epoch++;S.user=null;S.profile=null;S.papers=[];S.attempts=[];S.attempt=null;S.answers=[];S.editor=null;S.importRecords=[];S.dirty=false;S.saving=false;S.wantSubmit=false;box=null;
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();document.body.classList.remove('exam-mode');$('account-menu').replaceChildren();$('navigation').replaceChildren();landing();
 $('preview-content').replaceChildren();$('review-content').replaceChildren();$('preview-title').textContent='Question preview';$('confirmation-message').textContent='';$('confirmation-input').value='';$('toasts').replaceChildren();
}
<<<<<<< HEAD
function broadcast(){try{localStorage.setItem('fd:auth-event',crypto.randomUUID())}catch{}}
function accountMenu(){
 const name=S.profile?.full_name||'Student',avatar=S.profile?.avatar_url||'';let image='';
 try{const url=new URL(avatar);if(url.protocol==='https:'&&/(^|\.)googleusercontent\.com$/.test(url.hostname))image=`<img class="avatar" src="${e(url.href)}" alt="" referrerpolicy="no-referrer">`}catch{}
 $('account-menu').innerHTML=`<details class="profile-menu"><summary>${image||`<span class="avatar">${e(name.slice(0,1).toUpperCase())}</span>`}<span>${e(name.split(' ')[0])} ▾</span></summary><div class="profile-panel"><b>${e(name)}</b><small>${e(S.user.email)}</small>${btn('settings','Profile and settings')}${btn('logout','Logout')}</div></details>`;
=======
function setup(){
 let draft={...paper};
 app.innerHTML=`<div class="row"><h1>Upload Questions and Time</h1>${homeButton}</div>
 <div class="layout"><section><form id="settings">
 <label for="file">Question paper with answer key</label><input type="file" id="file" accept=".csv,text/csv">
 <div class="bank" id="status" role="status"></div>
 <div class="fields"><label>Questions to draw<input required type="number" min="1" id="count" value="${paper.count}"></label>
 <label>Time in minutes<input required type="number" min="1" max="1440" id="minutes" value="${paper.minutes}"></label>
 <label>Marks per correct<input required type="number" min="0.01" step="0.01" id="plus" value="${paper.plus}"></label>
 <label>Penalty per wrong<input required type="number" min="0" step="0.01" id="minus" value="${paper.minus}"></label></div>
 <button class="primary" id="save">Save paper & return</button></form></section>
 <aside><h2>Prepare a paper</h2><p>Use a comma-separated CSV with these columns in order.</p><code>question,A,B,C,D,answer</code><p>Enter the correct letter in the last column. The key stays hidden until submission.</p>
 <a href="template.csv" download>Download CSV template ↓</a><hr><p>For a two-hour test, enter 120 minutes. Each save adds a separate paper to your library.</p><button id="demo">Load sample instead</button></aside></div>`;
 function update(){ $('status').textContent=draft.name+' · '+draft.bank.length+' questions available';$('count').max=draft.bank.length;$('save').disabled=false }
 update();
 $('demo').onclick=()=>{draft={name:'AFCAT-style practice',bank:parse(sample)};$('file').value='';$('count').value=30;$('minutes').value=36;update()};
 const file=$('file');
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  $('save').disabled=true;
  try{
   const bank=parse(await f.text());
   if(file!==$('file')||file.files[0]!==f)return;
   draft={name:f.name,bank};$('count').value=bank.length;$('minutes').value=120;update();
  }catch(e){if(file===$('file')&&file.files[0]===f)$('status').textContent=e.message}
 };
 $('settings').onsubmit=async e=>{
  e.preventDefault();if($('save').disabled)return;
  for(const id of ['count','minutes','plus','minus'])draft[id]=Number($(id).value);
  $('save').disabled=true;
  try{const result=await api('/api/paper',draft);paper={...draft,id:result.id};home()}
  catch{alert('Paper could not be saved. Check available storage and CSV size.');if($('save'))$('save').disabled=false}
 };
>>>>>>> 7b56808450f07fc9529cb9e07ecfb19c95d9e7c1
}
function navigation(){
 const entries=[['dashboard','Dashboard'],['take','Take Exam'],['upload','Upload Questions'],['papers','My Question Papers'],['history','Attempt History'],['analytics','Performance Analytics'],['settings','Profile and Settings']];
 $('navigation').innerHTML=entries.map(([action,label])=>btn(action,label,'',S.view===action?'active':'')).join('');accountMenu();
}
function landing(configured=true){
 app.innerHTML=`<div class="landing"><div class="eyebrow">A clear route to your next result</div><h1>Your preparation.<br>Your progress. Your flight deck.</h1><p>Build your own question library, practise under exam conditions, and understand your performance — wherever you study.</p><div class="actions"><button class="google" data-action="login" ${configured?'':'disabled'}><span class="google-mark" aria-hidden="true">G</span>Continue with Google</button><a class="button" href="/practice">Try public browser practice →</a></div>${configured?'':'<p class="muted">Cloud sign-in is being configured. Public browser practice is available now.</p>'}<small>No new password. Just your Google account.</small></div><div class="features"><div class="card"><div class="feature-number">01 / YOUR LIBRARY</div><h3>Private question papers</h3><p>Upload your CSV papers and keep your own study collection.</p></div><div class="card"><div class="feature-number">02 / EXAM CONDITIONS</div><h3>Timed mock exams</h3><p>Shuffled questions, clear navigation, and a reliable countdown.</p></div><div class="card"><div class="feature-number">03 / REAL INSIGHT</div><h3>Performance analytics</h3><p>Review your answers and see where your practice is paying off.</p></div><div class="card"><div class="feature-number">04 / ANY DEVICE</div><h3>Pick up where you left off</h3><p>Your personal papers and results follow your account.</p></div></div><div class="privacy"><h3>A personal space for your preparation</h3><p>Your papers, answers, and results are private to your account. Google sign-in requests your name, email, and profile picture only. Flight Deck does not request Gmail or Google Drive access. Existing browser records stay separate unless you choose to import them.</p></div>`;
}
async function pages(path){let all=[],chunk;do{chunk=await api(path+'?offset='+all.length);all.push(...chunk)}while(chunk.length===100);return all}
async function loadData(){
 const epoch=S.epoch,[profile,papers,attempts]=await Promise.all([api('/api/profile'),pages('/api/papers'),pages('/api/attempts')]);
 if(epoch!==S.epoch||!S.user)return false;S.profile=profile;S.papers=papers;S.attempts=attempts;theme(profile.preferences?.theme||'light');navigation();return true;
}
async function session(){
 const data=await api('/api/session');
 if(!data.user){resetPrivate();landing(data.configured);return}
 if(S.user?.id===data.user.id){if(['dashboard','papers','take','history','analytics'].includes(S.view)&&await loadData())render();return}
 resetPrivate();S.user=data.user;
 try{box=new Outbox(localStorage,data.user.id)}catch{const memory={getItem(key){return this[key]??null},setItem(key,value){this[key]=value},removeItem(key){delete this[key]}};box=new Outbox(memory,data.user.id);toast('Browser recovery storage is unavailable. Keep the examination tab open until saved.',true)}
 // A new account must never load another account's recovery cache.
 try{for(const key of Object.keys(localStorage))if(key.startsWith('fd:user:')&&!key.startsWith(box.prefix))localStorage.removeItem(key)}catch{}
 app.innerHTML='<div class="loading" role="status">Loading your private workspace…</div>';
 if(await loadData()){render('dashboard');if(box.entries().length)toast('Unsynced changes are available. Use Retry sync to recover them.')}
}
function render(view=S.view){
 if(!S.user)return landing();S.view=view;document.body.classList.toggle('exam-mode',view==='exam');navigation();
 const views={dashboard:dashboard,take:()=>papersView(true),papers:papersView,upload:uploadView,history:historyView,analytics:analyticsView,settings:settingsView,exam:examView,result:resultView,import:importView};
 (views[view]||dashboard)();app.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
}
function syncNotice(){let count=0;try{count=box.entries().filter(([,item])=>item.kind!=='recovery').length}catch{}return count?`<div class="notice">${count} change${count===1?'':'s'} awaiting cloud sync. ${btn('retry-sync','Retry sync')}</div>`:''}
function historyTable(rows){return `<div class="table-wrap"><table><thead><tr><th>Paper</th><th>Date</th><th>Score</th><th>Accuracy</th><th>Status</th><th>Action</th></tr></thead><tbody>${rows.map(a=>`<tr><td>${e(a.paper_title)}${a.is_imported?' <span class="badge">Imported</span>':''}</td><td>${e(stamp(a.started_at))}</td><td>${a.status==='completed'?`${e(a.total_score)} / ${e(a.maximum_score)}`:'—'}</td><td>${a.status==='completed'?pct(a.accuracy):'—'}</td><td>${a.status==='in_progress'?'In progress':'Completed'}</td><td>${btn('open-attempt',a.status==='in_progress'?'Resume':'Review',a.id)} ${btn('delete-attempt','Delete',a.id,'danger')}</td></tr>`).join('')}</tbody></table></div>`}
function dashboard(){
 const stats=statistics(S.attempts,S.papers),done=S.attempts.filter(a=>a.status==='completed');
 app.innerHTML=heading(`Welcome, ${(S.profile.full_name||'Student').split(' ')[0]}.`,'Your next good result starts with focused practice.',btn('upload','Upload a paper','','primary'))+syncNotice()+`<div class="stats">${stat('Saved question papers',stats.papers)}${stat('Examinations completed',stats.attempts)}${stat('Average score',done.length?pct(stats.average):'—')}${stat('Average accuracy',done.length?pct(stats.accuracy):'—')}${stat('Best performance',done.length?pct(stats.best):'—')}${stat('Total practice time',clock(stats.seconds))}</div><section><div class="row"><h2>Recent examinations</h2>${btn('history','View all history')}</div>${S.attempts.length?historyTable(S.attempts.slice(0,6)):'<div class="empty"><h3>Your first examination is ahead of you.</h3><p>Upload a CSV paper, then start a timed attempt. Your results will appear here.</p></div>'}</section><div class="notice">Browser practice records are kept separate from your private account. ${btn('import','Review local records')}</div>`;
}
function papersView(take=false){
 app.innerHTML=heading(take?'Choose your examination':'My question papers','Your private library, available across your devices.',btn('upload','Upload questions','','primary'))+syncNotice()+`<div class="filters"><label>Search papers<input id="paper-search" type="search" placeholder="Search by name or subject"></label><label>Subject<select id="subject-filter"><option value="">All subjects</option>${[...new Set(S.papers.map(p=>p.subject).filter(Boolean))].map(subject=>`<option>${e(subject)}</option>`).join('')}</select></label></div><div id="paper-list"></div>`;filterPapers();
}
function filterPapers(){
 const term=($('paper-search')?.value||'').toLowerCase(),subject=$('subject-filter')?.value||'';
 const rows=S.papers.filter(p=>(p.title+' '+p.subject).toLowerCase().includes(term)&&(!subject||p.subject===subject));
 $('paper-list').innerHTML=rows.length?`<div class="paper-grid">${rows.map(p=>`<section class="card"><div class="row"><span class="badge">${e(p.subject||'General practice')}</span><small>${e(new Date(p.updated_at).toLocaleDateString())}</small></div><h2>${e(p.title)}</h2><p>${e(p.description)}</p><div class="details"><span>${p.total_questions} questions</span><span>${p.duration_minutes} minutes</span><span>+${e(p.positive_marks)} / −${e(p.negative_marks)}</span></div><div class="actions">${btn('start', 'Start exam',p.id,'primary')}${btn('edit','Edit / rename',p.id)}${btn('duplicate','Duplicate',p.id)}${btn('delete-paper','Delete',p.id,'danger')}</div></section>`).join('')}</div>`:empty('No papers here yet',term||subject?'Try another search or subject.':'Upload a CSV paper to begin.',btn('upload','Upload questions','','primary'));
}
function uploadView(){
 const draft=S.editor||{id:crypto.randomUUID(),name:'',description:'',subject:'',count:30,minutes:S.profile.preferences?.minutes||36,plus:S.profile.preferences?.plus||3,minus:S.profile.preferences?.minus??1,bank:[]};S.editor=draft;
 app.innerHTML=heading(draft.editing?'Edit question paper':'Upload questions','Preview your questions and configure your examination before saving.')+`<div class="layout"><section><form id="paper-form"><label>Question paper CSV<input id="csv-file" type="file" accept=".csv,text/csv"></label><div id="upload-status" class="notice">${draft.bank.length?`${draft.bank.length} questions ready to save.`:'Choose a CSV file (up to 1 MB and 500 questions).'}</div><div class="fields"><label class="full">Examination name<input name="name" required maxlength="180" value="${e(draft.name)}"></label><label>Subject<input name="subject" maxlength="100" value="${e(draft.subject)}"></label><label>Questions to draw<input name="count" type="number" min="1" max="500" required value="${e(draft.count)}"></label><label>Duration in minutes<input name="minutes" type="number" min="1" max="1440" required value="${e(draft.minutes)}"></label><label>Marks per correct answer<input name="plus" type="number" min="0.01" max="10000" step="0.01" required value="${e(draft.plus)}"></label><label>Penalty per wrong answer<input name="minus" type="number" min="0" max="10000" step="0.01" required value="${e(draft.minus)}"></label><label class="full">Description<textarea name="description" maxlength="2000">${e(draft.description)}</textarea></label></div><p id="paper-error" class="error" role="alert"></p><div class="actions"><button class="primary" type="submit">Save question paper</button>${btn('preview-editor','Preview all questions')}</div></form></section><section><h2>Prepare your paper</h2><p>Use the original Flight Deck CSV columns:</p><code>question,A,B,C,D,answer</code><p>You can add an optional final <code>explanation</code> column. Put the original correct letter A–D in the answer column. Quote fields containing commas or line breaks.</p><a class="button" href="/template.csv" download>Download CSV template ↓</a><p class="notice">Questions and options shuffle when you start. A saved attempt keeps its own snapshot, so editing or deleting this paper will not change past results.</p><div id="question-count"></div></section></div><section><h2>Question editor</h2><p>Edit the questions below. Changes are validated when saving.</p><div id="question-editor"></div></section>`;editorQuestions();
}
function editorQuestions(){
 $('question-editor').innerHTML=S.editor.bank.map((q,i)=>`<details class="question-editor"><summary>${i+1}. ${e(q.text.slice(0,110))}</summary><div class="fields"><label class="full">Question<textarea data-question="${i}" data-field="text" maxlength="4000">${e(q.text)}</textarea></label>${q.opts.map((v,j)=>`<label>Option ${letters[j]}<input data-question="${i}" data-option="${j}" maxlength="2000" value="${e(v)}"></label>`).join('')}<label>Correct answer<select data-question="${i}" data-field="key">${[0,1,2,3].map(k=>`<option value="${k}" ${q.key===k?'selected':''}>${letters[k]}</option>`).join('')}</select></label><label class="full">Explanation<textarea data-question="${i}" data-field="explanation" maxlength="4000">${e(q.explanation||'')}</textarea></label></div></details>`).join('');
}
function preview(bank,title='Question preview'){
 $('preview-title').textContent=title;$('preview-content').innerHTML=bank.map((q,i)=>`<article class="answer-review"><h3>${i+1}. ${e(q.text)}</h3>${q.opts.map((v,j)=>`<div class="answer-line ${q.key===j?'correct':''}">${letters[j]}. ${e(v)} ${q.key===j?'✓ Correct':''}</div>`).join('')}${q.explanation?`<p>${e(q.explanation)}</p>`:''}</article>`).join('');$('preview-dialog').showModal();
}
async function savePaper(event){
 event.preventDefault();const form=event.target,values=Object.fromEntries(new FormData(form));
 let paper;try{paper=validatePaper({...S.editor,...values})}catch(error){$('paper-error').textContent=error.message;return}
 Object.assign(S.editor,paper);const payload={id:S.editor.id,paper};queue('paper:'+payload.id,{kind:'paper',payload});
 const button=form.querySelector('[type=submit]');button.disabled=true;button.textContent='Saving…';
 try{await api('/api/papers',{method:'POST',data:payload});box.remove('paper:'+payload.id);S.editor=null;if(await loadData()){render('papers');toast('Question paper saved to your private library.')}}
 catch(error){if($('paper-error'))$('paper-error').textContent=error.message;toast(error.message,true)}finally{if(button.isConnected){button.disabled=false;button.textContent='Save question paper'}}
}
async function editPaper(id,duplicate=false){
 const p=await api('/api/papers/'+id);S.editor={id:duplicate?crypto.randomUUID():p.id,name:p.title+(duplicate?' (copy)':''),description:p.description,subject:p.subject,count:p.total_questions,minutes:p.duration_minutes,plus:Number(p.positive_marks),minus:Number(p.negative_marks),bank:p.bank,editing:!duplicate};render('upload');
}
function accountTime(){return Date.now()+S.offset}
function recordTime(){if(S.answers[S.position])S.answers[S.position].seconds+=Math.max(0,Math.floor((performance.now()-lastViewed)/1000));lastViewed=performance.now()}
function persistAttempt(){return queue('attempt:'+S.attempt.id,{kind:'progress',id:S.attempt.id,answers:S.answers,revision:S.revision,position:S.position,submit:S.wantSubmit})}
function changed(){S.dirty=true;S.revision=Math.max(Date.now(),S.revision+1);persistAttempt();clearTimeout(saveTimeout);saveTimeout=setTimeout(()=>flush().catch(error=>toast(error.message,true)),500);saveStatus('Changes queued…')}
function saveStatus(message){if($('save-state'))$('save-state').textContent=message}
function preserveRecovery(attempt,answers){
 if(Array.isArray(answers)&&answers.length===attempt.draft_answers.length&&answers.some((answer,i)=>answer.pick!==attempt.draft_answers[i].pick||answer.flag!==attempt.draft_answers[i].flag))queue('recovery:'+attempt.id,{kind:'recovery',id:attempt.id,answers,created:new Date().toISOString()});
}
async function startExam(paperId){
 if(S.attempt?.status==='in_progress'){if(await confirmAction('An examination is already open. Return to that examination?'))render('exam');return}
 const paper=S.papers.find(p=>p.id===paperId);if(!paper)return;
 if(!await confirmAction(`Start “${paper.title}”? You will have ${paper.duration_minutes} minutes. The deadline continues if you close or refresh the page.`))return;
 const payload={id:crypto.randomUUID(),paper_id:paperId};queue('start:'+payload.id,{kind:'start',payload});
 const result=await api('/api/attempts',{method:'POST',data:payload});box.remove('start:'+payload.id);useAttempt(result);
}
function useAttempt(result){
 clearInterval(interval);S.attempt=result.attempt;S.offset=result.serverTime-Date.now();S.answers=structuredClone(S.attempt.draft_answers);S.revision=Number(S.attempt.revision);S.position=Math.min(S.attempt.position,S.answers.length-1);S.wantSubmit=false;S.dirty=false;S.saving=false;
 const pending=box.get('attempt:'+S.attempt.id);
 if(S.attempt.status==='completed'){preserveRecovery(S.attempt,pending?.answers);box.remove('attempt:'+S.attempt.id);render('result');return}
 if(pending&&pending.revision>S.revision&&pending.answers.length===S.answers.length){S.answers=pending.answers;S.revision=pending.revision;S.position=Math.min(pending.position,S.answers.length-1);S.wantSubmit=!!pending.submit;S.dirty=true}
 lastViewed=performance.now();render('exam');interval=setInterval(tick,250);
 if(S.dirty)flush().catch(error=>toast(error.message,true));
}
function examView(){
 if(!S.attempt)return render('dashboard');const q=S.attempt.snapshot[S.position],answer=S.answers[S.position],answered=S.answers.filter(a=>a.pick!==null).length;
 app.innerHTML=`<section><div class="exam-top"><div><b>QUESTION ${S.position+1} OF ${S.answers.length}</b><br><small>${e(S.attempt.paper_title)}</small></div><output id="exam-time" class="timer" aria-label="Time remaining"></output></div><div class="question-text">${e(q.text)}</div>${q.order.map((k,j)=>`<button class="option ${answer.pick===k?'chosen':''}" aria-pressed="${answer.pick===k}" data-action="choose" data-id="${k}" ${S.wantSubmit?'disabled':''}><b>${letters[j]}</b><span>${e(q.opts[k])}</span>${answer.pick===k?'<span aria-label="Selected">✓</span>':''}</button>`).join('')}<div class="controls"><button data-action="previous" ${S.position===0?'disabled':''}>← Previous</button>${btn('clear','Clear Answer')}${btn('mark',answer.flag?'⚑ Remove Review Flag':'⚑ Mark for Review','','mark')}${btn('skip','Skip →','','skip')}${btn('next',S.position===S.answers.length-1?'Final review':'Next →')}</div><div class="row"><small>Choosing an answer advances automatically. Skip keeps existing answers.</small>${btn('review','Review and Submit','','primary')}</div><div class="saving-status" role="status" id="save-state">${S.dirty?'Changes queued…':'Progress saved'} · Original deadline ${e(stamp(S.attempt.expires_at))}</div><div class="actions">${btn('retry-save','Retry save')}${btn('dashboard','Return to dashboard')}</div></section><section class="palette"><div class="row"><h2>Question navigation</h2><span>${answered} of ${S.answers.length} answered</span></div><div class="legend"><span>✓ Answered</span><span>○ Unanswered</span><span>⚑ Marked for review</span><span>Dashed border: skipped</span><span>Blue outline: current</span></div><div class="question-grid">${S.answers.map((a,i)=>`<button class="${a.pick!==null?'answered':''} ${a.flag?'flagged':''} ${a.skipped?'skipped':''} ${i===S.position?'current':''}" data-action="goto" data-id="${i}" aria-label="Question ${i+1}, ${a.pick!==null?'answered':'unanswered'}${a.flag?', marked for review':''}" ${i===S.position?'aria-current="step"':''}>${i+1}${a.pick!==null?' ✓':''}</button>`).join('')}</div></section>`;tick();
}
function move(index){recordTime();S.position=Math.max(0,Math.min(S.answers.length-1,index));changed();render('exam')}
function tick(){
 if(!S.attempt||S.attempt.status!=='in_progress')return;
 const left=Math.max(0,Math.ceil((Date.parse(S.attempt.expires_at)-accountTime())/1000));
 if($('exam-time')){const label=clock(left);if($('exam-time').textContent!==label)$('exam-time').textContent=label;$('exam-time').setAttribute('aria-live','off');$('exam-time').classList.toggle('urgent',left<=60)}
 if(left===0&&!S.wantSubmit){S.wantSubmit=true;recordTime();persistAttempt();flush(true).catch(error=>toast(error.message,true))}
}
async function flush(submit=false){
 if(!S.attempt||S.attempt.status!=='in_progress'||!S.user)return;
 S.wantSubmit=S.wantSubmit||submit;if(S.saving)return;
 if(!S.dirty&&!S.wantSubmit)return;
 recordTime();S.saving=true;clearTimeout(saveTimeout);persistAttempt();saveStatus(S.wantSubmit?'Submitting examination…':'Saving to cloud…');
 const epoch=S.epoch,target=S.attempt.id,payload={answers:structuredClone(S.answers),revision:S.revision,position:S.position,submit:S.wantSubmit};
 let success=false;
 try{
  const result=await api('/api/attempts/'+target,{method:'PATCH',data:payload});
  if(epoch!==S.epoch||S.attempt?.id!==target)return;success=true;
  if(result.attempt.status==='completed'){preserveRecovery(result.attempt,payload.answers);S.attempt=result.attempt;S.answers=structuredClone(result.attempt.draft_answers);S.dirty=false;S.wantSubmit=false;clearInterval(interval);box.remove('attempt:'+target);render('result');await loadData();toast('Result saved to your private history.');return}
  if(payload.revision===S.revision){
   if(Number(result.attempt.revision)>payload.revision){S.answers=structuredClone(result.attempt.draft_answers);S.revision=Number(result.attempt.revision);toast('Newer progress from another device was loaded. Use one active examination window.',true);if(S.view==='exam')render('exam')}
   S.dirty=false;box.remove('attempt:'+target);saveStatus('Saved to your private account');
  }
 }catch(error){if(epoch===S.epoch){persistAttempt();saveStatus(error.message+' Use Retry save.')}throw error}
 finally{if(epoch===S.epoch){S.saving=false;if(success&&(S.dirty||S.wantSubmit)&&S.attempt?.status==='in_progress')saveTimeout=setTimeout(()=>flush().catch(error=>toast(error.message,true)),250)}}
}
function review(){
 const links=test=>S.answers.map((a,i)=>test(a)?btn('review-goto',String(i+1),i):'').join('')||'<p>None</p>';
 $('review-content').innerHTML=`<p>${S.answers.filter(a=>a.pick!==null).length} answered · ${S.answers.filter(a=>a.pick===null).length} unanswered. The timer keeps running.</p><h3>Marked for review</h3><div class="actions">${links(a=>a.flag)}</div><h3>Unanswered</h3><div class="actions">${links(a=>a.pick===null)}</div>`;$('review-dialog').showModal();
}
<<<<<<< HEAD
function resultView(){
 const a=S.attempt;if(!a||a.status!=='completed')return render('dashboard');
 if($('review-dialog').open)$('review-dialog').close();
 const percent=Number(a.total_score)/Number(a.maximum_score)*100,recovery=box.get('recovery:'+a.id);
 app.innerHTML=heading('Examination results',a.paper_title,btn('history','Attempt history')+btn('print','Print results'))+`<section><div class="eyebrow">${a.is_imported?'Imported historical result':'Completed and saved'}</div><div class="result-score">${e(a.total_score)} <small>/ ${e(a.maximum_score)}</small></div><p>${pct(percent)} score · ${pct(a.accuracy)} accuracy</p><div class="stats">${stat('Correct answers',a.correct_answers)}${stat('Incorrect answers',a.incorrect_answers)}${stat('Skipped questions',a.skipped_questions)}${stat('Negative marks deducted',(a.incorrect_answers*Number(a.negative_marks)).toFixed(2))}${stat('Time spent',clock(a.duration_seconds))}${stat('Average time / question',(a.duration_seconds/a.total_questions).toFixed(1)+' sec')}</div>${a.is_imported?'<p class="notice">Imported from browser storage. Scores were recalculated from the imported snapshot; this is not a server-timed attempt.</p>':''}<div class="actions">${a.paper_id?btn('start','Try this paper again',a.paper_id,'primary'):''}${btn('dashboard','Dashboard')}</div></section><section><h2>Question-by-question review</h2>${a.snapshot.map((q,i)=>{
 const answer=a.draft_answers[i],correct=answer.pick===q.key,marks=answer.pick===null?0:correct?Number(a.positive_marks):-Number(a.negative_marks);
 return `<article class="answer-review"><h3>${i+1}. ${e(q.text)} ${answer.flag?'⚑':''}</h3><p>${answer.pick===null?'Skipped':correct?'Correct':'Incorrect'} · ${marks>0?'+':''}${marks} marks</p>${q.order.map((k,j)=>`<div class="answer-line ${k===q.key?'correct':k===answer.pick?'incorrect':''}">${letters[j]}. ${e(q.opts[k])} ${k===answer.pick?'• Your answer':''} ${k===q.key?'✓ Correct answer':''}</div>`).join('')}${q.explanation?`<p><b>Explanation:</b> ${e(q.explanation)}</p>`:''}</article>`;
 }).join('')}</section>`;
 if(recovery)app.insertAdjacentHTML('afterbegin',`<section class="notice"><h2>Offline changes retained for your review</h2><p>Some choices reached the server after submission or the original deadline. The official result uses the last accepted cloud answers. Your unsynced choices are kept separately on this device so you can export them before logging out.</p><div class="actions">${btn('export-recovery','Export offline answer backup')}${btn('dismiss-recovery','Discard this local backup','','danger')}</div></section>`);
}
function historyView(){app.innerHTML=heading('Attempt history','Your examination snapshots and results are private to this account.',btn('take','Take an exam','','primary'))+syncNotice()+(S.attempts.length?`<section>${historyTable(S.attempts)}</section>`:empty('A clean slate','Completed examinations and resumable attempts will appear here.'))}
function trend(values,label,dates){
 if(!values.length)return '<p>No completed examinations yet.</p>';
 const min=Math.min(0,...values),max=Math.max(100,...values),point=(v,i)=>`${45+(values.length===1?245:i/(values.length-1)*490)},${175-(v-min)/(max-min||1)*145}`;
 const curve=globalThis.d3?.line?`<path class="trend" d="${globalThis.d3.line()(values.map((v,i)=>point(v,i).split(',').map(Number)))}"/>`:`<polyline class="trend" points="${values.map(point).join(' ')}"/>`;
 return `<svg class="chart" role="img" aria-label="${e(label)}" viewBox="0 0 570 220"><title>${e(label)}</title><path class="axis" d="M45 20V175H540"/><text x="5" y="25">${max.toFixed(0)}%</text><text x="5" y="180">${min.toFixed(0)}%</text>${curve}${values.map((v,i)=>{const [cx,cy]=point(v,i).split(',');return `<circle cx="${cx}" cy="${cy}" r="4"><title>${e(stamp(dates[i]))}: ${pct(v)}</title></circle>`}).join('')}<text x="45" y="205">${e(new Date(dates[0]).toLocaleDateString())}</text><text x="430" y="205">${e(new Date(dates.at(-1)).toLocaleDateString())}</text></svg>`;
}
function analyticsView(){
 const done=S.attempts.filter(a=>a.status==='completed').sort((a,b)=>Date.parse(a.submitted_at)-Date.parse(b.submitted_at));
 if(!done.length){app.innerHTML=heading('Performance analytics')+empty('Your progress starts with one attempt','Complete an examination to see real score trends, accuracy, subject performance, and time analysis.',btn('take','Choose an exam','','primary'));return}
 const recent=done.slice(-20),subjects=new Map(),days=new Map();let correct=0,wrong=0,skipped=0;
 for(const a of done){const name=a.subject||'General practice',items=subjects.get(name)||[];items.push(a);subjects.set(name,items);const day=new Date(a.submitted_at).toLocaleDateString();days.set(day,(days.get(day)||0)+1);correct+=a.correct_answers;wrong+=a.incorrect_answers;skipped+=a.skipped_questions}
 const all=correct+wrong+skipped,dates=recent.map(a=>a.submitted_at),stats=statistics(done);
 app.innerHTML=heading('Performance analytics','Based on your completed examinations. Imported records are labelled in history.')+`<div class="stats">${stat('Average score',pct(stats.average))}${stat('Best performance',pct(stats.best))}${stat('Average accuracy',pct(stats.accuracy))}</div><div class="two-columns"><section class="chart-card"><h2>Score trend</h2><p>Most recent ${recent.length} examinations</p>${trend(recent.map(a=>Number(a.total_score)/Number(a.maximum_score)*100),'Score percentage over time',dates)}</section><section class="chart-card"><h2>Accuracy trend</h2><p>Correct answers as a percentage of attempted questions</p>${trend(recent.map(a=>Number(a.accuracy)),'Accuracy percentage over time',dates)}</section></div><div class="two-columns"><section><h2>Answer breakdown</h2><svg class="chart" viewBox="0 0 550 160" role="img" aria-label="${correct} correct, ${wrong} incorrect, ${skipped} skipped"><rect class="bar" x="0" y="20" width="${correct/all*540}" height="35"/><rect class="bar-wrong" x="${correct/all*540}" y="20" width="${wrong/all*540}" height="35"/><rect class="bar-skipped" x="${(correct+wrong)/all*540}" y="20" width="${skipped/all*540}" height="35"/><text x="0" y="90">Correct: ${correct}</text><text x="180" y="90">Incorrect: ${wrong}</text><text x="370" y="90">Skipped: ${skipped}</text></svg><h3>Time management</h3><p>Total: ${clock(stats.seconds)}. Average: ${(stats.seconds/done.reduce((s,a)=>s+a.total_questions,0)).toFixed(1)} seconds per question.</p><p>Most recent score: ${pct(Number(done.at(-1).total_score)/Number(done.at(-1).maximum_score)*100)}.</p></section><section><h2>Subject-wise performance</h2><div class="table-wrap"><table><thead><tr><th>Subject</th><th>Attempts</th><th>Average score</th><th>Accuracy</th></tr></thead><tbody>${[...subjects].map(([name,items])=>{const stats=statistics(items);return `<tr><td>${e(name)}</td><td>${items.length}</td><td>${pct(stats.average)}</td><td>${pct(stats.accuracy)}</td></tr>`}).join('')}</tbody></table></div></section></div><section><h2>Practice frequency</h2><div class="table-wrap"><table><thead><tr><th>Date</th><th>Completed examinations</th></tr></thead><tbody>${[...days].reverse().slice(0,30).map(([day,count])=>`<tr><td>${e(day)}</td><td>${count}</td></tr>`).join('')}</tbody></table></div></section><section><h2>Time per examination</h2><div class="table-wrap"><table><thead><tr><th>Paper</th><th>Time spent</th><th>Seconds / question</th></tr></thead><tbody>${recent.toReversed().map(a=>`<tr><td>${e(a.paper_title)}</td><td>${clock(a.duration_seconds)}</td><td>${(a.duration_seconds/a.total_questions).toFixed(1)}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function settingsView(){
 const profile=S.profile,prefs=profile.preferences||{};
 app.innerHTML=heading('Profile and settings','Manage your study preferences and personal data.')+`<div class="two-columns"><section><h2>Your account</h2><p>${e(S.user.email)}</p><p>Account created ${e(stamp(profile.created_at))}</p><p>${S.papers.length} saved papers · ${S.attempts.filter(a=>a.status==='completed').length} completed examinations</p><form id="profile-form"><div class="fields"><label class="full">Full name<input name="full_name" required maxlength="180" value="${e(profile.full_name)}"></label><label>Appearance<select name="theme"><option value="light" ${prefs.theme==='dark'?'':'selected'}>Light mode</option><option value="dark" ${prefs.theme==='dark'?'selected':''}>Dark mode</option></select></label><label>Default duration (minutes)<input name="minutes" type="number" min="1" max="1440" value="${e(prefs.minutes||36)}" required></label><label>Default positive marks<input name="plus" type="number" min="0.01" max="10000" step="0.01" value="${e(prefs.plus||3)}" required></label><label>Default negative marks<input name="minus" type="number" min="0" max="10000" step="0.01" value="${e(prefs.minus??1)}" required></label></div><button type="submit" class="primary">Save preferences</button></form></section><section><h2>Your data, your choice</h2><p>Export your private papers, questions, examination snapshots, and answers as JSON.</p><div class="actions">${btn('export','Export my examination records')}${btn('import','Review and import browser records')}${btn('logout','Logout')}</div><hr><h3>Delete personal application data</h3><p>This permanently removes your papers, results, recovery cache, and profile from Flight Deck. Your Google account is unaffected. Your Supabase sign-in identity remains so you can sign in again; ask the site administrator if you also want that identity removed.</p>${btn('delete-data','Delete my Flight Deck data','','danger')}</section></div>`;
}
function importView(){
 S.importRecords=[];try{for(const key of Object.keys(localStorage).filter(k=>k.startsWith('flightdeck:v1:'))){try{const record=JSON.parse(localStorage.getItem(key));if(record&&['paper','attempt'].includes(record.kind))S.importRecords.push({key,record})}catch{}}}catch{toast('Browser storage is unavailable.',true)}
 app.innerHTML=heading('Review local browser records','Nothing is imported automatically. Select only records that belong to you.')+`<div class="notice">You are importing into <b>${e(S.user.email)}</b>. Browser practice records are not linked to Google accounts. Check each record before continuing. Original browser records will be preserved.</div><section><label>Or load a browser-record backup JSON (up to 5 MB)<input id="legacy-json-file" type="file" accept=".json,application/json"></label><p>Use Export browser practice records on the original website or device to transfer records between domains.</p><div id="legacy-record-list">${legacyList()}</div></section>`;
}
function legacyList(){return S.importRecords.length?`<form id="import-form">${S.importRecords.map(({record},i)=>`<div class="local-record"><label><input type="checkbox" name="record" value="${i}">${e(record.name||'Untitled record')} <span class="badge">${record.kind==='paper'?'Question paper':'Historical attempt'}</span></label><small>${e(record.count)} questions · ${e(record.minutes)} minutes</small>${btn('preview-local','Review questions and answers',i)}</div>`).join('')}<div class="actions"><button type="submit" class="primary">Import selected records to my account</button></div></form>`:'<h2>No compatible browser records found</h2><p>Use the original browser and website domain, or choose an exported JSON backup above.</p>'}
async function importSelected(event){
 event.preventDefault();const selected=new FormData(event.target).getAll('record').map(Number);if(!selected.length)return toast('Select at least one record.',true);
 if(!await confirmAction(`Import ${selected.length} selected records into ${S.user.email}? Only import records you own.`))return;
 const button=event.target.querySelector('[type=submit]');button.disabled=true;
 try{for(const index of selected){const {key,record}=S.importRecords[index];await api('/api/import',{method:'POST',data:{source_key:key,record}})}if(await loadData()){render('dashboard');toast('Selected records imported. Duplicate imports were skipped.')}}catch(error){toast(error.message+' Completed imports are safe to retry.',true)}finally{button.disabled=false}
}
async function retrySync(){
 for(const [key,entry] of box.entries()){
  if(entry.kind==='paper')await api('/api/papers',{method:'POST',data:entry.payload});
  else if(entry.kind==='start')await api('/api/attempts',{method:'POST',data:entry.payload});
  else if(entry.kind==='progress'){
   if(S.attempt?.id===entry.id){await flush(entry.submit);continue}
   await api('/api/attempts/'+entry.id,{method:'PATCH',data:{answers:entry.answers,revision:entry.revision,position:entry.position,submit:entry.submit}});
  }else continue;box.remove(key);
=======
// Hosted practice is private to this browser profile. Local Node keeps its database.
const hosted=!['localhost','127.0.0.1'].includes(location.hostname);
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
>>>>>>> 7b56808450f07fc9529cb9e07ecfb19c95d9e7c1
 }
 if(await loadData()){if(!['exam','result'].includes(S.view))render();toast('Your queued changes have synchronized.')}
}
<<<<<<< HEAD
async function logout(){
 if(S.attempt?.status==='in_progress'&&S.dirty)try{await flush()}catch{}
 let unsaved=0;try{unsaved=box.entries().length}catch{}
 if(unsaved&&!await confirmAction('There are unsynced changes. Logging out clears private recovery data on this device. Cancel and use Retry sync to preserve them, or confirm to discard those changes.'))return;
 await api('/api/auth/logout',{method:'POST',data:{}});resetPrivate(true);broadcast();toast('You have been signed out.');
=======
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
>>>>>>> 7b56808450f07fc9529cb9e07ecfb19c95d9e7c1
}
async function action(name,id){
 if(name==='login'){const data=await api('/api/auth/login',{method:'POST',data:{}});location.assign(data.url);return}
 if(!S.user)return;
 if(['dashboard','take','papers','history','analytics','settings','import'].includes(name))return render(name);
 if(name==='upload'){S.editor=null;return render('upload')}
 if(name==='logout')return logout();
 if(name==='retry-sync')return retrySync();
 if(name==='edit'||name==='duplicate')return editPaper(id,name==='duplicate');
 if(name==='delete-paper'){if(await confirmAction('Delete this question paper? Completed examination snapshots and results will be preserved.')){await api('/api/papers/'+id,{method:'DELETE',data:{}});if(await loadData())render('papers')}return}
 if(name==='delete-attempt'){if(await confirmAction('Permanently delete this examination attempt and its answer history?')){await api('/api/attempts/'+id,{method:'DELETE',data:{}});if(await loadData())render('history')}return}
 if(name==='preview-editor')return preview(S.editor.bank);
 if(name==='preview-local'){const record=S.importRecords[Number(id)]?.record;if(record)return preview(record.kind==='paper'?record.bank:record.qs,record.name);return}
 if(name==='close-preview')return $('preview-dialog').close();
 if(name==='start')return startExam(id);
 if(name==='open-attempt'){if(S.dirty)await flush();return useAttempt(await api('/api/attempts/'+id))}
 if(name==='print')return window.print();
 if(name==='export-recovery'){const data={attempt:S.attempt,recovery:box.get('recovery:'+S.attempt.id)},url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='flight-deck-offline-answers.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return}
 if(name==='dismiss-recovery'){if(await confirmAction('Discard the local offline answer backup? The cloud result will be kept.')){box.remove('recovery:'+S.attempt.id);render('result')}return}
 if(name==='export'){
  toast('Preparing your private export…');const data={version:3,exported_at:new Date().toISOString(),user_id:S.user.id};
  for(const table of ['profiles','question_papers','questions','exam_attempts','attempt_answers']){data[table]=[];let offset=0;do{const page=await api(`/api/export?table=${table}&offset=${offset}`);data[table].push(...page.rows);offset=page.nextOffset}while(offset!==null)}
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='flight-deck-export.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Your private export is ready.');return;
 }
 if(name==='delete-data'){if(await confirmAction('Permanently delete all your Flight Deck papers, attempts, answers, profile and local recovery data? This cannot be undone.','DELETE MY DATA')){await api('/api/account/data',{method:'DELETE',data:{confirm:'DELETE MY DATA'}});resetPrivate(true);broadcast();toast('Your Flight Deck application data has been deleted.')}return}
 if(!S.attempt||S.attempt.status!=='in_progress')return;
 if(name==='close-review')return $('review-dialog').close();
 if(name==='review-goto'){$('review-dialog').close();return move(Number(id))}
 if(name==='review')return review();
 if(name==='submit'){$('review-dialog').close();return flush(true)}
 if(name==='retry-save')return flush(S.wantSubmit);
 if(S.wantSubmit)return toast('Submission is pending. Use Retry save to finish.',true);
 if(accountTime()>=Date.parse(S.attempt.expires_at))return tick();
 if(name==='goto')return move(Number(id));
 if(name==='previous')return move(S.position-1);
 if(name==='next'){if(S.position===S.answers.length-1)return review();return move(S.position+1)}
 if(name==='choose'){S.answers[S.position].pick=Number(id);S.answers[S.position].skipped=false;if(S.position===S.answers.length-1){changed();render('exam');return review()}return move(S.position+1)}
 if(name==='clear'){S.answers[S.position].pick=null;S.answers[S.position].skipped=false;changed();return render('exam')}
 if(name==='mark'){S.answers[S.position].flag=!S.answers[S.position].flag;if(!S.answers[S.position].flag){changed();return render('exam')}return move(S.position===S.answers.length-1?S.position:S.position+1)}
 if(name==='skip'){S.answers[S.position].skipped=S.answers[S.position].pick===null;return move(S.position===S.answers.length-1?S.position:S.position+1)}
}
<<<<<<< HEAD
document.addEventListener('click',event=>{
 const target=event.target.closest('[data-action]');if(!target||target.disabled)return;event.preventDefault();
 const name=target.dataset.action;target.disabled=true;
 Promise.resolve(action(name,target.dataset.id)).catch(error=>toast(error.message,true)).finally(()=>{if(target.isConnected)target.disabled=false});
});
document.addEventListener('submit',event=>{
 if(event.target.id==='paper-form'){savePaper(event).catch(error=>toast(error.message,true));return}
 if(event.target.id==='import-form'){importSelected(event).catch(error=>toast(error.message,true));return}
 if(event.target.id==='profile-form'){
  event.preventDefault();const values=Object.fromEntries(new FormData(event.target)),preferences={theme:values.theme,minutes:Number(values.minutes),plus:Number(values.plus),minus:Number(values.minus)};
  api('/api/profile',{method:'PATCH',data:{full_name:values.full_name,preferences}}).then(profile=>{S.profile=profile;theme(profile.preferences.theme);navigation();toast('Preferences saved.')}).catch(error=>toast(error.message,true));
 }
});
document.addEventListener('input',event=>{
 const target=event.target;if(target.id==='paper-search')return filterPapers();
 if(target.dataset.question!==undefined&&S.editor){const q=S.editor.bank[Number(target.dataset.question)];if(target.dataset.option!==undefined)q.opts[Number(target.dataset.option)]=target.value;else q[target.dataset.field]=target.dataset.field==='key'?Number(target.value):target.value}
});
document.addEventListener('change',async event=>{
 if(event.target.id==='subject-filter')return filterPapers();
 if(event.target.id==='legacy-json-file'){
  const file=event.target.files[0];if(!file)return;
  try{if(file.size>5_000_000||!file.name.toLowerCase().endsWith('.json'))throw Error('Choose a JSON backup up to 5 MB.');const data=JSON.parse(await file.text());if(data.format!=='flight-deck-browser-v1'||!Array.isArray(data.records)||data.records.length>500||data.records.some(item=>!item||typeof item.key!=='string'||!item.key.startsWith('flightdeck:v1:')||!item.record||!['paper','attempt'].includes(item.record.kind)))throw Error('This is not a valid Flight Deck browser backup.');S.importRecords=data.records;$('legacy-record-list').innerHTML=legacyList();toast('Backup loaded. Review and select records before importing.')}catch(error){toast(error.message,true)}return;
 }
 if(event.target.id==='csv-file'){
  const file=event.target.files[0];if(!file)return;
  try{if(!/\.csv$/i.test(file.name)||file.size>1_000_000)throw Error('Choose a CSV file of 1 MB or smaller.');S.editor.bank=parseCsv(await file.text());S.editor.count=S.editor.bank.length;if(!$('paper-form').elements.name.value)$('paper-form').elements.name.value=file.name.replace(/\.csv$/i,'');$('paper-form').elements.count.value=S.editor.count;$('upload-status').textContent=`${S.editor.bank.length} valid questions ready. Review them before saving.`;editorQuestions()}catch(error){$('upload-status').textContent=error.message;toast(error.message,true)}
 }
});
window.addEventListener('online',()=>{if(S.user)retrySync().catch(error=>toast(error.message,true))});
window.addEventListener('offline',()=>{if(S.user)toast('You are offline. Examination changes are queued on this device.',true)});
window.addEventListener('storage',event=>{if(event.key==='fd:auth-event'){resetPrivate(true);session().catch(error=>toast(error.message,true))}});
window.addEventListener('pageshow',event=>{if(event.persisted){resetPrivate();session().catch(error=>toast(error.message,true))}});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&S.attempt?.status==='in_progress'){recordTime();changed();flush().catch(()=>{})}
 else if(!document.hidden)session().catch(error=>toast(error.message,true));
});
window.addEventListener('beforeunload',event=>{if(S.dirty){persistAttempt();event.preventDefault();event.returnValue=''}});
if(new URLSearchParams(location.search).has('auth_error')){toast('Google sign-in failed or expired. Please try again.',true);history.replaceState(null,'','/')}
session().catch(error=>{resetPrivate();toast(error.message,true)});
=======
let pending;
function finish(timeout){
 if(!timer)return;
 clearInterval(timer);timer=null;box.close();
 const {name,count,minutes,plus,minus}=paper;
 pending={id:Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),name,count,minutes,plus,minus,qs,paperId:paper.id||null,timeout:timeout||Date.now()>=end,seconds:Math.min(minutes*60,Math.floor((Date.now()-started)/1000))};
 results(pending);saveAttempt();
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
 <section><h2>Answer review · ${safe(r.name)}</h2>${r.qs.map((q,i)=>`<article><b>${i+1}. ${safe(q.text)}</b> ${q.flag?'⚑':''}
 <p>${q.pick===null?'Skipped · 0':q.pick===q.key?'Correct · +'+r.plus:'Wrong · −'+r.minus}</p>
 ${q.order.map((k,j)=>`<div class="${k===q.key?'good':k===q.pick?'bad':''}">${letters[j]}. ${safe(q.opts[k])} ${k===q.pick?' • Your answer':''} ${k===q.key?' ✓ Correct':''}</div>`).join('')}</article>`).join('')}</section>`;
 window.scrollTo(0,0);
}
window.onbeforeunload=e=>{if(timer||pending){e.preventDefault();e.returnValue=''}};
async function boot(){
 if(hosted)document.querySelector('nav span').textContent='Saved in this browser only';
 try{const last=(await api('/api/list')).find(x=>x.kind==='paper');if(last)paper=await read(last.id);home()}
 catch(error){if(hosted){saved=false;home();return}app.innerHTML='<section><h1>Unable to load Flight Deck</h1><p>'+safe(error.message)+'</p><p>For a local copy, run npm start and open its local address. For a hosted copy, check the deployment settings.</p><button onclick="boot()">Retry</button></section>'}
}
boot();
>>>>>>> 7b56808450f07fc9529cb9e07ecfb19c95d9e7c1
