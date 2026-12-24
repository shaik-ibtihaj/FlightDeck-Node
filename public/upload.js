import {parseCsv,validateQuestions,imagePath} from './core.js';
import {mediaLimits as limit,inspectImage,refsOf} from './media-format.js';

const decoder=new TextDecoder('utf-8',{fatal:true});
async function bytesOf(entry){
 let length=0;
 const chunks=[];
 await entry.getData(new WritableStream({write(chunk){
  length+=chunk.length;
  if(length>entry.uncompressedSize)throw Error('ZIP entry exceeds its declared size.');
  chunks.push(chunk.slice());
 }}),{checkSignature:true,checkOverlappingEntry:true,useWebWorkers:false});
 if(length!==entry.uncompressedSize)throw Error('Incomplete ZIP entry.');
 return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
async function readDiagram(bytes,name){
 const type=inspectImage(bytes);
 const extension=name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg');
 if(type!=='image/'+extension)throw Error('The extension does not match the image contents.');
 const blob=new Blob([bytes],{type});
 const bitmap=await createImageBitmap(blob);bitmap.close();
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 const id=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
 const data=await new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Cannot read diagram.'));reader.readAsDataURL(blob);
 });
 return {id,asset:{type,data}};
}
export async function readUpload(file,{browserPractice=false}={}){
 if(/\.csv$/i.test(file.name)){
  if(file.size>1_000_000)throw Error('CSV files must be 1 MB or smaller.');
  const bank=parseCsv(await file.text(),{browserPractice});
  if(bank.some(q=>refsOf(q).length))throw Error('Put the CSV and its images folder together in a ZIP file.');
  return {bank,media:{}};
 }
 if(!/\.zip$/i.test(file.name)||file.size>limit.archive)throw Error('Choose a CSV or a ZIP of up to 3 MB.');
 const {ZipReader,BlobReader}=await import('./vendor/zip-native.js');
 const reader=new ZipReader(new BlobReader(file),{strictness:'strict',useWebWorkers:false});
 const images=new Map(),names=new Set(),media={};
 let csv,expanded=0,imageBytes=0;
 try{
  for await(const entry of reader.getEntriesGenerator()){
   const name=entry.filename,lower=name.toLowerCase();
   if(decoder.decode(entry.rawFilename)!==name)throw Error('Use plain filenames matching the CSV references.');
   if(names.has(lower)||names.size>=limit.entries)throw Error('Duplicate filenames or more than 128 ZIP entries.');
   names.add(lower);
   if(entry.encrypted||entry.symlink)throw Error('Encrypted files and symbolic links are unsupported.');
   if(entry.directory&&name==='images/'&&!entry.uncompressedSize)continue;
   const isCsv=/^[\w -][\w .-]{0,120}\.csv$/i.test(name);
   if(entry.directory||(!isCsv&&!(name.startsWith('images/')&&imagePath(name))))throw Error('Use one root CSV and files directly in images/.');
   expanded+=entry.uncompressedSize;
   if(expanded>limit.expanded||entry.uncompressedSize>(isCsv?1_000_000:limit.file))throw Error('ZIP exceeds 3 MB expanded, 1 MB per CSV or 500 KB per diagram.');
   if(isCsv){
    if(csv!==undefined)throw Error('Include exactly one CSV in the ZIP.');
    csv=decoder.decode(await bytesOf(entry));
   }else{
    imageBytes+=entry.uncompressedSize;
    if(imageBytes>limit.images)throw Error('Diagrams must total 2 MB or less.');
    images.set(name,entry);
   }
  }
  if(csv===undefined)throw Error('The ZIP is missing its root CSV.');
  const bank=parseCsv(csv),paths=new Map();
  for(const q of bank)for(const ref of refsOf(q)){
   const path=ref.startsWith('images/')?ref:'images/'+ref;
   if(!images.has(path))throw Error('Missing diagram: '+path);
   paths.set(path,'');
  }
  if(paths.size!==images.size)throw Error('Remove diagrams that are not referenced in the CSV.');
  for(const path of paths.keys()){
   try{
    const {id,asset}=await readDiagram(await bytesOf(images.get(path)),path);
    media[id]=asset;paths.set(path,id);
   }catch(error){throw Error(path+': '+error.message)}
  }
  const resolve=ref=>ref?paths.get(ref.startsWith('images/')?ref:'images/'+ref):'';
  return {bank:validateQuestions(bank.map(q=>({...q,image:resolve(q.image),optionImages:q.optionImages?.map(resolve)}))),media};
 }finally{await reader.close()}
}

