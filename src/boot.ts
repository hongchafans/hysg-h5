import {LocalServerHost} from './data/local-server-host';

const loading=document.querySelector<HTMLElement>('#loading')!;
const bar=loading.querySelector('progress')!;
const label=loading.querySelector('strong')!;
const progress=(fraction:number)=>{
  const percent=Math.floor(100*fraction);
  if(percent<=bar.value||bar.hidden)return;
  bar.value=percent;
  label.textContent=percent+'%';
};
const report=(value:unknown)=>{
  bar.hidden=true;
  loading.hidden=false;
  loading.querySelector('span')!.textContent=value instanceof Error?value.message:String(value);
};
window.addEventListener('error',event=>report(event.error??event.message));
window.addEventListener('unhandledrejection',event=>report(event.reason));
try{
  const [host,{Game}]=await Promise.all([LocalServerHost.connect(),import('./game')]);
  const app=new Game(host);
  try{await app.ready(progress);}
  catch(error){app.dispose();throw error;}
  if(!bar.hidden)loading.hidden=true;
}catch(e){report(e);}
