import {troopLevel} from './level-values';
import {resourceCost,timeCost} from './city-rules';
import {BUILDING as B,type TroopId} from './ids';

export type Study={
  site:string;unit:TroopId;level:number;end:number;
  resource:'r3'|'r4';paid:number;
};
type Home=Record<string,any>;
type Creature={level?:number;resource?:number;time?:number;trainingCosts?:number[][]};

export function unlocked(home:Home,key:string){
  return home.lockerdata?.[key]?.t===2;
}

// An academy unlocks new troops. Each training ground can advance one
// unlocked troop at a time, up to its own building level plus one.
export function studyOffer(home:Home,site:string,key:TroopId,creature:Creature){
  const b=home.buildingdata[site],unlock=b?.t===B.academy;
  const known=unlocked(home,key);
  const current=known?troopLevel(home,key):0;
  const level=current+1;
  const need=unlock?Number(creature.level??1):current;
  const price=unlock?[creature.resource,creature.time]:
    creature.trainingCosts?.[current-1];
  const cost=Number(price?.[0]),seconds=Number(price?.[1]);
  const jobs:Study[]=home.studies??[];
  const blocked=(!unlock&&b?.t!==B.training)?'请选择兵法学院或训练场':
    (home.buildinghealthdata?.[site]??b.hp)===0?'请先修复建筑':
    home.construction?.some((q:Home)=>q.site===site)?'建筑正在施工':
    unlock&&known?'已解锁':
    !unlock&&!known?'请先在兵法学院解锁':
    jobs.some(q=>q.unit===key)?(unlock?'正在解锁':'正在训练'):
    !Number.isSafeInteger(cost)||cost<0||!Number.isSafeInteger(seconds)||seconds<0?'已达最高等级':
    b.l<need?(unlock?'兵法学院':'训练场')+'需要 '+need+' 级':
    jobs.some(q=>q.site===site)?(unlock?'兵法学院正在解锁兵种':'训练场正在训练兵种'):'';
  const problem=blocked||(home.resources.r3<cost?'金属不足':'');
  const instant=blocked?undefined:timeCost(seconds)+resourceCost(cost);
  return {level,need,cost,seconds,problem,instant};
}
