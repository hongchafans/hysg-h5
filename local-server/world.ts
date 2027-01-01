import {assertCityLayout,markLayoutChanged} from '../src/core/city-layout';
import {routes,isEndpoint,type Endpoint} from '../src/protocol/game';
import {parseCityOrder} from '../src/protocol/city-order';
import {LocalWorldError} from './errors';
import {updateQuests} from '../src/core/quests';
import {cityOrder,progress} from './city';
import {prepareAttack,settle,scout,scoutRoster,commitDrop,DropReplay} from './campaign';
import type {Catalog} from '../src/catalog';
import {WORLD_VERSION, assertPlayerSave, validateWorld} from '../src/core/save';
import {attackLootHandler} from '../src/data/original-persistence.js';
import {calculateBaseLevel} from '../src/core/experience';
import {localMail} from './mail';
import {localAttackHistory} from './attack-history';
import {friends,withAllianceRoster,LOCAL_PLAYER_AVATAR,type SocialRecords} from './social';
import {allianceMenu,changeAlliance,initializeAllianceWorld} from './alliance-menu';
import {ordinaryYardBounds} from '../src/core/city-rules';
import {migrateSanguoSavedPlacement} from '../src/core/saved-placement';
import {migrateCityContent} from '../src/core/migrate-city';
import {setPlayerRuleTime,isAttackActive,damageProtection,levelPermission,levelGapFor,AttackPermission,
  defenderLootHandler,NEIGHBOUR_DROP_LEVEL_RANGE} from './original-player-rules.js';
type Json=Record<string,any>;
export {LOCAL_PLAYER_AVATAR};
export type LocalPlayerSeed={uid:number;name:string;token:string;save:string};
export type WorldStorage={read():string|null;write(value:string):void};
type Player={uid:number;name:string;token:string;state:Json&{home:Json};lastSeen?:number;blockedUsers?:number[];allianceId?:number|null;allianceRole?:string|null;worldId?:string};
type World=SocialRecords&{version:typeof WORLD_VERSION;players:Record<string,Player>;sessions:Record<string,Json>;logs:Json[];history:Record<string,Json>;receipts:Record<string,Json>;[key:string]:any;
  friendships?:string[];nextFriendshipId?:number;nextGiftId?:number;baseUpdates?:Json[];nextUpdateId?:number;truces?:Json[];messages?:Json[];threads?:Json[]};
export {LocalWorldError};
/** Changes to both cities, the battle record and the request receipt commit together. */
export class LocalPlayerWorld {
  private state:World;
  // Requests run serially. A failed validation or write discards speculative
  // simulation state, so retries always start from committed waves.
  private readonly replays=new Map<number,DropReplay>();
  private queue:Promise<unknown>=Promise.resolve();
  constructor(
    private catalog:Catalog, private storage:WorldStorage, seeds:LocalPlayerSeed[],
    private now=()=>Math.floor(Date.now()/1000), private random=()=>Math.random(),
    friendPairs:readonly (readonly [number,number])[]=[]
  ){
    const stored=storage.read();
    // The parsed world is a private draft. Commit only after all players pass every migration.
    let initial:string|null=null;
    if(stored!==null){
      const parsed=JSON.parse(stored);
      validateWorld(parsed);
      initial=JSON.stringify(parsed);
      this.state=parsed;
    }else{
      this.state={version:WORLD_VERSION,players:{},sessions:{},logs:[],history:{},receipts:{}};
      for(const seed of seeds){
        if(!Number.isSafeInteger(seed.uid)||seed.uid<=0||!seed.token||this.state.players[seed.uid])throw new Error('Invalid local player');
        const state=JSON.parse(seed.save),baseid=String(1000000000+seed.uid);
        assertPlayerSave(state);
        Object.assign(state.home,{userid:seed.uid,saveuserid:seed.uid,name:seed.name,basename:seed.name,
          baseid,homebaseid:Number(baseid),basesaveid:Number(baseid),type:'main',attackid:0});
        this.state.players[seed.uid]={uid:seed.uid,name:seed.name,token:seed.token,state};
      }
    }
    // Add local account metadata without reseeding any existing player's yard.
    if(this.state.friendships===undefined||this.state.friendRows===undefined||this.state.gifts===undefined||this.state.baseUpdates===undefined||this.state.truces===undefined||this.state.messages===undefined||this.state.threads===undefined){
      const next=this.state;
      next.friendships??=friendPairs.map(([a,b])=>{
        if(a===b||!next.players[a]||!next.players[b])throw new Error('Invalid local friendship');
        return this.friendKey(a,b);
      });
      next.friendRows??=[];next.nextFriendshipId??=Math.max(0,...next.friendRows.map(row=>Number(row.id)||0))+1;
      next.gifts??=[];next.nextGiftId??=Math.max(0,...next.gifts.map(row=>Number(row.id)||0))+1;
      next.baseUpdates??=[];next.nextUpdateId??=1;next.truces??=[];next.messages??=[];next.threads??=[];
    }
    // Recover the sender identity used to group attack notifications.
    const uidByName=new Map(Object.values(this.state.players).map(player=>[player.name,String(player.uid)]));
    for(const player of Object.values(this.state.players)){
      for(const attack of player.state.home.attacks??[]){
        if((attack.fbid===undefined||attack.fbid==='')&&uidByName.has(String(attack.name))){
          attack.fbid=uidByName.get(String(attack.name));
        }
      }
    }
    {
      let changed=false;
      for(const player of Object.values(this.state.players)){
        const {home}=player.state;
        if(Object.values(migrateCityContent(home)).some(entries=>entries.length)){
          player.state.revision++;
          changed=true;
        }
        if(migrateSanguoSavedPlacement(home,ordinaryYardBounds(home.storedata)).changed){
          player.state.revision++;
          changed=true;
        }
      }
      if(changed)this.state.receipts={};
    }
    initializeAllianceWorld(this.state);
    const ready=JSON.stringify(this.state);
    if(ready!==initial)storage.write(ready);
  }
  session(uid:number):Json {
    const player=this.player(this.state,uid);
    return {uid,token:player.token,baseid:player.state.home.baseid,...this.inspect(uid)};
  }
  inspect(uid:number):Json {
    const player=this.player(this.state,uid);
    return {savedHome:structuredClone(player.state.home)};
  }
  private player(world:World,uid:number):Player {
    const player=world.players[uid];if(!player)throw new LocalWorldError('Local player UID not found',404);return player;
  }
  request(uid:number,token:string,path:string,body:Json,requestId:string):Promise<Json> {
    const run=async()=>{
      if(!isEndpoint(path))throw new LocalWorldError('Unknown game action',404);
      const current=this.player(this.state,uid);
      if(token!==current.token)throw new LocalWorldError('Invalid local player session',401);
      if(!requestId||requestId.length>128)throw new LocalWorldError('Missing local transaction ID',400);
      const key=uid+'/'+requestId;
      if(this.state.receipts[key]){
        const receipt=this.state.receipts[key];
        if(receipt.input!==JSON.stringify([path,body]))throw new LocalWorldError('Transaction ID was reused for a different request',400);
        return {result:structuredClone(receipt.result),...this.inspect(uid)};
      }
      const next:World=structuredClone(this.state),actor=this.player(next,uid),now=this.now();setPlayerRuleTime(now);
      if(!body||Array.isArray(body)||typeof body!=='object')throw new LocalWorldError('无效请求',400);
      const result=await this.perform(next,actor,path,body,now);
      // Viewing a menu has no persistent side effects and never needs an
      // idempotency receipt. Keep transactional writes for gameplay commands.
      if(routes[path]==='read')
        return {result,...this.inspect(uid)};
      next.receipts[key]={input:JSON.stringify([path,body]),result:structuredClone(result)};
      const receipts=Object.keys(next.receipts).filter(k=>k.startsWith(uid+'/'));
      for(const stale of receipts.slice(0,-64))delete next.receipts[stale];
      this.storage.write(JSON.stringify(next));this.state=next;
      if(path==='city/march'||path==='city/settle')this.replays.delete(uid);
      return {result,...this.inspect(uid)};
    };
    const result=this.queue.then(run);
    this.queue=result.catch(()=>{if(path==='city/drop')this.replays.delete(uid);});
    return result;
  }
  private target(world:World,id:string):Player|undefined {
    return Object.values(world.players).find(p=>String(p.state.home.baseid)===id);
  }
  private friendKey(a:number,b:number):string {return [a,b].sort((a,b)=>a-b).join('/');}
  private areFriends(world:World,a:number,b:number):boolean {return world.friendships!.includes(this.friendKey(a,b));}
  private mail(world:World,now:number){return localMail(world,now,LOCAL_PLAYER_AVATAR,(a,b)=>this.areFriends(world,a,b),(message,status)=>new LocalWorldError(message,status));}
  private async neighbours(world:World,actor:Player,now:number):Promise<Json> {
    const level=calculateBaseLevel(actor.state.home.points,actor.state.home.basevalue);
    const attackHistory=localAttackHistory(world.history,now),recent=await attackHistory.recent(actor.uid);
    const truces=await this.mail(world,now).truces(actor.uid,Object.values(world.players).map(p=>p.uid));
    const bases=Object.values(world.players).filter(p=>p.uid!==actor.uid&&p.state.home.mapversion===1).map(target=>{
      const home=target.state.home,targetLevel=calculateBaseLevel(home.points,home.basevalue),outgoing=world.history[actor.uid+'/'+target.uid],incoming=world.history[target.uid+'/'+actor.uid];
      // Scouts can visit every local yard. Retain the level/range restrictions
      // when the player actually commits a deployment.
      const outOfRange=Math.abs(level-targetLevel)>NEIGHBOUR_DROP_LEVEL_RANGE&&!recent.has(target.uid);
      // The source timeout controls whether a yard is available to load. A
      // neighbour read does not revoke the current attack's final save: the
      // client forces retreat at exactly seven minutes and settles afterwards.
      const active=isAttackActive(home);
      if(home.protected&&home.protected<=now)home.protected=0;
      const truce=truces.get(target.uid),permission=truce?.trucestate==='accepted'?AttackPermission.TRUCE_ACTIVE:
        home.protected>now?(home.protected===home.createtime+7*86400?AttackPermission.SPECIAL_PROTECTION:AttackPermission.DAMAGE_PROTECTION):
        active?AttackPermission.UNDER_ATTACK:levelPermission({
          attackerLevel:level,defenderLevel:targetLevel,retaliations:incoming?.retaliations_owed??0,levelGap:levelGapFor(1),
        });
      const blocked=home.protected>now?'该城池处于保护期':active?'该城池正在遭受攻击':
        permission===AttackPermission.TRUCE_ACTIVE?'双方处于停战期':
        outOfRange||permission===AttackPermission.LEVEL_RESTRICTION?'城主等级差距过大':
        target.lastSeen!==undefined&&target.lastSeen>=now-60?'该城主目前在线':undefined;
      const base:any={blocked,userid:target.uid,baseid:home.baseid,baseseed:home.baseseed,level:targetLevel,username:target.name,basename:target.name,ownerName:target.name,
        saved:target.lastSeen??0,friend:Number(this.areFriends(world,actor.uid,target.uid)),wm:0,destroyed:Number(home.destroyed??0),attackpermitted:permission,pic:LOCAL_PLAYER_AVATAR,
        attacker:active?home.attacks.at(-1)?.name:undefined,attacksto:outgoing?.attacks??0,attacksfrom:incoming?.attacks??0,
        retaliatecount:permission===AttackPermission.VENGEANCE_MODE?incoming?.retaliations_owed??0:0,
        attacksTodayCount:outgoing?.attacks_today??0,attacksTodayDate:outgoing?.last_attack_at??0};
      if(truce){base.trucestate=truce.trucestate;if(truce.expires_at)base.truceexpire=Number(truce.expires_at)-now;}
      return base;
    });
    return {error:0,wmbases:[],bases:await attackHistory.decorate(actor.uid,bases)};
  }
  private async neighbour(world:World,actor:Player,target:Player,now:number):Promise<Json>{
    const base=(await this.neighbours(world,actor,now)).bases.find((p:Json)=>p.userid===target.uid);
    if(!base)throw new LocalWorldError('目标已不在周边',403);
    return base;
  }
  private async begin(world:World,actor:Player,target:Player,now:number):Promise<void> {
    const home=target.state.home;
    const {blocked,attackpermitted:permission}=await this.neighbour(world,actor,target,now);
    if(blocked)throw new LocalWorldError(blocked,403);
    if(await this.mail(world,now).active(actor.uid,target.uid))throw new LocalWorldError('双方处于停战期',403);
    if(home.attacks.length>3)home.attacks=home.attacks.slice(-2);
    home.attacks.push({fbid:String(actor.uid),name:actor.name,pic_square:LOCAL_PLAYER_AVATAR,friend:Number(this.areFriends(world,actor.uid,target.uid)),count:1,starttime:now,seen:false});
    await damageProtection(actor.state.home,'attack');
    const attackid=world.logs.length+1;home.attackid=attackid;home.lastattackername=actor.name;
    const log={id:world.logs.length+1,attacker_userid:actor.uid,attacker_username:actor.name,attacker_pic_square:LOCAL_PLAYER_AVATAR,
      defender_userid:target.uid,defender_username:target.name,defender_pic_square:LOCAL_PLAYER_AVATAR,type:'main',x:null,y:null,loot:{},attackreport:{},attacktime:new Date(now*1000).toISOString()};
    world.logs.push(log);world.sessions[target.uid]={attacker:actor.uid,defender:target.uid,attackid,started:now,logid:log.id};
    await localAttackHistory(world.history,now).record(actor.uid,target.uid,permission);
  }
  private async perform(world:World,actor:Player,endpoint:Endpoint,body:Json,now:number):Promise<Json> {
    if(endpoint.startsWith('city/')){
      const target=this.target(world,String(body.baseid));
      const catalog=this.catalog,home=actor.state.home;
      const current=home.expedition;
      if(endpoint==='city/settle'||endpoint==='city/drop'){
        if(!current||current.id!==body.id)throw new LocalWorldError('出战已结算或无效');
        const defender=this.player(world,current.uid),yard=defender.state.home;
        const session=world.sessions[current.uid];
        if(!session||session.ended||session.attacker!==actor.uid||session.attackid!==current.id||
           yard.attackid!==current.id||yard.basesaveid!==current.basesaveid){
          if(endpoint==='city/drop')throw new LocalWorldError('本场已失效，请撤退');
          delete home.expedition;
          return {expired:true};
        }
        if(endpoint==='city/drop'){
          try{
            const replay=this.replays.get(actor.uid)??new DropReplay(current.scene);
            assertCityLayout(home);
            const wave=commitDrop(current.scene,body,home,catalog,body.tick,replay);
            this.replays.set(actor.uid,replay);
            actor.state.revision++;
            return {wave};
          }catch(error){throw new LocalWorldError((error as Error).message,400);}
        }
        const {hp,report,loss,kills}=settle(current.scene,current.ids,home,yard,calculateBaseLevel(home.points,home.basevalue),body.retreat);
        attackLootHandler(report.loot,home);
        defenderLootHandler(loss,yard);
        const stats=yard.stats??={};
        stats.kills=(stats.kills??0)+kills;
        updateQuests(yard);
        Object.assign(yard,{buildinghealthdata:hp,attackreport:report,damage:report.damage,
          destroyed:report.result==='victory'?1:0,attackid:0,over:1,savetime:now});
        markLayoutChanged(yard);
        await damageProtection(yard);
        const log=world.logs.find(log=>log.id===session.logid)!;
        log.attackreport=report;log.loot=report.loot;
        session.ended=now;
        defender.state.revision++;
        delete home.expedition;
        actor.state.revision++;
        return report;
      }
      if(current)throw new LocalWorldError('请先完成出战');
      if(isAttackActive(home))throw new LocalWorldError('主城正在受到攻击');
      if(endpoint==='city/order'){
        try{cityOrder(home,catalog,parseCityOrder(body),now);}catch(error){throw new LocalWorldError((error as Error).message,400);}
        home.savetime=now;actor.state.revision++;
        return {level:calculateBaseLevel(home.points,home.basevalue),now};
      }
      if(!target||target.uid===actor.uid)throw new LocalWorldError('请选择其他城池');
      const yard=target.state.home;
      if(endpoint==='city/scout'){
        const {blocked}=await this.neighbour(world,actor,target,now);
        const preview=structuredClone(yard);
        progress(preview,catalog,now);
        try{
          const {buildings}=scout(preview,catalog);
          return {buildings,blocked,roster:blocked?undefined:scoutRoster(home,preview,buildings)};
        }
        catch(error){throw new LocalWorldError((error as Error).message,400);}
      }
      if(endpoint!=='city/march')throw new LocalWorldError('未知操作',404);
      await this.begin(world,actor,target,now);
      progress(home,catalog,now);progress(yard,catalog,now);
      try{
        assertCityLayout(home);
        const committed=prepareAttack(body,home,yard,catalog,Math.floor(this.random()*0x100000000));
        home.expedition={...committed,id:yard.attackid,basesaveid:yard.basesaveid,uid:target.uid,name:target.name};
      }catch(error){throw new LocalWorldError((error as Error).message,400);}
      actor.state.revision++;
      return {id:yard.attackid};
    }
    if(endpoint==='alliance/roster')return allianceMenu(world,actor.uid,now);
    if(endpoint==='alliance/manage')return changeAlliance(world,actor.uid,now,body);
    if(endpoint==='friends')return friends(world,actor.uid,now);
    if(endpoint==='bm/neighbours/get')return withAllianceRoster(world,await this.neighbours(world,actor,now));
    if(endpoint==='attacklogs'){
      return {attackLogs:world.logs.filter(log=>log.attacker_userid===actor.uid||log.defender_userid===actor.uid).slice(-50).reverse()};
    }
    throw new LocalWorldError('未知操作',404);
  }
}
