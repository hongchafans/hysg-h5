import type {CityLayout} from '../core/city-layout';
import {STEPS_PER_SECOND} from '../core/time';
import {sanguoFootprintCenter,sanguoPlacementFromIso} from '../core/geometry';
import {BUILDING,TROOP_IDS,troopId} from '../core/ids';
import {deploymentDiameter,nativeDeploymentRadius} from './deployment-area';
import {weight,type Selection} from './army';
import type {Building,Scenario} from './raid';
import type {Point} from './contact';

type Catalog={
  buildings:Record<string,{size:number;capacity?:number[]}>;
  monsters:Record<string,{props:Record<string,number[]>}>;
  sprites:Record<string,{width:number}>;
};

export type Wave={tick:number;point:Point;entries:(Point&{i:number;landing:number})[]};
export const LANDING_STEPS=.6*STEPS_PER_SECOND;

export function capacity(home:CityLayout,data:Catalog){
  for(const [key,b] of Object.entries(home.buildingdata)){
    if(b.t===BUILDING.transport&&home.buildinghealthdata?.[b.id??key]!==0)
      return data.buildings[b.t].capacity?.[b.l-1]??0;
  }
  return 0;
}
export function population(army:Selection,levels:Selection,data:Catalog){
  if(!army||Array.isArray(army)||typeof army!=='object')throw Error('请选择士兵');
  let total=0;
  for(const [key,n] of Object.entries(army)){
    if(!TROOP_IDS.some(k=>key===k)||!Number.isSafeInteger(n)||n<0)throw Error('投兵数量有误');
    total+=n*weight(key,levels,data);
  }
  return total;
}

// BASE.BuildingOverlap uses integer ellipse diameters and integer screen distance.
// The centre and scatter are in projected map pixels, never window coordinates.
function edge(angle:number,size:number){
  return .5/Math.hypot(Math.cos(angle)/Math.trunc(size),Math.sin(angle)/Math.trunc(size*.5));
}
export function canDrop(p:Point,total:number,buildings:Building[],data:Catalog,hp?:ArrayLike<number>){
  if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!(total>0))return false;
  const g=sanguoPlacementFromIso(p.x,p.y);
  if(Math.max(Math.abs(g.x),Math.abs(g.y))+Math.sqrt(1.25)*nativeDeploymentRadius(total)>1250)return false;
  const size=deploymentDiameter(total);
  return !buildings.some((b,i)=>{
    if((hp?.[i]??b.hp)<=0)return false;
    const c=sanguoFootprintCenter(b.footprint),dx=p.x-c.x,dy=p.y-c.y;
    const angle=Math.atan2(dy,dx);
    return Math.trunc(Math.hypot(dx,dy))<edge(angle,size)+edge(angle,data.buildings[b.type].size*.5);
  });
}

export function makeWave(scene:Scenario,army:Selection,point:Point,tick:number,total:number):Wave{
  const selected={...army},used=new Set(scene.waves!.flatMap(w=>w.entries.map(e=>e.i)));
  let seed=scene.seed+Math.imul(used.size,0x9e3779b9);
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const entries:Wave['entries']=[];
  scene.units.forEach((u,i)=>{
    const key=troopId(u.kind);
    if(!selected[key]||used.has(i))return;
    selected[key]--;
    const angle=random()*2*Math.PI,r=Math.floor(random()*nativeDeploymentRadius(total));
    // All fourteen surface troops use the same ground entry, including C14.
    const landing=LANDING_STEPS;
    entries.push({i,landing,x:point.x+Math.sin(angle)*r,y:point.y+Math.cos(angle)*r});
  });
  if(!entries.length||Object.values(selected).some(Boolean))throw Error('兵力不足');
  return {tick,point:{x:point.x,y:point.y},entries};
}
