import {formatAmount} from './format';
import './windows.css';

type Action=()=>void|Promise<void>;
export const panel=document.querySelector<HTMLDialogElement>('#panel')!;
export const list=panel.querySelector('section')!;
export const footer=panel.querySelector('footer')!;
export const orders=document.querySelector<HTMLElement>('#orders')!;
const tip=document.querySelector<HTMLElement>('#toast')!;
let timer=0;
export function text(parent:HTMLElement,value:string,tag='p'){
  const e=document.createElement(tag);e.textContent=value;parent.append(e);return e;
}
export function message(value:string){
  if(panel.open){
    list.querySelector('.message')?.remove();
    const error=text(list,value);error.className='message';error.scrollIntoView({block:'nearest'});
    return;
  }
  tip.textContent=value;tip.hidden=false;clearTimeout(timer);timer=window.setTimeout(()=>tip.hidden=true,2900);
}
export function problem(error:unknown){message(error instanceof Error?error.message:String(error));}
export function close(){panel.close();}
let revision=0;
let size:{width:number;height:number}|undefined;
export function fitWindow(){
  if(size)panel.style.zoom=String(Math.min(1,innerWidth/(size.width+40),innerHeight/(size.height+42)));
}
export function classic(name:string,style:string,width:number,height:number){
  const active=show(name,'classic '+style);
  size={width,height};
  panel.style.width=width+'px';panel.style.height=height+'px';
  fitWindow();
  return active;
}
export function framed(name:string,style:string,width:number,height:number){
  return classic(name,'framed '+style,width,height);
}
export function block(parent:HTMLElement,style:string,value=''){
  const element=text(parent,value,'div');element.className=style;
  return element;
}
export function picture(parent:HTMLElement,src:string,alt=''){
  const img=document.createElement('img');img.src=src;img.alt=alt;img.draggable=false;
  parent.append(img);return img;
}
export function show(name:string,style=''){
  const id=++revision;
  if(size){
    size=undefined;
    for(const prop of ['width','height','zoom'])panel.style.removeProperty(prop);
  }
  panel.className=style;
  panel.style.removeProperty('left');panel.style.removeProperty('top');
  list.replaceChildren();footer.replaceChildren();
  panel.querySelector('h2')!.textContent=name;
  if(!panel.open)panel.showModal();
  return ()=>panel.open&&revision===id;
}
export function anchorMenu(point:{x:number;y:number}){
  const width=121;
  // The menu has one 21px title and 30px controls. Read layout only when
  // its bottom edge could go outside the viewport.
  const height=point.y+36+footer.childElementCount*32>innerHeight?panel.offsetHeight:0;
  panel.style.left=Math.max(2,Math.min(innerWidth-width-2,point.x-60))+'px';
  panel.style.top=Math.max(2,Math.min(innerHeight-height-2,point.y-44))+'px';
}
panel.addEventListener('pointerdown',e=>{
  if(e.target!==panel||!panel.classList.contains('building-menu'))return;
  const r=panel.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
});
export function row(label:string,note='',parent=list){
  const div=text(parent,'','div');div.className='row';
  const name=text(div,label,'span');
  if(note)text(name,note,'small');
  return div;
}
export function button(label:string,fn:Action,parent=footer){
  const b=document.createElement('button');b.textContent=label;parent.append(b);
  b.onclick=async()=>{
    if(b.disabled)return;
    b.disabled=true;
    try{await fn();}catch(e){problem(e);}finally{b.disabled=false;}
  };
  return b;
}
export function quantity(parent:HTMLElement,label:string,max:number,value=0){
  const input=document.createElement('input');input.type='number';input.min='0';input.max=String(max);input.value=String(value);
  input.setAttribute('aria-label',label);parent.append(input);return input;
}
panel.querySelector<HTMLButtonElement>('#close')!.onclick=close;

export function confirmCredits(action:string,description:string,cost:number,back:()=>void,submit:()=>Promise<void>){
  const active=classic(action,'speed-confirm',480,160);
  block(list,'speed-description',description);
  const controls=block(list,'speed-controls');
  block(controls,'speed-cost',cost?'消耗 '+formatAmount(cost)+' 急速令':'免费完成');
  button('确认'+action,async()=>{await submit();if(active())back();},controls);
  button('返回',back,list).className='speed-back';
}
