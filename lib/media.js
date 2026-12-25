import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {imageId} from '../public/core.js';
import {inspectImage,mediaLimits} from '../public/media-format.js';

export async function validateMedia(media,bank){
 if(media===undefined)return;
 if(!media||typeof media!=='object'||Array.isArray(media))throw Error('Invalid diagram collection.');
 const refs=new Map();
 bank.forEach((q,i)=>[q.image,...(q.optionImages||[])].forEach((id,j)=>{
  if(id&&!refs.has(id))refs.set(id,`Question ${i+1}: ${j?`The image for Option ${'ABCD'[j-1]}`:'The question image'}`);
 }));
 const entries=Object.entries(media);
 if(entries.length>mediaLimits.entries)throw Error('Too many diagrams.');
 let total=0;
 for(const [id,asset] of entries){
  if(!imageId(id)||!refs.has(id))throw Error('The upload contains invalid or unused image references. Upload the ZIP again.');
  const label=refs.get(id);
  if(typeof asset?.data!=='string'||asset.data.length>Math.ceil(mediaLimits.file/3)*4)throw Error(`${label} has invalid image data or exceeds 500 KB.`);
  const bytes=Buffer.from(asset.data,'base64');
  total+=bytes.length;
  if(total>mediaLimits.images)throw Error('Images exceed 2 MB in total. Reduce the image sizes and upload the ZIP again.');
  if(bytes.length>mediaLimits.file||bytes.toString('base64')!==asset.data)throw Error(`${label} has invalid image data or exceeds 500 KB.`);
  try{
   if(inspectImage(bytes)!==asset.type||createHash('sha256').update(bytes).digest('hex')!==id)throw Error();
   const img=sharp(bytes,{limitInputPixels:mediaLimits.pixels,failOn:'warning'});
   const meta=await img.metadata();
   if('image/'+meta.format!==asset.type||(meta.pages||1)!==1)throw Error();
   await img.stats(); // Decode the entire image before allowing persistence.
  }catch{throw Error(`${label} cannot be verified. Replace it with a complete, still PNG, JPEG or WebP image and upload the ZIP again.`)}
 }
}

