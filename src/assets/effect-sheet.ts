import {images} from './images';
import type {Rect} from '../core/geometry';

export const effectDensity=()=>Math.max(1,Math.min(2,Math.ceil((globalThis.devicePixelRatio||1)*4)/4));
export const effectUrl=(key:string,density=effectDensity())=>'/assets/effects/density-'+density*100+'/'+key+'.png';

export type Tile={image:HTMLImageElement;source:Rect};
export async function effectTiles(key:string,count:number,columns:number,density=effectDensity()):Promise<Tile[]>{
  const image=await images.load(effectUrl(key,density));
  const width=image.naturalWidth/columns,height=image.naturalHeight/Math.ceil(count/columns);
  if(!Number.isInteger(width)||!Number.isInteger(height))throw Error('特效图集尺寸错误 '+key);
  return Array.from({length:count},(_,i)=>({image,source:{x:i%columns*width,y:Math.floor(i/columns)*height,width,height}}));
}
export function paintTile(c:CanvasRenderingContext2D,{image,source:s}:Tile,x:number,y:number,w:number,h:number){
  c.drawImage(image,s.x,s.y,s.width,s.height,x,y,w,h);
}
