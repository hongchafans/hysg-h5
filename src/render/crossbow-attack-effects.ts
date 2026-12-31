import type {EffectState} from './effect-state';
import {CROSSBOW_ATTACK_INTERVAL_MS,CROSSBOW_ATTACK_BURST_SHOTS} from '../core/time';
export {CROSSBOW_ATTACK_INTERVAL_MS,CROSSBOW_ATTACK_BURST_SHOTS,CROSSBOW_ATTACK_COOLDOWN_MS} from '../core/time';
import {CROSSBOW_BOLT_PIXELS_PER_MS,CROSSBOW_IMPACT_MS,type CrossbowEffectPoint as Point} from './crossbow-effect-art';
import {CROSSBOW_DIRECTION_FRAMES,CROSSBOW_TOP_PIVOT,crossbowBearing} from './crossbow-direction';
import {sanguoFootprintCenter} from '../core/geometry';
import type {BuildingView} from './building-view';
export const CROSSBOW_ATTACK_BURST_MS=CROSSBOW_ATTACK_BURST_SHOTS*CROSSBOW_ATTACK_INTERVAL_MS;
export type CrossbowSurface={paint(point:Point,angle:number,age:number,seed:number,distanceFromMuzzle?:number):void;hide():void;dispose():void};
type Shot={from:Point;to:Point;launchAngle:number;angle:number;born:number;duration:number;seed:number;impacted:boolean;arrow?:CrossbowSurface;burst?:CrossbowSurface};
// Tail-to-tip rail axes on the accepted direction frames, in their display
// coordinates. The leading point is 16 px ahead of the orange core.
export const CROSSBOW_ARROW_AXES=[
 {tail:{x:8.2,y:21},tip:{x:84.2,y:21}},
 {tail:{x:11.2,y:11},tip:{x:68.5,y:37.5}},
 {tail:{x:37,y:9.5},tip:{x:37.5,y:48}},
 {tail:{x:63,y:6.5},tip:{x:8.4,y:31.1}},
 {tail:{x:82.5,y:21},tip:{x:4.4,y:19.7}},
 {tail:{x:57.5,y:35},tip:{x:4,y:8}},
 {tail:{x:35.8,y:43},tip:{x:35.5,y:3.5}},
 {tail:{x:10,y:35},tip:{x:66.5,y:5}}
] as const;
export function crossbowAttackOrigin(tower:BuildingView,aim:Point):{point:Point;facing:number;angle:number} {
 const source=tower.anchor,rect=tower.footprint,center=rect?sanguoFootprintCenter(rect):{x:0,y:35};
 const facing=crossbowBearing(aim.x-source.x-center.x,aim.y-source.y-center.y)??3;
 const frame=CROSSBOW_DIRECTION_FRAMES[facing],axis=CROSSBOW_ARROW_AXES[facing],offset=tower.layers.body?.offset;
  // Register the core eight pixels back on the rail before foreshortening.
 const dx=axis.tip.x-axis.tail.x,dy=axis.tip.y-axis.tail.y;
 const angle=Math.atan2(dy,dx);
 const point=offset?{
  x:source.x+offset.x+CROSSBOW_TOP_PIVOT.x+axis.tip.x-frame.x-.2*dx,
  y:source.y+offset.y+CROSSBOW_TOP_PIVOT.y+axis.tip.y-frame.y-.2*dy
 }:{x:source.x,y:source.y-30};
 return {point,facing,angle};
}

/** Each firing event launches one cosmetic bolt. Damage is resolved in Raid. */
export class SanguoCrossbowEffects {
 private shots=new Set<Shot>();
 private pools:{arrow:CrossbowSurface[];impact:CrossbowSurface[]}={arrow:[],impact:[]};
 private parent?:EffectState;
 private lastTime=-1;
 private dirty=false;
 private serial=0;
 readonly stats={launches:0,impacts:0,arrows:0,bursts:0,active:0,lastFacing:3,lastAngle:0,lastLaunchAngle:0,lastOrigin:null as Point|null,lastHit:null as Point|null};
 constructor(private state:EffectState,private surface:(kind:'arrow'|'impact',parent:EffectState)=>CrossbowSurface){}
 private time():number{return this.state.now;}
 private syncWorld():boolean {
  const parent=this.state;
  if(parent!==this.parent||this.time()<this.lastTime){this.clear();this.parent=parent;}
  return Boolean(parent);
 }
 launch(tower:BuildingView,aim:Point):boolean {
  if(!this.syncWorld()||Number(tower?.type)!==25||Number(tower.health)<=0||!Number.isFinite(aim.x)||!Number.isFinite(aim.y))return false;
  const {point,facing,angle:launchAngle}=crossbowAttackOrigin(tower,aim);
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return false;
  const dx=aim.x-point.x,dy=aim.y-point.y,length=Math.hypot(dx,dy),angle=length>0?Math.atan2(dy,dx):launchAngle;
  if(this.shots.size>=256)this.drop(this.shots.values().next().value!);
  // Create one bolt in the bow's fixed launch direction. Its rotation settles
  // progressively during flight; no later shot can change its saved target.
  this.shots.add({from:point,to:{x:aim.x,y:aim.y},launchAngle,angle,born:this.time(),duration:Math.max(65,Math.min(420,length/CROSSBOW_BOLT_PIXELS_PER_MS)),seed:++this.serial,impacted:false});
  this.stats.launches++;this.stats.lastFacing=facing;this.stats.lastAngle=angle;this.stats.lastLaunchAngle=launchAngle;this.stats.lastOrigin=point;this.dirty=true;return true;
 }
 update():void {
  if(!this.syncWorld())return;
  const now=this.time();if(now===this.lastTime&&!this.dirty)return;
  this.lastTime=now;this.dirty=false;this.stats.arrows=0;this.stats.bursts=0;
  for(const shot of this.shots){
   const age=now-shot.born;
   if(age>=shot.duration+CROSSBOW_IMPACT_MS){this.drop(shot);continue;}
   if(age<shot.duration){
    const progress=Math.max(0,age/shot.duration),point={x:shot.from.x+(shot.to.x-shot.from.x)*progress,y:shot.from.y+(shot.to.y-shot.from.y)*progress};
    const surface=shot.arrow??=this.take('arrow');
    // Use distance along this bolt's saved line, not a birth-time direction
    // switch. Interpolate the short angular arc, including across +/-PI.
    const turn=Math.min(1,progress/.65),blend=turn*turn*(3-2*turn);
    const delta=Math.atan2(Math.sin(shot.angle-shot.launchAngle),Math.cos(shot.angle-shot.launchAngle));
    const angle=shot.launchAngle+delta*blend;
    surface.paint(point,angle,age,shot.seed,Math.hypot(point.x-shot.from.x,point.y-shot.from.y));this.stats.arrows++;
   }else{
    shot.arrow?.hide();
    if(!shot.impacted){shot.impacted=true;this.stats.impacts++;this.stats.lastHit=shot.to;}
    const surface=shot.burst??=this.take('impact');surface.paint(shot.to,0,age-shot.duration,shot.seed);this.stats.bursts++;
   }
  }
  this.stats.active=this.shots.size;
 }
 private take(kind:'arrow'|'impact'):CrossbowSurface{return this.pools[kind].pop()??this.surface(kind,this.state);}
 private drop(shot:Shot):void {
  if(!this.shots.delete(shot))return;
  for(const kind of ['arrow','impact'] as const){const s=kind==='arrow'?shot.arrow:shot.burst;if(!s)continue;s.hide();if(this.pools[kind].length<64)this.pools[kind].push(s);else s.dispose();}
 }
 clear():void {
  for(const shot of this.shots)this.drop(shot);
  for(const pool of Object.values(this.pools)){for(const surface of pool)surface.dispose();pool.length=0;}
  this.lastTime=-1;this.stats.arrows=0;this.stats.bursts=0;this.stats.active=0;
 }
}
