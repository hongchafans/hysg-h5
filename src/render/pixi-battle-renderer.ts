import {WebGLRenderer,Container,Sprite,Texture,CanvasSource,ImageSource,Rectangle,Matrix} from 'pixi.js';
import 'pixi.js/unsafe-eval';
import {isSoftwareWebGL} from './renderer-capability';
import {WORLD_LAYERS,type SpriteImage as Source,type WorldLayer,type WorldRenderer,type Placement} from './world-renderer';
import type {SpriteDrawCache,DirectSpriteSource} from './sprite-draw-cache';
import type {Rect} from '../core/geometry';

type Entry={
  source:CanvasSource|ImageSource;
  bytes:number;
  last:number;
  views:Map<string,{texture:Texture;last:number}>;
};
const dimensions=(image:Source)=>'naturalWidth' in image
  ?{width:image.naturalWidth,height:image.naturalHeight}
  :{width:image.width,height:image.height};
const imageKey=(base:string,rect:Rect,smooth:boolean)=>
  [base,rect.x,rect.y,rect.width,rect.height,smooth?'linear':'nearest'].join(':');

// Keep stable containers and reuse sprites in depth order. The camera is on
// the parent, so moving it does not create new texture frames at screen edges.
class SpriteLayer extends Container {
  private pool:Sprite[]=[];
  used=0;
  constructor(name:WorldLayer){
    super({label:name,eventMode:'none',interactiveChildren:false});
  }
  take(texture:Texture){
    const slot=this.used++;
    let item=this.pool[slot];
    if(!item){
      item=new Sprite(texture);
      item.eventMode='none';
      this.pool.push(item);
      this.addChild(item);
    }else if(item.texture!==texture)item.texture=texture;
    item.visible=true;
    return item;
  }
  finish(){
    for(let i=this.used;i<this.pool.length;i++){
      const sprite=this.pool[i];
      if(!sprite.visible)break;
      sprite.visible=false;
      sprite.texture=Texture.EMPTY;
    }
  }
}

export class PixiBattleRenderer implements WorldRenderer {
  readonly canvas:HTMLCanvasElement;
  active=true;
  onFallback?:(reason:string)=>void;
  readonly stats={adapter:'',frames:0,sprites:0,uploads:0,textureHits:0,textureBytes:0,textures:0,fallbackReason:''};
  private stage=new Container({eventMode:'none',interactiveChildren:false});
  private layers=new Map<WorldLayer,SpriteLayer>();
  private current:SpriteLayer;
  private cache=new Map<string,Entry>();
  private ids=new WeakMap<Source,number>();
  private nextId=0;
  private frame=0;
  private matrix=new Matrix();
  private budget=96*1024*1024;
  private zoom=1;
  private originX=0;
  private originY=0;

  constructor(private renderer:WebGLRenderer<HTMLCanvasElement>){
    this.canvas=renderer.canvas;
    this.canvas.dataset.battleRenderer='pixi-webgl';
    const gl=renderer.gl,debug=gl.getExtension('WEBGL_debug_renderer_info');
    this.stats.adapter=debug?String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)):'not exposed';
    for(const name of WORLD_LAYERS){
      const layer=new SpriteLayer(name);
      this.layers.set(name,layer);
      this.stage.addChild(layer);
    }
    this.current=this.layers.get('ground')!;
    this.canvas.addEventListener('webglcontextlost',this.contextLost);
  }
  private contextLost=(event:Event)=>{
    event.preventDefault();
    this.disable('webgl-context-lost');
  };
  // Only the WebGL driver boundary owns fallback. Content, animation and
  // simulation errors must remain visible to their callers.
  resize(width:number,height:number){
    if(!this.active)return;
    try{this.renderer.resize(width,height,1);}
    catch(error){this.disable(String(error));}
  }
  begin(zoom:number,x:number,y:number){
    this.frame++;
    this.zoom=zoom;this.originX=x;this.originY=y;
    this.stage.scale.set(zoom);
    this.stage.position.set(x,y);
    for(const layer of this.layers.values())layer.used=0;
    this.layer('ground');
  }
  layer(name:WorldLayer,opacity=1){
    this.current=this.layers.get(name)!;
    this.current.alpha=opacity;
  }
  end(){
    if(!this.active)return;
    let count=0;
    for(const layer of this.layers.values()){
      layer.finish();
      count+=layer.used;
    }
    try{this.renderer.render({container:this.stage,clear:true});}
    catch(error){this.disable(String(error));return;}
    this.stats.frames++;
    this.stats.sprites=count;
    this.trim();
  }
  disable(reason:string){
    if(!this.active)return;
    this.stats.fallbackReason=reason;
    const fallback=this.onFallback;
    try{this.dispose();}finally{fallback?.(reason);}
  }
  dispose(){
    if(!this.active)return;
    this.active=false;
    this.onFallback=undefined;
    this.canvas.removeEventListener('webglcontextlost',this.contextLost);
    this.stage.destroy({children:true});
    for(const entry of this.cache.values())this.release(entry);
    this.cache.clear();
    this.stats.textures=0;
    this.renderer.destroy(false);
  }
  private identity(image:Source){
    let id=this.ids.get(image);
    if(id===undefined){id=++this.nextId;this.ids.set(image,id);}
    return id;
  }
  building(cache:SpriteDrawCache,source:DirectSpriteSource,x:number,y:number){
    const sample=cache.sample(source,this.zoom,this.zoom);
    if(!sample)throw new Error('Building exceeds the sprite cache bounds');
    const {pixels,left,top}=sample,z=this.zoom;
    // Snap the final raster to device pixels, independently of the camera.
    const px=Math.round(this.originX+x*z+left),py=Math.round(this.originY+y*z+top);
    this.place(pixels,{x:(px-this.originX)/z,y:(py-this.originY)/z,
      width:pixels.width/z,height:pixels.height/z},undefined,1,undefined,false);
  }
  sprite(image:Source,rect:Rect,source?:Rect,opacity=1,rotation?:Placement){
    this.place(image,rect,source,opacity,rotation,true);
  }
  private place(image:Source,d:Rect,frame:Rect|undefined,opacity:number,rotation:Placement|undefined,smooth:boolean){
    if(!opacity||d.width<=0||d.height<=0)return;
    const {width,height}=dimensions(image);
    const s=frame??{x:0,y:0,width,height};
    if(s.width<=0||s.height<=0)return;
    const scaleX=d.width/s.width,scaleY=d.height/s.height;
    const z=this.zoom;
    const large=width>2048||height>2048;
    const tile=large?512:Math.max(width,height);
    const dx=d.x-s.x*scaleX,dy=d.y-s.y*scaleY;
    const sourceX=(x:number)=>((x-this.originX)/z-dx)/scaleX;
    const sourceY=(y:number)=>((y-this.originY)/z-dy)/scaleY;
    const left=Math.max(0,s.x,rotation?0:sourceX(0));
    const top=Math.max(0,s.y,rotation?0:sourceY(0));
    const right=Math.min(width,s.x+s.width,rotation?width:sourceX(this.canvas.width));
    const bottom=Math.min(height,s.y+s.height,rotation?height:sourceY(this.canvas.height));
    if(right<=left||bottom<=top)return;
    const base='image:'+this.identity(image);
    for(let y=Math.floor(top/tile)*tile;y<bottom;y+=tile){
      for(let x=Math.floor(left/tile)*tile;x<right;x+=tile){
        const core={x,y,width:Math.min(tile,width-x),height:Math.min(tile,height-y)};
        // The one-pixel gutter samples adjacent texels at tile boundaries.
        const l=Math.max(0,x-1),t=Math.max(0,y-1);
        const entry=this.getEntry(imageKey(base,core,smooth),()=>{
          if(!large)return image;
          const copy=document.createElement('canvas');
          copy.width=Math.min(width,x+tile+1)-l;
          copy.height=Math.min(height,y+tile+1)-t;
          copy.getContext('2d')!.drawImage(image,l,t,copy.width,copy.height,0,0,copy.width,copy.height);
          return copy;
        },smooth);
        const u=Math.max(x,s.x),v=Math.max(y,s.y);
        const w=Math.min(x+core.width,s.x+s.width)-u,h=Math.min(y+core.height,s.y+s.height)-v;
        const texture=this.frameTexture(entry,u-l,v-t,w,h);
        const sprite=this.current.take(texture);
        sprite.alpha=opacity;
        const px=dx+u*scaleX,py=dy+v*scaleY;
        if(rotation){
          const {cos,sin,x:ox,y:oy}=rotation;
          this.matrix.set(cos*scaleX,sin*scaleX,-sin*scaleY,cos*scaleY,
            ox+cos*px-sin*py,oy+sin*px+cos*py);
          sprite.setFromMatrix(this.matrix);
        }else{
          sprite.rotation=0;
          sprite.skew.set(0,0);
          sprite.scale.set(scaleX,scaleY);
          sprite.position.set(px,py);
        }
      }
    }
  }
  private frameTexture(entry:Entry,x:number,y:number,w:number,h:number){
    const key=[x,y,w,h].join(':');
    let view=entry.views.get(key);
    if(!view){
      const texture=new Texture({source:entry.source,frame:new Rectangle(x,y,w,h)});
      entry.views.set(key,view={texture,last:this.frame});
    }
    view.last=this.frame;
    return view.texture;
  }
  // Initializing the source here moves first-use uploads out of visible frames.
  prepareSprite(image:HTMLCanvasElement){
    const {width,height}=image;
    if(!this.active||width>2048||height>2048||this.stats.textureBytes+width*height*4>this.budget)return;
    const key=imageKey('image:'+this.identity(image),{x:0,y:0,width,height},false);
    const entry=this.getEntry(key,()=>image,false);
    try{this.renderer.texture.initSource(entry.source);}
    catch(error){this.disable(String(error));}
  }
  private getEntry(key:string,make:()=>Source,smooth:boolean):Entry{
    let e=this.cache.get(key);if(e){e.last=this.frame;this.stats.textureHits++;return e;}
    const image=make(),size=dimensions(image),opts={resource:image,scaleMode:(smooth?'linear':'nearest') as 'linear'|'nearest',autoGenerateMipmaps:false,alphaMode:'premultiply-alpha-on-upload' as const};
    const source='getContext'in image?new CanvasSource({...opts,resource:image as HTMLCanvasElement}):new ImageSource({...opts,resource:image as HTMLImageElement});
    e={source,bytes:size.width*size.height*4,last:this.frame,views:new Map()};this.cache.set(key,e);this.stats.uploads++;this.stats.textureBytes+=e.bytes;this.stats.textures=this.cache.size;return e;
  }
  private release(e:Entry):void{for(const v of e.views.values())v.texture.destroy(false);e.source.destroy();this.stats.textureBytes-=e.bytes;}
  private trim():void{
    for(const [key,e]of this.cache){for(const [frame,v]of e.views)if(e.views.size>256&&v.last<this.frame-1){v.texture.destroy(false);e.views.delete(frame);}
      if(e.last<this.frame-1&&this.stats.textureBytes>this.budget){this.release(e);this.cache.delete(key);}}
    this.stats.textures=this.cache.size;
  }
}

export async function createPixiBattleRenderer():Promise<PixiBattleRenderer|undefined>{
  const renderer=new WebGLRenderer<HTMLCanvasElement>();
  try{await renderer.init({width:1,height:1,resolution:1,antialias:false,backgroundAlpha:0,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});}
  catch{
    try{renderer.destroy(false);}catch{/* Initialization can fail before systems exist. */}
    return;
  }
  const painter=new PixiBattleRenderer(renderer);
  if(isSoftwareWebGL(painter.stats.adapter)){
    painter.dispose();
    return;
  }
  return painter;
}
