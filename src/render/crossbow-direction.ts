import {sanguoFootprintCenter} from '../core/geometry';

import type {BuildingView} from './building-view';
// The base stays fixed as the upper assembly rotates.
export const CROSSBOW_DIRECTIONS_ENABLED=true;
export const CROSSBOW_STATIONARY_URL='/assets/buildings/crossbow/base.png';
export const CROSSBOW_TOP_PIVOT={x:39,y:22.25};
export const CROSSBOW_DIRECTION_FRAMES=[
 // The support cylinder defines the pivot of each frame.
 {url:'/assets/buildings/crossbow/directions/east.png',width:93,height:47,x:44,y:28,reference:1},
 {url:'/assets/buildings/crossbow/directions/south-east.png',width:73,height:46,x:35.8,y:28.5,reference:4},
 {url:'/assets/buildings/crossbow/directions/south.png',width:75,height:55,x:37,y:29,reference:6},
 // The south-west frame leaves the stone openings on the base.
 {url:'/assets/buildings/crossbow/directions/south-west.png',width:79,height:86,x:39,y:22.25,reference:0},
 {url:'/assets/buildings/crossbow/directions/west.png',width:89,height:49,x:49.5,y:26.5,reference:7},
 {url:'/assets/buildings/crossbow/directions/north-west.png',width:66,height:49,x:36,y:26.5,reference:5},
 {url:'/assets/buildings/crossbow/directions/north.png',width:75,height:55,x:35.5,y:31.5,reference:2},
 {url:'/assets/buildings/crossbow/directions/north-east.png',width:73,height:55,x:36,y:28,reference:3}
] as const;
/** Clockwise projected ground bearings: right, lower right, down, lower left,
 * left, upper left, up, upper right. The isometric ground compresses Y by 2. */
export function crossbowBearing(dx:number,dy:number):number|null {
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.hypot(dx,dy)<1e-6)return null;
 return (Math.round(Math.atan2(dy*2,dx)/(Math.PI/4))+8)%8;
}

/** Keep the firing clock independent of the direction index. */
export class CrossbowDirection {
 private previous=new WeakMap<BuildingView,number>();
 facing(building:BuildingView):number|null {
  if(Number(building.type)!==25)return null;
  if(building.health<=0){this.previous.delete(building);return null;}
  const target=building.aim;
  if(target){
   const rect=building.footprint,center=rect?sanguoFootprintCenter(rect):{x:0,y:35};
   // Use the current target position so the bow and bolt agree.
   const source=building.anchor,point=target;
   const facing=crossbowBearing(Number(point.x)-Number(source.x)-center.x,Number(point.y)-Number(source.y)-center.y);
   if(facing!==null)this.previous.set(building,facing);
  }
  return this.previous.get(building)??null;
 }
}
