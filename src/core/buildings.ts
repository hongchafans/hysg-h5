import {refreshPlacementKey} from './save';
import {isApprovedBuilding} from './ids';
export {APPROVED_BUILDING_TYPES, isApprovedBuilding} from './ids';
type Json=Record<string,any>;
export function approvedBuildingCatalog<T extends {id?:unknown;type?:unknown;group?:unknown}>(items:T[]):T[]{
  return items.filter(item=>isApprovedBuilding(item.id)&&item.type!=='decoration'&&Number(item.group)!==4);
}
const decode=(value:any)=>typeof value==='string'?JSON.parse(value):value;
export function removeUnapprovedBuildings(home:Json):string[]{
  const changes:string[]=[];
  for(const [key,b]of Object.entries(home.buildingdata??{}) as [string,Json][]){
    if(isApprovedBuilding(b.t))continue;
    delete home.buildingdata[key];changes.push('building:'+key+':'+b.t);
    for(const field of ['buildinghealthdata','buildingresources'])for(const id of new Set([key,String(b.id??key),'b'+String(b.id??key)]))if(home[field])delete home[field][id];
  }
  if(changes.length)refreshPlacementKey(home);
  for(const field of ['researchdata','inventory','storedata'])for(const key of Object.keys(home[field]??{})){
    const match=(field==='researchdata'?/^bl?(\d+)$/:/^BUILDING(\d+)$/).exec(key);
    if(match&&!isApprovedBuilding(match[1])){delete home[field][key];changes.push(field+':'+key);}
  }
  for(const template of home.savetemplate??[]){
    const data=decode(template.data);if(!data||typeof data!=='object')continue;let changed=false;
    for(const[key,b]of Object.entries(data) as [string,Json][]){if(b&&typeof b==='object'&&!isApprovedBuilding(b.type)){delete data[key];changed=true;}}
    if(changed){template.data=typeof template.data==='string'?JSON.stringify(data):data;changes.push('template:'+template.slotid);}
  }
  return changes;
}
export function containsUnapprovedBuildingSave(body:Json):boolean {
  const buildings=decode(body.buildingdata),stock=decode(body.researchdata);
  return Boolean(buildings&&Object.values(buildings).some((b:any)=>b&&!isApprovedBuilding(b.t)))||Boolean(stock&&Object.keys(stock).some(key=>{const m=/^bl?(\d+)$/.exec(key);return m&&!isApprovedBuilding(m[1])&&Number(stock[key])>0;}));
}
