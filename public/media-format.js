export const mediaLimits=Object.freeze({archive:3_000_000,expanded:3_000_000,images:2_000_000,file:500_000,entries:128,pixels:8_000_000});
export function inspectImage(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const tag=(at,len)=>String.fromCharCode(...bytes.subarray(at,at+len));
 let type,width,height;
 try{
  if(v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&tag(12,4)==='IHDR'){
   type='image/png';width=v.getUint32(16);height=v.getUint32(20);
  }else if(v.getUint16(0)===0xffd8){
   type='image/jpeg';
   for(let at=2;at+4<=bytes.length;){
    if(bytes[at++]!==255)break;
    while(bytes[at]===255)at++;
    const marker=bytes[at++],size=v.getUint16(at);
    if(size<2||at+size>bytes.length||marker===0xda)break;
    if([0xc0,0xc1,0xc2].includes(marker)){height=v.getUint16(at+3);width=v.getUint16(at+5);break}
    at+=size;
   }
  }else if(tag(0,4)==='RIFF'&&tag(8,4)==='WEBP'&&v.getUint32(4,true)+8===bytes.length){
   type='image/webp';
   switch(tag(12,4)){
    case 'VP8 ': width=v.getUint16(26,true)&16383;height=v.getUint16(28,true)&16383;break;
    case 'VP8L': {const dimensions=v.getUint32(21,true);width=(dimensions&16383)+1;height=((dimensions>>>14)&16383)+1;break}
    case 'VP8X': width=(v.getUint32(24,true)&0xffffff)+1;height=(v.getUint32(26,true)>>>8)+1;break;
   }
  }
 }catch{throw Error('Incomplete image header.')}
 if(!width||!height||!type)throw Error('Expected a valid PNG, JPEG or WebP diagram.');
 if(width*height>mediaLimits.pixels||Math.max(width,height)>8192)throw Error('Diagram exceeds 8 megapixels or 8192 pixels per side.');
 return type;
}
export const refsOf=q=>[q.image,...(q.optionImages||[])].filter(Boolean);

