import type {EffectState} from './effect-state';
import {ARCHER_EFFECT_TRACKS,ARCHER_EFFECT_IMPACTS,ARCHER_EFFECT_SCALE} from './archer-effect-data';
import {archerLaunchOrigin} from './archer-effect-art';
import type {ArcherImpactRound} from './archer-projectile-art';
import type {BuildingView} from './building-view';
import type {Projectile} from './effect-state';
type Point={x:number;y:number};
export type ArcherSurface={paint(point:Point,angle:number,age:number,seed:number,distanceFromMuzzle?:number,round?:ArcherImpactRound):void;hide():void;dispose():void};
type Shot={projectile:Projectile;owner:BuildingView;parent:EffectState;born:number;origins?:Point[];aim?:Point;hitAt?:number;hitPoint?:Point;seed:number;windup:number;arrows:Array<ArcherSurface|undefined>;bursts:Array<ArcherSurface|undefined>};
const rounds=['first','second'] as const;
// Stagger the two volleys without retiming the simulated projectile.
const FIRST=400, SECOND=FIRST+800;
const volleyDelay=SECOND-(ARCHER_EFFECT_TRACKS[2].start+ARCHER_EFFECT_TRACKS[2].flight);
const openingY={a1:150.45,a2:157.59,b1:160.22,b2:145.23,b3:161.40,b4:138.31};
/** One impact animation per volley. Raid owns targeting and damage. */
export class SanguoArcherEffects {
 private bound=new WeakMap<Projectile,Shot>();private shots=new Set<Shot>();
 private pools:{arrow:ArcherSurface[];impact:ArcherSurface[]}={arrow:[],impact:[]};
 private parent?:EffectState;private lastTime=-1;private dirty=false;private serial=0;
 readonly stats={launches:0,hits:0,arrows:0,bursts:0,active:0,lastOrigin:null as Point|null,lastHit:null as Point|null};
 constructor(private state:EffectState,private surface:(kind:'arrow'|'impact',parent:EffectState)=>ArcherSurface){}
 private time():number{return this.state.now;}
 private world():EffectState {return this.state;}
 private syncWorld():boolean {const parent=this.world();if(parent!==this.parent||this.time()<this.lastTime){this.clear();this.parent=parent;}return Boolean(parent);}
 bind(projectile:Projectile,owner:BuildingView):void {
  const old=this.bound.get(projectile);if(old&&old.hitAt===undefined)this.drop(old);this.bound.delete(projectile);
  if(!this.syncWorld()||Number(owner?.type)!==21)return;
  if(this.shots.size>=128)this.drop(this.shots.values().next().value!);
  const shot:Shot={projectile,owner,parent:this.state,born:this.time(),seed:++this.serial,windup:Math.max(FIRST,projectile.flightMs??FIRST),arrows:[],bursts:[]};
  this.shots.add(shot);this.bound.set(projectile,shot);this.stats.launches++;this.dirty=true;
 }
 hit(projectile:Projectile,victim:{x:number;y:number}):void {
  const shot=projectile&&this.bound.get(projectile);if(!shot||shot.hitAt!==undefined)return;this.initialise(shot);
  const point={x:Number(victim?.x??projectile.aim?.x),y:Number(victim?.y??projectile.aim?.y)};
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return;
  shot.hitAt=this.time();shot.hitPoint=point;this.stats.hits++;this.stats.lastHit=point;this.dirty=true;
 }
 private initialise(shot:Shot):void {
  if(shot.origins)return;const p=shot.projectile,start=p.origin??{x:p.x,y:p.y};
  if(!Number.isFinite(start?.x)||!Number.isFinite(start?.y))return;
  const o=shot.owner,offset=o.layers.body?.offset,body=o.layers.body?.surface,target=p.aim??start;
  shot.aim={x:Number(target.x),y:Number(target.y)};
  const right=shot.aim.x>=o.anchor.x;
  shot.origins=ARCHER_EFFECT_TRACKS.map(track=>{
   if(!offset||!body)return {...start};const local=right?track.right:track.left;
   const point={x:o.anchor.x+offset.x+local.x*body.width/1158,y:o.anchor.y+offset.y+(right?ARCHER_EFFECT_TRACKS[0].right.y:ARCHER_EFFECT_TRACKS[0].left.y)*body.height/1438
     +(openingY[track.id]-openingY.a1)*ARCHER_EFFECT_SCALE*body.height/110};
   // Rear shots clear the roof. Other shots start at the opening height.
   return shot.aim!.y<o.anchor.y-body.height*.55?archerLaunchOrigin(point,shot.aim!,body.width,body.height):point;
  });this.stats.lastOrigin=shot.origins[0];
 }
 update():void {
  if(!this.syncWorld())return;const now=this.time();if(now===this.lastTime&&!this.dirty)return;
  this.lastTime=now;this.dirty=false;this.stats.arrows=0;this.stats.bursts=0;
  for(const shot of this.shots){
   const p=shot.projectile;if(shot.hitAt===undefined){if(this.state.projectiles[p.id]!==p){this.drop(shot);continue;}this.initialise(shot);if(!shot.origins)continue;}
   if(!shot.origins)continue;
   const shift=shot.hitAt===undefined?0:Math.max(0,shot.hitAt-shot.born-FIRST),aim=shot.hitPoint??(p.progress!==undefined?p.aim:shot.aim!);
   if(shot.hitAt!==undefined&&now>=shot.born+SECOND+shift+ARCHER_EFFECT_IMPACTS.second.duration){this.drop(shot);continue;}
   ARCHER_EFFECT_TRACKS.forEach((track,i)=>{
    // Stretch the visual launch clock for long worker flights. A late
    // impact then joins the first arrow without an empty interval.
    const windup=shot.windup;
    const clock=now-shot.born,held=Math.max(0,windup-FIRST);
    const elapsed=(clock<windup?clock*FIRST/windup:clock-held)-(track.round==='second'?volleyDelay:0);
    const age=elapsed-track.start;if(age<0||age>=track.flight){shot.arrows[i]?.hide();return;}
    const knots=track.knots;let k=0;while(k+1<knots.length&&knots[k+1].time<=elapsed)k++;
    const a=knots[k],b=knots[Math.min(k+1,knots.length-1)],measured=b.time===a.time?a.progress:a.progress+(b.progress-a.progress)*(elapsed-a.time)/(b.time-a.time);
   // Interpolate between repeated samples so the arrow keeps moving.
    const progress=.7*age/track.flight+.3*measured,origin=shot.origins![i];
    const point={x:origin.x+(aim.x-origin.x)*progress,y:origin.y+(aim.y-origin.y)*progress},surface=shot.arrows[i]??=this.take('arrow');
    surface.paint(point,Math.atan2(aim.y-origin.y,aim.x-origin.x),age,shot.seed,Math.hypot(point.x-origin.x,point.y-origin.y));this.stats.arrows++;
   });
   rounds.forEach((round,i)=>{
    if(shot.hitAt===undefined)return;const age=now-shot.born-(i?SECOND:FIRST)-shift;
    if(age>=0&&age<ARCHER_EFFECT_IMPACTS[round].duration){const surface=shot.bursts[i]??=this.take('impact');surface.paint(shot.hitPoint!,0,age,shot.seed,Infinity,round);this.stats.bursts++;}else shot.bursts[i]?.hide();
   });
  }this.stats.active=this.shots.size;
 }
 private take(kind:'arrow'|'impact'):ArcherSurface{return this.pools[kind].pop()??this.surface(kind,this.state);}
 private drop(shot:Shot):void {
  if(!this.shots.delete(shot))return;if(this.bound.get(shot.projectile)===shot)this.bound.delete(shot.projectile);
  for(const kind of ['arrow','impact'] as const)for(const s of kind==='arrow'?shot.arrows:shot.bursts){if(!s)continue;s.hide();if(this.pools[kind].length<64)this.pools[kind].push(s);else s.dispose();}
 }
 clear():void {for(const shot of this.shots)this.drop(shot);for(const pool of Object.values(this.pools)){for(const s of pool)s.dispose();pool.length=0;}this.bound=new WeakMap();this.lastTime=-1;this.stats.arrows=0;this.stats.bursts=0;this.stats.active=0;}
}
