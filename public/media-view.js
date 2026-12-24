import {imageId,escapeHtml} from './core.js';

const urls=new Map();
export function clearMedia(){
 for(const url of urls.values())URL.revokeObjectURL(url);
 urls.clear();
 const viewer=document.getElementById('diagram-viewer');
 if(viewer){viewer.close();viewer.remove()}
}
function source(id,media){
 const asset=media?.[id];
 if(!asset)return '/api/media/'+id;
 if(!urls.has(id)){
  if(!['image/png','image/jpeg','image/webp'].includes(asset.type))return '';
  const bytes=Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0));
  urls.set(id,URL.createObjectURL(new Blob([bytes],{type:asset.type})));
 }
 return urls.get(id);
}
export function diagram(id,label,media){
 if(!imageId(id))return '';
 return '<button class="diagram" type="button" aria-label="Enlarge '+escapeHtml(label)+'"><img loading="lazy" src="'+source(id,media)+'" alt="'+escapeHtml(label)+'"></button>';
}
export function examOptions(q,choice,media){
 return '<div class="'+(q.optionImages?.some(Boolean)?'visual-options':'text-options')+'">'+q.order.map((k,j)=>{
  const label='Option '+'ABCD'[j];
  return '<div class="option-tile">'+diagram(q.optionImages?.[k],label+' diagram',media)+choice(k,j)+'</div>';
 }).join('')+'</div>';
}
export function reviewDiagrams(q,i,media){
 return '<details><summary>Question '+(i+1)+'</summary><p>'+escapeHtml(q.text)+'</p>'+diagram(q.image,'Question '+(i+1),media)+q.order.map((k,j)=>'<div class="answer-line">'+'ABCD'[j]+'. '+escapeHtml(q.opts[k])+diagram(q.optionImages?.[k],'Option '+'ABCD'[j],media)+'</div>').join('')+'</details>';
}
document.addEventListener('click',event=>{
 const thumb=event.target.closest('button.diagram');
 if(!thumb)return;
 let viewer=document.getElementById('diagram-viewer');
 if(!viewer){
  viewer=document.createElement('dialog');viewer.id='diagram-viewer';viewer.setAttribute('aria-label','Enlarged diagram');
  viewer.innerHTML='<form method="dialog"><button autofocus>Close diagram</button></form><img alt="">';
  viewer.addEventListener('close',()=>viewer.querySelector('img').removeAttribute('src'));
  document.body.append(viewer);
 }
 const img=thumb.querySelector('img'),large=viewer.querySelector('img');large.src=img.src;large.alt=img.alt;viewer.showModal();
});

