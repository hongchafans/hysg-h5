import {gunzipSync} from 'fflate';
import type {Rect} from '../core/geometry';
import type {DirectSpriteSource,Sample} from '../render/sprite-draw-cache';
import type {BuildingFlagFrames} from '../render/governor-flag-animation';
import {displayCanvas} from './images';

export type CityLayer={offset:Rect;width:number;height:number;frames:[number,number][]};
export type CityVariant={
  width:number;height:number;hit:Rect;mask:number;bar:{x:number;y:number};
  body:CityLayer;shadow?:CityLayer;weapon?:CityLayer;clock?:BuildingFlagFrames;
};
type Index={
  version:number;
  records:[width:number,height:number,left:number,top:number,base:number,length:number][];
  variants:Record<string,CityVariant>;
  icons:Record<string,[number,number]>;
};

export class CitySprites {
  private readonly samples=new Map<number,Sample>();
  private readonly masks=new Map<number,Uint8Array>();
  private readonly sources=new Map<number,DirectSpriteSource>();
  constructor(readonly index:Index){}
  sample(id:number){
    const sample=this.samples.get(id);
    if(!sample)throw Error('缺少建筑图像 '+id);
    return sample;
  }
  mask(id:number){return this.masks.get(id)!;}
  frame([normal,overview]:[number,number]){
    let result=this.sources.get(normal);
    const full=this.sample(normal),small=this.sample(overview);
    if(result?.display?.[1]===small)return result;
    const {pixels,left,top}=full,{width,height}=pixels;
    result={layers:[{image:pixels,source:{x:0,y:0,width,height},destination:{x:left,y:top,width,height},immutable:true}],
      brightness:1,display:[full,small]};
    this.sources.set(normal,result);
    return result;
  }

  static async load(progress?:(fraction:number)=>void){
    const response=await fetch('/assets/city.bin');
    if(!response.ok)throw Error('城池图像加载失败');
    const packed=new Uint8Array(await response.arrayBuffer());
    progress?.(.4);
    const bytes=gunzipSync(packed);
    const length=new DataView(bytes.buffer,bytes.byteOffset).getUint32(0,true);
    let offset=4+length;
    const index:Index=JSON.parse(new TextDecoder().decode(bytes.subarray(4,offset)));
    if(index.version!==1)throw Error('城池图像版本不匹配');
    const art=new CitySprites(index),raw:Uint8Array[]=[];
    let end=performance.now()+12;
    for(const [id,[w,h,left,top,base,n]] of index.records.entries()){
      if(!(w>0&&h>0&&w<=1024&&h<=1024&&(n===w*h||n===w*h*4))||offset+n>bytes.length)
        throw Error('城池图像数据异常');
      const data=bytes.subarray(offset,offset+n);
      offset+=n;
      if(base!==-1){
        const prev=raw[base];
        if(prev?.length!==n)throw Error('城池动画数据异常');
        for(let j=0;j<n;j++)data[j]+=prev[j];
      }
      raw.push(data);
      if(n===w*h)art.masks.set(id,data.slice());
      else art.samples.set(id,{pixels:displayCanvas(w,h,data),left,top});
      if(performance.now()>end){
        progress?.(.4+.6*offset/bytes.length);
        await new Promise(resolve=>setTimeout(resolve,0));
        end=performance.now()+12;
      }
    }
    if(offset!==bytes.length)throw Error('城池图像长度异常');
    progress?.(1);
    return art;
  }
}
