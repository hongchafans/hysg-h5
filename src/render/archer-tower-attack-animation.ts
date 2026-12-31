import type {BuildingSurface} from './building-view';
import {GovernorFlagAnimation,type GovernorFlagPainter} from './governor-flag-animation';
import {BUILDING_FLAG_SHEETS} from './building-flag-sheets';
import {archerAttackFrame,ARCHER_ATTACK_MOTION_MS} from './archer-attack-motion';
export {archerAttackFrame,archerAttackPose,ARCHER_ATTACK_MOTION_MS,ARCHER_ATTACK_PHASE_MS,ARCHER_ATTACK_PHASE_ENDS,ARCHER_ATTACK_FRAME_MS} from './archer-attack-motion';

/** One native projectile launch plays one visual cycle. No combat clocks,
 * target selection, projectile travel or damage are changed. */
export class ArcherTowerAttackAnimation extends GovernorFlagAnimation {
  private firedAt:number|undefined;
  constructor(sheet:HTMLImageElement,original:HTMLImageElement,private attackPainter:GovernorFlagPainter,brightness:number,fullFrames?:ReadonlyArray<HTMLImageElement>){
    const spec=BUILDING_FLAG_SHEETS[21];super(sheet,attackPainter,brightness,spec.frames);
    this.useHighResolution(original,spec.highResolution!,fullFrames);
  }
  private now():number{return (this.attackPainter.now??(()=>performance.now()))();}
  trigger():void {this.firedAt=this.now();}
  reset():void {this.firedAt=undefined;}
  override prepare(bitmap:BuildingSurface):void {
    const now=this.now();
    if(this.firedAt!==undefined&&(now<this.firedAt||now-this.firedAt>=ARCHER_ATTACK_MOTION_MS))this.reset();
    super.prepare(bitmap,this.firedAt===undefined?0:archerAttackFrame(now-this.firedAt));
  }
}
