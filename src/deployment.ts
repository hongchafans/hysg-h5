import type {ArmyHome} from './core/city-layout';
import {catalog} from './catalog';
import {weight,type Selection} from './battle/army';
import {capacity,population} from './battle/deploy';
import {FRAME_MS} from './core/time';
import {TROOP_IDS} from './core/ids';
import {SANGUO_TROOP_NAMES as units} from './sanguo-names';
import {button,orders,quantity,text} from './panel';

// Match CREATUREBUTTON's immediate press, 12-frame delay and two-frame repeat.
function stepper(parent:HTMLElement,label:string,title:string,act:()=>void){
  const b=document.createElement('button');
  b.textContent=label;b.setAttribute('aria-label',title);parent.append(b);
  let timer=0;
  const stop=()=>clearTimeout(timer);
  const repeat=()=>{
    if(!b.isConnected||b.disabled||orders.inert)return;
    act();timer=window.setTimeout(repeat,2*FRAME_MS);
  };
  b.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    stop();act();timer=window.setTimeout(repeat,12*FRAME_MS);
  };
  b.onpointerup=b.onpointerleave=b.onpointercancel=stop;
  b.onclick=e=>{if(!e.detail)act();};
  return b;
}

export class Deployment {
  readonly army:Selection={};
  readonly limit:number;
  readonly summary:HTMLElement;
  private rows=new Map<string,{card:HTMLElement;input:HTMLInputElement;less:HTMLButtonElement;more:HTMLButtonElement;left:HTMLElement}>();
  get total(){return population(this.army,this.levels,catalog);}
  constructor(home:ArmyHome,private levels:Selection,name:string,started:boolean,leave:()=>Promise<void>,change:()=>void){
    this.limit=capacity(home,catalog);
    orders.replaceChildren();orders.className='deployment';orders.hidden=false;
    const top=text(orders,'','div');
    text(top,name,'strong');
    this.summary=text(top,started?'出战中':'选择兵种，再点地图投放','span');
    const flinger=text(orders,'','div');flinger.className='flinger';
    const meter=text(flinger,'','div');meter.className='capacity';
    const fill=text(meter,'','i');
    const capacityText=text(meter,'','span');
    const tray=text(flinger,'','div');tray.className='bucket';
    const update=()=>{
      const total=this.total;
      for(const [key,{input,card,less,more,left}] of this.rows){
        const count=this.army[key]??0;
        input.value=String(count);
        input.max=String(Math.min(home.monsters[key],count+Math.floor((this.limit-total)/weight(key,levels,catalog))));
        left.textContent='/ '+(home.monsters[key]-count);
        more.disabled=count>=Number(input.max);less.disabled=!count;
        card.className=home.monsters[key]===count?'full':'';
      }
      const percent=this.limit?Math.floor(100*total/this.limit):0;
      fill.style.width=percent+'%';
      capacityText.textContent='运兵车 '+total+' / '+this.limit+'　'+percent+'%';
      change();
    };
    for(const key of TROOP_IDS){
      const available=home.monsters?.[key]??0;
      if(!available||weight(key,levels,catalog)>this.limit)continue;
      const card=text(tray,'','div');
      const select=button(units[key]+' '+levels[key]+' 级',()=>set((this.army[key]??0)+1),card);
      const img=document.createElement('img');
      img.src='/bym-original/assets/monsters/'+key+'-small.png';img.alt='';
      select.prepend(img);select.title='点击装入一名'+units[key];
      const set=(n:number)=>{
        this.army[key]=Math.min(Number(input.max),Math.max(0,Math.trunc(n)||0));
        update();
      };
      const less=stepper(card,'−','移除一名'+units[key],()=>set((this.army[key]??0)-1));
      const more=stepper(card,'+','装入一名'+units[key],()=>set((this.army[key]??0)+1));
      const input=quantity(card,units[key]+'投放数量',available);
      const left=text(card,'','span');
      this.rows.set(key,{card,input,less,more,left});
      input.oninput=()=>{if(input.value!=='')set(input.valueAsNumber);else{this.army[key]=0;update();input.select();}};
      input.onfocus=()=>input.select();
    }
    if(!this.rows.size)text(tray,this.limit?'没有可投放的士兵':'请先建造或修复运兵车','span');
    else button('清空',()=>{for(const key of this.rows.keys())this.army[key]=0;update();},top);
    button(started?'撤退':'返回主城',leave,top);
    update();
  }
}
