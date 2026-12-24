// Public browser practice stays independent of every Google account.
const bar=document.createElement('div');bar.className='bank row';
const accountLink=document.createElement('a');accountLink.href='/';accountLink.textContent='← Flight Deck accounts';
const button=document.createElement('button');button.textContent='Export browser practice records';
button.addEventListener('click',()=>{
 try{
  const records=Object.keys(localStorage).filter(key=>key.startsWith('flightdeck:v1:')).flatMap(key=>{try{return [{key,record:JSON.parse(localStorage.getItem(key))}]}catch{return []}});
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'flight-deck-browser-v1',records},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='flight-deck-browser-records.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch{alert('Browser storage is unavailable. Please enable site storage and retry.')}
});
bar.append(accountLink,button);document.querySelector('main').before(bar);
