import {BUILDING,TROOP_IDS,troopId,type TroopId} from '../core/ids';
import type {Building,Scenario} from './raid';

export type BattleRoster={troops:readonly TroopId[];towers:readonly number[]};
const towerTypes=[BUILDING.archer,BUILDING.catapult,BUILDING.flame,BUILDING.crossbow];

export function battleRoster(buildings:Building[],troops:readonly TroopId[],construction:readonly {type:number}[]=[]):BattleRoster{
  const towers=towerTypes.filter(type=>buildings.some(b=>b.type===type&&b.hp>0)||construction.some(w=>w.type===type));
  return {troops,towers};
}

// A restored expedition includes units that were already dropped and deducted
// from inventory, as well as the reserves assigned to later waves.
export function expeditionRoster(scene:Scenario){
  const kinds=new Set(scene.units.map(u=>troopId(u.kind)));
  return battleRoster(scene.buildings,TROOP_IDS.filter(key=>kinds.has(key)));
}
