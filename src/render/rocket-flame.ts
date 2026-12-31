import {STEP_MS} from '../core/time';
export {ROCKET_FLAME_ATTACK_INTERVAL_MS} from '../core/time';
import {sanguoFootprintCenter,sanguoRangeDiameter} from '../core/geometry';
import type {FlameSweep} from './effect-state';
import type {BuildingView} from './building-view';
const rocketContactTargets=new WeakMap<FlameSweep,{x:number;y:number}>();
export const ROCKET_FLAME_ART={url:'/assets/buildings/fire-tower/flame-sweep.png',blendMode:'normal',frameWidth:800,frameHeight:128,columns:4,frames:32,frameMs:25,cacheWidth:400,cacheHeight:32,edgeShadow:{opacity:.12,blurPx:.95}} as const;
export const ROCKET_GROUND_FLAME_ART={url:'/assets/buildings/fire-tower/flame-column.png',blendMode:'normal',frameWidth:192,frameHeight:216,columns:8,frames:106,liveFrames:86,decayFrames:20,loopStartFrame:8,loopFrames:64,frameMs:25,cacheWidth:64,cacheHeight:72,anchorX:32.5/64,anchorY:62/72,dynamicTrail:true,heightScale:.82,trailArt:{url:'/assets/buildings/fire-tower/flame-wake.png',frameWidth:96,frameHeight:108,columns:32,frames:1536,phases:64,ages:24,bakedCollapse:true,continueLiveFlow:true,fullStrength:true,cacheWidth:64,cacheHeight:72},riseMs:160,authoredLifeMs:1150,lifeMs:2625,decayRate:1} as const;
export const ROCKET_FLAME_ATTACK={sweepDegrees:60,sweepPasses:3,passSteps:40,durationSteps:154,hitStep:0,muzzleGap:10,muzzleDrop:11,endRetreat:10,contactLagMs:STEP_MS,width:32,growMs:100,retractStartMs:1500,contactReleaseMs:1550,retractEndMs:1600} as const;
const smooth=(t:number)=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
function rocketFlameAge(laser:FlameSweep){return Math.max(0,Number(laser.frame??32))*STEP_MS;}
function rocketFlameRetract(laser:FlameSweep){const a=ROCKET_FLAME_ATTACK;return smooth((rocketFlameAge(laser)-a.retractStartMs)/(a.retractEndMs-a.retractStartMs));}
/** Same footprint center and ground-circle projection as the tower range ring.
 * The target fixes only the bearing; native endpoints retain their full range. */
export function rocketSweepSector(laser:FlameSweep,source?:BuildingView){
  const footprint=source?.footprint,offset=footprint?sanguoFootprintCenter(footprint):null;
  const center=offset&&source?.anchor?{x:source.anchor.x+offset.x,y:source.anchor.y+offset.y}:{x:laser.origin.x,y:laser.origin.y};
  const dx=laser.aim.x-center.x,dy=laser.aim.y-center.y;
  const targetRadius=Math.hypot(dx,dy*2)/Math.SQRT2,limit=Number(source?.range);
  const radius=limit>0?limit:targetRadius,size=sanguoRangeDiameter(radius);
  return {center,rx:size.x/2,ry:size.y/2,heading:Math.atan2(dy*2,dx)};
}
// One fixed projected ellipse in display units. Measured against the roof
// registration in the recording, independently of the current target distance.
// The centre-to-foot vector rotates; its screen length varies with bearing.
export const ROCKET_VISUAL={
  radiusX:195,radiusY:84,originHeight:17,clearance:43,retreat:10,lagMs:0,
  lightMs:125,contactMs:475,releaseMs:1925,tailMs:225,
  // local angle in degrees, relative to the firing direction
  turns:[[0,24],[500,24],[550,22],[650,11],[800,-5],[900,-16],[1025,-23],
    [1100,-20],[1175,-14],[1250,-8],[1325,-2],[1450,19],[1500,17],
    [1600,8],[1675,2],[1750,-7],[1825,-17],[1875,-22],[1925,-23]]
} as const;
type Sector=ReturnType<typeof rocketSweepSector>;
const shotSectors=new WeakMap<FlameSweep,Sector>();
export function rocketRecordedPath(sector:Sector,ms:number){
  const {turns,radiusX,radiusY}=ROCKET_VISUAL;
  let degrees:number=turns[turns.length-1][1];
  for(let i=1;i<turns.length;i++){
    const [end,to]=turns[i];
    if(ms>end)continue;
    const [start,from]=turns[i-1];
    degrees=from+(to-from)*Math.max(0,(ms-start)/(end-start));break;
  }
  const angle=sector.heading+degrees*Math.PI/180;
  return {x:sector.center.x+radiusX*Math.cos(angle),
          y:sector.center.y+radiusY*Math.sin(angle)};
}
/** The worker resolves hits. The renderer only animates the flame sweep. */
export class RocketFlameAttacks {
  private states=new WeakMap<FlameSweep,{sector:ReturnType<typeof rocketSweepSector>;angle:number;next:number;contact:{x:number;y:number}}>();
  begin(laser:FlameSweep,source?:BuildingView):void {
    const state={sector:rocketSweepSector(laser,source),angle:0,next:0,contact:{x:laser.aim.x,y:laser.aim.y}};
    if(source?.type===23&&source.range>0)shotSectors.set(laser,state.sector);
    else shotSectors.delete(laser);
    this.states.set(laser,state);rocketContactTargets.set(laser,state.contact);
  }
  step(laser:FlameSweep,loops:number,source?:BuildingView):void {
    let state=this.states.get(laser);
    if(!state||Number(laser.elapsed)<state.next){
      this.begin(laser,source);state=this.states.get(laser)!;
    }
    const next=Number(laser.elapsed)+Math.max(0,Number(loops)||0),a=ROCKET_FLAME_ATTACK;
    state.next=next;
    state.angle=state.sector.heading+a.sweepDegrees*Math.PI/360*-Math.cos(Math.min(a.sweepPasses,next/a.passSteps)*Math.PI);
    laser.angle=Math.atan2(Math.sin(state.angle)*state.sector.ry,Math.cos(state.angle)*state.sector.rx)*180/Math.PI;
  }
  endpoint(laser:FlameSweep):void {
    const state=this.states.get(laser);if(!state)return;
    const s=state.sector;laser.aim.x=s.center.x+s.rx*Math.cos(state.angle);laser.aim.y=s.center.y+s.ry*Math.sin(state.angle);
    laser.angle=Math.atan2(laser.aim.y-laser.origin.y,laser.aim.x-laser.origin.x)*180/Math.PI;
    const a=ROCKET_FLAME_ATTACK,delayed=Math.max(0,state.next-a.contactLagMs/STEP_MS),angle=s.heading-a.sweepDegrees*Math.PI/360*Math.cos(Math.min(a.sweepPasses,delayed/a.passSteps)*Math.PI);state.contact.x=s.center.x+s.rx*Math.cos(angle);state.contact.y=s.center.y+s.ry*Math.sin(angle);
  }
}
/** Display offset only: the native shot's target and range stay independent
 * of the gap between the tower and the visible flame. */
export function rocketFlamePose(laser:FlameSweep){
  const sector=shotSectors.get(laser);
  return rocketFlamePoseAt(laser,sector?rocketRecordedPath(sector,rocketFlameAge(laser)):laser?.aim);
}
function rocketFlamePoseAt(laser:FlameSweep,b:{x:number;y:number}){
  const a=laser?.origin;if(!a||!b)return null;
  const sector=shotSectors.get(laser),visual=ROCKET_VISUAL;
  const heading=Math.atan2(b.y-a.y,b.x-a.x);
  const start=sector?{x:sector.center.x,y:sector.center.y-visual.originHeight}:{x:a.x+Math.cos(heading)*8,y:a.y+Math.sin(heading)*8-Number(laser.height??60)+ROCKET_FLAME_ATTACK.muzzleDrop};
  const dx=b.x-start.x,dy=b.y-start.y,distance=Math.hypot(dx,dy);if(!Number.isFinite(distance)||distance<1)return null;
  const angle=Math.atan2(dy,dx);
  const gap=Math.min(sector?visual.clearance:ROCKET_FLAME_ATTACK.muzzleGap,distance*(sector ? .36 : .45));
  const aimLength=distance-gap,endRetreat=Math.min(sector?visual.retreat:ROCKET_FLAME_ATTACK.endRetreat,aimLength*(sector ? .25 : .2));
  const fullLength=aimLength-endRetreat,width=ROCKET_FLAME_ATTACK.width;
  start.x+=Math.cos(angle)*gap;start.y+=Math.sin(angle)*gap;
  const age=rocketFlameAge(laser);
  const grow=sector?(age-visual.lightMs)/(visual.contactMs-visual.lightMs):age/ROCKET_FLAME_ATTACK.growMs;
  // The third pass is still visible at 21.100s. Only its final short
  // stretch dies back. Do not make the entire sweep shrink with range.
  const retract=sector?smooth((age-1825)/100):rocketFlameRetract(laser);
  const length=fullLength*(sector?Math.max(0,Math.min(1,grow)):smooth(grow))*(1-retract);
  const thickness=sector?width*(.65+.35*smooth(length/40)):width;
  start.x+=Math.cos(angle)*fullLength*retract;start.y+=Math.sin(angle)*fullLength*retract;
  return {x:start.x+Math.sin(angle)*thickness/2,y:start.y-Math.cos(angle)*thickness/2,length,fullLength,aimLength,endRetreat,width:thickness,angle:angle*180/Math.PI,opacity:sector?smooth(length/23):1,frame:rocketFlameFrame(laser)};
}
function rocketFlameFrame(laser:FlameSweep):number{return Math.floor(Math.max(0,Number(laser.frame??0))*STEP_MS/ROCKET_FLAME_ART.frameMs)%ROCKET_FLAME_ART.frames;}
export function rocketTrailFrame(progress:number):number {const a=ROCKET_GROUND_FLAME_ART;return a.liveFrames+Math.min(a.decayFrames-1,Math.ceil(Math.max(0,progress)*(a.decayFrames-1)));}
/** Retirement keeps the live gas phase advancing, inside a fixed-size canvas. */
export function rocketResidualFrame(flowFrame:number,bornFrame:number,nowFrame:number,progress:number,isFinal=false):number {
  // A contact can start halfway through a 25 ms art frame. Quantize
  // elapsed time, not the absolute clocks or the flattened atlas index.
  const a=ROCKET_GROUND_FLAME_ART,art=a.trailArt;
  const advance=Math.max(0,Math.floor(nowFrame-bornFrame));
  const phase=((flowFrame-a.loopStartFrame+advance)%art.phases+art.phases)%art.phases;
  // The isolated last flame still has a hot centre for the first ~100 ms.
  // Hold its height while the gas keeps moving, then retire in place.
  if(isFinal)progress=smooth((progress-.52)/.48);
  return phase*art.ages+Math.min(art.ages-1,Math.floor(Math.max(0,Math.min(1,progress))*(art.ages-1)));
}
/** Keep the authored contact root anchored relative to the native target,
 * independent of the visible beam end retreat. */
export function rocketContactPoint(laser:FlameSweep){
  const sector=shotSectors.get(laser);
  if(sector)return rocketRecordedPath(sector,rocketFlameAge(laser)-ROCKET_VISUAL.lagMs);
  const p=rocketContactTargets.get(laser)??laser?.aim,beam=rocketFlamePoseAt(laser,p);if(!p||!beam)return null;
  const a=beam.angle*Math.PI/180,inset=Math.min(beam.aimLength*.2,5+beam.aimLength*.025);
  return {x:p.x-Math.cos(a)*inset,y:p.y-Math.sin(a)*inset};
}
/** The contact column stays upright and grows from its fixed root. */
export function rocketGroundFlamePose(laser:FlameSweep){
  const p=rocketContactPoint(laser),a=ROCKET_GROUND_FLAME_ART;if(!p)return null;
  const ignition=shotSectors.has(laser)?ROCKET_VISUAL.contactMs:ROCKET_FLAME_ATTACK.growMs;
  const clock=rocketFlameAge(laser),age=clock-ignition;
  const registered=shotSectors.has(laser);
  const releaseMs=registered?ROCKET_VISUAL.releaseMs:ROCKET_FLAME_ATTACK.contactReleaseMs;
  const afterglowMs=registered?ROCKET_VISUAL.tailMs:600,released=clock>=releaseMs,afterglowProgress=Math.max(0,Math.min(1,(clock-releaseMs)/afterglowMs));
  const height=age>=0&&!released?a.cacheHeight*a.heightScale:0,loopStartMs=a.loopStartFrame*a.frameMs;
  // Advance the authored rise continuously; reversing frames would pull fire down.
  const riseAge=registered?age+Math.min(loopStartMs*.6,Math.max(0,age)*1.5):age;
  const frame=released?rocketTrailFrame(afterglowProgress):riseAge>=loopStartMs?a.loopStartFrame+Math.floor((riseAge-loopStartMs)/a.frameMs)%a.loopFrames:Math.max(0,Math.min(a.loopStartFrame-1,Math.floor(riseAge/a.frameMs)));
  const lastLiveAge=Math.min(riseAge,releaseMs-25-ignition+(registered?loopStartMs*.6:0));
  const flowFrame=a.loopStartFrame+Math.max(0,Math.floor((lastLiveAge-loopStartMs)/a.frameMs))%a.loopFrames;
  return {x:p.x-a.cacheWidth*a.anchorX,y:p.y-height*a.anchorY,width:a.cacheWidth,height,rotation:0,contactX:p.x,contactY:p.y,opacity:1,frame,flowFrame,trailProgress:0,trailActive:age>=(registered?50:a.riseMs)&&!released&&(!registered||clock<releaseMs-75),afterglow:released&&afterglowProgress<1,afterglowMs,afterglowProgress};
}
function prepareFlameFrames(image:HTMLImageElement,density:number,make:(w:number,h:number)=>HTMLCanvasElement,a:{frames:number;columns:number;frameWidth:number;frameHeight:number;cacheWidth:number;cacheHeight:number}){
  return Array.from({length:a.frames},(_,i)=>{const frame=make(Math.ceil(a.cacheWidth*density),Math.ceil(a.cacheHeight*density)),c=frame.getContext('2d')!,x=i%a.columns*a.frameWidth,y=Math.floor(i/a.columns)*a.frameHeight;if(frame.width===a.frameWidth&&frame.height===a.frameHeight){c.imageSmoothingEnabled=false;c.drawImage(image,-x,-y);}else{c.imageSmoothingQuality='high';c.drawImage(image,x,y,a.frameWidth,a.frameHeight,0,0,frame.width,frame.height);}return frame;});
}
export function prepareRocketFlameArt(image:HTMLImageElement,density:number,make:(w:number,h:number)=>HTMLCanvasElement){return prepareFlameFrames(image,density,make,ROCKET_FLAME_ART);}
export function prepareRocketGroundFlameArt(image:HTMLImageElement,density:number,make:(w:number,h:number)=>HTMLCanvasElement){return prepareFlameFrames(image,density,make,ROCKET_GROUND_FLAME_ART);}
