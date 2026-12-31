import {sanguoSavedFootprint,sanguoSnapGroundPlacement,fitsYard,groundRectsOverlap} from './geometry';

type Plot={t:number;X:number;Y:number};
export function plot(type:number,x:number,y:number){
  const size=sanguoSavedFootprint(type);
  if(!size)throw Error('无法放置该建筑');
  return {...sanguoSnapGroundPlacement(x,y),width:size[0],height:size[1]};
}

export function freePlot(sites:Record<string,Plot>,r:ReturnType<typeof plot>,except?:string,bounds={width:1000,height:800}){
  return fitsYard(r,bounds)&&Object.entries(sites).every(([key,b])=>{
    const size=sanguoSavedFootprint(b.t);
    return key===except||!size||!groundRectsOverlap(r,{x:b.X,y:b.Y,width:size[0],height:size[1]});
  });
}
