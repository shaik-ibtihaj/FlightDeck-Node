import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {ZipReader,ZipWriter,TextReader,Uint8ArrayReader,Uint8ArrayWriter,TextWriter} from '@zip.js/zip.js';
import {PGlite} from '@electric-sql/pglite';
import sharp from 'sharp';
import {parseCsv,validatePaper} from '../public/core.js';
import {inspectImage} from '../public/media-format.js';
import {readUpload} from '../public/upload.js';
import {validateMedia} from '../lib/media.js';

const read=path=>readFileSync(path,'utf8');
async function sample(){
 const zip=new ZipReader(new Uint8ArrayReader(readFileSync('public/visual-reasoning.zip')),{useWebWorkers:false});
 try{
  const entries=await zip.getEntries(),media={},ids=new Map();
  const bank=parseCsv(await entries.find(e=>e.filename==='questions.csv').getData(new TextWriter()));
  for(const entry of entries.filter(e=>e.filename.startsWith('images/'))){
   const bytes=Buffer.from(await entry.getData(new Uint8ArrayWriter()));
   const hash=createHash('sha256').update(bytes).digest('hex');
   ids.set(entry.filename,hash);media[hash]={data:bytes.toString('base64'),type:inspectImage(bytes)};
  }
  for(const q of bank){
   if(q.image){assert.ok(ids.has(q.image));q.image=ids.get(q.image)}
   if(q.optionImages)q.optionImages=q.optionImages.map(ref=>{if(!ref)return '';assert.ok(ids.has(ref));return ids.get(ref)});
  }
  assert.deepEqual(new Set(Object.keys(media)),new Set(bank.flatMap(q=>[q.image,...q.optionImages].filter(Boolean))));
  const paper=validatePaper({bank,name:'Visual reasoning',count:bank.length,minutes:20,plus:3,minus:1});
  await validateMedia(media,bank);
  return {...paper,media};
 }finally{await zip.close()}
}

test('Visual sample has ten questions with four distinct, decodable figure-only answers each',async()=>{
 const {bank}=await sample();
 assert.deepEqual(bank.map(q=>q.key),[2,2,1,3,3,1,2,2,3,2]);
 for(const q of bank){
  assert.ok(q.explanation);
  assert.deepEqual(q.opts,['','','','']);
  assert.equal(q.optionImages.length,4);
  assert.ok(q.optionImages.every(Boolean));
  assert.equal(new Set(q.optionImages).size,4);
 }
 assert.ok(bank.some(q=>!q.text&&q.image&&q.optionImages));
 assert.ok(bank.some(q=>q.text&&!q.image&&q.optionImages));
 const header='question,A,B,C,D,answer,question_image';
 assert.throws(()=>parseCsv(header+',question_image\n,,,,,A,,'));
 assert.throws(()=>parseCsv(header+'\n,a,b,c,d,A,'));
 assert.throws(()=>parseCsv(header+'\nq,a,b,c,d,A,https://example.org/q.png'));
});

test('ZIP intake rejects missing references, misplaced files, duplicate CSVs and size limits before saving',async()=>{
 const csv='question,A,B,C,D,answer,question_image\nLook,a,b,c,d,B,images/q.png';
 async function pack(files){
  const writer=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false});
  for(const [name,text] of files)await writer.add(name,new TextReader(text));
  return new File([await writer.close()],'paper.zip');
 }
 await assert.rejects(readUpload(await pack([['questions.csv',csv]])),/Missing diagram/);
 await assert.rejects(readUpload(await pack([['nested/questions.csv',csv]])),/root CSV/);
 await assert.rejects(readUpload(await pack([['one.csv',csv],['two.csv',csv]])),/exactly one/);
 await assert.rejects(readUpload(await pack([['questions.csv',csv],['images/q.png','x'.repeat(500001)]])),/500 KB/);
 await assert.rejects(readUpload(new File([new Uint8Array(3000001)],'paper.zip')),/3 MB/);
 const valid='question,A,B,C,D,answer\nOK,a,b,c,d,C';
 assert.equal((await readUpload(await pack([['questions.csv',valid]]))).bank[0].key,2);
 const repeated='question,A,B,C,D,answer,option_a_image\nChoose,,b,c,d,A,images/q1.png\nChoose,,b,c,d,A,images/q2.png';
 assert.equal(parseCsv(repeated).length,2);
 const mixed='question,A,B,C,D,answer,option_a_image,option_b_image\nChoose,,Caption,c,d,B,images/a.png,images/b.png';
 assert.deepEqual(parseCsv(mixed)[0].opts,['','Caption','c','d']);
 assert.throws(()=>parseCsv(mixed.replace('images/a.png','')),/option A/);
 const legacy=valid+'\nOK,A,a,c,d,B';
 assert.equal((await readUpload(new File([legacy],'legacy.csv'),{browserPractice:true})).bank.length,2);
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
  await db.exec('reset role');await db.exec(read('supabase/migrations/003_visual_questions.sql'));
  await db.exec(read('supabase/tests/security.sql'));
  await db.exec('set role authenticated');await identity(owner);
  assert.equal((await rpc('fd_start_attempt',[legacyAttempt,legacy])).snapshot[0].text,textPaper.bank[0].text);
  await rpc('fd_save_paper',[paper,data]);
  const count=Object.keys(data.media).length;
  assert.equal(await mediaCount(),count);
  await rpc('fd_save_paper',[paper,{...data,media:undefined,description:'Edited after reopening'}]);
  const saved=(await db.query('select option_a,option_b,option_c,option_d,option_images from public.questions where paper_id=$1 order by question_order',[paper])).rows;
  assert.deepEqual(saved.map(q=>[q.option_a,q.option_b,q.option_c,q.option_d]),data.bank.map(q=>q.opts));
  assert.deepEqual(saved.map(q=>q.option_images),data.bank.map(q=>q.optionImages));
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
  const result=await rpc('fd_progress',[attempt,answers,2,0,true]);assert.equal(result.total_score,26);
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

