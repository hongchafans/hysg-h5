import type {DirectSpriteSource,SpriteDrawCache} from './sprite-draw-cache';
import type {Rect} from '../core/geometry';

export const WORLD_LAYERS=['ground','shadows','actors','foreground'] as const;
export type WorldLayer=typeof WORLD_LAYERS[number];
export type SpriteImage=HTMLImageElement|HTMLCanvasElement;
export type Placement={x:number;y:number;cos:number;sin:number};

// A frame contains immutable images. Buildings and units share one sorted
// layer so their relative order never depends on the rendering backend.
export interface WorldRenderer {
  layer(name:WorldLayer,opacity?:number):void;
  sprite(image:SpriteImage,rect:Rect,source?:Rect,opacity?:number,rotation?:Placement):void;
  building(cache:SpriteDrawCache,source:DirectSpriteSource,x:number,y:number):void;
}

export class CanvasWorld implements WorldRenderer {
  constructor(private ctx:CanvasRenderingContext2D){}
  private opacity=1;
  layer(_name:WorldLayer,opacity=1){this.opacity=opacity;}
  sprite(image:SpriteImage,d:Rect,s?:Rect,opacity=1,rotation?:Placement){
    const c=this.ctx;
    opacity*=this.opacity;
    if(rotation||opacity!==1){
      c.save();
      c.globalAlpha*=opacity;
      if(rotation){
        const {cos,sin,x,y}=rotation;
        c.imageSmoothingEnabled=true;
        c.transform(cos,sin,-sin,cos,x,y);
      }
    }
    if(s)c.drawImage(image,s.x,s.y,s.width,s.height,d.x,d.y,d.width,d.height);
    else c.drawImage(image,d.x,d.y,d.width,d.height);
    if(rotation||opacity!==1)c.restore();
  }
  building(cache:SpriteDrawCache,source:DirectSpriteSource,x:number,y:number){
    this.ctx.save();
    this.ctx.globalAlpha*=this.opacity;
    this.ctx.translate(x,y);
    cache.draw(this.ctx,source);
    this.ctx.restore();
  }
}
