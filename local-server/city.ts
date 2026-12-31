import {markLayoutChanged,type Site,type Construction as Order} from '../src/core/city-layout';
import type {CityOrder} from '../src/protocol/city-order';
import {atLevel,troopLevel} from '../src/core/level-values';
import {BUILDING as B,RESOURCE_IDS,TROOP_IDS,isApprovedBuilding,type TroopId} from '../src/core/ids';
import {activeBoost,boosts,finishOffer,recruitDeadline,recruitQueue,slotsFor,STACK_SIZE,type Recruit} from '../src/core/recruitment';
import {claimQuest} from './quests';
import {studyOffer,unlocked,type Study} from '../src/core/study';
import {updateQuests} from '../src/core/quests';
import {productionAt,collectable,troopSpace} from '../src/core/city-stock';
import {freePlot,plot} from '../src/core/site';
import {ordinaryYardBounds,price,resourceOffer,timeCost,workersOwned} from '../src/core/city-rules';
import {refreshPlacementKey} from '../src/core/save';
import {purchaseHandler} from '../src/data/original-persistence.js';
import type {Catalog} from '../src/catalog';

type RecordData=Record<string,any>;

function pay(home:RecordData,cost:RecordData){
  for(const key of RESOURCE_IDS){
    const n=cost[key]??0;
    if(!Number.isFinite(n)||n<0||home.resources[key]<n)throw Error('资源不足');
  }
  for(const key of RESOURCE_IDS)home.resources[key]-=cost[key]??0;
}

function spend(home:RecordData,item:string,cost:number,quote:unknown,quantity=cost){
  if(!Number.isSafeInteger(cost)||cost<0||quote!==cost)throw Error('价格已变动，请重新确认');
  if(!cost)return;
  const balance=home.credits;
  if(home.settings?.shinyLocked||!Number.isFinite(balance)||balance<cost)throw Error('急速令不足或已锁定');
  purchaseHandler({authUser:{save:home,shiny_locked:false}},[item,quantity],home);
  if(home.credits!==balance-cost)throw Error('商品价格与目录不符');
}

function nextRecruitId(home:RecordData){
  return home.recruitSerial=(home.recruitSerial??0)+1;
}

export function progress(home:RecordData,catalog:Catalog,now:number){
  const sites:Record<string,Site>=home.buildingdata;
  const work:Order[]=home.construction??=[];
  const troops:Recruit[]=home.recruits??=[];
  // Old saves have a single line with no building IDs. Adopt it once,
  // without changing paid completion times or duplicating reservations.
  if(troops.some(q=>q.site==null)){
    const first=Object.keys(sites).find(id=>sites[id].t===B.recruitment)??'';
    for(const q of troops){
      if(q.site!=null)continue;
      const p=catalog.monsters[q.key].props,l=troopLevel(home,q.key);
      q.site=first;q.id=nextRecruitId(home);q.paid=atLevel(p.cResource,l);q.seconds=atLevel(p.cTime,l);
    }
  }
  const production=home.production??={};
  for(const [key,b] of Object.entries(sites)){
    if(b.t<1||b.t>4||home.buildinghealthdata?.[key]===0)continue;
    const spec=catalog.buildings[b.t];
    const task=work.find(w=>w.site===key);
    production[key]=productionAt(spec,b.l,production[key],task?.start??now);
  }
  home.construction=work.filter(w=>{
    if(w.end>now)return true;
    const prev=sites[w.site];
    sites[w.site]={...prev,id:Number(w.site),t:w.type,l:w.level,X:w.X,Y:w.Y};
    if(home.buildinghealthdata)delete home.buildinghealthdata[w.site];
    if(w.type===B.warehouse){
      const cap=catalog.buildings[w.type].capacity;
      for(const k of RESOURCE_IDS)home.resources[k+'max']+=atLevel(cap,w.level)-(prev?atLevel(cap,prev.l):0);
    }
    if(w.type<=4)production[w.site]=productionAt(catalog.buildings[w.type],w.level,
      {time:w.end,count:production[w.site]?.count??0},now);
    return false;
  });
  if(work.length!==home.construction.length){
    refreshPlacementKey(home);
    markLayoutChanged(home);
  }
  const studies:Study[]=home.studies??=[];
  // Older H5 saves had one shared, already paid grain order without a site.
  // Even a city without a training ground must finish that order once.
  if(home.research){
    const {unit,level,end}=home.research;
    const type=level===1?B.academy:B.training;
    const site=Object.keys(sites).find(id=>sites[id].t===type)??'';
    const spec=catalog.monsters[unit] as RecordData;
    const paid=level===1?spec?.resource:spec?.trainingCosts?.[level-2]?.[0];
    studies.push({unit,level,site,end,resource:'r4',paid:paid??0});
    delete home.research;
  }
  home.studies=studies.filter(({unit,level,end})=>{
    if(end>now)return true;
    home.academy??={};home.lockerdata??={};
    if(level===1)home.lockerdata[unit]={t:2};
    home.academy[unit]={...home.academy[unit],level};
    return false;
  });
  home.recruits=troops.filter(t=>{
    if(t.end>now)return true;
    home.monsters[t.key]=(home.monsters[t.key]??0)+t.count;
    return false;
  });
  updateQuests(home);
}

export function cityOrder(home:RecordData,catalog:Catalog,cmd:CityOrder,now:number){
  progress(home,catalog,now);
  const sites:Record<string,Site>=home.buildingdata;
  const key=String('site' in cmd?cmd.site:undefined);
  const old=Object.hasOwn(sites,key)?sites[key]:undefined;
  const list=Object.values(sites),work:Order[]=home.construction;
  const hq=list.find(b=>b.t===B.headquarters)!.l;
  if(cmd.kind==='sync')return;
  if(cmd.kind==='claimQuest')return claimQuest(home,catalog,cmd.id);
  if(cmd.kind==='buy'){
    const {item}=cmd;
    const boost=boosts.find(b=>b.item===item);
    if(boost){
      if(!list.some(b=>b.t===B.recruitment))throw Error('请先建造招兵场');
      if(activeBoost(home.storedata,now))throw Error('招兵加速不能叠加');
      home.storedata??={};
      // Expired one-hour purchases can be bought again at the same tier.
      delete home.storedata[item];
      spend(home,item,boost.cost,cmd.price,1);
      home.storedata[item].e=now+3600;
      const effect=activeBoost(home.storedata,now);
      const last=new Map<string,number>();
      const recruits:Recruit[]=home.recruits;
      for(const q of recruits){
        const prior=last.get(q.site);
        q.end=recruitDeadline(prior??now,prior===undefined?q.end-now:q.seconds,effect);
        last.set(q.site,q.end);
      }
      recruits.sort((a,b)=>a.end-b.end);
      return;
    }
    const resource=typeof item==='string'&&/^BR[1-4][1-3]$/.test(item);
    if(!resource&&item!=='BEW'&&item!=='ENL')throw Error('商品不存在');
    const offer=resource?resourceOffer(home.resources,item):undefined;
    if(resource&&!offer)throw Error('仓库没有足够的空间');
    if(offer&&offer.amount!==cmd.amount)throw Error('库存已变动，请重新打开商店');
    const cost=item==='BEW'||item==='ENL'?price(home.storedata,item):offer?.price;
    if(cost===undefined)throw Error('已达购买上限');
    // BR catalog entries are unit-priced. Their quantity is the credit cost.
    spend(home,item,cost,cmd.price,offer?cost:1);
    if(offer){
      home.resources[offer.resource]+=offer.amount;
      home.points=String(Number(home.points??0)+offer.points);
    }
    return;
  }
  if(cmd.kind==='collect'){
    if(!old||old.t<1||old.t>4||home.buildinghealthdata?.[key]===0||work.some(w=>w.site===key))
      throw Error('请选择一座可收取的资源场');
    const stock=home.production[key];
    const qty=collectable(home.resources,old.t,stock.count);
    home.resources['r'+old.t]+=qty;
    stock.count-=qty;
    const stats=home.stats??={};
    stats.singleclickbank=Math.max(stats.singleclickbank??0,qty);
    updateQuests(home);
    return;
  }
  const studies:Study[]=home.studies;
  if(cmd.kind==='speedUp'){
    const job=cmd.task==='study'?studies.find(q=>q.site===key&&q.unit===cmd.unit):
      cmd.task==='construction'?work.find(w=>w.site===key):undefined;
    if(!job||job.end!==cmd.end)throw Error('任务已完成或已变更');
    spend(home,'SP4',timeCost(job.end-now),cmd.price);
    job.end=now;progress(home,catalog,now);return;
  }
  if(cmd.kind==='study'||cmd.kind==='instantStudy'){
    const unit=cmd.unit as TroopId;
    if(!TROOP_IDS.includes(unit))throw Error('未知兵种');
    const offer=studyOffer(home,key,unit,catalog.monsters[unit]);
    if(cmd.kind==='instantStudy'){
      if(offer.instant===undefined)throw Error(offer.problem);
      if(cmd.level!==offer.level)throw Error('兵种等级已变更');
      spend(home,offer.level===1?'IUN':'ITR',offer.instant,cmd.price);
      studies.push({site:key,unit,level:offer.level,end:now,paid:0,resource:'r3'});
      progress(home,catalog,now);return;
    }
    if(offer.problem)throw Error(offer.problem);
    pay(home,{r3:offer.cost});
    studies.push({site:key,unit,level:offer.level,end:now+offer.seconds,paid:offer.cost,resource:'r3'});
    return;
  }
  if(cmd.kind==='cancelStudy'){
    const index=studies.findIndex(q=>q.site===key&&q.unit===cmd.unit&&q.end===cmd.end);
    if(index<0)throw Error('研习任务已完成或已变更');
    const [{resource,paid}]=studies.splice(index,1);
    home.resources[resource]+=Math.min(paid,Math.max(0,home.resources[resource+'max']-home.resources[resource]));
    return;
  }
  if(cmd.kind==='train'||cmd.kind==='cancelRecruit'||cmd.kind==='finishRecruit'){
    const yards=Object.keys(sites).filter(id=>sites[id].t===B.recruitment);
    const site=cmd.site==null&&yards.length===1?yards[0]:key;
    if(!site||sites[site]?.t!==B.recruitment)throw Error('请选择招兵场');
    const all:Recruit[]=home.recruits;
    const effect=activeBoost(home.storedata,now);
    if(cmd.kind==='finishRecruit'){
      const offer=finishOffer(all,site,now,effect);
      if(!offer||!offer.cost||offer.queue.map(q=>q.id).join(',')!==cmd.ids)throw Error('招募队列已变更');
      spend(home,'FQ',offer.cost,cmd.price);
      for(const q of offer.queue)q.end=now;
      progress(home,catalog,now);return;
    }
    const {active,stacks}=recruitQueue(all,site);
    let first:Recruit|undefined=active;
    if(cmd.kind==='cancelRecruit'){
      const remove=first?.id===cmd.id?first:stacks.find(stack=>stack.at(-1)?.id===cmd.id)?.pop();
      if(!remove||remove.count!==1)throw Error('招募队列已变更');
      if(remove===first)first=undefined;
      home.resources.r4+=Math.min(remove.paid,Math.max(0,home.resources.r4max-home.resources.r4));
    }else{
      if(home.buildinghealthdata?.[site]===0||work.some(w=>w.site===site))throw Error('该招兵场暂时无法招募');
      const {unit,count}=cmd;
      if(!TROOP_IDS.includes(unit)||!unlocked(home,unit)||!Number.isSafeInteger(count)||count<=0)
        throw Error('请选择已解锁的兵种');
      const {size,free}=troopSpace(home,catalog);
      if(count*size(unit)>free)throw Error('兵营容量不足');
      const p=catalog.monsters[unit].props,l=troopLevel(home,unit);
      const paid=atLevel(p.cResource,l),seconds=atLevel(p.cTime,l);
      if(home.resources.r4<paid*count)throw Error('粮草不足');
      for(let n=0;n<count;n++){
        const entry:Recruit={site,key:unit,count:1,end:0,seconds,paid,id:nextRecruitId(home)};
        if(!first){entry.end=recruitDeadline(now,seconds,effect);first=entry;continue;}
        let stack=stacks.find(group=>group[0].key===unit&&group.length<STACK_SIZE);
        if(!stack){
          if(stacks.length>=slotsFor(sites[site].l))throw Error('该招兵场队列已满');
          stack=[];stacks.push(stack);
        }
        stack.push(entry);
      }
      pay(home,{r4:paid*count});
    }
    const queue=first?[first]:[];
    let begin=first?.end??now;
    for(const q of stacks.flat()){
      q.end=begin=recruitDeadline(begin,q.seconds,effect);queue.push(q);
    }
    home.recruits=all.filter(q=>q.site!==site).concat(queue).sort((a,b)=>a.end-b.end);
    return;
  }
  if(cmd.kind!=='build'&&!old)throw Error('建筑已变化');
  if(old&&work.some(w=>w.site===key))throw Error('建筑正在施工');
  const reserved={...sites};
  for(const w of work)reserved[w.site]={id:Number(w.site),t:w.type,l:w.level,X:w.X,Y:w.Y};
  const type=cmd.kind==='build'?Number(cmd.type):old!.t;
  if(!isApprovedBuilding(type)||type===B.chest)throw Error('无法建造');
  if(cmd.kind==='repair'){
    if(!old||home.buildinghealthdata?.[key]===undefined)throw Error('该建筑无需修复');
    const definition=catalog.buildings[type],hp=atLevel(definition.hp??definition.health,old.l);
    const missing=1-home.buildinghealthdata[key]/hp;
    if(!(missing>0)||work.length>=workersOwned(home.storedata))throw Error('请检查损坏程度及工人状态');
    const delay=Math.ceil(Number(definition.repairTime?.[old.l-1]??definition.costs?.[old.l-1]?.time??0)*missing);
    work.push({start:now,site:key,type,level:old.l,X:old.X,Y:old.Y,end:now+delay});
    markLayoutChanged(home);
    return;
  }
  if(cmd.kind==='move'||cmd.kind==='build'){
    if(!Number.isFinite(cmd.x)||!Number.isFinite(cmd.y))throw Error('坐标无效');
    const p=plot(type,cmd.x,cmd.y);
    if(!freePlot(reserved,p,cmd.kind==='move'?key:undefined,ordinaryYardBounds(home.storedata)))throw Error('放置区域重叠或越界');
    if(cmd.kind==='move'){
      if(old!.X===p.x&&old!.Y===p.y)return;
      old!.X=p.x;old!.Y=p.y;
      refreshPlacementKey(home);
      markLayoutChanged(home);
      return;
    }
  }
  const spec=catalog.buildings[type];
  if(cmd.kind!=='build'&&cmd.kind!=='upgrade')throw Error('未知城市操作');
  if(work.length>=workersOwned(home.storedata))throw Error('请等待工人完成当前任务');
  if(cmd.kind==='upgrade'&&home.buildinghealthdata?.[key]===0)throw Error('请先修复该建筑');
  const upgrading=cmd.kind==='upgrade',l=upgrading?old!.l+1:1;
  if(upgrading&&studies.some(q=>q.site===key))throw Error('请先完成该建筑的研习任务');
  const cost=spec.costs?.[l-1];
  if(!cost||!(spec.hp??spec.health)?.[l-1])throw Error('已达最高等级');
  if(!upgrading&&Object.values(reserved).filter(b=>b.t===type).length>=Number(spec.quantity?.[hq]??0))throw Error('主城等级或建筑数量不符合条件');
  for(const [required,n,min] of cost.re??[]){
    if(list.filter(b=>b.t===required&&b.l>=min).length<n)throw Error('未满足前置建筑要求');
  }
  pay(home,cost);
  const pos=upgrading?{x:old!.X,y:old!.Y}:plot(type,cmd.x,cmd.y);
  const id=upgrading?key:String(Math.max(0,...Object.keys(reserved).map(Number))+1);
  work.push({start:now,site:id,type,level:l,X:pos.x,Y:pos.y,end:now+Number(cost.time??0)});
  markLayoutChanged(home);
  progress(home,catalog,now);
}
