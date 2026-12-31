import {images} from '../assets/images';
import {ARCHER_IMAGES} from '../assets/effects';
import {ARCHER_EFFECT_ARROW as a,ARCHER_EFFECT_IMPACTS,ARCHER_EFFECT_SCALE} from './archer-effect-data';
export type ArcherImpactRound='first'|'second';
type Frame={source:{x:number;y:number;width:number;height:number};dx:number;dy:number}|null;
export const ARCHER_ART_SCALE=ARCHER_EFFECT_SCALE;
export function archerImpactFrame(age:number,round:ArcherImpactRound):number {
 const spec=ARCHER_EFFECT_IMPACTS[round];if(age<0||age>=spec.duration)return -1;
 let i=0;while(i+1<spec.times.length&&spec.times[i+1]<=age)i++;return i;
}
/** Exported 4x contour caches. Shared immutable pixels; fixed scene anchor. */
export class ArcherEffectArt {
 arrow:HTMLImageElement|undefined;
 private impacts:{first:HTMLImageElement|undefined;second:HTMLImageElement|undefined}={first:undefined,second:undefined};
 async preload():Promise<void>{
  [this.arrow,this.impacts.first,this.impacts.second]=await images.group(ARCHER_IMAGES);
 }
 impact(round:ArcherImpactRound,index:number):{image:HTMLImageElement;frame:NonNullable<Frame>}|undefined {
  const image=this.impacts[round],frame=ARCHER_EFFECT_IMPACTS[round].frames[index];return image&&frame?{image,frame}:undefined;
 }
 drawArrow(c:CanvasRenderingContext2D,x:number,y:number,angle:number,distance=Infinity):void {
  if(!this.arrow)return;const scale=ARCHER_EFFECT_SCALE;c.save();c.translate(x,y);c.rotate(angle);
  if(Number.isFinite(distance)){c.beginPath();c.rect(-Math.max(0,distance),-50*scale,Math.max(0,distance)+100*scale,100*scale);c.clip();}
  const w=a.width*scale/a.density,h=a.height*scale/a.density;
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.drawImage(this.arrow,-w/2,-h/2,w,h);c.restore();
 }
}
