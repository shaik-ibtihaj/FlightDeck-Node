import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {imageId} from '../public/core.js';
import {inspectImage,mediaLimits,refsOf} from '../public/media-format.js';

export async function validateMedia(media,bank){
 if(media===undefined)return;
 if(!media||typeof media!=='object'||Array.isArray(media))throw Error('Invalid diagram collection.');
 const refs=new Set(bank.flatMap(refsOf));
 const entries=Object.entries(media);
 if(entries.length>mediaLimits.entries)throw Error('Too many diagrams.');
 let total=0;
 for(const [id,asset] of entries){
  if(!imageId(id)||!refs.has(id)||typeof asset?.data!=='string'||asset.data.length>Math.ceil(mediaLimits.file/3)*4)throw Error('Invalid, unused or oversized diagram.');
  const bytes=Buffer.from(asset.data,'base64');
  total+=bytes.length;
  if(bytes.length>mediaLimits.file||total>mediaLimits.images||bytes.toString('base64')!==asset.data)throw Error('Invalid image data or image size limit exceeded.');
  if(inspectImage(bytes)!==asset.type||createHash('sha256').update(bytes).digest('hex')!==id)throw Error('Diagram type or identifier does not match its contents.');
  try{
   const img=sharp(bytes,{limitInputPixels:mediaLimits.pixels,failOn:'warning'});
   const meta=await img.metadata();
   if('image/'+meta.format!==asset.type||(meta.pages||1)!==1)throw Error();
   await img.stats(); // Decode the entire image before allowing persistence.
  }catch{throw Error('Cannot decode this diagram. Use a complete, still PNG, JPEG or WebP image.')}
 }
}

