import type {EffectState} from './effect-state';
import {FRAME_MS} from '../core/time';
export const ROCKET_TRAIL={sampleMs:50,lifeMs:250,minDistance:5,maxActive:96} as const;
export type RocketTrailPoint={x:number;y:number;bornFrame:number;flowFrame:number;isFinal:boolean};
export type RocketTrailSurface={paint(point:RocketTrailPoint,scale:number,opacity:number,progress:number):void;hide():void;dispose():void};
type Stamp=RocketTrailPoint&{born:number;scale:number;opacity:number;progress:number;lifeMs:number;surface:RocketTrailSurface};
/** Cosmetic, ground-anchored columns with independently retiring upward gas packets.
 * They outlive the source laser. No targeting, health or map writes. */
export class RocketContactTrails {
  private parent?:EffectState;private lastTime=-1;private dirty=false;
  private stamps=new Set<Stamp>();private pool:RocketTrailSurface[]=[];
  private samples=new WeakMap<object,{at:number;x:number;y:number}>();
  private finishes=new WeakSet<object>();
  readonly stats={active:0,emitted:0};
  constructor(private state:EffectState,private create:(parent:EffectState)=>RocketTrailSurface){}
  private time(){return this.state.now;}
  private sync(){const parent=this.state;
    if(parent!==this.parent||this.time()<this.lastTime){this.clear();this.parent=parent;}return Boolean(parent);}
  capture(owner:object,point:{x:number;y:number},scale:number,opacity:number,progress=0,flowFrame=8):void {
    if(!this.sync()||scale<.15||opacity<.1)return;const now=this.time(),last=this.samples.get(owner);
    if(last&&(now-last.at<ROCKET_TRAIL.sampleMs||Math.hypot(point.x-last.x,point.y-last.y)<ROCKET_TRAIL.minDistance))return;
    this.finishes.delete(owner);this.samples.set(owner,{at:now,x:point.x,y:point.y});
    this.add(point,scale,opacity,progress,ROCKET_TRAIL.lifeMs,flowFrame,false);
  }
  /** One final full-opacity contact outlives the native laser without resetting. */
  finish(owner:object,point:{x:number;y:number},scale:number,opacity:number,lifeMs:number,progress=0,flowFrame=8):void {
    if(!this.sync()||this.finishes.has(owner)||scale<.15||opacity<.1)return;
    progress=Math.max(0,Math.min(1,progress));if(progress>=1||!(lifeMs>0))return;
    this.finishes.add(owner);
    const stamp=this.add(point,scale,opacity,progress,lifeMs*(1-progress),flowFrame,true);
    stamp.surface.paint(stamp,scale,opacity,progress);
  }
  private add(point:{x:number;y:number},scale:number,opacity:number,progress:number,lifeMs:number,flowFrame:number,isFinal:boolean):Stamp {
    if(this.stamps.size>=ROCKET_TRAIL.maxActive)this.drop(this.stamps.values().next().value!);
    const surface=this.pool.pop()??this.create(this.state),stamp={x:point.x,y:point.y,born:this.time(),bornFrame:this.time()/FRAME_MS,flowFrame,isFinal,scale,opacity,progress:Math.max(0,Math.min(1,progress)),lifeMs,surface};
    this.stamps.add(stamp);this.stats.emitted++;this.stats.active=this.stamps.size;this.dirty=true;return stamp;
  }
  update():void {
    if(!this.sync())return;const now=this.time();if(now===this.lastTime&&!this.dirty)return;this.lastTime=now;this.dirty=false;
    for(const s of this.stamps){const t=(now-s.born)/s.lifeMs;if(t>=1){this.drop(s);continue;}s.surface.paint(s,s.scale,s.opacity,s.progress+(1-s.progress)*t);}
  }
  private drop(s:Stamp){this.stamps.delete(s);s.surface.hide();if(this.pool.length<ROCKET_TRAIL.maxActive)this.pool.push(s.surface);else s.surface.dispose();this.stats.active=this.stamps.size;}
  clear():void{for(const s of this.stamps)this.drop(s);for(const s of this.pool)s.dispose();this.pool.length=0;this.samples=new WeakMap();this.finishes=new WeakSet();this.lastTime=-1;this.dirty=false;}
}
