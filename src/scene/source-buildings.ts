import type {WorldRenderer} from '../render/world-renderer';
import {BUILD_PREVIEW_CARD,visiblePreviewBounds} from '../render/building-preview-layout';
import {APPROVED_BUILDING_TYPES,BUILDING} from '../core/ids';
import {SanguoPresentation} from '../render/sanguo-presentation';
import {BuildingView,type BuildingSurface as Surface,type BuildingLayer} from '../render/building-view';
import {SpriteContentKeys,SpriteDrawCache} from '../render/sprite-draw-cache';
import {composeSourceSprite} from '../render/source-sprite-compositor';
import type {GovernorFlagPainter} from '../render/governor-flag-animation';
import {sampleSanguoSprite} from '../render/sanguo-sprite-sampling';
import type {Building,Shot} from '../battle/raid';
import {warehouseFillState,type WarehouseResources} from '../warehouse-fill-skins';

export const CITY_ZOOM={normal:1,overview:.5} as const;
type Point={x:number;y:number};
const allocate=(width:number,height:number):Surface=>({width,height});

export class CityArt {
  private cache=new SpriteDrawCache();
  private keys=new SpriteContentKeys();
  private masters=new WeakMap<Surface,HTMLCanvasElement>();
  private now=0;
  private painter:GovernorFlagPainter={
    allocate,now:()=>this.now,
    paint:(bitmap:Surface,image,source,brightness)=>this.painter.direct!(bitmap,[{image,source,
      destination:{x:0,y:0,width:bitmap.width,height:bitmap.height}}],brightness),
    direct:(bitmap:Surface,layers,brightness)=>{
      bitmap.source={layers,brightness,contentKey:this.keys.key(layers,brightness)};
    },
    compose:(bitmap:Surface,layers,width,height,destination,brightness)=>{
      let canvas=this.masters.get(bitmap);
      if(!canvas){canvas=document.createElement('canvas');this.masters.set(bitmap,canvas);}
      const master=canvas,key=this.keys.key(layers,brightness);
      // One recipe owns this surface until the next frame replaces bitmap.source.
      // Both zooms sample the same full-size composition directly.
      let composed=false;
      bitmap.source={layers:[{image:master,source:{x:0,y:0,width,height},destination}],brightness,
        contentKey:key&&JSON.stringify([key,width,height,destination]),
        prepare:()=>{
          if(composed)return;
          if(master.width!==width||master.height!==height){master.width=width;master.height=height;}
          composeSourceSprite(master,layers);
          composed=true;
        }};
    }
  };
  private presentation=new SanguoPresentation(
    (image,w,h,brightness,contentW,contentH,grade)=>{
      const pixels=sampleSanguoSprite(image,w,h,brightness,'smooth',contentW,contentH,grade),data=allocate(w,h);
      const rect={x:0,y:0,width:w,height:h};
      this.painter.direct!(data,[{image:pixels,source:rect,destination:rect,immutable:true}],1);
      return data;
    },this.painter,()=>this.now,()=>this.resources);
  constructor(readonly resources:WarehouseResources){}
  private thumbnails=new Map<string,HTMLCanvasElement>();
  async load(progress?:(fraction:number)=>void){
    await this.presentation.preload(f=>progress?.(.9*f));
    // Materialize each menu image once. No full-size image sampling, vector
    // hit-path generation or site mounting in a menu click handler.
    let ready=0;
    for(const type of APPROVED_BUILDING_TYPES){
      if(type!==BUILDING.chest&&type!==BUILDING.headquarters)this.thumbnail(type);
      this.presentation.hitMask(type,1);
      progress?.(.9+.1*(++ready/APPROVED_BUILDING_TYPES.length));
    }
  }
  async prewarm(sites:readonly BuildingView[],progress?:(fraction:number)=>void,upload?:(pixels:HTMLCanvasElement)=>void){
    const layers=new Set<Surface>(),types=new Set<number>();
    for(const site of sites){
      for(const layer of Object.values(site.layers))layers.add(layer.surface);
      if(site.health>0)types.add(site.type);
    }
    const scratch=allocate(0,0);
    const sequences=this.presentation.idleAnimations(types).map(player=>player.detachedSequence(scratch,this.painter));
    const total=layers.size+sequences.reduce((n,seq)=>n+seq.length,0);
    let done=0,deadline=performance.now()+10;
    const scales=Object.values(CITY_ZOOM);
    const uploaded=new Set<HTMLCanvasElement>();
    const sample=(surface:Surface)=>{
      if(surface.source)for(const scale of scales){
        const pixels=this.cache.prewarm(surface.source,scale);
        if(upload&&pixels&&!uploaded.has(pixels)){
          uploaded.add(pixels);
          upload(pixels);
        }
      }
      done++;
      return performance.now()>=deadline;
    };
    // Yield between batches so the browser can paint progress and handle input.
    // A message task avoids timer clamping on browsers without scheduler.yield.
    const scheduler=(globalThis as {scheduler?:{yield?:()=>Promise<void>}}).scheduler;
    const channel=scheduler?.yield?undefined:new MessageChannel();
    const pause=async()=>{
      progress?.(done/total);
      if(channel)await new Promise<void>(resolve=>{
        channel.port1.onmessage=()=>resolve();
        channel.port2.postMessage(null);
      });
      else await scheduler!.yield!();
      deadline=performance.now()+10;
    };
    try{
      for(const layer of layers){
        this.presentation.prepareRaster(layer);
        if(sample(layer))await pause();
      }
      for(const sequence of sequences){
        for(let frame=0;frame<sequence.length;frame++){
          sequence.prepare(frame);
          if(sample(scratch))await pause();
        }
      }
      progress?.(1);
    }finally{
      channel?.port1.close();channel?.port2.close();
      const master=this.masters.get(scratch);
      if(master)master.width=master.height=1;
      this.masters.delete(scratch);
    }
  }
  updateStock(resources:WarehouseResources,sites:BuildingView[]){
    const previous=warehouseFillState(this.resources);
    Object.assign(this.resources,resources);
    if(previous===warehouseFillState(this.resources))return;
    for(const site of sites)if(site.type===BUILDING.warehouse&&site.health>0){
      this.presentation.apply(site);
      this.presentation.overlay(site,site.bar);
    }
  }
  at(time:number){this.now=time;}
  mount(b:Building,index=-1){
    const site=new BuildingView(b,index);
    this.presentation.apply(site);
    this.presentation.overlay(site,site.bar);
    return site;
  }
  thumbnail(type:number,level=1,card=true){
    const key=[type,level,card].join(':');
    const cached=this.thumbnails.get(key);
    if(cached)return cached;
    const bitmap=allocate(0,0);
    this.presentation.preview(type,level,bitmap,this.painter);
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
    canvas.width=BUILD_PREVIEW_CARD.width;canvas.height=card?BUILD_PREVIEW_CARD.height:120;
    const source=bitmap.source;
    if(source){
      source.prepare?.();
      const bounds=visiblePreviewBounds(source.layers,(width,height)=>{
        const buffer=document.createElement('canvas');buffer.width=width;buffer.height=height;return buffer;
      });
      const scale=(card?100:108)/Math.max(bounds.width,bounds.height);
      ctx.translate(canvas.width/2,canvas.height/2);ctx.scale(scale,scale);
      ctx.translate(-bounds.x-bounds.width/2,-bounds.y-bounds.height/2);
      this.cache.draw(ctx,source);
    }
    this.thumbnails.set(key,canvas);
    return canvas;
  }
  hit(site:BuildingView,p:Point){return this.presentation.hit(site,p.x,p.y);}
  fire(site:BuildingView,shot:Shot){
    if(site.type===20)this.presentation.catapultBegin(site);
    if(site.type===21||site.type===23)this.presentation.attack(site);
    if(site.type===25){
      site.aim={x:shot.x,y:shot.y};
      this.presentation.apply(site);
    }
  }
  destroy(site:BuildingView){
    site.health=0;
    delete site.layers.weapon;
    this.presentation.apply(site);
  }
  draw(ctx:WorldRenderer,site:BuildingView,slot:BuildingLayer){
    const layer=site.layers[slot];
    if(!layer)return;
    const {surface:data,offset}=layer;
    this.presentation.prepareRaster(data);
    if(!data.source)return;
    ctx.building(this.cache,data.source,site.anchor.x+offset.x,site.anchor.y+offset.y);
  }
}
