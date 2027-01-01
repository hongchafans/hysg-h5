import {images} from '../assets/images';
import {effectUrl} from '../assets/effect-sheet';
import {ARCHER_EFFECT_ARROW as a,ARCHER_EFFECT_IMPACTS,ARCHER_EFFECT_SCALE} from './archer-effect-data';
export type ArcherImpactRound='first'|'second';
export const ARCHER_ART_SCALE=ARCHER_EFFECT_SCALE;
export function archerImpactFrame(age:number,round:ArcherImpactRound):number {
 const spec=ARCHER_EFFECT_IMPACTS[round];if(age<0||age>=spec.duration)return -1;
 let i=0;while(i+1<spec.times.length&&spec.times[i+1]<=age)i++;return i;
}
/** Keep the original timing and anchor coordinates on the smaller impact sheets. */
export class ArcherEffectArt {
 arrow:HTMLImageElement|undefined;
 private impacts:{first:HTMLImageElement|undefined;second:HTMLImageElement|undefined}={first:undefined,second:undefined};
 async preload():Promise<void>{
  [this.arrow,this.impacts.first,this.impacts.second]=await images.group(['arrow','first','second'].map(key=>effectUrl(key)));
 }
 impact(round:ArcherImpactRound,index:number) {
  const image=this.impacts[round],frame=ARCHER_EFFECT_IMPACTS[round].frames[index];
  if(!image||!frame)return;
  const width=image.naturalWidth/9,height=image.naturalHeight/(round==='first'?6:8);
  return {image,frame,source:{x:frame.source.x/360*width,y:frame.source.y/280*height,width,height}};
 }
 drawArrow(c:CanvasRenderingContext2D,x:number,y:number,angle:number,distance=Infinity):void {
  if(!this.arrow)return;const scale=ARCHER_EFFECT_SCALE;c.save();c.translate(x,y);c.rotate(angle);
  if(Number.isFinite(distance)){c.beginPath();c.rect(-Math.max(0,distance),-50*scale,Math.max(0,distance)+100*scale,100*scale);c.clip();}
  const w=a.width*scale/a.density,h=a.height*scale/a.density;
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.drawImage(this.arrow,-w/2,-h/2,w,h);c.restore();
 }
}
