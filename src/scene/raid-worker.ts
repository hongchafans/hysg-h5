import {BattleSession,type Command} from '../battle/session';
const engine=new BattleSession();
self.onmessage=({data}:MessageEvent<Command|'prepare'>)=>{
  if(data==='prepare'){self.postMessage('ready',{transfer:[]});return;}
  try{
    const result=engine.handle(data);
    self.postMessage(result,{transfer:[result.units.buffer,result.buildings.buffer]});
  }catch(error){self.postMessage({error:String(error)});}
};
