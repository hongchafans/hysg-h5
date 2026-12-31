import {CATAPULT_RISE_PX} from './catapult-attack-motion';
/** Base, animated arm and projectile share the same tower origin. */
export const CATAPULT_ASSEMBLY={
  base:'/assets/buildings/catapult/base.png',
  ball:'/assets/buildings/catapult/projectile.png',
  sourceWidth:1111,sourceHeight:1415,nativeWidth:78,nativeHeight:99,
  ballCenter:{x:568,y:382},ballSourceHeight:216,rise:CATAPULT_RISE_PX,
  mouth:{cx:563,cy:409,rx:116,ry:56}
} as const;
export const CATAPULT_IMPACT_ART={url:'/assets/buildings/catapult/impact.png?v=e15ed68a',frameWidth:224,frameHeight:256,columns:8,frames:52,frameMs:25,width:56,anchorX:.5,anchorY:58/64} as const;
export const CATAPULT_CONTACT_MS=25;
export const CATAPULT_IMPACT_MS=CATAPULT_IMPACT_ART.frames*CATAPULT_IMPACT_ART.frameMs;
export const CATAPULT_STONE_HEIGHT=CATAPULT_ASSEMBLY.ballSourceHeight/CATAPULT_ASSEMBLY.sourceHeight*CATAPULT_ASSEMBLY.nativeHeight;
export function catapultImpactFrame(age:number):number{return age<0||age>=CATAPULT_IMPACT_MS?-1:Math.floor(age/CATAPULT_IMPACT_ART.frameMs);}
/** Prepare fixed display pixels before the client enters a yard. */
export function prepareCatapultEffectArt(ball:HTMLImageElement,impact:HTMLImageElement,scale:number,make:(w:number,h:number)=>HTMLCanvasElement,stoneBrightness=.92){
  const stoneWidth=CATAPULT_STONE_HEIGHT*(ball.naturalWidth||ball.width)/(ball.naturalHeight||ball.height),a=CATAPULT_IMPACT_ART,impactHeight=a.width*a.frameHeight/a.frameWidth;
  const stone=make(Math.ceil(stoneWidth*scale),Math.ceil(CATAPULT_STONE_HEIGHT*scale)),c=stone.getContext('2d')!;c.imageSmoothingQuality='high';c.filter=`brightness(${stoneBrightness})`;c.drawImage(ball,0,0,stone.width,stone.height);
  const frames=Array.from({length:a.frames},(_,i)=>{const frame=make(Math.ceil(a.width*scale),Math.ceil(impactHeight*scale)),f=frame.getContext('2d')!;f.imageSmoothingQuality='high';f.drawImage(impact,i%a.columns*a.frameWidth,Math.floor(i/a.columns)*a.frameHeight,a.frameWidth,a.frameHeight,0,0,frame.width,frame.height);return frame;});
  return{stone,frames,stoneWidth,stoneHeight:CATAPULT_STONE_HEIGHT,impactWidth:a.width,impactHeight,scale};
}
