import {atLevel} from '../core/level-values';
import type {Soldier} from './siege';
import {SANGUO_MELEE_COOLDOWN_TICKS} from './melee-cadence';
import {troopId} from '../core/ids';

export type ArmyData={monsters:Record<string,{props:Record<string,number[]>}>;sprites:Record<string,{width:number}>};
export type Selection=Record<string,number>;
export function weight(key:string,levels:Selection,data:ArmyData){
  const table=data.monsters[key].props.bucket;
  const cost=atLevel(table,levels[key]||1);
  if(!(cost>0))throw Error('兵种运载量无效');
  return cost;
}
export function soldier(kind:number,i:number,levels:Selection,data:ArmyData):Soldier{
  const key=troopId(kind),p=data.monsters[key].props;
  const level=Math.max(1,Math.trunc(levels[key]||1));
  const stat=(values:number[])=>atLevel(values,level);
  return {id:String(i),kind,targetGroup:stat(p.targetGroup),x:0,y:0,hp:stat(p.health),
    radius:Math.max(3,data.sprites[key].width*.18),speed:stat(p.speed),cooldown:0,
    delay:kind===5?(p.attackDelay?stat(p.attackDelay):60):SANGUO_MELEE_COOLDOWN_TICKS,damage:stat(p.damage)};
}
