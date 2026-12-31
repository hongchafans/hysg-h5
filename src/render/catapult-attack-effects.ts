import type {EffectState} from './effect-state';
import {CATAPULT_ASSEMBLY,CATAPULT_CONTACT_MS,CATAPULT_IMPACT_MS,CATAPULT_STONE_HEIGHT} from './catapult-effect-art';
import {catapultFlatThrowPoint} from './catapult-projectile-arc';
import type {BuildingView} from './building-view';
import type {Projectile} from './effect-state';
export type CatapultPoint={x:number;y:number};
export type CatapultMouth={cx:number;cy:number;rx:number;ry:number};
export type CatapultSurface={paint(point:CatapultPoint,angle:number,age:number,mouth?:CatapultMouth):void;hide():void;dispose():void};
export const CATAPULT_BALL_SOURCE={...CATAPULT_ASSEMBLY.ballCenter,width:CATAPULT_ASSEMBLY.sourceWidth,height:CATAPULT_ASSEMBLY.sourceHeight};
export function catapultLaunchOrigin(owner:BuildingView):CatapultPoint|null {
 const offset=owner?.layers.body?.offset,body=owner?.layers.body?.surface;if(!offset||!body)return null;
 return{x:owner.anchor.x+offset.x+CATAPULT_BALL_SOURCE.x/CATAPULT_BALL_SOURCE.width*body.width,y:owner.anchor.y+offset.y+(body.height-CATAPULT_ASSEMBLY.nativeHeight)+CATAPULT_BALL_SOURCE.y/CATAPULT_BALL_SOURCE.height*CATAPULT_ASSEMBLY.nativeHeight-CATAPULT_ASSEMBLY.rise};
}
function launchMouth(owner:BuildingView):CatapultMouth|undefined {
 const offset=owner?.layers.body?.offset,body=owner?.layers.body?.surface;if(!offset||!body)return;
 const s=CATAPULT_ASSEMBLY,m=s.mouth;
 return{cx:owner.anchor.x+offset.x+m.cx/s.sourceWidth*body.width,cy:owner.anchor.y+offset.y+(body.height-s.nativeHeight)+m.cy/s.sourceHeight*s.nativeHeight-s.rise,rx:m.rx/s.sourceWidth*body.width,ry:m.ry/s.sourceHeight*s.nativeHeight};
}
type Shot={projectile:Projectile;owner:BuildingView;world:EffectState;born:number;origin?:CatapultPoint;start?:CatapultPoint;mouth?:CatapultMouth;initialDistance?:number;last?:CatapultPoint;angle:number;stone?:CatapultSurface;impact?:CatapultSurface;hitAt?:number;hitPoint?:CatapultPoint};
/** Raid owns collision and splash damage. Smoke continues after impact. */
export class SanguoCatapultEffects {
 private shots=new Set<Shot>();private bound=new WeakMap<Projectile,Shot>();private pools:{stone:CatapultSurface[];impact:CatapultSurface[]}={stone:[],impact:[]};
 private parent?:EffectState;private lastTime=-1;private dirty=false;
 readonly stats={launches:0,hits:0,active:0,stones:0,bursts:0,lastOrigin:null as CatapultPoint|null,lastHit:null as CatapultPoint|null};
 constructor(private state:EffectState,private surface:(kind:'stone'|'impact',parent:EffectState)=>CatapultSurface){}
 private time():number{return this.state.now;}
 private world():EffectState{return this.state;}
 private sync():boolean{const parent=this.world();if(parent!==this.parent||this.time()<this.lastTime){this.clear();this.parent=parent;}return !!parent;}
 bind(projectile:Projectile,owner:BuildingView):void {
  const old=this.bound.get(projectile);if(old&&old.hitAt===undefined)this.drop(old);this.bound.delete(projectile);
  if(Number(owner?.type)!==20||!this.sync())return;
  if(this.shots.size>=128)this.drop(this.shots.values().next().value!);
  const shot:Shot={projectile,owner,world:this.state,born:this.time(),angle:0};this.shots.add(shot);this.bound.set(projectile,shot);this.stats.launches++;this.stats.active=this.shots.size;this.dirty=true;
 }
 hit(projectile:Projectile,victim?:{x:number;y:number}):void {
  const shot=projectile&&this.bound.get(projectile);if(!shot||shot.hitAt!==undefined)return;
  if(!this.sync()||this.bound.get(projectile)!==shot)return;
  const p=projectile,point={x:Number(p.x??p.aim?.x??victim?.x),y:Number(p.y??p.aim?.y??victim?.y)};
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return;
  shot.hitAt=this.time();shot.hitPoint=point;this.stats.hits++;this.stats.lastHit=point;this.dirty=true;
 }
 private initialise(shot:Shot):boolean {
  if(shot.origin)return true;
  const p=shot.projectile,start=p.origin;if(!start||!Number.isFinite(start.x)||!Number.isFinite(start.y))return false;
  shot.start={x:start.x,y:start.y};shot.origin=catapultLaunchOrigin(shot.owner)??shot.start;shot.mouth=launchMouth(shot.owner);this.stats.lastOrigin=shot.origin;
  const aim=p.aim??start;shot.initialDistance=Math.max(1,Math.hypot(Number(aim.x)-start.x,Number(aim.y)-start.y));return true;
 }
 update():void {
  if(!this.sync())return;const now=this.time();if(now===this.lastTime&&!this.dirty)return;this.lastTime=now;this.dirty=false;this.stats.stones=0;this.stats.bursts=0;
  const live=this.state.projectiles;
  for(const shot of this.shots){
   const p=shot.projectile;
   if(shot.hitAt!==undefined){
    const age=now-shot.hitAt;
    if(age>=CATAPULT_CONTACT_MS+CATAPULT_IMPACT_MS){this.drop(shot);continue;}
    if(age<CATAPULT_CONTACT_MS){(shot.stone??=this.take('stone')).paint({x:shot.hitPoint!.x,y:shot.hitPoint!.y-CATAPULT_STONE_HEIGHT/2},shot.angle,now-shot.born);this.stats.stones++;}
    else{shot.stone?.hide();(shot.impact??=this.take('impact')).paint(shot.hitPoint!,0,age-CATAPULT_CONTACT_MS);this.stats.bursts++;}
    continue;
   }
   if(live[p.id]!==p){this.drop(shot);continue;}
   if(!this.initialise(shot))continue;
   const x=Number(p.x),y=Number(p.y);if(!Number.isFinite(x)||!Number.isFinite(y))continue;
   const start=shot.start!,from=shot.origin!,progress=p.progress??Math.max(0,Math.min(1,Math.hypot(x-start.x,y-start.y)/shot.initialDistance!)),aim=p.aim??{x,y};
   // Project the simulated flight onto the shallow arc used for display.
   const end=progress>0?{x:start.x+(x-start.x)/progress,y:start.y+(y-start.y)/progress-CATAPULT_STONE_HEIGHT/2}:{x:Number(aim.x),y:Number(aim.y)-CATAPULT_STONE_HEIGHT/2};
   const point=catapultFlatThrowPoint(from,end,progress);
   if(shot.last&&Math.hypot(point.x-shot.last.x,point.y-shot.last.y)>.01)shot.angle=Math.atan2(point.y-shot.last.y,point.x-shot.last.x);
   shot.last=point;(shot.stone??=this.take('stone')).paint(point,shot.angle,now-shot.born,progress<.075?shot.mouth:undefined);this.stats.stones++;
  }this.stats.active=this.shots.size;
 }
 private take(kind:'stone'|'impact'):CatapultSurface{return this.pools[kind].pop()??this.surface(kind,this.state);}
 private drop(shot:Shot):void {
  if(!this.shots.delete(shot))return;if(this.bound.get(shot.projectile)===shot)this.bound.delete(shot.projectile);
  for(const kind of ['stone','impact'] as const){const surface=shot[kind];if(!surface)continue;surface.hide();if(this.pools[kind].length<32)this.pools[kind].push(surface);else surface.dispose();}
  this.stats.active=this.shots.size;
 }
 clear():void {for(const shot of this.shots)this.drop(shot);for(const pool of Object.values(this.pools)){for(const surface of pool)surface.dispose();pool.length=0;}this.bound=new WeakMap();this.lastTime=-1;this.dirty=false;this.stats.active=0;this.stats.stones=0;this.stats.bursts=0;}
}
