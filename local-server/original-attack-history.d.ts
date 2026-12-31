type Json=Record<string,any>;
export function createOriginalAttackHistory(postgres:any,clock:{new(value?:string|number):Date;now():number}):{
  NeighbourAttack:new()=>Json;
  recordAttack(attacker:number,defender:number,type:string,permission:number):Promise<void>;
  getRetaliationsOwed(uid:number,other:number,type:string):Promise<number>;
  getRecentOpponentIds(uid:number,type:string):Promise<Set<number>>;
  applyAttackHistory(uid:number,neighbours:Json[],type:string):Promise<Json[]>;
};
