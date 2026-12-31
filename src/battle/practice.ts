import {atLevel} from '../core/level-values';
import {BUILDING,TROOP_IDS,type TroopId} from '../core/ids';
import {STEPS_PER_SECOND} from '../core/time';
import {SANGUO_CELL_GROUND_UNITS,sanguoPlacementToIso} from '../core/geometry';
import {soldier,weight,type ArmyData,type Selection} from './army';
import {LANDING_STEPS,type Wave} from './deploy';
import {nativeDeploymentRadius} from './deployment-area';
import type {Building,Scenario} from './raid';

type Data=ArmyData&{buildings:Record<string,{capacity?:number[]}>};
type Bounds={width:number;height:number};

// Original arrow order. These are directions on the screen, expressed in
// ground axes. The first four are available before the third upgrade tier.
const approaches=[
  {name:'左上',x:-1,y:0},{name:'右上',x:0,y:-1},
  {name:'右下',x:1,y:0},{name:'左下',x:0,y:1},
  {name:'上',x:-1,y:-1},{name:'右',x:1,y:-1},
  {name:'下',x:1,y:1},{name:'左',x:-1,y:1},
] as const;

export function practiceRules(level:number,levels:Selection,data:Data){
  const capacity=data.buildings[BUILDING.practice].capacity?.[level-1];
  if(!Number.isInteger(level)||!capacity)throw Error('演武场等级无效');
  const costs:Selection={};
  for(const key of TROOP_IDS){
    const sizes=data.monsters[key].props.cStorage;
    costs[key]=atLevel(sizes,levels[key]||1);
    if(!(costs[key]>0))throw Error('兵种容量无效');
  }
  return {capacity,costs,directions:approaches.slice(0,level<3?4:8)};
}
export type PracticeRules=ReturnType<typeof practiceRules>;

export function practiceBattle(buildings:Building[],bounds:Bounds,army:Selection,direction:number,
  levels:Selection,data:Data,seed:number):Scenario{
  const yard=buildings.find(b=>b.type===BUILDING.practice);
  if(!yard)throw Error('请先建造演武场');
  const rules=practiceRules(yard.level,levels,data);
  const from=rules.directions[direction];
  if(!Number.isInteger(direction)||!from)throw Error('当前演武场无法选择该方向');
  let used=0,population=0;
  for(const [key,count] of Object.entries(army)){
    if(!TROOP_IDS.includes(key as TroopId)||!Number.isSafeInteger(count)||count<0)throw Error('兵种或数量无效');
    used+=count*rules.costs[key];
    population+=count*weight(key,levels,data);
  }
  if(!used||used>rules.capacity)throw Error('请选择演练容量内的兵力');

  // Storage pays for troops. Bucket weight separately sizes the one wave.
  // A radius r in screen space occupies up to sqrt(1.25)*r on each ground axis.
  const radius=nativeDeploymentRadius(population);
  const clearance=Math.sqrt(1.25)*radius+SANGUO_CELL_GROUND_UNITS;
  const distance=Math.min(from.x?bounds.width/2:Infinity,from.y?bounds.height/2:Infinity)+clearance;
  const point=sanguoPlacementToIso(from.x*distance,from.y*distance);
  const wave:Wave={tick:0,point,entries:[]};
  const units:Scenario['units']=[];
  let rng=seed;
  const random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  for(const [index,key] of TROOP_IDS.entries()){
    for(let n=0;n<(army[key]??0);n++){
      const i=units.length,angle=random()*2*Math.PI,r=random()*radius;
      const unit=soldier(index+1,i,levels,data);
      unit.x=point.x+Math.cos(angle)*r;
      unit.y=point.y+Math.sin(angle)*r;
      units.push(unit);
      wave.entries.push({i,x:unit.x,y:unit.y,landing:LANDING_STEPS});
    }
  }
  return {buildings,units,waves:[wave],seed,limit:120*STEPS_PER_SECOND};
}
