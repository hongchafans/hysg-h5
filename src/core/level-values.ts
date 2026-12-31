import {TROOP_IDS,type TroopId} from './ids';

export type TrainingState={academy?:Partial<Record<TroopId,{level?:number|string}>>};

// An absent upgrade means basic stats. Eligibility still comes from the locker.
export function troopLevel(home:TrainingState,key:TroopId):number{
  const rank=Number(home.academy?.[key]?.level);
  return Number.isSafeInteger(rank)&&rank>0?rank:1;
}

export function troopLevels(home:TrainingState):Record<TroopId,number>{
  return Object.fromEntries(TROOP_IDS.map(key=>[key,troopLevel(home,key)])) as Record<TroopId,number>;
}

// Catalog grades start at 1. A short series keeps its last value at higher grades.
export function atLevel(values:readonly number[]|undefined,rank:number):number{
  return values?.[Math.min(Math.max(1,rank),values.length)-1]??0;
}
