import {formatAmount} from './format';
import type {CityOrder} from './protocol/city-order';
import {catalog} from './catalog';
import {atLevel,troopLevel} from './core/level-values';
import {BUILDING as B,TROOP_IDS,type TroopId} from './core/ids';
import {troopSpace} from './core/city-stock';
import {timeCost} from './core/city-rules';
import {activeBoost,finishOffer,recruitQueue,remainingWork,slotsFor,type Recruit} from './core/recruitment';
import {studyOffer,unlocked,type Study} from './core/study';
import {SANGUO_BUILDING_NAMES as names,SANGUO_TROOP_NAMES as units} from './sanguo-names';
import {block,button,classic,confirmCredits,list,picture,quantity,text} from './panel';
import './military-panels.css';

type Data=Record<string,any>;
type Actions={
  home:Data; site:string; time:(seconds:number)=>string; now:()=>number;
  order:(command:CityOrder)=>Promise<void>;
  watch:(active:()=>boolean,redraw:()=>void,tick?:()=>void)=>void;
};
const image=(k:TroopId,size='medium')=>'/bym-original/assets/monsters/'+k+'-'+size+'.jpg';
// Troop descriptions from the supplied Chinese yard localization.
const descriptions:Record<TroopId,string>={
  "C1": "经过基础训练的轻步兵，持短枪作战。\n偏好目标　任意目标",
  "C2": "身着藤甲的士兵，生命较高，适合吸引防御塔火力。\n偏好目标　防御塔",
  "C3": "移动迅速的近卫兵，擅长掠夺资源。\n偏好目标　资源采集器、主城和仓库",
  "C4": "手持长刀的士兵，攻击较高。\n偏好目标　任意目标",
  "C5": "推动冲车攻击城墙，为部队打开突破口。\n偏好目标　围墙",
  "C6": "身着轻甲的士兵，适合抵挡防御塔攻击。\n偏好目标　防御塔",
  "C7": "手持重戟的士兵，兼顾生命与攻击。\n偏好目标　任意目标",
  "C8": "手持长剑、经过强化训练的士兵。\n偏好目标　任意目标",
  "C9": "能力更强的近卫兵，擅长攻击资源建筑。\n偏好目标　资源采集器、主城和仓库",
  "C10": "身着铁甲的士兵，拥有较高生命。\n偏好目标　防御塔",
  "C11": "用于攻击防御塔的高攻击士兵。\n偏好目标　防御塔",
  "C12": "生命和攻击较高的强力单位。\n偏好目标　任意目标",
  "C13": "移动迅速、生命和攻击较高的单位。\n偏好目标　任意目标",
  "C14": "驾驶战车作战的士兵。\n偏好目标　任意目标"
};
const attributes=[
  ['speed','移动速度'],['health','生命值'],['damage','攻击力'],
  ['cResource','招募粮草'],['cStorage','兵营占用'],['cTime','招募时间'],
];
function stats(parent:HTMLElement,k:TroopId,l:number,time:Actions['time'],compare=false){
  const body=block(parent,'troop-stats');
  for(const [key,label] of attributes){
    const line=block(body,'stat-line');
    text(line,label,'span');
    const values=catalog.monsters[k].props[key];
    const max=Math.max(1,...TROOP_IDS.map(id=>Math.max(...catalog.monsters[id].props[key])));
    for(const n of compare?[l,l+1]:[l]){
      const v=atLevel(values,n);
      const bar=block(line,'stat-bar');
      block(bar,'stat-fill').style.width=100*v/max+'%';
      text(bar,key==='cTime'?time(v):formatAmount(v),'strong');
    }
  }
}
function describe(parent:HTMLElement,k:TroopId,l:number){
  picture(parent,image(k,'portrait'),units[k]);
  const detail=block(parent,'unit-description');
  text(detail,units[k]+'　'+l+' 级','strong');
  for(const line of descriptions[k].split('\n'))text(detail,line);
}
export function housing({home:h,watch}:Actions,back:()=>void){
  const active=classic('兵营','housing',720,495);
  watch(active,back);
  const {capacity,used,reserved,free,size}=troopSpace(h,catalog);
  block(list,'housing-title','士兵容量');
  const meter=block(list,'housing-meter');
  const pct=(n:number)=>Math.min(100,n*100/Math.max(1,capacity));
  block(meter,'reserved-space').style.width=pct(used+reserved)+'%';
  block(meter,'occupied-space').style.width=pct(used)+'%';
  text(meter,used+' / '+capacity,'strong');
  const grid=block(list,'housing-grid');
  for(const k of TROOP_IDS){
    const count=h.monsters?.[k]??0;
    if(!count&&!unlocked(h,k))continue;
    const entry=block(grid,'housing-entry');
    picture(entry,image(k));
    text(entry,units[k],'strong');
    text(entry,'× '+count,'span');
    entry.title='占用容量 '+formatAmount(count*size(k));
  }
  block(list,'housing-summary','招募预留 '+reserved+'　　　剩余容量 '+free);
}

export function hatchery(a:Actions,back:(key:TroopId)=>void,selected:TroopId,shop:(back:()=>void)=>void){
  const {home:h,site,time,order,watch,now}=a;
  const active=classic('招兵场','hatchery',699,485);
  const {active:first,stacks}=recruitQueue(h.recruits,site);
  const slots=slotsFor(h.buildingdata[site].l);
  const {free,size}=troopSpace(h,catalog);
  const title=block(list,'queue-title');
  for(const label of ['正在招募','招募队列','兵营剩余容量 '+free])text(title,label,'span');
  const line=block(list,'recruit-line');
  function slot(q?:Recruit,count=0,locked=false){
    if(!q){block(line,'recruit-slot empty',locked?'升级解锁':'');return;}
    const b=button('',async()=>{
      await order({kind:'cancelRecruit',site,id:q.id});if(active())back(selected);
    },line);
    b.className='bare recruit-slot';
    b.title='取消招募 '+units[q.key]+'，退回粮草 '+formatAmount(Math.min(q.paid,Math.max(0,h.resources.r4max-h.resources.r4)));
    b.setAttribute('aria-label',b.title);
    picture(b,image(q.key));
    if(count)text(b,'× '+count,'strong');
    text(b,'×','span');
  }
  slot(first);
  for(let i=0;i<4;i++){
    const group=stacks[i];
    slot(group?.at(-1),group?.length,i>=slots);
  }
  const actions=block(list,'recruit-actions');
  const resume=()=>back(selected);
  const speed=button('加速',()=>shop(resume),actions);
  speed.className='bare';
  const finish=button('立即完成',()=>{
    const offer=finishOffer(h.recruits,site,now(),activeBoost(h.storedata,now()));
    if(!offer?.cost)return;
    const ids=offer.queue.map(q=>q.id).join(',');
    const counts=new Map<TroopId,number>();
    for(const q of offer.queue)counts.set(q.key,(counts.get(q.key)??0)+q.count);
    const summary=Array.from(counts,([id,n])=>units[id]+' × '+n).join('、');
    confirmCredits('立即完成','本招兵场　'+summary,offer.cost,resume,()=>
      order({kind:'finishRecruit',site,ids,price:offer.cost}));
  },actions);
  finish.className='bare';
  const effect=block(list,'boost-label');
  const timer=block(list,'recruit-timer');
  const fill=block(timer,'stat-fill');
  const label=text(timer,'','strong');
  function tick(){
    const at=now(),boost=activeBoost(h.storedata,at);
    const remaining=first?Math.max(0,first.end-at):0;
    fill.style.width=(first?100*(1-remainingWork(first,at,boost)/Math.max(1,first.seconds)):0)+'%';
    label.textContent=first?time(remaining):'空闲';
    speed.disabled=!!boost;
    finish.disabled=!first||!finishOffer(h.recruits,site,at,boost)?.cost;
    effect.textContent=boost?boost.power+' 倍加速　'+time(boost.end-at):'';
  }
  tick();watch(active,()=>back(selected),tick);
  const grid=block(list,'troop-grid'),info=block(list,'recruit-info');
  async function add(k:TroopId,count:number){
    await order({kind:'train',site,unit:k,count});if(active())back(k);
  }
  function select(k:TroopId){
    if(k===selected&&info.childElementCount)return;
    selected=k;
    info.replaceChildren();
    const l=troopLevel(h,k);
    describe(info,k,l);stats(info,k,l,time);
    const options=block(info,'recruit-options');
    if(!unlocked(h,k)){text(options,'请先在兵法学院解锁','strong');return;}
    const input=quantity(options,units[k]+'招募数量',Math.floor(free/size(k)),1);
    input.min='1';
    button('招募',()=>add(k,input.valueAsNumber),options).disabled=free<size(k);
  }
  for(const k of TROOP_IDS){
    const known=unlocked(h,k);
    const b=button('',()=>known?add(k,1):select(k),grid);
    b.className='bare'+(known?'':' locked');
    b.title=units[k]+(known?' · 点击招募':' · 尚未解锁');b.setAttribute('aria-label',b.title);
    picture(b,image(k));b.onmouseenter=b.onfocus=()=>select(k);
  }
  select(selected);
}

type Cancel=(job:Study,parent:HTMLElement,back:()=>void)=>void;
export function studyWindow(a:Actions,back:(key:TroopId)=>void,cancel:Cancel,choice?:TroopId){
  const {home:h,site,time,order,watch,now}=a;
  const b=h.buildingdata[site],unlock=b.t===B.academy;
  const job:Study|undefined=h.studies?.find((q:Study)=>q.site===site);
  const k=choice??job?.unit??TROOP_IDS.find(id=>unlocked(h,id)!==unlock)??'C1';
  const active=unlock?classic(names[b.t],'locker',645,440):classic(names[b.t],'academy',580,420);
  const offer=studyOffer(h,site,k,catalog.monsters[k]);
  const current=troopLevel(h,k),index=TROOP_IDS.indexOf(k);
  const view=block(list,'study-view');
  describe(view,k,current);
  if(unlock){
    const start=index<7?0:7;
    const choices=block(list,'study-choices');
    for(const id of TROOP_IDS.slice(start,start+7)){
      const known=unlocked(h,id);
      const entry=button('',()=>back(id),choices);
      entry.setAttribute('aria-pressed',String(k===id));
      picture(entry,image(id));
      text(entry,units[id],'strong');
      text(entry,known?'已解锁':'需 '+(catalog.monsters[id].level??1)+' 级','small');
    }
    const pages=block(list,'study-pages');
    button('上一页',()=>back(TROOP_IDS[0]),pages).disabled=!start;
    button('下一页',()=>back(TROOP_IDS[7]),pages).disabled=!!start;
    block(view,'cost-header','招募费用');
    stats(view,k,current,time);
  }else{
    const known=unlocked(h,k),next=known&&Number.isFinite(offer.cost);
    const nav=block(list,'training-pages');
    for(const dir of [-1,1]){
      const btn=button('',()=>back(TROOP_IDS[(index+dir+TROOP_IDS.length)%TROOP_IDS.length]),nav);
      btn.className='bare';btn.setAttribute('aria-label',dir===1?'下一个兵种':'上一个兵种');
    }
    const labels=block(view,'training-labels');
    text(labels,known?'当前 '+current+' 级':'尚未解锁','strong');
    if(next)text(labels,'提升至 '+offer.level+' 级','strong');
    stats(view,k,current,time,next);
  }
  const actions=block(list,'study-actions');
  if(job){
    const status=block(actions,'study-price');
    const tick=()=>{status.textContent=(unlock?'正在解锁 ':'正在训练 ')+units[job.unit]+'　'+time(job.end-now());};
    tick();watch(active,()=>back(k),tick);
    const controls=block(actions,'study-controls');
    cancel(job,controls,()=>back(k));
    button('加速',()=>{
      const price=timeCost(job.end-now());
      confirmCredits('立即完成',units[job.unit]+'　'+time(job.end-now()),price,()=>back(k),()=>
        order({kind:'speedUp',task:'study',site,unit:job.unit,end:job.end,price}));
    },controls);
  }else{
    watch(active,()=>back(k));
    if(Number.isFinite(offer.cost)&&unlocked(h,k)!==unlock)
      block(actions,'study-price','金属 '+formatAmount(offer.cost)+'　'+time(offer.seconds));
    if(offer.instant!==undefined){
      const price=offer.instant,action=unlock?'立即解锁':'立即训练';
      const instant=button(action+' · '+formatAmount(price)+' 急速令',()=>{
        confirmCredits(action,units[k]+'　'+offer.level+' 级',price,()=>back(k),()=>
          order({kind:'instantStudy',site,unit:k,level:offer.level,price}));
      },list);
      instant.className='study-instant';
    }
    button(offer.problem||(unlock?'解锁':'训练至 '+offer.level+' 级'),async()=>{
      await order({kind:'study',site,unit:k});if(active())back(k);
    },actions).disabled=!!offer.problem;
  }
}
