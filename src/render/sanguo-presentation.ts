import {images} from '../assets/images';
import {spriteAlphaMask} from './sprite-alpha-hit';
import {sanguoGroundAnchor} from '../assets/building-anchor';
import {RocketBody,ROCKET_RECOIL_URLS} from './rocket-body';
import {approvedSkins,skinForLevel} from '../skin-definitions';
import {sanguoFootprintCenter} from '../core/geometry';
import {sampleSanguoSprite} from './sanguo-sprite-sampling';
import {buildingAssets,staticShadow} from '../assets/buildings';
import {CrossbowDirection,CROSSBOW_DIRECTION_FRAMES,CROSSBOW_STATIONARY_URL,CROSSBOW_TOP_PIVOT,CROSSBOW_DIRECTIONS_ENABLED} from './crossbow-direction';
import {CROSSBOW_COLOR_GRADES} from './crossbow-color-grade';
import type {SpriteColorGrade} from './sanguo-sprite-sampling';
import {GovernorFlagAnimation,GOVERNOR_FLAG_SHEET,GOVERNOR_FLAG_FRAMES,type GovernorFlagPainter} from './governor-flag-animation';
import {BUILDING_FLAG_SHEETS} from './building-flag-sheets';
import {CATAPULT_IDLE_FRAME} from './catapult-attack-motion';
import {CatapultTowerAttackAnimation,catapultCooldownMs} from './catapult-tower-attack-animation';
import {ArcherTowerAttackAnimation} from './archer-tower-attack-animation';
import {SOURCE_ANIMATION_PATCHES} from './source-animation-patches';
import {warehouseFillSkins,warehouseFillState,type WarehouseResources} from '../warehouse-fill-skins';

// A small shared correction against the bright restored artwork. It is baked
// into the cached display bitmap once, never into the original PNG assets.
export const SANGUO_SKIN_BRIGHTNESS = .92;
// Compensate for the upper-left bias of the normal sprite without moving the footprint.
const TRAINING_BASE_CENTER={x:672.5/1353,y:811.8312165775401/1145,offsetX:3,offsetY:3};

import type {BuildingView,BuildingSurface} from './building-view';
import type {Skin} from '../skin-definitions';
import type {Rect} from '../core/geometry';
const rectAt=(x:number,y:number,width:number,height:number)=>({x,y,width,height});

export class SanguoPresentation {
  private masks=new Map<string,Uint8Array>();
  private images=new Map<string,HTMLImageElement>();
  private calibratedImages=new WeakMap<HTMLImageElement,Map<SpriteColorGrade,HTMLCanvasElement>>();
  private bitmaps=new Map<string,BuildingSurface>();

  private crossbowDirection=new CrossbowDirection();
  private governorFlags:GovernorFlagAnimation|undefined;
  private buildingFlags=new Map<number,GovernorFlagAnimation>();
  private buildingShadowFlags=new Map<number,GovernorFlagAnimation>();
  private flagRasters=new WeakMap<BuildingSurface,()=>void>();
  private rocketBuildings=new WeakMap<BuildingView,{bitmap:BuildingSurface;animation:RocketBody}>();
  private archerBuildings=new WeakMap<BuildingView,{bitmap:BuildingSurface;animation:ArcherTowerAttackAnimation}>();
  private catapultBuildings=new WeakMap<BuildingView,{bitmap:BuildingSurface;animation:CatapultTowerAttackAnimation}>();
  private catapultRasters=new WeakMap<BuildingSurface,CatapultTowerAttackAnimation>();
  private archerRasters=new WeakMap<BuildingSurface,ArcherTowerAttackAnimation>();
  constructor(private bitmap:(image:HTMLImageElement,width:number,height:number,brightness?:number,contentWidth?:number,contentHeight?:number,colorGrade?:SpriteColorGrade)=>BuildingSurface,
    private flagPainter?:GovernorFlagPainter,private attackNow?:()=>number,
    private warehouseResources:()=>WarehouseResources|undefined=()=>undefined){}
  /** A detached, static snapshot of the same source layers as the yard. It
   * never attaches to a building or advances a live animation clock. */
  preview(type:number,level:number,bitmap:BuildingSurface,painter:GovernorFlagPainter):boolean {
    const skin=skinForLevel(type,level,'normal');if(!skin||!painter.direct)return false;
    const spec=type===119?{url:GOVERNOR_FLAG_SHEET,frames:GOVERNOR_FLAG_FRAMES,highResolution:SOURCE_ANIMATION_PATCHES[119].hd}:BUILDING_FLAG_SHEETS[type];
    const original=this.images.get(spec&&'baseUrl'in spec&&spec.baseUrl?spec.baseUrl:skin.url);if(!original)return false;
    const sheet=spec&&this.images.get(spec.url);
    if(spec?.highResolution&&sheet){const animation=new GovernorFlagAnimation(sheet,painter,SANGUO_SKIN_BRIGHTNESS,spec.frames);animation.useHighResolution(original,spec.highResolution,spec.highResolution.fullFrameUrls?.map(url=>this.images.get(url)!));animation.attach(bitmap);animation.prepare(bitmap,type===20?CATAPULT_IDLE_FRAME:0);}
    else painter.direct(bitmap,[{image:original,source:{x:0,y:0,width:original.naturalWidth||original.width,height:original.naturalHeight||original.height},destination:{x:0,y:0,width:type===17?skin.width:Math.ceil(skin.width),height:type===17?skin.height:Math.ceil(skin.height)}}],SANGUO_SKIN_BRIGHTNESS);
    return true;
  }
  async preload(progress?:(fraction:number)=>void):Promise<void>{
    const assets=buildingAssets({paint:!!this.flagPainter?.paint,direct:!!this.flagPainter?.direct});
    const urls=[...new Set(assets.map(asset=>asset.url))];
    const decoded=await images.group(urls,progress);
    urls.forEach((url,i)=>this.images.set(url,decoded[i]));
    const flagSheet=this.images.get(GOVERNOR_FLAG_SHEET);if(flagSheet&&this.flagPainter){
      this.governorFlags=new GovernorFlagAnimation(flagSheet,this.flagPainter,SANGUO_SKIN_BRIGHTNESS);
      const master=this.images.get(approvedSkins[119].url);if(master&&this.flagPainter.direct)this.governorFlags.useHighResolution(master,SOURCE_ANIMATION_PATCHES[119].hd);
    }
    if(this.flagPainter)for(const [type,spec]of Object.entries(BUILDING_FLAG_SHEETS)){if(Number(type)===21||Number(type)===20)continue;const sheet=this.images.get(spec.url);if(sheet&&(!spec.highResolution||this.flagPainter.direct)){
      const animation=new GovernorFlagAnimation(sheet,this.flagPainter,SANGUO_SKIN_BRIGHTNESS,spec.frames),master=this.images.get(approvedSkins[Number(type)]?.url);
      if(master&&spec.highResolution)animation.useHighResolution(master,spec.highResolution);
      this.buildingFlags.set(Number(type),animation);
      const shadowSpec=spec.shadow,shadowSheet=shadowSpec&&this.images.get(shadowSpec.url);
      if(shadowSpec&&shadowSheet&&this.flagPainter.direct){
        const shadowAnimation=new GovernorFlagAnimation(shadowSheet,this.flagPainter,1,shadowSpec.frames);
        shadowAnimation.useHighResolution(shadowSheet,shadowSpec.highResolution);this.buildingShadowFlags.set(Number(type),shadowAnimation);
      }
    }}
  }
  // Attack players belong to individual towers. Only their resting pose
  // is needed on entry, and is already part of the site's visible layers.
  idleAnimations(types:ReadonlySet<number>){
    const players:GovernorFlagAnimation[]=[];
    for(const type of types){
      const body=type===119?this.governorFlags:this.buildingFlags.get(type);
      const shadow=this.buildingShadowFlags.get(type);
      if(body)players.push(body);
      if(shadow)players.push(shadow);
    }
    return players;
  }
  prepareRaster(data:BuildingSurface):void {this.flagRasters.get(data)?.();this.archerRasters.get(data)?.prepare(data);this.catapultRasters.get(data)?.prepare(data);}
  private rocket(building:BuildingView){
    const active=this.rocketBuildings.get(building);
    if(active)return active;
    const painter=this.flagPainter,skin=approvedSkins[23];
    if(!painter?.direct||!painter.allocate)return;
    const images=[skin.url,...ROCKET_RECOIL_URLS].map(url=>this.images.get(url)!);
    if(images.some(image=>!image))return;
    const bitmap=painter.allocate(Math.ceil(skin.width),Math.ceil(skin.height));
    const animation=new RocketBody(images,painter,this.attackNow??painter.now??(()=>performance.now()),SANGUO_SKIN_BRIGHTNESS);
    animation.prepare(bitmap);
    this.rocketBuildings.set(building,{bitmap,animation});
    this.flagRasters.set(bitmap,()=>animation.prepare(bitmap));
    return {bitmap,animation};
  }
  private archer(building:BuildingView):{bitmap:BuildingSurface;animation:ArcherTowerAttackAnimation}|undefined {
    let entry=this.archerBuildings.get(building);if(entry)return entry;
    const painter=this.flagPainter,spec=BUILDING_FLAG_SHEETS[21],sheet=this.images.get(spec.url),original=this.images.get(approvedSkins[21].url);
    if(!painter?.direct||!painter.allocate||!sheet||!original)return;
    const bitmap=painter.allocate(spec.frames.width,spec.frames.height);
    const attackPainter=this.attackNow?{...painter,now:this.attackNow}:painter;
    entry={bitmap,animation:new ArcherTowerAttackAnimation(sheet,original,attackPainter,SANGUO_SKIN_BRIGHTNESS,spec.highResolution?.fullFrameUrls?.map(url=>this.images.get(url)!))};
    this.archerBuildings.set(building,entry);this.archerRasters.set(bitmap,entry.animation);return entry;
  }
  private catapult(building:BuildingView):{bitmap:BuildingSurface;animation:CatapultTowerAttackAnimation}|undefined {
    let entry=this.catapultBuildings.get(building);if(entry)return entry;
    const painter=this.flagPainter,spec=BUILDING_FLAG_SHEETS[20],sheet=this.images.get(spec.url),original=this.images.get(spec.baseUrl??approvedSkins[20].url);
    if(!painter?.direct||!painter.allocate||!sheet||!original)return;
    const bitmap=painter.allocate(spec.frames.width,spec.frames.height),attackPainter=this.attackNow?{...painter,now:this.attackNow}:painter;
    entry={bitmap,animation:new CatapultTowerAttackAnimation(sheet,original,attackPainter,SANGUO_SKIN_BRIGHTNESS,spec.highResolution?.fullFrameUrls?.map(url=>this.images.get(url)!))};
    this.catapultBuildings.set(building,entry);this.catapultRasters.set(bitmap,entry.animation);return entry;
  }
  catapultBegin(building:BuildingView):void {if(Number(building?.type)===20&&building.health>0){this.catapult(building)?.animation.trigger(catapultCooldownMs(building));this.apply(building);}}
  catapultCancel(building:BuildingView):void {this.catapultBuildings.get(building)?.animation.reset();}
  attack(building:BuildingView):void {
    if(Number(building?.type)===23&&building.health>0){this.rocket(building)?.animation.trigger();return;}
    if(Number(building?.type)!==21||!(building.health>0))return;
    this.archer(building)?.animation.trigger();
  }
  private directBitmap(image:HTMLImageElement,width:number,height:number,colorGrade?:SpriteColorGrade,contentWidth=width,contentHeight=height,brightness=SANGUO_SKIN_BRIGHTNESS):BuildingSurface|undefined {
    if(!this.flagPainter?.direct||!this.flagPainter.allocate)return undefined;
    const sourceWidth=image.naturalWidth||image.width,sourceHeight=image.naturalHeight||image.height;
    if(!(sourceWidth>0&&sourceHeight>0))return undefined;
    // Color calibration is a 1:1 source-size operation. The weapon is never
    // reduced to its logical dimensions before the final raster draw.
    const source=this.calibratedImage(image,colorGrade);
    const bitmap=this.flagPainter.allocate(width,height);
    this.flagPainter.direct(bitmap,[{image:source,source:{x:0,y:0,width:sourceWidth,height:sourceHeight},destination:{x:0,y:0,width:contentWidth,height:contentHeight},immutable:Boolean(colorGrade)}],brightness);
    return bitmap;
  }
  private calibratedImage(image:HTMLImageElement,colorGrade?:SpriteColorGrade):HTMLImageElement|HTMLCanvasElement {
    if(!colorGrade)return image;
    let grades=this.calibratedImages.get(image);if(!grades){grades=new Map();this.calibratedImages.set(image,grades);}
    let source=grades.get(colorGrade);if(!source){const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;source=sampleSanguoSprite(image,width,height,1,'smooth',width,height,colorGrade);grades.set(colorGrade,source);}
    return source;
  }
  hit(building:BuildingView,x:number,y:number):boolean{
    const type=building.type;
    const skin=type===6&&building.health>0?warehouseFillSkins[warehouseFillState(this.warehouseResources())]
      :skinForLevel(type,building.level,building.health<=0?'destroyed':'normal');
    if(!skin)return false;
    const w=Math.ceil(skin.width),h=Math.ceil(skin.height);
    const offset=this.bodyOffset(type,skin,building.footprint,type===17?skin.width:w,type===17?skin.height:h);
    const px=x-building.anchor.x-offset.x,py=y-building.anchor.y-offset.y;
    if(px<0||py<0||px>=w||py>=h)return false;
    const mask=this.hitMask(type,building.level,building.health<=0);
    if(!mask)return false;
    return mask[Math.floor(py)*w+Math.floor(px)]!==0;
  }
  hitMask(type:number,level:number,destroyed=false){
    const skin=type===6&&!destroyed?warehouseFillSkins[warehouseFillState(this.warehouseResources())]
      :skinForLevel(type,level,destroyed?'destroyed':'normal');
    if(!skin)return;
    const w=Math.ceil(skin.width),h=Math.ceil(skin.height),key=skin.url+':'+w+':'+h;
    let mask=this.masks.get(key);
    if(!mask){
      const image=this.images.get(skin.url);
      if(!image)return;
      const canvas=sampleSanguoSprite(image,w,h,1,'nearest',type===17?skin.width:w,type===17?skin.height:h);
      const pixels=canvas.getContext('2d')!.getImageData(0,0,w,h).data;
      mask=spriteAlphaMask(pixels,w,h);
      this.masks.set(key,mask);
    }
    return mask;
  }
  overlay(building:BuildingView,hp:{x:number;y:number}):void {
    const skin=skinForLevel(Number(building.type),Number(building.level??1),building.health<=0?'destroyed':'normal');
    let x:number,y:number;
    if(skin){
      const rect=building.footprint,width=Math.ceil(skin.width),height=Math.ceil(skin.height),offset=this.bodyOffset(Number(building.type),skin,rect,width,height);
      x=offset.x+width/2;y=offset.y;
    }else{
      const offset=building.layers.body?.offset;if(!offset||!(offset.width>0))return;
      x=offset.x+offset.width/2;y=offset.y;
    }
    hp.x=Math.round(x-26);hp.y=Math.floor(y+12);
  }
  private bodyOffset(type:number,skin:Skin,rect:Rect,width:number,height:number):Rect {
    const anchor=sanguoGroundAnchor(type,rect.width,rect.height);
    let x=anchor.x-width*skin.anchorX,y=anchor.y-height*skin.anchorY;
    if(type===26&&skin.url===approvedSkins[26].url){
      const center=sanguoFootprintCenter(rect);
      x=center.x-width*TRAINING_BASE_CENTER.x+TRAINING_BASE_CENTER.offsetX;
      y=center.y-height*TRAINING_BASE_CENTER.y+TRAINING_BASE_CENTER.offsetY;
    }
    return rectAt(x,y,width,height);
  }
  apply(building:BuildingView):void {
    const type=Number(building.type),level=Number(building.level??1);
    const skin=type===6&&building.health>0?warehouseFillSkins[warehouseFillState(this.warehouseResources())]:skinForLevel(type,level,building.health<=0?'destroyed':'normal');if(!skin)return;
    const facing=this.crossbowDirection.facing(building)??3;
    const crossbowFrame=CROSSBOW_DIRECTIONS_ENABLED&&type===25&&building.health>0&&this.images.has(CROSSBOW_STATIONARY_URL)&&this.images.has(CROSSBOW_DIRECTION_FRAMES[facing].url)?CROSSBOW_DIRECTION_FRAMES[facing]:null;
    const bodyUrl=crossbowFrame?CROSSBOW_STATIONARY_URL:skin.url;
    const image=this.images.get(bodyUrl);if(!image)return;
    const archer=type===21&&building.health>0?this.archer(building):undefined;
    if(type===21&&building.health<=0)this.archerBuildings.get(building)?.animation.reset();
    const catapult=type===20&&building.health>0?this.catapult(building):undefined;
    if(type===20&&building.health<=0)this.catapultCancel(building);
    const animation=catapult?.animation??archer?.animation??(building.health>0?this.buildingFlags.get(type):undefined);
    const animationSpec=animation?BUILDING_FLAG_SHEETS[type]:undefined,paddingTop=animationSpec?.paddingTop??0;
    const canonicalWidth=Math.ceil(skin.width),canonicalHeight=Math.ceil(skin.height);
    const rocket=type===23&&building.health>0?this.rocket(building):undefined;
    if(type===23&&building.health<=0)this.rocketBuildings.get(building)?.animation.reset();
    let bitmap=rocket?.bitmap??catapult?.bitmap??archer?.bitmap??this.bitmaps.get(bodyUrl);
    if(!bitmap){
      // Bounds and hit masks remain logical; visible pixels retain their
      // master until the final renderer transform, including static/ruin art.
      bitmap=(animationSpec?.highResolution||type===119&&building.health>0)&&this.flagPainter?.direct&&this.flagPainter.allocate?
        this.flagPainter.allocate(animationSpec?.frames.width??canonicalWidth,animationSpec?.frames.height??canonicalHeight):
        (!animation&&this.directBitmap(image,canonicalWidth,canonicalHeight,undefined,type===17?skin.width:canonicalWidth,type===17?skin.height:canonicalHeight))||
        this.bitmap(image,paddingTop?animationSpec!.frames.width:canonicalWidth,paddingTop?animationSpec!.frames.height:canonicalHeight,SANGUO_SKIN_BRIGHTNESS,type===17?skin.width:undefined,type===17?skin.height:undefined);this.bitmaps.set(bodyUrl,bitmap);
    }
    if(type===119&&building.health>0&&this.governorFlags){const flag=this.governorFlags;flag.attach(bitmap);if(!this.flagRasters.has(bitmap))this.flagRasters.set(bitmap,()=>flag.prepare(bitmap));}
    if(animation){
      animation.attach(bitmap);
      if(!archer&&!catapult&&!this.flagRasters.has(bitmap))this.flagRasters.set(bitmap,()=>animation.prepare(bitmap));
      if(paddingTop)animation.prepare(bitmap);
    }
    const rect=building.footprint;
    const canonicalOffset=this.bodyOffset(type,skin,rect,type===17?skin.width:paddingTop?canonicalWidth:bitmap.width,type===17?skin.height:paddingTop?canonicalHeight:bitmap.height);
    // Transparent animation headroom must not shift the building's ground,
    // original click mask, health label or its existing shadow registration.
    const offset=paddingTop?rectAt(canonicalOffset.x,canonicalOffset.y-paddingTop,bitmap.width,bitmap.height):canonicalOffset;
    building.setLayer('body',offset,bitmap);
    this.shadow(building,type,skin,paddingTop?{width:canonicalWidth,height:canonicalHeight}:bitmap,canonicalOffset);
    if(crossbowFrame){
      // A separate raster above the fixed body, with the original pivot and
      // combat clock. Keep the weapon master at source resolution until the
      // final draw; its logical rectangle is not an intermediate image size.
      let bow=this.bitmaps.get(crossbowFrame.url);
      // Match the other seven views to the existing southwest weapon first,
      // then apply the same global building brightness to both tower layers.
      if(!bow){const source=this.images.get(crossbowFrame.url)!,grade=crossbowFrame.reference?CROSSBOW_COLOR_GRADES[crossbowFrame.reference]:undefined;
        bow=this.directBitmap(source,crossbowFrame.width,crossbowFrame.height,grade)??this.bitmap(source,crossbowFrame.width,crossbowFrame.height,SANGUO_SKIN_BRIGHTNESS,undefined,undefined,grade);this.bitmaps.set(crossbowFrame.url,bow);}
      const bowOffset=rectAt(offset.x+CROSSBOW_TOP_PIVOT.x-crossbowFrame.x,offset.y+CROSSBOW_TOP_PIVOT.y-crossbowFrame.y,bow.width,bow.height);
      building.setLayer('weapon',bowOffset,bow);
    }else delete building.layers.weapon;
  }
  private shadow(building:BuildingView,type:number,skin:Skin,body:Pick<Rect,'width'|'height'>,bodyOffset:Rect):void {
    const wallLevel=Math.max(1,Math.min(5,Math.floor(Number(building.level??1)||1)));
    const animated=building.health>0?this.buildingShadowFlags.get(type):undefined,dynamic=animated?BUILDING_FLAG_SHEETS[type]?.shadow:undefined;
    const spec=dynamic?{...dynamic,width:dynamic.frames.width,height:dynamic.frames.height}:staticShadow(type,wallLevel,building.health<=0);
    if(!spec){delete building.layers.shadow;return;}
    const url=spec.url,image=this.images.get(url);if(!image)return;
    // Match the actual rounded body scale, including its anchor.
    const sx=type===17?1:body.width/skin.width,sy=type===17?1:body.height/skin.height;
    let bitmap=this.bitmaps.get(url);
    if(!bitmap){bitmap=dynamic&&this.flagPainter?.allocate?this.flagPainter.allocate(dynamic.frames.width,dynamic.frames.height):this.directBitmap(image,Math.ceil(spec.width*sx),Math.ceil(spec.height*sy),undefined,undefined,undefined,1)??this.bitmap(image,Math.ceil(spec.width*sx),Math.ceil(spec.height*sy));this.bitmaps.set(url,bitmap);}
    animated?.attach(bitmap);
    if(animated&&!this.flagRasters.has(bitmap))this.flagRasters.set(bitmap,()=>animated.prepare(bitmap,this.buildingFlags.get(type)!.currentFrame()));
    const offset=rectAt(bodyOffset.x+spec.x*sx,bodyOffset.y+spec.y*sy,bitmap.width,bitmap.height);
    building.setLayer('shadow',offset,bitmap);
  }
}
