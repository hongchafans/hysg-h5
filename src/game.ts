import {assertCityLayout,type CityHome} from './core/city-layout';
import {formatAmount} from './format';
import {images} from './assets/images';
import type {Endpoint,RequestArgs,Result,Neighbour} from './protocol/game';
import type {CityOrder} from './protocol/city-order';
import {GameFlow} from './scene/game-flow';
import {loadScene,type PrepareScene} from './scene/loading';
import {shop} from './shop-panel';
import {hatchery,housing,studyWindow} from './military-panels';
import {openAlliance} from './alliance-panel';
import {GovernorOfficeWindow} from './render/governor-window';
import './render/governor-window.css';
import type {Work} from './render/building-work-status';
import {collectable,productionAt} from './core/city-stock';
import {ordinaryYardBounds,timeCost,workersOwned} from './core/city-rules';
import {catalog} from './catalog';
import {RESOURCE_LABELS,RESOURCE_NAMES,SANGUO_BUILDING_NAMES as names,SANGUO_TROOP_NAMES as units} from './sanguo-names';
import {BUILDING as B,RESOURCE_IDS,TROOP_IDS,type TroopId} from './core/ids';
import {battleRoster,expeditionRoster} from './battle/roster';
import {troopLevels} from './core/level-values';
import {calculateBaseLevel} from './core/experience';
import {type Study} from './core/study';
import {questWindow} from './quest-panel';
import {Deployment} from './deployment';
import {canDrop} from './battle/deploy';
import {deploymentRing} from './battle/deployment-area';
import {sanguoPlacementToIso as iso} from './core/geometry';
import {practiceBattle,practiceRules} from './battle/practice';
import {construction,buildingOptions} from './construction-panel';
import {openPractice} from './practice-panel';
import {cityBattlefield} from './battle/city';
import type {Snapshot,Scenario} from './battle/raid';
import type {Point} from './battle/contact';
import {STEPS_PER_SECOND} from './core/time';
import {freePlot,plot} from './core/site';
import {hudSnapshot,hudFriends,hudWorkers,SanguoHud} from './render/sanguo-hud';
import {hudControlState} from './render/sanguo-hud-controls';
import {Stage} from './scene/stage';
import {isRequestFailure,type LocalServerHost} from './data/local-server-host';
import {anchorMenu,button,close,confirmCredits,framed,fitWindow,list,message,orders,panel,problem,row,show,text} from './panel';

type Data=Record<string,any>;
function readHome(host:LocalServerHost):CityHome&Data{
  const home=host.savedHome;
  assertCityLayout(home);
  return home;
}
const costText=(c:Data)=>RESOURCE_IDS.map((key,i)=>c[key]?RESOURCE_NAMES[i]+' '+formatAmount(c[key]):'').filter(Boolean).join(' · ');
const duration=(s:number)=>s>=3600?Math.floor(s/3600)+'小时 '+Math.ceil(s%3600/60)+'分':s>=60?Math.floor(s/60)+'分 '+s%60+'秒':Math.max(0,s)+'秒';
const city=(h:Data)=>cityBattlefield({buildingdata:h.buildingdata,buildinghealthdata:h.buildinghealthdata},catalog.buildings);

function defensePercent(buildings:Scenario['buildings'],hp?:Float64Array){
  const max=buildings.reduce((sum,b)=>sum+(b.maxHp??b.hp),0);
  const current=buildings.reduce((sum,b,i)=>sum+(hp?.[i]??b.hp),0);
  return max?Math.round(100*current/max):0;
}

export class Game {
  private readonly lifecycle=new AbortController();
  private stage=new Stage(document.getElementById('field')!);
  private hud=new SanguoHud(document.body,key=>this.action(key).catch(problem));
  private home:CityHome&Data;
  private ids:string[]=[];
  private sites:Scenario['buildings']=[];
  private layoutRevision=0;
  private collectControl?:{id:string;button:HTMLButtonElement};
  private level=1;
  private readonly flow=new GameFlow();
  private get scene(){return this.flow.scene;}
  private get target(){return this.flow.target;}
  private get placing(){return this.flow.placement;}
  private bucket?:Deployment;
  private cursor?:Point;
  private summary?:HTMLElement;
  private defense=100;
  private tick=0;
  private saving=false;
  private serverOffset=0;
  private workerTimer=0;
  private practiceTimer=0;
  private timedPanel?:{active:()=>boolean;redraw:()=>void;tick?:()=>void};
  private military(site:string){
    return {
      site,home:this.home,now:()=>this.now(),time:duration,order:(command:CityOrder)=>this.order(command),
      watch:(active:()=>boolean,redraw:()=>void,tick?:()=>void)=>{this.timedPanel={active,redraw,tick};},
    };
  }
  private now(){return Math.floor(Date.now()/1000)+this.serverOffset;}
  constructor(private host:LocalServerHost){
    this.home=readHome(host);
    this.stage.onProgress=s=>this.frame(s);
    this.stage.onEnd=()=>{void this.finish().catch(problem);};
    this.stage.onError=e=>message(e.message);
    this.stage.onSelect=(i,p)=>this.select(i,p).catch(problem);
    this.stage.onHover=p=>this.hover(p);
    this.stage.muted=localStorage.getItem('hysg-muted')==='1';
    const {signal}=this.lifecycle;
    window.addEventListener('resize',()=>{this.hud.resize();fitWindow();},{signal});
    document.addEventListener('fullscreenchange',()=>{if(document.fullscreenElement)this.stage.zoomedOut=false;this.refresh();},{signal});
    window.addEventListener('keydown',e=>{if(e.key==='Escape'&&this.placing)this.cancelPlacement();},{signal});
    window.addEventListener('pagehide',event=>{
      if(!event.persisted)this.dispose();
    },{signal});
  }
  dispose(){
    if(this.lifecycle.signal.aborted)return;
    this.lifecycle.abort();
    clearInterval(this.workerTimer);
    clearTimeout(this.practiceTimer);
    this.stage.dispose();
    images.clear();
  }
  private async request<K extends Endpoint>(path:K,...args:RequestArgs<K>):Promise<Result<K>>{
    const data=await this.host.request(path,...args);
    if(isRequestFailure(data))throw Error(data.message||data.errorMessage||'操作未完成');
    this.home=readHome(this.host);
    return data;
  }
  async ready(progress:(fraction:number)=>void=()=>{}){
    if(!this.home.expedition)await this.sendCityOrder({kind:'sync'});
    else this.level=calculateBaseLevel(this.home.points??0,this.home.basevalue??0);
    if(this.lifecycle.signal.aborted)return;
    // Weight completed phases, independently of connection speed or elapsed time.
    progress(.04);
    const resume=!!this.home.expedition;
    let cityProgress=0,battleProgress=0;
    const report=()=>progress(.04+(resume ? .2*(cityProgress+battleProgress):.4*cityProgress));
    await Promise.all([
      this.stage.load(value=>{cityProgress=value;report();}),
      resume?this.stage.prepareBattle('attack',value=>{battleProgress=value;report();},expeditionRoster(this.home.expedition.scene))
        :this.stage.prepareDamage(city(this.home).buildings)
    ]);
    if(this.lifecycle.signal.aborted)return;
    this.drawCity();this.refresh();
    progress(.45);
    await this.stage.prepareCity(fraction=>progress(.45+.53*fraction));
    if(this.lifecycle.signal.aborted)return;
    this.stage.beginRendering();
    progress(1);
    if(this.home.expedition)this.launch(this.home.expedition.scene);
    else this.friends();
    this.workerTimer=window.setInterval(()=>{
      if(this.flow.mode!=='city'||this.saving)return;
      this.updateCollect();
      if(!this.timedPanel?.active())this.timedPanel=undefined;
      this.timedPanel?.tick?.();
      const h=this.home;
      if([...(h.construction??[]),h.recruits?.[0],...(h.studies??[])].some(q=>q?.end<=this.now())){
        void this.order({kind:'sync'}).then(()=>{
          if(this.timedPanel?.active())this.timedPanel.redraw();
        }).catch(problem);
      }
    },1000);
  }
  private async sendCityOrder(command:CityOrder){
    const {level,now}=await this.request('city/order',command);
    this.level=level;
    this.serverOffset=now-Math.floor(Date.now()/1000);
  }
  private async friends(){
    try{this.hud.contacts(hudFriends(await this.request('friends')));}catch{/* optional local contacts */}
  }
  private async order(command:CityOrder){
    if(this.saving||this.scene)throw Error('请等待当前操作完成');
    this.saving=true;
    try{
      await this.sendCityOrder(command);
      // A resource transfer or recruit completion must not restart every
      // animation or rebuild the city. Reconcile just the warehouse fill.
      if(this.layoutRevision===(this.home.layoutRevision??0))this.stage.updateStock(this.home.resources,ordinaryYardBounds(this.home.storedata));
      else{
        await this.stage.prepareDamage(city(this.home).buildings);
        if(!this.lifecycle.signal.aborted)this.drawCity();
      }
    }finally{this.saving=false;this.refresh();}
  }
  private drawCity(){
    const {ids,buildings}=city(this.home);
    this.ids=ids;this.sites=buildings;this.layoutRevision=this.home.layoutRevision??0;
    const work=new Map<number,Work>();
    const visible=buildings.slice();
    for(const q of this.home.construction??[]){
      let index=ids.indexOf(q.site);
      const fresh=index===-1;
      if(fresh){
        // Construction previews are visible and selectable, never battle targets.
        const data={...this.home.buildingdata,[q.site]:{id:q.site,t:q.type,l:q.level,X:q.X,Y:q.Y}};
        const preview=city({...this.home,buildingdata:data});
        index=visible.push(preview.buildings[preview.ids.indexOf(q.site)])-1;
      }
      const b=visible[index],repair=!fresh&&b.level===q.level;
      work.set(index,{state:fresh?'building':repair?'repairing':'upgrading',start:q.start??this.now(),end:q.end,
        initial:repair?b.hp/(b.maxHp??b.hp):0});
    }
    this.stage.city(visible,this.home.resources,work,this.now(),ordinaryYardBounds(this.home.storedata));
    this.defense=defensePercent(buildings);
  }
  private refresh(){
    const h=this.home;
    const state=hudSnapshot(h,this.level,this.defense);
    const workers=hudWorkers((h.construction??[]).map(w=>names[w.type]),workersOwned(h.storedata));
    const controls=hudControlState({saving:this.saving,zoomed:this.stage.zoomedOut,
      fullscreen:!!document.fullscreenElement,muted:this.stage.muted});
    this.hud.present(state,workers,controls,this.flow.atHome);
  }
  private async action(key:string){
    if(key==='sound'){this.stage.muted=!this.stage.muted;localStorage.setItem('hysg-muted',String(+this.stage.muted));this.refresh();return;}
    if(key==='fullscreen'){if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();return;}
    if(key==='zoom'){this.stage.zoomedOut=!this.stage.zoomedOut;this.refresh();return;}
    if(this.flow.mode==='scout')return;
    if(this.scene){message(this.home.expedition?'出战已保存':'演武场使用独立副本');return;}
    this.cancelPlacement();
    if(key==='save'){await this.order({kind:'sync'});message('已保存城池');return;}
    if(key==='gift')return message('包裹暂未开放');
    if(key==='dungeon')return message('称雄副本暂未开放');
    if(key==='build')return this.build();
    if(key==='map')return this.map();
    if(key.startsWith('friend-')||key==='invite'){
      const current=framed('好友','friends',495,370);
      const friends=hudFriends(await this.request('friends'));
      if(!current())return;
      for(const friend of friends)row(friend.name,friend.level?friend.level+' 级':'');
      if(!friends.length)text(list,'暂无好友');
      return;
    }
    if(key==='store'||key==='credits')return this.store();
    if(/^resource-[1-4]$/.test(key))return this.store(Number(key.slice(-1)));
    if(key.startsWith('worker-')){
      const i=Number(key.slice(7));
      if(i>=workersOwned(this.home.storedata))return this.store();
      const job=this.home.construction?.[i];
      if(job)return this.stage.focus(plot(job.type,job.X,job.Y),500);
      return this.tasks();
    }
    if(key==='quests'||key==='profile')return this.quests();
    if(key==='alliance')return this.alliance();
    if(key==='governor'){
      const site=this.ids.findIndex(id=>this.home.buildingdata[id].t===B.governor);
      if(site<0){message('请先建造都督府');return;}
      return this.governor();
    }
    return this.stock();
  }
  private governor(){
    close();
    const office=new GovernorOfficeWindow(()=>office.destroy());
    office.mount(document.body);
  }
  private build(){
    construction(this.home,(type,level,card)=>this.stage.thumbnail(type,level,card),duration,t=>this.place(t));
  }
  private place(type:number,site?:string,mouse?:Point){
    close();
    const b=site?this.home.buildingdata[site]:null;
    const r=plot(type,0,0);
    const center={x:r.width/2,y:r.height/2};
    const offset=b&&mouse?{x:mouse.x-b.X,y:mouse.y-b.Y}:center;
    this.flow.place({type,site,offset});
    orders.className='';orders.hidden=false;orders.replaceChildren();
    this.hover(b?{x:b.X+offset.x,y:b.Y+offset.y}:this.cursor??{x:0,y:0});
    text(orders,'点选空地放置'+names[type],'span');
    button('取消',()=>this.cancelPlacement(),orders);
  }
  private cancelPlacement(){
    this.flow.cancelPlacement();orders.hidden=true;this.stage.cancelPlacement();
  }
  private hover(p:Point){
    this.cursor=p;
    if(this.target){
      const point=iso(p.x,p.y),total=this.bucket?.total??0;
      this.stage.zone=total?{...point,...deploymentRing(total),
        valid:canDrop(point,total,this.target.buildings,catalog,this.stage.health)}:undefined;
      return;
    }
    if(!this.placing)return;
    const {site,type,offset}=this.placing;
    const next=plot(type,p.x-offset.x,p.y-offset.y);
    const reserved:Parameters<typeof freePlot>[0]={...this.home.buildingdata};
    for(const w of this.home.construction??[])reserved[w.site]={t:w.type,X:w.X,Y:w.Y};
    const bounds=ordinaryYardBounds(this.home.storedata);
    this.stage.place(type,site?this.ids.indexOf(site):-1,next,freePlot(reserved,next,site,bounds),bounds);
  }
  private async select(index:number,p:Point){
    if(this.saving||this.flow.mode==='settling')return;
    if(this.target)return this.flow.canDeploy&&this.bucket?this.drop(p):undefined;
    if(this.scene)return;
    if(!this.placing){if(index>=this.ids.length)this.tasks();else if(index>=0)this.site(index,p);return;}
    this.hover(p);
    const r=this.stage.outline!,{site,type}=this.placing;
    if(!r.valid){
      if(site)this.cancelPlacement();
      message(site?'位置被占用或超出城界，建筑已归位':'请放在城内空地');return;
    }
    await this.order(site?{kind:'move',site,x:r.x,y:r.y}:{kind:'build',type,x:r.x,y:r.y});
    this.cancelPlacement();message(site?'已移动'+names[type]:'已开始建造'+names[type]);
  }
  private site(index:number,p:Point,details=false){
    const id=this.ids[index],b=this.home.buildingdata[id],spec=catalog.buildings[b.t];
    const info=this.sites[index],cost=spec.costs?.[b.l];
    if(details)return buildingOptions(this.home,id,info.hp,info.maxHp??info.hp,
      (t,l,card)=>this.stage.thumbnail(t,l,card),duration,()=>this.site(this.ids.indexOf(id),p),async()=>{
        await this.order({kind:'upgrade',site:id});close();message('已开始升级');
      });
    show(names[b.t]+'　'+b.l+' 级','building-menu');
    if(b.t===B.governor)button('武将',()=>this.governor());
    if(b.t===B.practice){
      button('防守演练',()=>this.practice(id));
    }
    if(b.t===B.recruitment)button('招兵',()=>this.recruit(id));
    if(b.t===B.barracks)button('士兵容量',()=>this.barracks());
    if(b.t===B.academy||b.t===B.training){
      button(b.t===B.academy?'解锁兵种':'训练兵种',()=>this.study(id));
    }
    if(b.t>=1&&b.t<=4&&info.hp>0&&!this.home.construction?.some(w=>w.site===id)){
      this.collectControl={id,button:button('',()=>this.collect(id))};
      this.updateCollect();
    }
    if(b.t===B.warehouse)button('库存',()=>this.stock());
    if(b.t===B.transport)button('出战',()=>this.map());
    if(info.hp<(info.maxHp??info.hp))button('修复 · '+duration(Math.ceil((spec.repairTime?.[b.l-1]??0)*(1-info.hp/info.maxHp!))),async()=>{await this.order({kind:'repair',site:id});close();});
    if(cost&&info.hp>0)button('升级',()=>this.site(index,p,true));
    if(b.t!==B.chest){
      let mouse:Point|undefined;
      const move=button('移动',()=>this.place(b.t,id,mouse));
      move.onpointerdown=e=>{mouse=this.stage.point(e.clientX,e.clientY);};
    }
    button('详情',()=>this.site(index,p,true));
    anchorMenu(this.stage.screen(p));
  }
  private quests(group?:number,received?:string){
    questWindow({
      home:this.home,preview:(t,l)=>this.stage.thumbnail(t,l,false),tasks:()=>this.tasks(),
      collect:id=>this.order({kind:'claimQuest',id}),refresh:(i,prizes)=>this.quests(i,prizes),
    },group,received);
  }
  private tasks(){
    framed('城务','tasks',565,390);
    const h=this.home;
    row(h.name+' · '+this.level+' 级','城防 '+this.defense+'%　急速令 '+h.credits);
    for(const w of h.construction??[]){
      const title=names[w.type]+' '+w.level+' 级';
      const line=row(title,duration(w.end-this.now()));
      button('加速',()=>{
        const price=timeCost(w.end-this.now());
        confirmCredits('立即完成',title,price,()=>this.tasks(),()=>
          this.order({kind:'speedUp',task:'construction',site:w.site,end:w.end,price}));
      },line);
    }
    if(!h.construction?.length)row('工人空闲','可建造或升级建筑');
    for(const site of this.ids.filter(id=>h.buildingdata[id].t===B.recruitment)){
      const queue=h.recruits?.filter((q:Data)=>q.site===site);
      if(!queue?.length)continue;
      const line=row('招兵场 · '+units[queue[0].key]+' 等 '+queue.length+' 人',duration(queue.at(-1).end-this.now()));
      button('查看',()=>this.recruit(site),line);
    }
    for(const task of h.studies??[]){
      const line=row((task.level===1?'解锁 ':'训练 ')+units[task.unit],duration(task.end-this.now()));
      if(task.site)button('查看',()=>this.study(task.site),line);
      else this.cancelStudy(task,line,()=>this.tasks());
    }
    button('建造',()=>this.build());button('军团',()=>this.alliance());
    button('战报',async()=>{
      const current=framed('最近战报','reports',565,390);
      const data=await this.request('attacklogs');
      if(!current())return;
      for(const log of data.attackLogs??[])row(log.attacker_username+' → '+log.defender_username,
        '破坏 '+(log.attackreport?.damage??0)+'%　'+costText(log.loot??{}));
      if(!list.childElementCount)text(list,'暂无战报');
      button('返回',()=>this.tasks());
    });
  }
  private store(resource=0,back?:()=>void){
    shop(this.home,resource,i=>this.store(i,back),command=>this.order(command),()=>this.stock(),this.now(),back);
  }
  private stock(){
    framed('城池资源','stock',450,356);
    RESOURCE_IDS.forEach((key,i)=>{
      const current=this.home.resources[key],max=this.home.resources[key+'max'];
      const line=row(RESOURCE_NAMES[i],formatAmount(current)+' / '+formatAmount(max));
      button('补充',()=>this.store(i+1),line);
    });
    row('急速令',String(this.home.credits??0));
    button('建造',()=>this.build());
  }
  private updateCollect(){
    const control=this.collectControl;
    if(!control)return;
    const {button,id}=control,b=this.home.buildingdata[id];
    if(!panel.open||!b||button.isConnected===false){this.collectControl=undefined;return;}
    const stock=productionAt(catalog.buildings[b.t],b.l,this.home.production?.[id],this.now());
    const qty=collectable(this.home.resources,b.t,stock.count);
    const label='收取 '+formatAmount(qty);
    if(button.textContent!==label)button.textContent=label;
    button.title=RESOURCE_NAMES[b.t-1]+'库存 '+stock.count+(qty<stock.count?'，仓库空间不足':'');
    button.disabled=!qty||this.saving;
  }
  private async collect(site:string){
    const key='r'+this.home.buildingdata[site].t,before=this.home.resources[key];
    await this.order({kind:'collect',site});
    const gained=this.home.resources[key]-before;
    close();message(gained?costText({[key]:gained}):'暂时没有可收取的资源');
  }
  private alliance(){
    return openAlliance((...args)=>args[0]==='alliance/roster'
      ?this.request(args[0]):this.request(args[0],args[1]));
  }
  private barracks(){
    housing(this.military(''),()=>this.barracks());
  }
  private recruit(site:string,key:TroopId='C1'){
    hatchery(this.military(site),k=>this.recruit(site,k),key,back=>this.store(-1,back));
  }
  private cancelStudy(task:Study,parent:HTMLElement,back:()=>void){
    button('取消',()=>{
      const {site,unit,end,paid,resource}=task;
      framed(task.level===1?'取消解锁':'取消训练','confirm',370,202);
      const stock=this.home.resources;
      const refund=Math.min(paid,Math.max(0,stock[resource+'max']-stock[resource]));
      text(list,units[unit]+'　可退回'+RESOURCE_LABELS[resource]+' '+formatAmount(refund));
      if(refund<paid)text(list,'仓库空间不足，超出的部分无法退回。');
      button('返回',back);
      button('确认取消',async()=>{await this.order({kind:'cancelStudy',site,unit,end});back();});
    },parent);
  }
  private study(site:string,key?:TroopId){
    studyWindow(this.military(site),k=>this.study(site,k),(job,parent,back)=>this.cancelStudy(job,parent,back),key);
  }
  private async map(){
    const current=framed('争霸','neighbours',565,390);
    const pending=text(list,'正在读取周边城池…');
    const {bases}=await this.request('bm/neighbours/get');
    if(!current())return;
    pending.remove();
    for(const b of bases??[]){
      const line=row(b.username,'等级 '+b.level+'　破坏 '+b.destroyed+'%'+(b.blocked?'　仅可侦察 · '+b.blocked:''));
      button('侦察',()=>this.scout(b),line);
    }
    if(!list.childElementCount)text(list,'附近没有其他城池');
  }
  private async enterScene(title:string,prepare:PrepareScene){
    if(this.saving||this.flow.mode!=='city')return;
    this.saving=true;
    try{await loadScene(title,this.lifecycle.signal,prepare);}
    finally{
      this.saving=false;
      if(!this.lifecycle.signal.aborted)this.refresh();
    }
  }
  private scout(b:Neighbour){
    return this.enterScene('正在载入目标城池',async(progress,signal)=>{
      const {buildings,blocked,roster}=await this.request('city/scout',{baseid:b.baseid});
      signal.throwIfAborted();
      progress(.05);
      if(blocked)await this.stage.prepareVisit(buildings);
      else await this.stage.prepareBattle('attack',value=>progress(.05+.95*value),roster);
      return ()=>{
        close();this.stage.center();this.cursor=undefined;
        this.flow.scout({baseid:b.baseid,name:b.username,buildings,roster},!!blocked);
        this.stage.city(buildings,{},new Map(),this.now());
        this.defense=defensePercent(buildings);
        if(blocked){
          this.bucket=undefined;this.stage.zone=undefined;
          orders.replaceChildren();orders.className='';orders.hidden=false;
          text(orders,b.username,'strong');
          text(orders,'仅可侦察 · '+blocked,'span');
          button('返回主城',()=>this.returnHome(),orders);
        }else this.showBucket();
      };
    });
  }
  private showBucket(){
    this.stage.zone=undefined;this.bucket=undefined;
    this.bucket=new Deployment(this.home,troopLevels(this.home),this.target!.name,!!this.scene,async()=>{
      if(this.saving)return;
      if(this.scene)return this.finish(true);
      this.returnHome();
    },()=>{if(this.cursor)this.hover(this.cursor);});
    this.summary=this.bucket.summary;
  }
  private returnHome(){
    clearTimeout(this.practiceTimer);this.practiceTimer=0;
    this.flow.home();this.bucket=undefined;this.cursor=undefined;this.summary=undefined;
    orders.hidden=true;orders.className='';orders.replaceChildren();
    this.stage.center();this.drawCity();this.refresh();
  }
  private async drop(p:Point){
    const army=this.bucket!.army,point=iso(p.x,p.y);
    if(!this.bucket!.total){message('请先选择投放的士兵');return;}
    this.hover(p);
    if(!this.stage.zone?.valid){message('请在建筑外的空地投兵');return;}
    this.saving=true;orders.inert=true;
    try{
      if(!this.scene){
        await this.request('city/march',{baseid:this.target!.baseid,point,army,roster:this.target!.roster});
        this.launch(this.home.expedition.scene);
      }else{
        const tick=await this.stage.hold();
        if(tick<(this.scene.waves?.at(-1)?.tick??0))throw Error('正在恢复已保存的战斗');
        const {wave}=await this.request('city/drop',{id:this.home.expedition.id,tick,point,army});
        this.stage.reinforce(wave);
        this.showBucket();
      }
    }finally{this.saving=false;orders.inert=false;this.stage.resume();}
  }
  private practice(id:string){
    return this.enterScene('正在载入演武场',async progress=>{
      await this.stage.prepareBattle('practice',progress,battleRoster(this.sites,TROOP_IDS));
      return ()=>this.choosePractice(id);
    });
  }
  private choosePractice(id:string){
    const h=this.home,levels=troopLevels(h);
    const rules=practiceRules(h.buildingdata[id].l,levels,catalog);
    openPractice(rules,(army,direction)=>{
      if(this.saving||this.flow.mode!=='city')throw Error('请等待当前操作完成');
      const current=this.home;
      const scene=practiceBattle(city(current).buildings,ordinaryYardBounds(current.storedata),
        army,direction,troopLevels(current),catalog,crypto.getRandomValues(new Uint32Array(1))[0]);
      this.preparePractice(scene);
    });
  }
  private preparePractice(scene:Scenario){
    close();this.flow.practice(scene);this.tick=0;
    orders.hidden=false;orders.className='practice-orders';orders.replaceChildren();
    this.summary=text(orders,'3','span');
    button('终止进攻',()=>this.finish(true),orders);
    this.refresh();
    this.stage.focus(scene.buildings.find(b=>b.type===B.practice)!.footprint,2000);
    let remaining=3;
    const next=()=>{
      if(this.scene!==scene)return;
      if(--remaining>0){
        this.summary!.textContent=String(remaining);
        this.practiceTimer=window.setTimeout(next,1000);
        return;
      }
      this.practiceTimer=0;
      this.summary!.textContent='不要惊慌！';
      this.stage.start(scene,ordinaryYardBounds(this.home.storedata));
      this.stage.focus(scene.buildings.find(b=>b.type===B.headquarters)!.footprint,1000);
    };
    this.practiceTimer=window.setTimeout(next,1000);
  }
  // Only a real expedition opens the manual deployment controls. Practice
  // also has a wave for the landing animation, but never creates an expedition.
  private launch(scene:Scenario){
    close();this.tick=0;this.defense=defensePercent(scene.buildings);
    const e=this.home.expedition;
    this.flow.attack(scene,{baseid:e.uid,name:e.name,buildings:scene.buildings});
    this.showBucket();
    this.refresh();this.stage.start(scene);
  }
  private frame(s:Snapshot){
    const scene=this.scene!;
    this.tick=s.tick;
    const defense=defensePercent(scene.buildings,s.buildings);
    if(this.stage.zone&&this.cursor)this.hover(this.cursor);
    const deployed=scene.waves?.reduce((n,w)=>n+(w.tick<=s.tick?w.entries.length:0),0)??scene.units.length;
    const status=!this.home.expedition&&s.tick<STEPS_PER_SECOND?'不要惊慌！':'兵力 '+s.alive+' / '+deployed+'　'+duration(Math.ceil((scene.limit-s.tick)/STEPS_PER_SECOND));
    if(this.summary!.textContent!==status)this.summary!.textContent=status;
    if(defense!==this.defense){this.defense=defense;this.refresh();}
  }
  private async finish(withdraw=false){
    const scene=this.scene;
    if(!scene||!this.flow.settle())return;
    try{
      const e=this.home.expedition;
      if(e&&withdraw){
        this.tick=await this.stage.hold();
        if(this.tick<(scene.waves?.at(-1)?.tick??0))throw Error('正在恢复已保存的战斗');
      }
      const report=e?await this.request('city/settle',{id:e.id,...(withdraw?{retreat:this.tick}:{})}):undefined;
      this.returnHome();
      if(e){
        framed('出战结果','battle-result',315,175);
        if(report?.expired)text(list,'本场已失效，守城数据没有被覆盖。');
        else{
          row(({victory:'攻城成功',defeat:'进攻失败',timeout:'时间结束',retreat:'已撤退'} as Data)[report!.result],
            '破坏 '+report!.damage+'%　剩余 '+report!.alive+' 人');
          row('战利品',costText(report!.loot)||'无');
        }
        button('返回城池',close);
      }else message(withdraw?'已结束演武':'演武结束，已返回城池');
    }catch(error){
      this.flow.retry();
      throw error;
    }finally{this.stage.resume();}
  }
}
