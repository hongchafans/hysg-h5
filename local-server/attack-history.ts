import {createOriginalAttackHistory} from './original-attack-history.js';
type Json=Record<string,any>;
/** ORM/clock boundary for the frozen history functions. Existing local saves
 * keep their pair keys and seconds timestamps; no history is reseeded. */
export function localAttackHistory(history:Record<string,Json>,now:number){
  const managed=new Map<Json,{key:string;stored:Json}>();
  class ClockDate extends Date {
    constructor(value?:string|number){super(value===undefined?now*1000:value);}
    static now(){return now*1000;}
  }
  function matches(record:Json,query:Json):boolean {
    return Object.entries(query).every(([key,value])=>{
      if(key==='$or')return value.some((q:Json)=>matches(record,q));
      const actual=record[key];
      if(value&&typeof value==='object')return Object.entries(value).every(([op,v]:[string,any])=>op==='$in'?v.includes(actual):op==='$gte'?actual>=v:false);
      return actual===value;
    });
  }
  function rows(query:Json):Json[] {
    return Object.entries(history).flatMap(([key,stored])=>{
      const [attacker_id,defender_id]=key.split('/').map(Number);
      const object={...stored,type:'main',attacker_id,defender_id,last_attack_at:new Date(stored.last_attack_at*1000)};
      if(!matches(object,query))return [];
      managed.set(object,{key,stored});return [object];
    });
  }
  const postgres={em:{
    findOne:async(_model:any,query:Json)=>rows(query)[0]??null,
    find:async(_model:any,query:Json)=>rows(query),
    create:(Model:any,pair:Json)=>Object.assign(new Model(),pair),
    persist:(object:Json)=>{
      if(managed.has(object))return;
      const key=object.attacker_id+'/'+object.defender_id;
      const stored=history[key]??={};managed.set(object,{key,stored});
    },
    flush:async()=>{for(const [object,{stored}] of managed){
      for(const key of ['attacks','attacks_today','retaliations_owed'])stored[key]=object[key];
      stored.last_attack_at=Math.floor(object.last_attack_at.getTime()/1000);
    }},
  }};
  const rules=createOriginalAttackHistory(postgres,ClockDate);
  return {
    record:(attacker:number,defender:number,permission:number)=>rules.recordAttack(attacker,defender,'main',permission),
    recent:(uid:number)=>rules.getRecentOpponentIds(uid,'main'),
    decorate:(uid:number,neighbours:Json[])=>rules.applyAttackHistory(uid,neighbours,'main'),
  };
}
