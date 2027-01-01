import type {Point} from '../battle/contact';
import type {Scenario} from '../battle/raid';
import type {BattleRoster} from '../battle/roster';

type Placement={type:number;site?:string;offset:Point};
type Target={baseid:string|number;name:string;buildings:Scenario['buildings'];roster?:BattleRoster};
type Battle={mode:'practice';scene:Scenario}|{mode:'attack';scene:Scenario;target:Target};
type Mode=
  | {mode:'city'}
  | {mode:'placing';placement:Placement}
  | {mode:'scout';target:Target;blocked:boolean}
  | Battle
  | {mode:'settling';battle:Battle};

// Saving a city order and opening a dialog do not change the map mode.
export class GameFlow {
  private current:Mode={mode:'city'};
  get mode(){return this.current.mode;}
  get atHome(){return this.mode==='city'||this.mode==='placing';}
  get placement(){return this.current.mode==='placing'?this.current.placement:undefined;}
  private get active(){return this.current.mode==='settling'?this.current.battle:this.current;}
  get scene(){const state=this.active;return 'scene' in state?state.scene:undefined;}
  get target(){const state=this.active;return 'target' in state?state.target:undefined;}
  get canDeploy(){
    const state=this.current;
    return state.mode==='attack'||(state.mode==='scout'&&!state.blocked);
  }

  private requireCity(){
    if(this.mode!=='city')throw Error('请先返回主城');
  }
  place(placement:Placement){
    this.requireCity();
    this.current={mode:'placing',placement};
  }
  cancelPlacement(){
    if(this.mode==='placing')this.current={mode:'city'};
  }
  scout(target:Target,blocked:boolean){
    this.requireCity();
    this.current={mode:'scout',target,blocked};
  }
  practice(scene:Scenario){
    this.requireCity();
    this.current={mode:'practice',scene};
  }
  attack(scene:Scenario,target:Target){
    // City entry is reserved for restoring a committed expedition on load.
    if(this.mode!=='city'&&(this.mode!=='scout'||!this.canDeploy))throw Error('当前不能出战');
    this.current={mode:'attack',scene,target};
  }
  settle(){
    const battle=this.current;
    if(battle.mode!=='practice'&&battle.mode!=='attack')return false;
    this.current={mode:'settling',battle};
    return true;
  }
  retry(){
    if(this.current.mode==='settling')this.current=this.current.battle;
  }
  home(){this.current={mode:'city'};}
}
