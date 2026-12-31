import type {Site} from '../core/city-layout';
import {BUILDING, isApprovedBuilding} from '../core/ids';
import {sanguoSavedFootprint} from '../core/geometry';
import {
  STEP_MS, STEPS_PER_FRAME, CROSSBOW_ATTACK_INTERVAL_MS, CROSSBOW_ATTACK_BURST_SHOTS,
  CROSSBOW_ATTACK_COOLDOWN_MS, ROCKET_FLAME_ATTACK_INTERVAL_MS, CATAPULT_RELEASE_MS
} from '../core/time';
import type {Building, Defense} from './raid';

type City = {
  buildingdata:Readonly<Record<string,Site>>;
  buildinghealthdata?:Readonly<Record<string,number>>;
};
type Definition = {hp?:number[]; health?:number[]; stats?:Record<string,number>[]};

function defense(type:number, stats:Record<string,number>|undefined):Defense|undefined {
  const crossbow=type===BUILDING.crossbow;
  if(!crossbow && type!==BUILDING.catapult && type!==BUILDING.archer && type!==BUILDING.flame) return;
  if(!stats || ![stats.range,stats.rate,stats.damage,stats.speed,stats.splash].every(Number.isFinite)
    || stats.range<=0 || stats.damage<=0 || stats.rate<=0) throw Error('Missing tower stats '+type);
  const rate=crossbow ? CROSSBOW_ATTACK_INTERVAL_MS/STEP_MS :
    type===BUILDING.flame ? ROCKET_FLAME_ATTACK_INTERVAL_MS/STEP_MS : stats.rate*STEPS_PER_FRAME;
  return {
    range:stats.range, rate, speed:crossbow?0:stats.speed, damage:stats.damage, splash:stats.splash,
    lift:type===BUILDING.catapult?CATAPULT_RELEASE_MS/STEP_MS:0,
    burst:crossbow?{shots:CROSSBOW_ATTACK_BURST_SHOTS,recovery:CROSSBOW_ATTACK_COOLDOWN_MS/STEP_MS}:undefined
  };
}

// Map a surface yard to a detached simulation snapshot. Retain instance IDs in
// array order for event correlation. A type ID is never an instance ID.
// Garrison contents, economy and settlement are outside this read-only boundary.
export function cityBattlefield(home:City, catalog:Readonly<Record<string,Definition>>) {
  const ids:string[]=[];
  const seen=new Set<string>();
  let headquarters=0;
  const buildings:Building[]=Object.entries(home.buildingdata).map(([key,b])=>{
    const id=String(b.id??key);
    const type=Number(b.t),level=Number(b.l);
    if(!id || seen.has(id)) throw Error('Invalid or duplicate building id '+id);
    seen.add(id);
    ids.push(id);
    const size=sanguoSavedFootprint(type),spec=catalog[type];
    if(!isApprovedBuilding(type)||!size||!spec) throw Error('Unknown city building '+type);
    const maximum=(spec.hp??spec.health)?.[level-1];
    if(!Number.isInteger(level)||level<1||maximum==null||!Number.isFinite(maximum)||maximum<=0)
      throw Error('Invalid building level '+id);
    if(type===BUILDING.headquarters) headquarters++;
    const hp=home.buildinghealthdata?.[id]??b.hp??maximum;
    if(!Number.isFinite(hp)||hp<0||!Number.isFinite(b.X)||!Number.isFinite(b.Y))
      throw Error('Invalid health or position '+id);
    return {
      type,level,hp,maxHp:maximum,footprint:{x:b.X,y:b.Y,width:size[0],height:size[1]},
      defense:defense(type,spec.stats?.[level-1])
    };
  });
  if(headquarters!==1) throw Error('Expected one headquarters');
  return {ids,buildings};
}
