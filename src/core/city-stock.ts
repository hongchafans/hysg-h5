import {BUILDING as B,TROOP_IDS,type TroopId} from './ids';
import {atLevel,troopLevel} from './level-values';

type Values=Record<string,any>;
type Producer={produce?:number[];capacity?:number[];cycleTime?:number[]};
type Store={time:number;count:number};

// The menu projects the stored timestamp locally. Only the server commits it.
export function productionAt(spec:Producer,rank:number,saved:Store|undefined,now:number):Store{
  const {time,count}=saved??{time:now,count:0};
  const period=atLevel(spec.cycleTime,rank);
  const cycles=period?Math.max(0,Math.floor((now-time)/period)):0;
  return {time:time+cycles*period,count:Math.min(atLevel(spec.capacity,rank),count+cycles*atLevel(spec.produce,rank))};
}
export function collectable(resources:Values,type:number,stored:number){
  const key='r'+type;
  return Math.min(stored,Math.max(0,resources[key+'max']-resources[key]));
}

type TroopCatalog={
  buildings:Record<string,{capacity?:number[]}>;
  monsters:Record<string,{props:Record<string,number[]>}>;
};
export function troopSpace(home:Values,data:TroopCatalog){
  const size=(k:TroopId)=>atLevel(data.monsters[k].props.cStorage,troopLevel(home,k));
  const capacity=Object.values<Values>(home.buildingdata).reduce((n,b)=>
    n+(b.t===B.barracks?atLevel(data.buildings[b.t].capacity,b.l):0),0);
  const reserved=(home.recruits??[]).reduce((n:number,q:{key:TroopId;count:number})=>n+q.count*size(q.key),0);
  const used=TROOP_IDS.reduce((n,k)=>n+(home.monsters?.[k]??0)*size(k),0);
  return {capacity,reserved,used,free:Math.max(0,capacity-reserved-used),size};
}
