import {timeCost} from './city-rules';
import type {TroopId} from './ids';

export type Recruit={id:number;site:string;key:TroopId;end:number;seconds:number;paid:number;count:number};
export const STACK_SIZE=20;
export const slotsFor=(level:number)=>Math.min(4,level+1);

// Keep one active soldier and up to four waiting stacks per building.
// Deadlines remain globally sorted so the next completion can wake any yard.
export function recruitQueue(recruits:Recruit[]|undefined,site:string){
  const [active,...waiting]=(recruits??[]).filter(q=>q.site===site);
  const stacks:Recruit[][]=[];
  for(const q of waiting){
    const last=stacks.at(-1);
    if(last&&last[0].key===q.key&&last.length<STACK_SIZE)last.push(q);
    else stacks.push([q]);
  }
  return {active,stacks};
}

export const boosts=[
  {item:'HOD',power:4,cost:30},{item:'HOD2',power:6,cost:50},{item:'HOD3',power:10,cost:100},
] as const;
export function activeBoost(store:Record<string,{e?:number}>|undefined,now:number){
  for(const boost of boosts){
    const end=store?.[boost.item]?.e;
    if(end&&end>now)return {power:boost.power,end};
  }
}
type Boost=ReturnType<typeof activeBoost>;

// Work is measured in unboosted production seconds. Split at expiry so
// the result is independent of whether the city was open or offline.
export function recruitDeadline(start:number,seconds:number,boost:Boost){
  const fast=boost?Math.min(Math.max(0,boost.end-start),Math.ceil(seconds/boost.power)):0;
  return start+fast+Math.max(0,seconds-fast*(boost?.power??1));
}
export function remainingWork(q:Recruit,now:number,boost:Boost){
  const fast=boost?Math.max(0,Math.min(q.end,boost.end)-now):0;
  return Math.max(0,Math.min(q.seconds,q.end-now+fast*((boost?.power??1)-1)));
}
export function finishOffer(recruits:Recruit[],site:string,now:number,boost:Boost){
  const queue=recruits.filter(q=>q.site===site);
  if(!queue.length)return;
  const work=queue.reduce((sum,q,i)=>sum+(i?q.seconds:remainingWork(q,now,boost)),0);
  return {queue,cost:timeCost(work,false)*4};
}
