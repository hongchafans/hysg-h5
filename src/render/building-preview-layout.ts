import type {DirectSpriteLayer} from './governor-flag-animation';
type Rect={x:number;y:number;width:number;height:number};
// Title y4..34; count y143..159. Reserve the space between them for the model.
export const BUILD_PREVIEW_CARD={width:120,height:104,y:36} as const;
const boundsCache=new WeakMap<object,Map<string,Rect>>();
export function visiblePreviewBounds(layers:ReadonlyArray<DirectSpriteLayer>,make:(w:number,h:number)=>HTMLCanvasElement):Rect {
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const {image,source:s,destination:d} of layers){
    const key=[s.x,s.y,s.width,s.height].join(':');let entries=boundsCache.get(image);
    if(!entries){entries=new Map();boundsCache.set(image,entries);}let bounds=entries.get(key);
    if(!bounds){
      const canvas=make(Math.ceil(s.width),Math.ceil(s.height)),c=canvas.getContext('2d')!;
      // Alpha measurement copies HD pixels at 1:1. The display cache is still
      // sampled directly from HD, without a reduced intermediate image.
      c.drawImage(image,s.x,s.y,s.width,s.height,0,0,s.width,s.height);
      const pixels=c.getImageData(0,0,canvas.width,canvas.height).data;
      let x0=canvas.width,y0=canvas.height,x1=-1,y1=-1;
      for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)if(pixels[(y*canvas.width+x)*4+3]>8){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
      bounds=x1<0?{x:0,y:0,width:0,height:0}:{x:x0,y:y0,width:x1-x0+1,height:y1-y0+1};entries.set(key,bounds);
    }
    if(!bounds.width)continue;
    const x=d.x+bounds.x/s.width*d.width,y=d.y+bounds.y/s.height*d.height;
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+bounds.width/s.width*d.width);bottom=Math.max(bottom,y+bounds.height/s.height*d.height);
  }
  return Number.isFinite(left)?{x:left,y:top,width:right-left,height:bottom-top}:{x:0,y:0,width:1,height:1};
}
