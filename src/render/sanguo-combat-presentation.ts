import {attackNumberMotion} from './combat-number';
import type {CompactNumberBurst} from './combat-number-avoidance';
import type {BuildingView} from './building-view';
type Actor=BuildingView|{troopId:string;x:number;y:number};
export const ROCKET_DAMAGE_LABEL_LIMIT=8;
// Relative to the raster, including the transparent top margin. The four
// recorded volleys place the cluster about (32,37) video px from the roof.
export const ROCKET_NUMBER_ANCHOR={x:.83,y:.40} as const;

// A snapshot already associates each impact with the actual shooter.
export class SanguoCombatPresentation {
  constructor(private batch:(x:number,y:number,amount:number,source:Actor,burst?:CompactNumberBurst)=>void){}
  damage(value:number,source:Actor,victims=1){
    const amount=Math.round(value);
    if(!Number.isFinite(amount)||amount<=0)return;
    const motion=attackNumberMotion(source);
    const site='layers' in source?source:undefined;
    const anchor='anchor' in source?source.anchor:source;
    let x=anchor.x+motion.dx,y=anchor.y-motion.above;
    const type=site?.type,layer=site?.layers.body;
    if(layer){
      const {offset,surface}=layer;
      const lane=type===23?ROCKET_NUMBER_ANCHOR.x:type===21?.64:type===25?.66:.7;
      x=anchor.x+offset.x+surface.width*lane;
      y=anchor.y+offset.y+surface.height*(type===23?ROCKET_NUMBER_ANCHOR.y:.5);
    }
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    if(type===23){
      const count=Math.min(ROCKET_DAMAGE_LABEL_LIMIT,victims),group={};
      for(let index=0;index<count;index++)this.batch(x,y,amount,source,{group,index,count});
    }else this.batch(x,y,amount,source);
  }
}
