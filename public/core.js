export const LIMITS=Object.freeze({bytes:1_000_000,questions:500,text:4000,option:2000});
export const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const clock=seconds=>{const n=Math.max(0,Math.floor(seconds));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':')};
const text=(value,max,label,optional=false)=>{if(typeof value!=='string'||(!optional&&!value.trim())||value.length>max||value.includes('\0'))throw Error(`${label} must contain ${optional?'0':'1'}–${max} characters.`);return value.trim()};
const imageColumns=['question_image',...['a','b','c','d'].map(k=>'option_'+k+'_image')];
const letters='ABCD';
export const imageId=value=>typeof value==='string' && /^[0-9a-f]{64}$/.test(value);
export const imagePath=value=>typeof value==='string' && /^(?:images\/)?[\w -][\w .-]{0,120}\.(?:png|jpe?g|webp)$/i.test(value);
export function validateQuestions(bank,validImage=imageId,labels){
 if(!Array.isArray(bank)||!bank.length||bank.length>LIMITS.questions)throw Error('Include between 1 and 500 questions.');
 const seen=new Map();
 return bank.map((q,i)=>{
  const label=labels?.[i]??`Question ${i+1}`;
  if(!q||typeof q!=='object')throw Error(`${label}: The question is invalid.`);
  const image=q.image??'', images=q.optionImages??['','','',''];
  if(image!==''&&!validImage(image))throw Error(`${label}: The question image reference is invalid.`);
  if(!Array.isArray(images)||images.length!==4)throw Error(`${label}: Include one image slot for each option A through D.`);
  if(!Array.isArray(q.opts)||q.opts.length!==4)throw Error(`${label}: Include four options, A through D.`);
  if(typeof q.text==='string'&&!q.text.trim()&&!image)throw Error(`${label}: Required question text is missing.`);
  const question=text(q.text,LIMITS.text,`${label}: Question text`,Boolean(image));
  const options=new Map();
  const opts=q.opts.map((value,j)=>{
   const name=`Option ${letters[j]}`,ref=images[j];
   if(ref!==''&&!validImage(ref))throw Error(`${label}: ${name} has an invalid image reference.`);
   if(typeof value==='string'&&!value.trim()&&!ref)throw Error(`${label}: ${name} is missing. Add text or an image.`);
   const cleaned=text(value,LIMITS.option,`${label}: ${name} text`,Boolean(ref));
   const signature=JSON.stringify([cleaned.toLowerCase(),ref]);
   if(options.has(signature))throw Error(`${label}: Options ${options.get(signature)} and ${letters[j]} are identical.`);
   options.set(signature,letters[j]);
   return cleaned;
  });
  const signature=JSON.stringify([question.toLowerCase().replace(/\s+/g,' '),image,
   images.some(Boolean)?[...options.keys()].sort():null]);
  if(seen.has(signature))throw Error(`${label}: This duplicates ${seen.get(signature).toLowerCase()}.`);
  seen.set(signature,label);
  if(!Number.isInteger(q.key)||q.key<0||q.key>3)throw Error(`${label}: The correct answer must be A, B, C or D.`);
  return {...(image?{image}:{}),...(images.some(Boolean)?{optionImages:images}:{}),text:question,opts,key:q.key,explanation:text(q.explanation??'',4000,`${label}: Explanation`,true)};
 });
}
export function parseCsv(raw){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>LIMITS.bytes)throw Error('CSV files must be 1 MB or smaller.');
 const rows=[];let row=[],field='',quoted=false,closed=false,rowStart=1,line=1;
 const source=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')+'\n';
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(quoted){
   if(c==='"'){if(source[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}
   else{field+=c;if(c==='\n')line++}
   continue;
  }
  if(c==='"'){if(field||closed)throw Error(`Row ${rowStart}: Quote the entire field and double any quotation marks inside it.`);quoted=true}
  else if(c===','||c==='\n'){
   row.push(field.trim());field='';
   if(c==='\n'){
    if(row.length>1||row[0]||closed)rows.push({values:row,label:`Row ${rowStart}`});
    line++;rowStart=line;row=[];
   }
   closed=false;
  }
  else{if(closed&&!/\s/.test(c))throw Error(`Row ${rowStart}: Remove text after the closing quotation mark or put it inside the quoted field.`);if(!closed)field+=c}
 }
 if(quoted)throw Error(`Row ${rowStart}: Add the missing closing quotation mark.`);
 const header=rows.shift()?.values.map(v=>v.toLowerCase())||[];
 const required=['question','a','b','c','d','answer'],allowed=[...required,'explanation',...imageColumns];
 if(required.some(k=>!header.includes(k))||header.some(k=>!allowed.includes(k))||new Set(header).size!==header.length)throw Error('Include question,A,B,C,D,answer exactly once. Check the template for optional headers.');
 return validateQuestions(rows.map(({values,label})=>{
  if(values.length!==header.length)throw Error(`${label}: Expected ${header.length} columns but found ${values.length}. Quote fields that contain commas.`);
  const fields=Object.fromEntries(header.map((key,j)=>[key,values[j]]));
  return {text:fields.question,opts:required.slice(1,5).map(k=>fields[k]),key:'abcd'.indexOf(fields.answer.toLowerCase()),explanation:fields.explanation||'',
   image:fields.question_image||'',optionImages:imageColumns.slice(1).map(k=>fields[k]||'')};
 }),imagePath,rows.map(row=>row.label));
}
export function validatePaper(input){
 if(!input||typeof input!=='object')throw Error('Invalid question paper.');
 const bank=validateQuestions(input.bank);
 const count=Number(input.count),minutes=Number(input.minutes),plus=Number(input.plus),minus=Number(input.minus);
 if(!Number.isInteger(count)||count<1||count>bank.length)throw Error('Questions to draw must be between 1 and the number available.');
 if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('Duration must be 1–1440 whole minutes.');
 if(!Number.isFinite(plus)||plus<0.01||plus>10000||!Number.isFinite(minus)||minus<0||minus>10000)throw Error('Enter valid positive and negative marks (up to 10,000).');
 return {name:text(input.name,180,'Paper name'),subject:text(input.subject??'',100,'Subject',true),description:text(input.description??'',2000,'Description',true),count,minutes,plus:Math.round(plus*100)/100,minus:Math.round(minus*100)/100,bank};
}
export function statistics(attempts,papers=[]){
 const done=attempts.filter(a=>a.status==='completed'),mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:0;
 return {papers:papers.length,attempts:done.length,average:mean(done.map(a=>Number(a.total_score)/Number(a.maximum_score)*100)),accuracy:mean(done.map(a=>Number(a.accuracy))),best:done.length?Math.max(...done.map(a=>Number(a.total_score)/Number(a.maximum_score)*100)):0,seconds:done.reduce((s,a)=>s+Number(a.duration_seconds),0)};
}
export class Outbox{
 constructor(storage,userId){this.storage=storage;this.prefix=`fd:user:${userId}:`}
 put(id,value){this.storage.setItem(this.prefix+id,JSON.stringify(value))}
 get(id){try{return JSON.parse(this.storage.getItem(this.prefix+id))}catch{return null}}
 remove(id){this.storage.removeItem(this.prefix+id)}
 entries(){return Object.keys(this.storage).filter(k=>k.startsWith(this.prefix)).flatMap(k=>{try{return [[k.slice(this.prefix.length),JSON.parse(this.storage.getItem(k))]]}catch{return []}})}
 clear(){for(const [id] of this.entries())this.remove(id)}
}
