import type {SpriteImage} from './world-renderer';
import type {BuildingSurface} from './building-view';
import {SOURCE_ANIMATION_PATCHES} from './source-animation-patches';
/** The 214×215 governor building stays anchored while the cloth moves. */
export const GOVERNOR_FLAG_SHEET=SOURCE_ANIMATION_PATCHES[119].url;
export const GOVERNOR_FLAG_FRAMES={width:214,height:215,columns:8,startup:16,loop:48,frameMs:50} as const;
export type BuildingFlagFrames={width:number;height:number;columns:number;startup:number;loop:number;frameMs:number};
export type GovernorFlagRect={x:number;y:number;width:number;height:number};
export type DirectSpriteLayer={image:SpriteImage;source:GovernorFlagRect;destination:GovernorFlagRect;replace?:boolean;immutable?:boolean};
export type HighResolutionBuildingFrames={frameWidth:number;frameHeight:number;columns:number;frameMap:ReadonlyArray<number>;cropX:number;patchY?:number;splitSourceY:number;sourceWidth:number;sourceHeight:number;sourcePadding:number;nativeWidth:number;nativeHeight:number;paddingTop:number;fullFrameUrls?:ReadonlyArray<string>;patchFrames?:ReadonlyArray<ReadonlyArray<{source:GovernorFlagRect;destination:GovernorFlagRect}>>};
export type GovernorFlagPainter={paint:(bitmap:BuildingSurface,image:HTMLImageElement,rect:GovernorFlagRect,brightness:number)=>void;direct?:(bitmap:BuildingSurface,layers:ReadonlyArray<DirectSpriteLayer>,brightness:number)=>void;compose?:(bitmap:BuildingSurface,layers:ReadonlyArray<DirectSpriteLayer>,width:number,height:number,destination:GovernorFlagRect,brightness:number)=>void;allocate?:(width:number,height:number)=>BuildingSurface;now?:()=>number};

export function governorFlagFrame(elapsedMs:number,frames:BuildingFlagFrames=GOVERNOR_FLAG_FRAMES):number {
  const n=Math.floor(Math.max(0,elapsedMs)/frames.frameMs);
  return n<frames.startup?n:frames.startup+(n-frames.startup)%frames.loop;
}
export class GovernorFlagAnimation {
  private target?:BuildingSurface;
  private started:number|undefined;
  private lastFrame=-1;
  private highResolution:{original:HTMLImageElement;spec:HighResolutionBuildingFrames;fullFrames?:ReadonlyArray<HTMLImageElement>}|undefined;
  constructor(private sheet:HTMLImageElement,private painter:GovernorFlagPainter,private brightness:number,private frames:BuildingFlagFrames=GOVERNOR_FLAG_FRAMES){}
  attach(bitmap:BuildingSurface):void {if(this.target!==bitmap){this.target=bitmap;this.lastFrame=-1;}}
  useHighResolution(original:HTMLImageElement,spec:HighResolutionBuildingFrames,fullFrames?:ReadonlyArray<HTMLImageElement>):void {
    this.highResolution={original,spec,fullFrames};this.lastFrame=-1;
  }
  // Reuse the exact frame recipe without changing a live player's target,
  // current frame, or starting time. Only the decoded source images are shared.
  detachedSequence(target:BuildingSurface,painter:GovernorFlagPainter){
    const player=new GovernorFlagAnimation(this.sheet,painter,this.brightness,this.frames);
    player.highResolution=this.highResolution;
    player.attach(target);
    return {length:this.frames.startup+this.frames.loop,prepare:(frame:number)=>player.prepare(target,frame)};
  }
  currentFrame():number {const now=(this.painter.now??(()=>performance.now()))();this.started??=now;return governorFlagFrame(now-this.started,this.frames);}
  prepare(bitmap:BuildingSurface,explicitFrame?:number):void {
    if(bitmap!==this.target||!this.target)return;
    const frame=explicitFrame??this.currentFrame();if(frame===this.lastFrame)return;
    if(this.highResolution&&this.painter.direct){
      const {original,spec:s}=this.highResolution,index=s.frameMap[frame],sx=s.sourceWidth/s.nativeWidth,sy=s.sourceHeight/s.nativeHeight;
      const complete=this.highResolution.fullFrames?.[index];
      if(complete){
        // Attack frames already contain the complete RGBA building. A single
        // immutable image replaces lazy patch composition and atlas crops.
        this.painter.direct(bitmap,[{image:complete,source:{x:0,y:0,width:s.sourceWidth,height:s.sourceHeight+s.sourcePadding},destination:{x:0,y:s.paddingTop-s.sourcePadding/sy,width:s.nativeWidth,height:(s.sourceHeight+s.sourcePadding)/sy}}],this.brightness);
      }else if(s.patchFrames||s.patchY!==undefined){
        // Both idle and moving frames start from the same full-size master.
        // Replacement tiles contain transparent pixels, so they must clear
        // the corresponding source area before the final sample.
        const rect={x:0,y:0,width:s.sourceWidth,height:s.sourceHeight};
        const layers:DirectSpriteLayer[]=[{image:original,source:rect,destination:rect}];
        if(s.patchFrames){
          for(const patch of s.patchFrames[frame])layers.push({image:this.sheet,...patch,replace:true});
        }else if(index>=0){
          layers.push({image:this.sheet,replace:true,
            source:{x:index%s.columns*s.frameWidth,y:Math.floor(index/s.columns)*s.frameHeight,width:s.frameWidth,height:s.frameHeight},
            destination:{x:s.cropX,y:s.patchY!,width:s.frameWidth,height:s.frameHeight}});
        }
        const destination={x:0,y:s.paddingTop,width:s.nativeWidth,height:s.nativeHeight};
        if(!this.painter.compose)throw Error('A replacement frame requires a component painter');
        this.painter.compose(bitmap,layers,s.sourceWidth,s.sourceHeight,destination,this.brightness);
      }else{
        // The transparent exhaust is additive. Keep the same underlying image
        // and coordinates even when the sheet has no visible frame.
        const first=s.splitSourceY;
        const layers:DirectSpriteLayer[]=[{image:original,
          source:{x:0,y:first,width:s.sourceWidth,height:s.sourceHeight-first},
          destination:{x:0,y:s.paddingTop+first/sy,width:s.nativeWidth,height:(s.sourceHeight-first)/sy}}];
        if(index>=0)layers.push({image:this.sheet,
          source:{x:index%s.columns*s.frameWidth,y:Math.floor(index/s.columns)*s.frameHeight,width:s.frameWidth,height:s.frameHeight},
          destination:{x:s.cropX/sx,y:s.paddingTop-s.sourcePadding/sy,width:s.frameWidth/sx,height:s.frameHeight/sy}});
        this.painter.direct(bitmap,layers,this.brightness);
      }
      this.lastFrame=frame;return;
    }
    const {width,height,columns}=this.frames;
    this.painter.paint(bitmap,this.sheet,{x:frame%columns*width,y:Math.floor(frame/columns)*height,width,height},this.brightness);
    this.lastFrame=frame;
  }
}
