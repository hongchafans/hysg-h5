import base from './base.json';
import {catalog} from '../../src/catalog';
import {TROOP_IDS,troopId} from '../../src/core/ids';
import {soldier,weight,type Selection,type ArmyData} from '../../src/battle/army';
import type {Building,Scenario} from '../../src/battle/raid';
import type {Soldier} from '../../src/battle/siege';
import {nativeDeploymentRadius} from '../../src/battle/deployment-area';
import {STEPS_PER_SECOND} from '../../src/core/time';
import {cityBattlefield} from '../../src/battle/city';

export function scenario(count:number,kind:number,directions:number,seed=1213813575){
  const {buildings}=cityBattlefield({buildingdata:{...base}},catalog.buildings);
  const army:Record<string,number>={};
  for(let i=0;i<count;i++){
    const key=troopId(kind||(Math.floor(i/directions)%TROOP_IDS.length+1));
    army[key]=(army[key]??0)+1;
  }
  return formation(buildings,army,{},catalog,directions,seed);
}

// Fixed lanes and sample limits belong only to this repeatable stress fixture.
function formation(buildings:Building[], army:Selection, levels:Selection, data:ArmyData, directions:number, seed:number):Scenario{
  if(![1,4].includes(directions)||!Number.isInteger(seed))throw Error('无效的部署参数');
  let count=0;
  for(const [key,n] of Object.entries(army)){
    if(!TROOP_IDS.some(k=>k===key)||!Number.isSafeInteger(n)||n<0)throw Error('编队数量有误');
    count+=n;
  }
  if(count<1||count>480)throw Error('请选择 1 至 480 名士兵');
  const units:Soldier[]=[],population=new Float64Array(directions);
  let rng=seed;
  const random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  // Cycle the four lanes per troop type to preserve mixed formations.
  for(let rank=0;units.length<count;rank+=directions){
    for(let kind=1;kind<=14;kind++){
      const key=troopId(kind);
      for(let j=0;j<directions&&rank+j<(army[key]??0);j++){
        const i=units.length;
        population[i%directions]+=weight(key,levels,data);
        units.push(soldier(kind,i,levels,data));
      }
    }
  }
  const bounds=[0,0,0,0];
  for(const {footprint:r} of buildings){
    bounds[0]=Math.max(bounds[0],r.y+r.height);
    bounds[1]=Math.max(bounds[1],r.x+r.width);
    bounds[2]=Math.max(bounds[2],-r.y);
    bounds[3]=Math.max(bounds[3],-r.x);
  }
  for(let i=0;i<count;i++){
    const dir=i%directions,radius=nativeDeploymentRadius(population[dir]);
    // Compress only the overflowing axes of a wave to keep the entire formation in bounds.
    const angle=random()*2*Math.PI,r=Math.sqrt(random())*radius;
    const dx=r*Math.cos(angle),dy=r*Math.sin(angle);
    const depth=Math.sqrt(1.25)*radius;
    const span=Math.min(depth,(1250-bounds[dir]-21)/2);
    const side=(dy+dx/2)*Math.min(1,1200/depth);
    const front=bounds[dir]+21+span+(dy-dx/2)*span/depth;
    const sign=dir>=2?-1:1;
    const a=sign*(dir%2?front:side),b=sign*(dir%2?side:front);
    units[i].x=a-b;units[i].y=(a+b)/2;
  }
  return {units,buildings,seed,limit:120*STEPS_PER_SECOND};
}
