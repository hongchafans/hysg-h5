import {formatAmount} from './format';
import {catalog} from './catalog';
import {BUILDING as B,APPROVED_BUILDING_TYPES,RESOURCE_IDS} from './core/ids';
import {RESOURCE_NAMES,SANGUO_BUILDING_NAMES as names} from './sanguo-names';
import {block,button,classic,list,text} from './panel';

type Data=Record<string,any>;
type Preview=(type:number,level?:number,card?:boolean)=>HTMLCanvasElement;
const descriptions:Record<number,string>={
  1:'生产木材，用于建造和升级建筑。',2:'开采石料，用于建造和升级建筑。',
  3:'开采金属，用于建筑、解锁和训练兵种。',4:'生产粮草，供应招兵场招募士兵。',
  6:'提高木材、石料、金属和粮草的储存上限。',14:'升级主城可解锁更多建筑，提高可建造的数量。',
  15:'容纳招募的士兵。建造或升级兵营可增加城内的士兵容量。',13:'消耗粮草，招募兵法学院已解锁的兵种。每座招兵场独立招兵。',
  8:'消耗金属解锁新兵种，解锁后可在招兵场招募。',26:'消耗金属，提升已解锁兵种的等级。',
  5:'运送出战部队，等级决定每次能投放的兵力。',21:'射程远，能在敌军靠近前向其射箭。',
  20:'抛掷石弹，打击密集的敌军。',25:'连续发射弩箭，攻击进入射程的敌军。',23:'向进入射程的敌军喷射火焰。',
  22:'守卫城池的营地。',17:'阻挡敌军前进，保护墙内的建筑。',24:'布置在敌军行进路线上的防御设施。',
  19:'选择兵种、数量和来袭方向，在城池副本中演练防守。',51:'祭神台。',119:'查看武将和都督府名册。',
};
export function costStrip(parent:HTMLElement,home:Data,cost:Data,time:(seconds:number)=>string){
  const strip=block(parent,'cost-strip');
  for(const [i,key] of [...RESOURCE_IDS,'time'].entries()){
    const cell=block(strip,'cost-cell');
    text(cell,key==='time'?'时间':RESOURCE_NAMES[i],'span');
    const value=text(cell,key==='time'?time(Number(cost.time??0)):formatAmount(cost[key]??0),'strong');
    if(key!=='time'&&cost[key]>home.resources[key])value.className='short';
  }
  return strip;
}

export function construction(home:Data,preview:Preview,time:(n:number)=>string,place:(t:number)=>void,group=1){
  classic('建造','construction',710,465);
  const tabs=block(list,'build-tabs');
  ['资源','建筑','防御'].forEach((label,i)=>{
    const tab=button(label,()=>construction(home,preview,time,place,i+1),tabs);
    tab.setAttribute('aria-pressed',String(i+1===group));
  });
  const buildings=Object.values<Data>(home.buildingdata);
  const rank=buildings.find(b=>b.t===B.headquarters)!.l;
  const cards=block(list,'build-cards');
  const options=APPROVED_BUILDING_TYPES.filter(t=>catalog.buildings[t].group===group&&
    t!==B.chest&&t!==B.headquarters&&catalog.buildings[t].costs?.[0]).map(t=>{
      const spec=catalog.buildings[t],cost=spec.costs![0] as Data;
      const count=buildings.filter(b=>b.t===t).length+(home.construction??[]).filter((q:Data)=>q.type===t&&!home.buildingdata[q.site]).length;
      const limit=spec.quantity?.[rank]??0,maximum=Math.max(...spec.quantity??[0]);
      const required=(cost.re??[]).filter(([type,n,l]:number[])=>buildings.filter(b=>b.t===type&&b.l>=l).length<n);
      const status=maximum&&count>=maximum?4:count>=limit?3:required.length?2:1;
      return {t,spec,cost,count,limit,required,status};
    });
  options.sort((a,b)=>a.status-b.status||Number(a.spec.order)-Number(b.spec.order));
  for(const {t,cost,count,limit,required,status} of options){
    const card=button('',()=>{
      classic(names[t],'building-info',685,200);
      list.append(preview(t,1,false));
      const desc=block(list,'building-description');
      text(desc,names[t]+'　'+count+' / '+limit,'strong');
      text(desc,descriptions[t]??'');
      if(required.length)text(desc,'需要 '+required.map(([type,n,l]:number[])=>names[type]+' '+l+' 级 × '+n).join('、'),'small');
      const strip=costStrip(list,home,cost,time);
      const action=button(count>=limit?(limit?'已达上限':'主城等级不足'):required.length?'条件不足':'建造',()=>place(t),strip);
      action.disabled=count>=limit||required.length>0;
      button('返回',()=>construction(home,preview,time,place,group),list).className='back-build';
    },cards);
    card.setAttribute('aria-label',names[t]+' '+count+' / '+limit);
    card.className='bare'+(count>=limit&&limit?' full':'')+(status===4?' complete':'');
    text(card,names[t],'strong');card.append(preview(t));
    text(card,count+' / '+limit,'span');
    card.title=names[t]+'　'+time(Number(cost.time));
  }
}

export function buildingOptions(home:Data,site:string,hp:number,maxHp:number,preview:Preview,
  time:(n:number)=>string,back:()=>void,upgrade:()=>Promise<void>){
  const b=home.buildingdata[site],t=b.t,l=b.l,spec=catalog.buildings[t],stats=spec.stats?.[l-1];
  const cost=spec.costs?.[l] as Data|undefined;
  const next=cost&&hp>0;
  classic(names[t],'building-info',685,200);
  list.append(preview(t,l,false));
  const desc=block(list,'building-description');
  text(desc,names[t]+'　'+l+' 级　　耐久 '+hp+' / '+maxHp,'strong');
  text(desc,descriptions[t]??'');
  const stat:string[]=[];
  if(stats?.damage)stat.push('攻击 '+stats.damage,'射程 '+stats.range);
  if(t<=4)stat.push('生产 '+spec.produce?.[l-1]+' / '+time(spec.cycleTime?.[l-1]??0));
  if(spec.capacity?.[l-1])stat.push('容量 '+spec.capacity[l-1]);
  const job=home.studies?.find((q:Data)=>q.site===site);
  if(job)stat.push('研习中');
  if(next)stat.push('升级至 '+(l+1)+' 级');
  if(stat.length)text(desc,stat.join('　　 '),'small');
  button('返回',back,list).className='back-build';
  if(next){
    const strip=costStrip(list,home,cost,time);
    const required=(cost.re??[]).filter(([type,n,rank]:number[])=>
      Object.values<Data>(home.buildingdata).filter(o=>o.t===type&&o.l>=rank).length<n);
    if(required.length)text(desc,'需要 '+required.map(([type,n,l]:number[])=>names[type]+' '+l+' 级 × '+n).join('、'),'small');
    button('确认升级',upgrade,strip).disabled=!!job||!!required.length||!!home.construction?.some((q:Data)=>q.site===site);
  }else button(hp<=0?'需要修复':'已达最高等级',back).disabled=true;
}
