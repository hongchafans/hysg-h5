import {ROCKET_GROUND_FLAME_ART} from './rocket-flame';
/** Shared live-flow retirement atlas. The approved live fire is a separate asset. */
export const rocketAfterglowArt=()=>ROCKET_GROUND_FLAME_ART.trailArt;
export function prepareRocketAfterglowArt(image:HTMLImageElement,density:number,make:(w:number,h:number)=>HTMLCanvasElement){
 const a=rocketAfterglowArt();if(!a||!image)return [];
 density=Math.min(density,1.5);
 return Array.from({length:a.frames},(_,i)=>{const c=make(Math.ceil(a.cacheWidth*density),Math.ceil(a.cacheHeight*density)),ctx=c.getContext('2d')!;ctx.imageSmoothingQuality='high';ctx.drawImage(image,i%a.columns*a.frameWidth,Math.floor(i/a.columns)*a.frameHeight,a.frameWidth,a.frameHeight,0,0,c.width,c.height);return c;});
}
