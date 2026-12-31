import {APPROVED_BUILDING_TYPES} from './ids';
import {quests,type Quest} from './quest-catalog';

type Home=Record<string,any>;
type Counters=Record<string,number>;

// An absent counter means the feature is not available in the surface city.
// Imported completion flags still take precedence, including one-off goals.
export function questCounters(home:Home):Counters{
  const stats=home.stats??{};
  const counters:Counters={blvl:0,kills:stats.kills??0,singleclickbank:stats.singleclickbank??0};
  for(const t of APPROVED_BUILDING_TYPES)counters['b'+t+'lvl']=0;
  for(const b of Object.values<Home>(home.buildingdata)){
    const key='b'+b.t+'lvl';
    counters[key]=Math.max(counters[key]??0,b.l);
    counters.blvl=Math.max(counters.blvl,b.l);
  }
  for(const [key,value] of Object.entries({mushroomspicked:stats.mp,goldmushroomspicked:stats.mg,
    monstersblended:stats.mob,gift_accept:stats.moga,bonus_fan:home.fan,bonus_invites:stats.installsGenerated})){
    if(Number(value)>0)counters[key]=Number(value);
  }
  return counters;
}

export function questProgress(q:Quest,home:Home,counters:Counters){
  let done=0,goal=0,available=!q.weapon;
  for(const [key,required] of Object.entries(q.rules)){
    if(key==='UNLOCK'){
      const entry=home.lockerdata?.[required];
      done+=entry&&entry.t!==1?1:0;goal++;
    }else{
      const limit=Number(required);
      goal+=limit;
      done+=Math.min(limit,counters[key]??0);
      if(!(key in counters))available=false;
    }
  }
  const state=home.quests?.[q.id];
  const claimed=state===2;
  const ready=!claimed&&!q.weapon&&(state===1||done===goal);
  // Imported counters can finish legacy goals, but do not suggest actions
  // players cannot perform yet (gifts, siege weapons, world campaigns, etc.).
  const active=available&&Object.keys(q.rules).every(k=>k==='UNLOCK'||k==='kills'||k==='singleclickbank'||/^b\d*lvl$/.test(k));
  return {claimed,ready,active,done:state?goal:done,goal};
}

export function updateQuests(home:Home){
  const counters=questCounters(home);
  home.quests??={};
  for(const q of quests){
    if(!home.quests[q.id]&&questProgress(q,home,counters).ready)home.quests[q.id]=1;
  }
}
