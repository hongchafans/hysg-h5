import type {EffectState} from './effect-state';
import {isApprovedBuilding} from '../core/buildings';
import type {BuildingView} from './building-view';
export const DAMAGE_SMOKE_ART={url:'/assets/effects/damage-haze.png',frameWidth:320,frameHeight:352,columns:8,frames:48,frameMs:80,widths:[56,96,144]} as const;
export const DAMAGE_SMOKE_OPACITY=.4;
export type DamageSmokeSurface={paint(point:{x:number;y:number},frame:number,opacity:number):void;hide():void;dispose():void};
export function buildingNeedsDamageSmoke(building:BuildingView):boolean {
  const hp=Number(building?.health),maximum=Number(building?.maxHealth);
  return isApprovedBuilding(building?.type)&&hp>0&&maximum>0&&hp<maximum;
}
export function buildingSmokeAnchor(building:BuildingView):{point:{x:number;y:number};size:number}|null {
  const offset=building?.layers.body?.offset,body=building?.layers.body?.surface,mc=building?.anchor;
  if(!offset||!body||!mc||!(body.width>0&&body.height>0))return null;
  const point={x:Number(mc.x)+Number(offset.x)+body.width*.54,y:Number(mc.y)+Number(offset.y)+body.height*(Number(building.type)===119?.6:.39)};
  return Number.isFinite(point.x)&&Number.isFinite(point.y)?{point,size:body.width<75?0:body.width<150?1:2}:null;
}
export function prepareDamageSmokeArt(image:HTMLImageElement,density:number,make:(w:number,h:number)=>HTMLCanvasElement){
  const a=DAMAGE_SMOKE_ART;
  return a.widths.map(width=>{
    const height=width*a.frameHeight/a.frameWidth;
    const frames=Array.from({length:a.frames},(_,frame)=>{const canvas=make(Math.ceil(width*density),Math.ceil(height*density)),c=canvas.getContext('2d')!;c.imageSmoothingQuality='high';c.drawImage(image,frame%a.columns*a.frameWidth,Math.floor(frame/a.columns)*a.frameHeight,a.frameWidth,a.frameHeight,0,0,canvas.width,canvas.height);return canvas;});
    return {width,height,frames};
  });
}
type Source={building:BuildingView;phase:number;size?:number;surface?:DamageSmokeSurface};
/** Persistent damage indication, using shared preloaded frames and one display
 * per damaged building. Native health, repair and rendering states stay intact. */
export class BuildingDamageSmoke {
  private sources=new Map<BuildingView,Source>();private pools:DamageSmokeSurface[][]=[[],[],[]];
  private lastTime=-1;private dirty=false;
  readonly stats={damaged:0,visible:0};
  constructor(private state:EffectState,private surface:(size:number,parent:EffectState)=>DamageSmokeSurface){}
  register(building:BuildingView):void {
    const old=this.sources.get(building);
    if(!buildingNeedsDamageSmoke(building)){if(old)this.drop(old);return;}
    if(!old&&this.sources.size<128){const id=Number(building.index)||0;this.sources.set(building,{building,phase:Math.abs(id*947)%(DAMAGE_SMOKE_ART.frames*DAMAGE_SMOKE_ART.frameMs)});}
    this.stats.damaged=this.sources.size;this.dirty=true;
  }
  update():void {
    const time=this.state.now;
    if(time===this.lastTime&&!this.dirty)return;this.lastTime=time;this.dirty=false;this.stats.visible=0;
    for(const s of this.sources.values()){
      const damaged=buildingNeedsDamageSmoke(s.building),anchor=buildingSmokeAnchor(s.building);
      if(!damaged||!anchor){this.drop(s);continue;}
      if(s.size!==undefined&&s.size!==anchor.size)this.release(s);
      s.size=anchor.size;s.surface??=this.pools[s.size].pop()??this.surface(s.size,this.state);
      const frame=Math.floor((time+s.phase)/DAMAGE_SMOKE_ART.frameMs)%DAMAGE_SMOKE_ART.frames;
      s.surface.paint(anchor.point,frame,DAMAGE_SMOKE_OPACITY);this.stats.visible++;
    }
    this.stats.damaged=this.sources.size;
  }
  private release(s:Source):void {if(!s.surface)return;s.surface.hide();const pool=this.pools[s.size!];if(pool.length<16)pool.push(s.surface);else s.surface.dispose();s.surface=undefined;}
  private drop(s:Source):void {this.release(s);this.sources.delete(s.building);this.stats.damaged=this.sources.size;}
  clear():void {for(const s of this.sources.values())this.drop(s);for(const pool of this.pools){for(const item of pool)item.dispose();pool.length=0;}this.stats.damaged=0;this.stats.visible=0;this.lastTime=-1;this.dirty=false;}
}
