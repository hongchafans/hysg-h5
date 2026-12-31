import {MAX_STEPS_PER_BATCH} from '../core/time';
import {Raid,type Scenario,type Snapshot} from './raid';
import type {Wave} from './deploy';

export type Command={start:Scenario}|{wave:Wave}|{steps:number};
export type Frame=Snapshot|{error:string};

// The same deterministic engine runs in a Worker, on the server for settlement,
// and in browsers without workers. One owner per battle. No draw calls here.
export class BattleSession {
  private raid?:Raid;
  handle(message:Command):Snapshot {
    if('start' in message){
      if(this.raid)throw Error('战场已启动');
      this.raid=new Raid({...message.start,waves:message.start.waves?.slice()});
    }else if('wave' in message){
      if(!this.raid)throw Error('战场尚未启动');
      this.raid.reinforce(message.wave);
    }else{
      if(!this.raid||!Number.isInteger(message.steps)||message.steps<1||message.steps>MAX_STEPS_PER_BATCH)throw Error('无效战斗步数');
      this.raid.advance(message.steps);
    }
    return this.raid.snapshot();
  }
}
