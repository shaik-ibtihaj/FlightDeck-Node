import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {ZipWriter,TextReader,Uint8ArrayWriter} from '@zip.js/zip.js';
import {PGlite} from '@electric-sql/pglite';
import sharp from 'sharp';
import {parseCsv,validatePaper} from '../public/core.js';
import {inspectImage} from '../public/media-format.js';
import {readUpload} from '../public/upload.js';
import {validateMedia} from '../lib/media.js';
import {expectedSample,samples} from './sample-papers.js';

const read=path=>readFileSync(path,'utf8');
async function sample(){
 const {file}=samples[2],{bank,media}=await expectedSample(file,readFileSync('public/'+file));
 const paper=validatePaper({bank,name:'Mixed practice',count:bank.length,minutes:20,plus:3,minus:1});
 await validateMedia(media,bank);
 return {...paper,media};
}

test('Mixed sample covers text, image and combined options across all thirty complete questions',async()=>{
 const {bank,media}=await sample();
 assert.equal(bank.map(q=>'ABCD'[q.key]).join(''),samples[2].answers);
 assert.equal(bank.length,30);
 assert.ok(bank.every(q=>q.text&&q.explanation&&q.opts.length===4));
 assert.ok(bank.slice(0,15).every(q=>!q.image&&!q.optionImages&&q.opts.every(Boolean)));
 assert.ok(bank.slice(15,20).every(q=>q.opts.every(v=>v==='')&&q.optionImages.every(Boolean)));
 assert.ok(bank.slice(20,25).every(q=>q.image&&!q.optionImages&&q.opts.every(Boolean)));
 assert.ok(bank[25].optionImages.every(Boolean)&&!bank[25].image);
 assert.ok(bank[26].image&&bank[26].opts.every(Boolean));
 assert.ok(bank[27].image&&bank[27].optionImages.every(Boolean));
 assert.deepEqual(bank[28].opts.map(Boolean),[true,false,true,true]);
 assert.deepEqual(bank[28].optionImages.map(Boolean),[false,true,true,false]);
 assert.ok(bank[29].image&&bank[29].opts.every(Boolean)&&bank[29].optionImages.every(Boolean));
 assert.equal(Object.keys(media).length,36);
});

test('ZIP intake rejects missing references, misplaced files, duplicate CSVs and size limits before saving',async()=>{
 const csv='question,A,B,C,D,answer,question_image\nLook,a,b,c,d,B,images/q.png';
 async function pack(files){
  const writer=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false});
  for(const [name,text] of files)await writer.add(name,new TextReader(text));
  return new File([await writer.close()],'paper.zip');
 }
 await assert.rejects(readUpload(await pack([['questions.csv',csv]])),/Question 1: The question image could not be found/);
 await assert.rejects(readUpload(await pack([['nested/questions.csv',csv]])),/root CSV/);
 await assert.rejects(readUpload(await pack([['one.csv',csv],['two.csv',csv]])),/exactly one/);
 await assert.rejects(readUpload(await pack([['questions.csv',csv],['images/q.png','x'.repeat(500001)]])),/500 KB/);
 await assert.rejects(readUpload(new File([new Uint8Array(3000001)],'paper.zip')),/3 MB/);
 const missingOption='question,A,B,C,D,answer,option_b_image\nLook,a,,c,d,B,images/b.png';
 await assert.rejects(readUpload(await pack([['questions.csv',missingOption]])),/Question 1: The image for Option B could not be found/);
 await assert.rejects(readUpload(await pack([['questions.csv',missingOption],['images/b.png','broken']])),/Question 1: The image for Option B .* cannot be read/);
 await assert.rejects(readUpload(new File([Uint8Array.of(0xff)],'bad.csv')),/UTF-8/);
 const valid='question,A,B,C,D,answer\nOK,a,b,c,d,C';
 assert.equal((await readUpload(await pack([['questions.csv',valid]]))).bank[0].key,2);
 const repeated='question,A,B,C,D,answer,option_a_image\nChoose,,b,c,d,A,images/q1.png\nChoose,,b,c,d,A,images/q2.png';
 assert.equal(parseCsv(repeated).length,2);
 const mixed='question,A,B,C,D,answer,option_a_image,option_b_image\nChoose,,Caption,c,d,B,images/a.png,images/b.png';
 assert.deepEqual(parseCsv(mixed)[0].opts,['','Caption','c','d']);
 assert.throws(()=>parseCsv(mixed.replace('images/a.png','')),/Row 2: Option A is missing/);
 const legacy=valid+'\nOK,A,a,c,d,B';
 await assert.rejects(readUpload(new File([legacy],'legacy.csv')),/Row 3: Options A and B are identical/);
 const selected=Array.from({length:129},(_,i)=>['images/image'+i+'.png','']);
 await assert.rejects(readUpload(await pack(selected)),/128 ZIP entries/);
});

test('Image checks decode all supported formats and reject incorrect identities and damaged files',async()=>{
 const input=sharp({create:{width:64,height:32,channels:3,background:'#123456'}});
 for(const format of ['png','jpeg','webp']){
  const bytes=await input.clone()[format]().toBuffer(),type='image/'+format,id=createHash('sha256').update(bytes).digest('hex');
  const asset={type,data:bytes.toString('base64')};assert.equal(inspectImage(bytes),type);
  await validateMedia({[id]:asset},[{image:id}]);
  await assert.rejects(validateMedia({[id]:{...asset,type:'image/gif'}},[{image:id}]));
  await assert.rejects(validateMedia({[id]:asset},[]));
  const short=bytes.subarray(0,40),hash=createHash('sha256').update(short).digest('hex');
  await assert.rejects(validateMedia({[hash]:{type,data:short.toString('base64')}},[{image:hash}]));
 }
});

test('PostgreSQL migration upgrades existing data, enforces RLS, rolls back failures and retains historical diagrams',async()=>{
 const db=await PGlite.create();
 try{
  await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;");
  for(const name of ['001_schema','002_operations'])await db.exec(read('supabase/migrations/'+name+'.sql'));
  const owner=randomUUID(),other=randomUUID(),paper=randomUUID(),attempt=randomUUID(),legacy=randomUUID();
  await db.query('insert into auth.users(id) values($1),($2)',[owner,other]);
  await db.exec('set role authenticated');
  const identity=id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  const rpc=async(name,args)=>(await db.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args)).rows[0].result;
  const mediaCount=async()=>(await db.query('select count(*)::int as n from public.exam_media')).rows[0].n;
  const data=await sample();
  await identity(owner);
  const textPaper={name:'Text paper',count:1,minutes:20,plus:3,minus:1,
   bank:parseCsv('question,A,B,C,D,answer\nHow many days in a week?,Five,Six,Seven,Eight,C')};
  await rpc('fd_save_paper',[legacy,textPaper]);
  const legacyAttempt=randomUUID();await rpc('fd_start_attempt',[legacyAttempt,legacy]);
  const visualOnly={...data,count:1,bank:[data.bank[15]],media:undefined};
  await assert.rejects(rpc('fd_save_paper',[paper,visualOnly]),/Four distinct nonempty options are required/);
  await db.exec('reset role');await db.exec(read('supabase/migrations/003_visual_questions.sql'));
  await db.exec(read('supabase/migrations/004_question_validation.sql'));
  await db.exec(read('supabase/tests/security.sql'));
  await db.exec('set role authenticated');await identity(owner);
  assert.equal((await rpc('fd_start_attempt',[legacyAttempt,legacy])).snapshot[0].text,textPaper.bank[0].text);
  for(const {file,answers} of samples.slice(0,2)){
   const {bank}=await expectedSample(file,readFileSync('public/'+file));
   const csvId=randomUUID();
   await rpc('fd_save_paper',[csvId,{...textPaper,name:file,count:bank.length,bank}]);
   const {rows}=await db.query('select question_text,correct_answer,explanation from public.questions where paper_id=$1 order by question_order',[csvId]);
   assert.deepEqual(rows.map(q=>q.question_text),bank.map(q=>q.text));
   assert.deepEqual(rows.map(q=>q.explanation),bank.map(q=>q.explanation));
   assert.equal(rows.map(q=>'ABCD'[q.correct_answer]).join(''),answers);
   for(const wrong of [false,true]){
    const csvAttemptId=randomUUID(),active=await rpc('fd_start_attempt',[csvAttemptId,csvId]);
    const picks=active.snapshot.map((q,i)=>({pick:wrong&&i===0?(q.key+1)%4:q.key,flag:false,seconds:1}));
    assert.equal((await rpc('fd_progress',[csvAttemptId,picks,1,0,true])).total_score,bank.length*3-(wrong?4:0));
   }
  }
  await rpc('fd_save_paper',[paper,data]);
  const duplicate=structuredClone(data.bank[15]);
  duplicate.optionImages[3]=duplicate.optionImages[0];
  await assert.rejects(rpc('fd_save_paper',[paper,{...visualOnly,bank:[duplicate]}]),/Question 1: Options A and D are identical/);
  duplicate.optionImages[3]='';
  await assert.rejects(rpc('fd_save_paper',[paper,{...visualOnly,bank:[duplicate]}]),/Question 1: Option D is missing/);
  const imagePromptBank=structuredClone(data.bank);
  imagePromptBank[15].text='';
  await rpc('fd_save_paper',[paper,{...data,bank:imagePromptBank,media:undefined}]);
  const count=Object.keys(data.media).length;
  assert.equal(await mediaCount(),count);
  await rpc('fd_save_paper',[paper,{...data,media:undefined,description:'Edited after reopening'}]);
  const saved=(await db.query('select option_a,option_b,option_c,option_d,option_images from public.questions where paper_id=$1 order by question_order',[paper])).rows;
  assert.deepEqual(saved.map(q=>[q.option_a,q.option_b,q.option_c,q.option_d]),data.bank.map(q=>q.opts));
  assert.deepEqual(saved.map(q=>q.option_images),data.bank.map(q=>q.optionImages??null));
  assert.equal(await mediaCount(),count);
  const invalid={...data,media:{...data.media},bank:data.bank.map(q=>({...q}))};
  invalid.bank[0].image='f'.repeat(64);
  await assert.rejects(rpc('fd_save_paper',[paper,invalid]),/missing/);
  assert.equal(await mediaCount(),count);
  const failedPaper=randomUUID();
  await assert.rejects(rpc('fd_save_paper',[failedPaper,invalid]),/missing/);
  assert.equal((await db.query('select id from public.question_papers where id=$1',[failedPaper])).rows.length,0);
  assert.equal(await mediaCount(),count);
  const active=await rpc('fd_start_attempt',[attempt,paper]);
  for(const q of active.snapshot){
   const original=data.bank.find(x=>x.text===q.text&&x.image===q.image);
   assert.deepEqual(q.optionImages,original.optionImages);
   assert.deepEqual(q.order.toSorted(),[0,1,2,3]);
   assert.equal(q.key,original.key);assert.equal(q.image,original.image);
  }
  assert.equal(await mediaCount(),2*count);
  await identity(other);assert.equal(await mediaCount(),0);
  await assert.rejects(rpc('fd_save_paper',[randomUUID(),{...data,media:{}}]),/missing/);
  await assert.rejects(db.query('delete from public.exam_media'),/permission denied/);
  await identity(owner);
  const answers=active.snapshot.map((q,i)=>({pick:i===0?(q.key+1)%4:q.key,flag:i===0,seconds:2}));
  const result=await rpc('fd_progress',[attempt,answers,2,0,true]);assert.equal(result.total_score,86);
  await rpc('fd_save_paper',[paper,textPaper]);await rpc('fd_delete_paper',[paper]);
  assert.equal(await mediaCount(),count);
  const [hash,asset]=Object.entries(data.media)[0];
  const stored=(await db.query('select bytes from public.exam_media where attempt_id=$1 and hash=$2',[attempt,hash])).rows[0];
  assert.equal(Buffer.from(stored.bytes).toString('base64'),asset.data);
  assert.deepEqual((await db.query('select snapshot from public.exam_attempts where id=$1',[attempt])).rows[0].snapshot,result.snapshot);
  await rpc('fd_delete_attempt',[attempt]);assert.equal(await mediaCount(),0);
  await rpc('fd_import',['visual-history','attempt',{...data,qs:active.snapshot.map((q,i)=>({...q,...answers[i]})),seconds:12}]);
  assert.equal(await mediaCount(),count);
  await rpc('fd_delete_data',[]);assert.equal(await mediaCount(),0);
 }finally{await db.close()}
});

