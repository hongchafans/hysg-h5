import {COMBAT_DIGITS,type CombatType} from './typography';

export type NumberSource={troopId?:string;type?:number;index?:number};
export const COMBAT_NUMBER_FLOAT_SECONDS=2;
export const COMBAT_NUMBER_FLOAT_HEIGHT=50;
export const TROOP_NUMBER_FLOAT_HEIGHT=41;
export const TROOP_NUMBER_FLOAT_SECONDS=1.64;
const building={dx:0,above:22,rise:COMBAT_NUMBER_FLOAT_HEIGHT,seconds:COMBAT_NUMBER_FLOAT_SECONDS};
const defense={...building,rise:41,seconds:1.64};
// A troop label starts on the right of its attacker and rises vertically.
const soldier={dx:16,above:16,rise:TROOP_NUMBER_FLOAT_HEIGHT,seconds:TROOP_NUMBER_FLOAT_SECONDS};
const otherUnit={dx:0,above:18,rise:36,seconds:COMBAT_NUMBER_FLOAT_SECONDS};
export function attackNumberMotion(source:NumberSource):Readonly<typeof soldier> {
  const id=source?.troopId;
  if(id===undefined)return [20,21,23,25].includes(Number(source?.type))?defense:building;
  return /^C(?:[1-9]|1[0-4])$/.test(id)?soldier:otherUnit;
}

/** Grow the SAME font alpha equally in every direction. Small embedded font
 * strikes and strokeText outlines can differ; deriving the rim from the fill
 * prevents that mismatch. Keep partial coverage rather than thresholding it. */
function outlineCombatGlyph(rgba:Uint8ClampedArray,width:number,height:number,radius:number,rim:readonly number[]):Uint8ClampedArray {
  const result=new Uint8ClampedArray(rgba.length),spans:{dy:number;alpha:Uint8ClampedArray}[]=[],rows=new Map<number,Uint8ClampedArray>();
  // The same disk maximum as before, factored into horizontal spans. Reuse
  // each span radius and use a sliding maximum rather than visiting every
  // disk pixel for every output pixel (197 neighbors at the 2px/4x rim).
  for(let dy=-radius;dy<=radius;dy++){
    const reach=Math.floor(Math.sqrt(radius*radius-dy*dy));let alpha=rows.get(reach);
    if(!alpha){
      alpha=new Uint8ClampedArray(width*height);const queue=new Int32Array(width);
      for(let y=0;y<height;y++){
        let head=0,tail=0,next=0;const row=y*width;
        for(let x=0;x<width;x++){
          const end=Math.min(width-1,x+reach);
          for(;next<=end;next++){
            const value=rgba[(row+next)*4+3];
            while(tail>head&&rgba[(row+queue[tail-1])*4+3]<=value)tail--;
            queue[tail++]=next;
          }
          while(head<tail&&queue[head]<x-reach)head++;
          alpha[row+x]=rgba[(row+queue[head])*4+3];
        }
      }
      rows.set(reach,alpha);
    }
    spans.push({dy,alpha});
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const at=(y*width+x)*4,fill=rgba[at+3];let outer=fill;
    for(const {dy,alpha}of spans){const yy=y+dy;if(yy>=0&&yy<height)outer=Math.max(outer,alpha[yy*width+x]);}
    if(!outer)continue;
    result[at]=rim[0];result[at+1]=rim[1];result[at+2]=rim[2];
    result[at+3]=outer;
  }
  return result;
}

/** Render real installed font digits with explicit tracking, before scene transforms.
 * No authored glyph masks/atlas: font shaping, counters and advances all come
 * from the browser font engine. The bitmap only stabilizes the finished text. */
export function paintCombatNumber(text:string,style:CombatType=COMBAT_DIGITS.damage):HTMLCanvasElement {
  const makeCanvas=()=>document.createElement('canvas');
  const canvas=makeCanvas(),glyph=makeCanvas(),measure=glyph.getContext('2d')!;
  // Keep face size and tracking independent; measuring just the complete string's
  // outer box cannot tell whether individual digits are too big or too close.
  const {font,tracking:spacing}=style;
  measure.font=font;
  const digits=Array.from(text);let advance=0,left=Infinity,right=-Infinity,ascent=0,descent=0;
  const layout=digits.map(digit=>{
    const metrics=measure.measureText(digit),x=advance;advance+=metrics.width+spacing;
    left=Math.min(left,x-metrics.actualBoundingBoxLeft);right=Math.max(right,x+metrics.actualBoundingBoxRight);
    ascent=Math.max(ascent,metrics.actualBoundingBoxAscent);descent=Math.max(descent,metrics.actualBoundingBoxDescent);
    return {digit,x};
  });
  if(!layout.length){left=0;right=0;}
  const inkWidth=right-left,inkHeight=ascent+descent;
  const padding=4;
  canvas.width=Math.ceil(inkWidth)+padding*2;canvas.height=Math.ceil(inkHeight)+padding*2;
  glyph.width=canvas.width;glyph.height=canvas.height;
  const context=glyph.getContext('2d')!;context.font=font;context.textBaseline='alphabetic';context.fillStyle='#ffffff';
  for(const {digit,x}of layout){const drawX=padding-left+x;context.fillText(digit,drawX,padding+Math.ceil(ascent));}
  // Only the rim silhouette is enlarged for a fractional-width outline.
  // The native glyph alpha is never resampled or thresholded.
  const outlineSample=4,high=makeCanvas();high.width=canvas.width*outlineSample;high.height=canvas.height*outlineSample;
  const outline=high.getContext('2d')!;outline.imageSmoothingEnabled=false;outline.drawImage(glyph,0,0,high.width,high.height);
  const image=outline.getImageData(0,0,high.width,high.height);
  image.data.set(outlineCombatGlyph(image.data,high.width,high.height,Math.round(style.stroke*outlineSample),style.rim));outline.putImageData(image,0,0);
  const target=canvas.getContext('2d')!;target.imageSmoothingEnabled=true;target.imageSmoothingQuality='high';
  if(style.stroke!==0)target.drawImage(high,0,0,canvas.width,canvas.height);
  context.globalCompositeOperation='source-in';context.fillStyle=style.fill;context.fillRect(0,0,glyph.width,glyph.height);
  target.drawImage(glyph,0,0);
  return canvas;
}
