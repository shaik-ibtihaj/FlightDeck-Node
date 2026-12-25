import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ZipReader,TextWriter,Uint8ArrayReader,Uint8ArrayWriter} from '@zip.js/zip.js';
import {parseCsv} from '../public/core.js';
import {inspectImage,refsOf} from '../public/media-format.js';

export const samples=[
 {file:'template.csv',answers:'AB'},
 {file:'sample.csv',answers:'ABCDABCDABCDABCDABCDABCDABCDAB'},
 {file:'mixed-question-paper.zip',answers:'BDACBDACBDACDBADCBACCBDADCCABB'},
];

export async function expectedSample(file,bytes){
 if(file.endsWith('.csv'))return {bank:parseCsv(bytes.toString('utf8')),media:{}};
 const zip=new ZipReader(new Uint8ArrayReader(bytes),{useWebWorkers:false});
 try{
  const entries=await zip.getEntries(),media={},ids=new Map();
  const bank=parseCsv(await entries.find(e=>e.filename==='questions.csv').getData(new TextWriter()));
  assert.deepEqual(new Set(entries.map(entry=>entry.filename)),new Set(['questions.csv',...bank.flatMap(refsOf)]));
  for(const entry of entries.filter(e=>e.filename.startsWith('images/'))){
   const data=Buffer.from(await entry.getData(new Uint8ArrayWriter()));
   const hash=createHash('sha256').update(data).digest('hex');
   ids.set(entry.filename,hash);media[hash]={data:data.toString('base64'),type:inspectImage(data)};
  }
  for(const q of bank){
   if(q.image)q.image=ids.get(q.image);
   if(q.optionImages)q.optionImages=q.optionImages.map(ref=>ref?ids.get(ref):'');
  }
  return {bank,media};
 }finally{await zip.close()}
}
