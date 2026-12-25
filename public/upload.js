import {parseCsv,validateQuestions,imagePath,LIMITS} from './core.js';
import {mediaLimits as limit,inspectImage,refsOf} from './media-format.js';

const decoder=new TextDecoder('utf-8',{fatal:true});
function decodeCsv(bytes){
 try{return decoder.decode(bytes)}catch{throw Error('Save the question file as a UTF-8 CSV and upload it again.')}
}
async function fileBytes(file){
 try{return new Uint8Array(await file.arrayBuffer())}
 catch{throw Error('The file could not be read. Download it fully or save it locally, then select it again.')}
}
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
export async function readUpload(file){
 if(/\.csv$/i.test(file.name)){
  if(file.size>LIMITS.bytes)throw Error('CSV files must be 1 MB or smaller.');
  const bank=parseCsv(decodeCsv(await fileBytes(file)));
  if(bank.some(q=>refsOf(q).length))throw Error('Put the CSV and its images folder together in a ZIP file.');
  return {bank,media:{}};
 }
 if(!/\.zip$/i.test(file.name))throw Error('Choose a .csv or .zip file.');
 if(file.size>limit.archive)throw Error('The ZIP is larger than 3 MB. Reduce the image sizes and compress the paper again.');
 const {ZipReader,Uint8ArrayReader}=await import('./vendor/zip-native.js');
 const reader=new ZipReader(new Uint8ArrayReader(await fileBytes(file)),{strictness:'strict',useWebWorkers:false});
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
   if(expanded>limit.expanded)throw Error('The ZIP exceeds 3 MB when unpacked. Reduce the total file size.');
   if(entry.uncompressedSize>(isCsv?LIMITS.bytes:limit.file))throw Error(name+(isCsv?' exceeds 1 MB.':' exceeds 500 KB. Resize this image and compress the paper again.'));
   if(isCsv){
    if(csv!==undefined)throw Error('Include exactly one CSV in the ZIP.');
    csv=decodeCsv(await bytesOf(entry));
   }else{
    imageBytes+=entry.uncompressedSize;
    if(imageBytes>limit.images)throw Error('Diagrams must total 2 MB or less.');
    images.set(name,entry);
   }
  }
  if(csv===undefined)throw Error('The ZIP is missing its root CSV.');
  const bank=parseCsv(csv),references=new Map(),ids=new Map();
  const pathOf=ref=>ref.startsWith('images/')?ref:'images/'+ref;
  bank.forEach((q,i)=>[q.image,...(q.optionImages??[])].forEach((ref,j)=>{
   if(!ref)return;
   const path=pathOf(ref),label=j?`The image for Option ${'ABCD'[j-1]}`:'The question image';
   const context=`Question ${i+1}: ${label}`;
   if(!images.has(path))throw Error(`${context} could not be found. Add ${path} or fix its spelling and letter case in the CSV.`);
   if(!references.has(path))references.set(path,context);
  }));
  const unused=[...images.keys()].find(path=>!references.has(path));
  if(unused)throw Error(`Remove ${unused} from the ZIP or reference it in the CSV.`);
  for(const [path,context] of references){
   try{
    const {id,asset}=await readDiagram(await bytesOf(images.get(path)),path);
    media[id]=asset;ids.set(path,id);
   }catch(error){throw Error(`${context} (${path}) cannot be read. Replace it with a valid PNG, JPEG or WebP. ${error.message}`)}
  }
  const resolve=ref=>ref?ids.get(pathOf(ref)):'';
  return {bank:validateQuestions(bank.map(q=>({...q,image:resolve(q.image),optionImages:q.optionImages?.map(resolve)}))),media};
 }finally{await reader.close()}
}

