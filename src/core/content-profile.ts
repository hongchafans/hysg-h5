import {refreshPlacementKey} from './save';
import {BUILDING} from './ids';
export type NativeContentProfile='original'|'hysg-core';
export const CORE_DEFENSE_TOWERS=[
  {type:BUILDING.archer,original:'Sniper Tower',target:'弓箭塔'},
  {type:BUILDING.catapult,original:'Cannon Tower',target:'抛石塔'},
  {type:BUILDING.crossbow,original:'Tesla Tower',target:'强弩楼'},
  {type:BUILDING.flame,original:'Laser Tower',target:'火箭楼'},
] as const;
export const RETIRED_CORE_TOWER_TYPES=[115,118] as const;
export const isRetiredCoreTower=(type:unknown)=>RETIRED_CORE_TOWER_TYPES.includes(Number(type) as 115|118);
export const SINGLE_TRAP_TYPE=24;
export const RETIRED_HEAVY_TRAP_TYPE=117;
const isUnavailableCoreBuilding=(type:unknown)=>isRetiredCoreTower(type)||Number(type)===RETIRED_HEAVY_TRAP_TYPE||Number(type)===114;
type Json=Record<string,any>;
export function coreBuildingCatalog<T extends {id?:unknown}>(items:T[],enabled:boolean,inferno=false):T[]{
  return enabled&&!inferno?items.filter(item=>!isUnavailableCoreBuilding(item.id)):items.concat();
}
/** Merge only the old heavy-trap identity. Positions, IDs, health, funds and
 * armies stay intact; normal trap statistics are read from type24 at load. */
export function mergeCoreTraps(home:Json):string[]{
  const changed:string[]=[];
  for(const [key,building]of Object.entries(home.buildingdata??{}) as [string,Json][]){
    if(Number(building.t)!==RETIRED_HEAVY_TRAP_TYPE)continue;
    building.t=SINGLE_TRAP_TYPE;changed.push('trap:'+key);
  }
  const stock=home.researchdata;
  if(stock){
    // Frozen BaseTemplate uses bTYPE for stored quantity and blTYPE for the
    // stored building's level. Both trap types have only one normal level.
    if('b117' in stock){stock.b24=Number(stock.b24??0)+Number(stock.b117);delete stock.b117;changed.push('stored:b117');}
    if('bl117' in stock){stock.bl24=Math.max(Number(stock.bl24??1),Number(stock.bl117));delete stock.bl117;changed.push('stored:bl117');}
  }
  for(const template of home.savetemplate??[]){
    const data=typeof template.data==='string'?JSON.parse(template.data):template.data;
    if(!data||typeof data!=='object')continue;
    let converted=false;
    for(const node of Object.values(data) as Json[]){
      if(node&&typeof node==='object'&&Number(node.type)===RETIRED_HEAVY_TRAP_TYPE){node.type=SINGLE_TRAP_TYPE;converted=true;}
    }
    if(converted){template.data=typeof template.data==='string'?JSON.stringify(data):data;changed.push('template:'+template.slotid);}
  }
  return changed;
}
/** Remove only the selected two tower types and their own parallel save rows. */
export function retireCoreTowers(home:Json):string[]{
  const removed:string[]=[];
  for(const [key,building]of Object.entries(home.buildingdata??{}) as [string,Json][]){
    if(!isRetiredCoreTower(building.t))continue;
    delete home.buildingdata[key];removed.push(key);
    for(const field of ['buildinghealthdata','buildingresources']){
      for(const id of new Set([key,String(building.id??key),'b'+String(building.id??key)]))
        if(home[field])delete home[field][id];
    }
  }
  // Frozen BFOUNDATION stores buildingkeydata as a concatenated position
  // checksum, not an ID dictionary. Never delete string index properties.
  if(removed.length)refreshPlacementKey(home);
  for(const type of RETIRED_CORE_TOWER_TYPES){
    for(const key of ['b'+type,'bl'+type]){
      if(home.researchdata&&key in home.researchdata){delete home.researchdata[key];removed.push('stored:'+key);}
    }
  }
  // Original BaseTemplate.exportData is a numeric-key dictionary of nodes.
  // Keep template slots/names and every surviving node's coordinates/ID.
  for(const template of home.savetemplate??[]){
    const data=typeof template.data==='string'?JSON.parse(template.data):template.data;
    if(!data||typeof data!=='object')continue;
    let changed=false;
    for(const [key,node]of Object.entries(data) as [string,Json][]){
      if(node&&typeof node==='object'&&isRetiredCoreTower(node.type)){delete data[key];changed=true;}
    }
    if(changed){template.data=typeof template.data==='string'?JSON.stringify(data):data;removed.push('template:'+template.slotid);}
  }
  return removed;
}
export function containsRetiredCoreTower(buildings:unknown,template=false):boolean {
  const data=typeof buildings==='string'?JSON.parse(buildings):buildings;
  return !!data&&typeof data==='object'&&Object.values(data).some((node:any)=>node&&isUnavailableCoreBuilding(template?node.type:node.t));
}
export function containsRetiredCoreTowerStock(stock:unknown):boolean {
  const data=typeof stock==='string'?JSON.parse(stock):stock;
  return !!data&&typeof data==='object'&&[...RETIRED_CORE_TOWER_TYPES,RETIRED_HEAVY_TRAP_TYPE,114].some(type=>Number(data['b'+type])>0||Number(data['bl'+type])>0);
}
