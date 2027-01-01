import {CitySprites,type CityVariant} from '../assets/city-art';
import {sanguoGroundAnchor} from '../assets/building-anchor';
import {BUILDING as B} from '../core/ids';
import type {Building,Shot} from '../battle/raid';
import type {WorldRenderer} from '../render/world-renderer';
import {BuildingView,type BuildingLayer} from '../render/building-view';
import {SpriteDrawCache} from '../render/sprite-draw-cache';
import {loopFrame} from '../render/building-clock';
import {archerAttackFrame,ARCHER_ATTACK_MOTION_MS} from '../render/archer-attack-motion';
import {catapultAttackFrame,catapultCooldownMs,CATAPULT_ATTACK_MOTION_MS,CATAPULT_EMPTY_FRAME} from '../render/catapult-attack-motion';
import {CrossbowDirection} from '../render/crossbow-direction';
import {rocketRecoilFrame} from '../render/rocket-body';
import {warehouseFillState,type WarehouseResources} from '../warehouse-fill-skins';

export const CITY_ZOOM={normal:1,overview:.5} as const;
const slots=['body','shadow','weapon'] as const;
const key=(type:number,level:number)=>type+'-'+(type===B.wall?Math.min(5,Math.max(1,Math.floor(level)||1)):1);
type Placement={art:CityVariant;dx:number;dy:number};

export class CityArt {
  private sprites!:CitySprites;
  private cache=new SpriteDrawCache();
  private now=0;
  private starts=new Map<number,number>();
  private attacks=new WeakMap<BuildingView,number>();
  private direction=new CrossbowDirection();
  private placements=new WeakMap<BuildingView,Placement>();
  constructor(readonly resources:WarehouseResources){}
  async load(progress?:(fraction:number)=>void){
    this.sprites=await CitySprites.load(progress);
  }
  at(time:number){this.now=time;}
  thumbnail(type:number,level=1,card=true){
    const ids=this.sprites.index.icons[key(type,level)];
    if(ids)return this.sprites.sample(ids[card?0:1]).pixels;
    throw Error('未知建筑 '+type);
  }
  private frame(site:BuildingView,art:CityVariant){
    if(site.health<=0)return 0;
    const start=this.attacks.get(site),age=start===undefined?-1:this.now-start;
    switch(site.type){
      case B.archer:
        if(age<0||age>=ARCHER_ATTACK_MOTION_MS)this.attacks.delete(site);
        return archerAttackFrame(age);
      case B.catapult:
        if(age>=CATAPULT_ATTACK_MOTION_MS&&age<catapultCooldownMs(site))return CATAPULT_EMPTY_FRAME;
        if(age<0||age>=CATAPULT_ATTACK_MOTION_MS)this.attacks.delete(site);
        return catapultAttackFrame(age);
      case B.flame:return rocketRecoilFrame(age);
    }
    if(!art.clock)return 0;
    const epoch=this.starts.get(site.type)??this.now;
    this.starts.set(site.type,epoch);
    return loopFrame(this.now-epoch,art.clock);
  }
  private apply(site:BuildingView,updateBar=true){
    const {type,level,footprint}=site;
    const state=site.health<=0?'ruin':type===B.warehouse?warehouseFillState(this.resources):
      type===B.crossbow?this.direction.facing(site)??3:'normal';
    const art=this.sprites.index.variants[key(type,level)+'-'+state];
    if(!art)throw Error('缺少建筑图像 '+type);
    // Layout is recorded on the canonical footprint. A moved or custom-sized
    // footprint translates the entire stack, including the click silhouette.
    const from=sanguoGroundAnchor(type,art.width,art.height);
    const to=sanguoGroundAnchor(type,footprint.width,footprint.height);
    const dx=to.x-from.x,dy=to.y-from.y;
    this.placements.set(site,{art,dx,dy});
    if(updateBar){site.bar.x=Math.round(art.bar.x+dx);site.bar.y=Math.floor(art.bar.y+dy);}
    for(const slot of slots){
      const layer=art[slot];
      if(!layer){delete site.layers[slot];continue;}
      const {offset,width,height,frames}=layer;
      const pose=frames.length===1?0:this.frame(site,art);
      site.setLayer(slot,{...offset,x:offset.x+dx,y:offset.y+dy},
        {width,height,source:this.sprites.frame(frames[pose])});
    }
  }
  mount(b:Building,index=-1){
    const site=new BuildingView(b,index);
    this.apply(site);
    return site;
  }
  updateStock(resources:WarehouseResources,sites:BuildingView[]){
    const previous=warehouseFillState(this.resources);
    Object.assign(this.resources,resources);
    if(previous!==warehouseFillState(this.resources)){
      for(const site of sites)if(site.type===B.warehouse&&site.health>0)this.apply(site);
    }
  }
  hit(site:BuildingView,p:{x:number;y:number}){
    const {art,dx,dy}=this.placements.get(site)!;
    const x=Math.floor(p.x-site.anchor.x-(art.hit.x+dx)),y=Math.floor(p.y-site.anchor.y-(art.hit.y+dy));
    const w=Math.ceil(art.hit.width),h=Math.ceil(art.hit.height);
    return x>=0&&x<w&&y>=0&&y<h&&this.sprites.mask(art.mask)[y*w+x]!==0;
  }
  fire(site:BuildingView,shot:Shot){
    if(site.health<=0)return;
    if(site.type===B.crossbow){
      site.aim={x:shot.x,y:shot.y};
      this.apply(site,false);
    }else if(site.type===B.archer||site.type===B.catapult||site.type===B.flame){
      this.attacks.set(site,this.now);
    }
  }
  destroy(site:BuildingView){
    site.health=0;this.attacks.delete(site);
    this.apply(site,false);
  }
  draw(ctx:WorldRenderer,site:BuildingView,slot:BuildingLayer){
    const layer=site.layers[slot];
    if(!layer)return;
    const {art}=this.placements.get(site)!;
    const frames=art[slot]!.frames;
    const {surface,offset}=layer;
    if(frames.length>1)surface.source=this.sprites.frame(frames[this.frame(site,art)]);
    ctx.building(this.cache,surface.source!,site.anchor.x+offset.x,site.anchor.y+offset.y);
  }
  async prewarm(sites:readonly BuildingView[],progress?:(fraction:number)=>void,upload?:(pixels:HTMLCanvasElement)=>void){
    // Both sizes already exist. Only upload each distinct visible texture once.
    const ids=new Set<number>();
    for(const site of sites){
      const {art}=this.placements.get(site)!;
      for(const slot of slots){
        const layer=art[slot];if(!layer)continue;
        const frames=site.type===B.archer||site.type===B.catapult||site.type===B.flame?
          [layer.frames[this.frame(site,art)]??layer.frames[0]]:layer.frames;
        for(const pair of frames)for(const id of pair)ids.add(id);
      }
    }
    let n=0,end=performance.now()+10;
    for(const id of ids){
      upload?.(this.sprites.sample(id).pixels);
      if(++n===1||performance.now()>=end){
        progress?.(n/ids.size);
        await new Promise(resolve=>setTimeout(resolve,0));
        end=performance.now()+10;
      }
    }
    progress?.(1);
  }
}
