import type {BuildingSurface} from './building-view';
import {STEP_MS} from '../core/time';
import {GovernorFlagAnimation,type GovernorFlagPainter} from './governor-flag-animation';
import {BUILDING_FLAG_SHEETS} from './building-flag-sheets';
import {catapultAttackFrame,CATAPULT_ATTACK_MOTION_MS,CATAPULT_ATTACK_PHASE_MS} from './catapult-attack-motion';
export const CATAPULT_EMPTY_FRAME=catapultAttackFrame(CATAPULT_ATTACK_PHASE_MS.lift+CATAPULT_ATTACK_PHASE_MS.topHold+CATAPULT_ATTACK_PHASE_MS.lower);
export function catapultCooldownMs(tower:{cooldownTicks:number}):number {
 return tower.cooldownTicks>0?tower.cooldownTicks*STEP_MS:CATAPULT_ATTACK_MOTION_MS;
}
export class CatapultTowerAttackAnimation extends GovernorFlagAnimation {
 private firedAt:number|undefined;
 private readyAt=0;
 constructor(sheet:HTMLImageElement,original:HTMLImageElement,private attackPainter:GovernorFlagPainter,brightness:number,fullFrames?:ReadonlyArray<HTMLImageElement>){const spec=BUILDING_FLAG_SHEETS[20];super(sheet,attackPainter,brightness,spec.frames);this.useHighResolution(original,spec.highResolution!,fullFrames);}
 private now():number{return (this.attackPainter.now??(()=>performance.now()))();}
 trigger(cooldownMs=CATAPULT_ATTACK_MOTION_MS):void{this.firedAt=this.now();this.readyAt=this.firedAt+cooldownMs;}
 reset():void{this.firedAt=undefined;this.readyAt=0;}
 override prepare(bitmap:BuildingSurface):void{
  const now=this.now();
  if(this.firedAt!==undefined&&(now<this.firedAt||(now-this.firedAt>=CATAPULT_ATTACK_MOTION_MS&&now>=this.readyAt)))this.reset();
  const age=this.firedAt===undefined?undefined:now-this.firedAt;
  super.prepare(bitmap,age===undefined?catapultAttackFrame(-1):age<CATAPULT_ATTACK_MOTION_MS?catapultAttackFrame(age):CATAPULT_EMPTY_FRAME);
 }
}
