import {BitmapFilterCache} from './bitmap-filter-cache';
import type {DirectSpriteLayer} from './governor-flag-animation';

export type DirectSpriteSource={layers:ReadonlyArray<DirectSpriteLayer>;brightness:number;contentKey?:string;prepare?:()=>void;
  display?:readonly [Sample,Sample]};
export class SpriteContentKeys {
  private ids=new WeakMap<object,number>();private next=0;
  key(layers:ReadonlyArray<DirectSpriteLayer>,brightness:number):string|undefined {
    if(layers.some(l=>'getContext' in l.image&&!l.immutable))return undefined;
    return JSON.stringify([brightness,...layers.map(l=>{
      let id=this.ids.get(l.image);if(id===undefined){id=++this.next;this.ids.set(l.image,id);}
      return[id,l.source.x,l.source.y,l.source.width,l.source.height,l.destination.x,l.destination.y,l.destination.width,l.destination.height,Boolean(l.replace)];
    })]);
  }
}
export type Sample={pixels:HTMLCanvasElement;left:number;top:number};
/** Cache display pixels independent of placement. Moving/fading a
 * sprite only copies these pixels; it never changes its resolution or recipe. */
export class SpriteDrawCache {
  private images=new BitmapFilterCache<Sample>(256*1024*1024,4096);
  private scratch?:HTMLCanvasElement;
  private identities=new WeakMap<DirectSpriteSource,number>();private nextId=0;
  readonly stats={hits:0,samples:0,bypasses:0,sampledPixels:0,prewarmed:0};
  constructor(private makeCanvas:()=>HTMLCanvasElement=()=>document.createElement('canvas')){}
  get retainedBytes():number{return this.images.retainedBytes;}
  get size():number{return this.images.size;}
  prewarm(source:DirectSpriteSource,scale:number){
    const sample=this.sample(source,scale,scale);
    if(sample)this.stats.prewarmed++;
    return sample?.pixels;
  }
  draw(context:CanvasRenderingContext2D,source:DirectSpriteSource):void {
    const m=context.getTransform();
    if(m.b!==0||m.c!==0||!(m.a>0&&m.d>0)||
      (source.layers.length!==1&&context.globalCompositeOperation!=='source-over')||
      context.filter&&context.filter!=='none'||context.shadowBlur||context.shadowOffsetX||context.shadowOffsetY){
      this.stats.bypasses++;this.paint(context,source);return;
    }
    const sample=this.sample(source,m.a,m.d);
    if(!sample){this.stats.bypasses++;this.paint(context,source);return;}
    // The cache already has its final display pixels. Fractional drawImage
    // destinations still interpolate these pixels, even with a 1:1 size.
    // Snap only the raster copy; native world/click coordinates stay intact.
    context.save();context.setTransform(1,0,0,1,0,0);
    context.imageSmoothingEnabled=false;
    context.drawImage(sample.pixels,Math.round(m.e+sample.left),Math.round(m.f+sample.top));
    context.restore();
  }
  sample(source:DirectSpriteSource,a:number,d:number):Sample|undefined {
    if(source.display&&a===d&&(a===1||a===.5))return source.display[a===1?0:1];
    a=Math.round(a*1e5)/1e5;d=Math.round(d*1e5)/1e5;
    if(!(a>0&&d>0))return;
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const {destination:r}of source.layers){left=Math.min(left,r.x);top=Math.min(top,r.y);right=Math.max(right,r.x+r.width);bottom=Math.max(bottom,r.y+r.height);}
    const x=Math.floor(left*a),y=Math.floor(top*d),width=Math.ceil(right*a)-x,height=Math.ceil(bottom*d)-y;
    if(!(width>0&&height>0)||width*height>4*1024*1024)return;
    // A static, already filtered canvas at display size is itself the texture.
    // Mutable composites and cropped or rescaled layers still need a snapshot.
    const base=source.layers[0];
    if(source.layers.length===1&&base.immutable&&!source.prepare&&source.brightness===1&&
        'getContext' in base.image&&base.source.x===0&&base.source.y===0&&
        base.source.width===base.image.width&&base.source.height===base.image.height&&
        x===left*a&&y===top*d&&base.destination.width*a===base.image.width&&base.destination.height*d===base.image.height){
      return {pixels:base.image,left:x,top:y};
    }
    let id=this.identities.get(source);if(id===undefined){id=++this.nextId;this.identities.set(source,id);}
    const key=[source.contentKey??id,a,d,x,y,width,height].join(':');let sample=this.images.get(key);
    if(sample){this.stats.hits++;return sample;}
    const pixels=this.makeCanvas();pixels.width=width;pixels.height=height;
    const c=pixels.getContext('2d')!;
    // Use the base layer for both idle and animated frames. At large reductions
    // a single bilinear sample misses most roof tiles and other fine features.
    if(width<=1024&&height<=1024&&base.source.width>=2*a*base.destination.width&&base.source.height>=2*d*base.destination.height){
      const scratch=this.scratch??=this.makeCanvas();
      const w=width*2,h=height*2;
      if(scratch.width<w)scratch.width=w;
      if(scratch.height<h)scratch.height=h;
      const intermediate=scratch.getContext('2d')!;
      intermediate.resetTransform();
      intermediate.clearRect(0,0,w,h);
      intermediate.setTransform(2*a,0,0,2*d,-2*x,-2*y);
      this.paint(intermediate,source,1);
      c.imageSmoothingEnabled=true;c.imageSmoothingQuality='low';
      if(source.brightness!==1)c.filter=`brightness(${source.brightness})`;
      c.drawImage(scratch,0,0,w,h,0,0,width,height);
    }else{
      c.setTransform(a,0,0,d,-x,-y);
      this.paint(c,source);
    }
    sample={pixels,left:x,top:y};this.images.set(key,sample,width*height*4);
    this.stats.samples++;this.stats.sampledPixels+=width*height;return sample;
  }
  private paint(context:CanvasRenderingContext2D,source:DirectSpriteSource,brightness=source.brightness):void {
    source.prepare?.();context.save();
    context.imageSmoothingEnabled=true;context.imageSmoothingQuality='low';
    if(brightness!==1)context.filter=(context.filter&&context.filter!=='none'?context.filter+' ':'')+`brightness(${brightness})`;
    for(const {image,source:s,destination:d}of source.layers)context.drawImage(image,s.x,s.y,s.width,s.height,d.x,d.y,d.width,d.height);
    context.restore();
  }
}
