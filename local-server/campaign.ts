import type {ArmyHome} from '../src/core/city-layout';
import {LocalWorldError} from './errors';
import {troopLevels} from '../src/core/level-values';
import {Raid,type Scenario} from '../src/battle/raid';
import {RESOURCE_IDS,BUILDING,TROOP_IDS} from '../src/core/ids';
import {capacity,population,canDrop,makeWave,type Wave} from '../src/battle/deploy';
import {soldier,weight,type Selection} from '../src/battle/army';
import {cityBattlefield} from '../src/battle/city';
import {battleRoster,expeditionRoster} from '../src/battle/roster';
import type {Recruit} from '../src/core/recruitment';
import {MAX_STEPS_PER_BATCH,STEPS_PER_SECOND} from '../src/core/time';
import {ATTACK_TIMEOUT as ATTACK_TIMEOUT_SECONDS} from './original-player-rules.js';
import type {Catalog} from '../src/catalog';
type Data=Record<string,any>;

export function scout(defender:Data,catalog:Catalog){
  const field=cityBattlefield({buildingdata:defender.buildingdata,
    buildinghealthdata:defender.buildinghealthdata},catalog.buildings);
  if(!field.buildings.some(b=>b.type!==BUILDING.wall&&b.hp>0))throw Error('城池已被摧毁');
  return field;
}
// Both yards advance again at march time. Include anything in production
// that could complete while the player is looking at the enemy city.
export function scoutRoster(source:Data,defender:Data,buildings:Scenario['buildings']){
  const queue:Recruit[]=source.recruits??[];
  const troops=TROOP_IDS.filter(key=>source.monsters?.[key]>0||queue.some(q=>q.key===key));
  return battleRoster(buildings,troops,defender.construction);
}
export function prepareAttack(body:Data,source:ArmyHome&Data,defender:Data,catalog:Catalog,seed:number){
  const {ids,buildings}=scout(defender,catalog);
  const levels=troopLevels(source),space=capacity(source,catalog);
  if(!space)throw Error('请先建造或修复运兵车');
  const scene:Scenario={buildings,units:[],waves:[],seed,limit:ATTACK_TIMEOUT_SECONDS*STEPS_PER_SECOND};
  // Reserve stable array indices only. Soldiers stay in the city until dropped.
  TROOP_IDS.forEach((key,index)=>{
    if(weight(key,levels,catalog)>space)return;
    const count=source.monsters?.[key]??0;
    for(let j=0;j<count;j++)scene.units.push(soldier(index+1,scene.units.length,levels,catalog));
  });
  // A second tab may have changed the army since scouting. This optional
  // check can only reject a stale preview. All rules use authoritative data.
  if(body.roster!==undefined){
    const actual=expeditionRoster(scene),ready=body.roster;
    if(!Array.isArray(ready?.troops)||!Array.isArray(ready?.towers)||
      actual.troops.some(key=>!ready.troops.includes(key))||actual.towers.some(type=>!ready.towers.includes(type)))
      throw Error('兵力或城防已变化，请返回主城重新侦察');
  }
  commitDrop(scene,body,source,catalog,0);
  return {ids,scene};
}

// Stop at exactly the requested tick, including a final partial batch.
function replayUntil(sim:Raid,end:number){
  while(sim.status==='running'&&sim.army.tick<end){
    sim.advance(Math.min(MAX_STEPS_PER_BATCH,end-sim.army.tick));
  }
}

// One active deployment simulation per attacker. Only the wave log is
// persisted. A cold start can always reconstruct it from the same scenario.
export class DropReplay {
  private readonly sim:Raid;
  constructor(scene:Scenario){
    this.sim=new Raid({...scene,waves:scene.waves?.slice()});
  }
  advanceTo(tick:number){
    if(tick<this.sim.army.tick)throw Error('投兵时间无效');
    replayUntil(this.sim,tick);
    if(this.sim.status!=='running')throw Error('战斗已结束');
    return this.sim.hp;
  }
  reinforce(wave:Wave){this.sim.reinforce(wave);}
}

export function commitDrop(scene:Scenario,body:Data,home:ArmyHome&Data,catalog:Catalog,tick:number,replay?:DropReplay){
  if(!scene.waves||'directions' in body||!Number.isSafeInteger(tick)||tick<(scene.waves.at(-1)?.tick??0)||tick>=scene.limit)
    throw Error('无效的投兵指令');
  const army:Selection=body.army;
  const total=population(army,troopLevels(home),catalog);
  if(!total||total>capacity(home,catalog))throw Error('请选择运兵车容量内的士兵');
  for(const [k,n] of Object.entries(army))if(n>(home.monsters?.[k]??0))throw Error('兵力不足');
  const state=replay??(tick?new DropReplay(scene):undefined);
  const hp=state?.advanceTo(tick);
  if(!canDrop(body.point,total,scene.buildings,catalog,hp))throw Error('请在建筑外的空地投兵');
  const wave=makeWave(scene,army,body.point,tick,total);
  replay?.reinforce(wave);
  scene.waves.push(wave);
  for(const [k,n] of Object.entries(army))if(n)home.monsters[k]-=n;
  return wave;
}

// Never trust damage, inventory or reward amounts from the browser. Re-run the
// committed orders, using the same step sizes and no presentation dependencies.
export function settle(scene:Scenario,ids:string[],source:Data,defender:Data,level:number,retreat?:number){
  if(retreat!==undefined&&(!Number.isSafeInteger(retreat)||retreat<(scene.waves?.at(-1)?.tick??0)||retreat>scene.limit)){
    throw new LocalWorldError('无效的撤退时间',400);
  }
  const loot:Data={},loss:Data={};
  for(const k of RESOURCE_IDS)loot[k]=loss[k]=0;
  let seed=scene.seed;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const award=(key:string,n:number)=>{
    const space=Math.max(0,source.resources[key+'max']-source.resources[key]-loot[key]);
    loot[key]+=Math.min(space,Math.trunc(n*(1+Math.max(0,20-level)*.03)));
  };
  const sim=new Raid(scene,(index,amount,remaining)=>{
    const b=scene.buildings[index],id=ids[index];
    if(b.type===BUILDING.warehouse){
      const options=RESOURCE_IDS.filter(k=>defender.resources[k]+loss[k]>0);
      if(options.length){
        const key=options[Math.floor(random()*options.length)];
        const n=Math.min(Math.ceil(amount),defender.resources[key]+loss[key]);
        loss[key]-=n;award(key,n);
      }
    }else if(b.type>=1&&b.type<=4){
      const store=defender.production?.[id];
      if(store){
        const n=remaining?Math.min(store.count,Math.trunc(amount)):store.count;
        store.count-=n;award('r'+b.type,n);
      }
    }
  });
  replayUntil(sim,retreat??scene.limit);
  const hp=Object.fromEntries(ids.map((id,i)=>[id,sim.hp[i]]));
  const max=scene.buildings.reduce((v,b)=>v+(b.maxHp??b.hp),0);
  const damage=Math.round(100*(1-sim.hp.reduce((v,n)=>v+n,0)/max));
  const report={result:sim.status==='running'?'retreat':sim.status,steps:sim.army.tick,alive:sim.alive,damage,loot};
  const deployed=(scene.waves??[]).reduce((n,w)=>n+(w.tick<=sim.army.tick?w.entries.length:0),0);
  return {hp,report,loss,kills:Math.max(0,deployed-sim.alive)};
}
