export type EffectPoint={x:number;y:number};

/** Visible emergence beyond the upper window. Rear shots clear the taller
 * roof; forward shots need only clear the window ledge. Sizes are sprite pixels. */
export function archerLaunchOrigin(window:EffectPoint,target:EffectPoint,width:number,height:number):EffectPoint {
 const dx=target.x-window.x,dy=target.y-window.y,length=Math.hypot(dx,dy);
 if(!length)return {...window};
 const ux=dx/length,uy=dy/length,rx=width*.28,ry=height*(uy<0?.34:.075);
 const clearance=1/Math.hypot(ux/rx,uy/ry)+2;
 const distance=Math.min(clearance,length*.6);
 return {x:window.x+ux*distance,y:window.y+uy*distance};
}
