import {BUILDING} from './ids';
import {refreshPlacementKey, assertPlacementVersion, SANGUO_SAVED_PLACEMENT_VERSION} from './save';
import {SANGUO_ALIGNMENT_V1_FOOTPRINTS} from './alignment-v1';
import {yardExpansionCount} from './city-rules';
import {groundRectsOverlap, fitsYard, sanguoSavedFootprint, PLACEMENT_EPSILON, SANGUO_FOOTPRINT_STEP, type Rect} from './geometry';

type Json=Record<string,any>;
type Entry=Rect&{key:string;type:number;kind:'building'|'chest';source:any;priority:number};
export {SANGUO_SAVED_PLACEMENT_VERSION} from './save';
export type PlacementChange={kind:'building'|'chest';key:string;type:number;from:[number,number];to:[number,number]};
const epsilon=PLACEMENT_EPSILON,step=SANGUO_FOOTPRINT_STEP;
export const isQuarterCellCoordinate=(value:number):boolean=>Number.isFinite(value)&&Math.abs(value/step-Math.round(value/step))<epsilon;

function inside(rect:Rect,bounds:{width:number;height:number}):boolean{
  return fitsYard(rect,bounds,epsilon);
}
function free(rect:Rect,occupied:Rect[],bounds:{width:number;height:number}):boolean{
  return inside(rect,bounds)&&!occupied.some(other=>groundRectsOverlap(rect,other));
}
/** Search rings on the shared quarter-cell lattice. Stop only when any
 * unvisited point must be farther away than the best valid candidate. */
function nearest(entry:Entry,occupied:Rect[],bounds:{width:number;height:number}):Rect{
  if(!Number.isFinite(entry.x)||!Number.isFinite(entry.y))throw new Error('Invalid saved placement: '+entry.key);
  const minX=Math.ceil((-bounds.width/2-epsilon)/step),maxX=Math.floor((bounds.width/2-entry.width+epsilon)/step);
  const minY=Math.ceil((-bounds.height/2-epsilon)/step),maxY=Math.floor((bounds.height/2-entry.height+epsilon)/step);
  if(maxX<minX||maxY<minY)throw new Error('Building does not fit in its yard: '+entry.key);
  const cx=Math.max(minX,Math.min(maxX,Math.round(entry.x/step))),cy=Math.max(minY,Math.min(maxY,Math.round(entry.y/step)));
  const maxRadius=Math.max(cx-minX,maxX-cx,cy-minY,maxY-cy);
  let best:Rect|undefined,bestDistance=Infinity;
  for(let r=0;r<=maxRadius;r++){
    const candidates:{rect:Rect;distance:number}[]=[];
    for(let ix=Math.max(minX,cx-r);ix<=Math.min(maxX,cx+r);ix++)for(let iy=Math.max(minY,cy-r);iy<=Math.min(maxY,cy+r);iy++){
      if(Math.max(Math.abs(ix-cx),Math.abs(iy-cy))!==r)continue;
      const rect={x:ix*step,y:iy*step,width:entry.width,height:entry.height},distance=(rect.x-entry.x)**2+(rect.y-entry.y)**2;
      if(distance<=bestDistance+epsilon)candidates.push({rect,distance});
    }
    candidates.sort((a,b)=>a.distance-b.distance||a.rect.x-b.rect.x||a.rect.y-b.rect.y);
    for(const candidate of candidates)if(candidate.distance<bestDistance-epsilon&&free(candidate.rect,occupied,bounds)){
      best=candidate.rect;bestDistance=candidate.distance;break;
    }
    const outside=[];
    if(cx-r>minX)outside.push(Math.abs((cx-r-1)*step-entry.x));
    if(cx+r<maxX)outside.push(Math.abs((cx+r+1)*step-entry.x));
    if(cy-r>minY)outside.push(Math.abs((cy-r-1)*step-entry.y));
    if(cy+r<maxY)outside.push(Math.abs((cy+r+1)*step-entry.y));
    if(best&&(!outside.length||bestDistance<=Math.min(...outside)**2+epsilon))return best;
  }
  if(best)return best;
  throw new Error('No legal quarter-cell position for '+entry.key);
}

/** One atomic, idempotent migration of a player's ordinary main-yard layout.
 * Already valid positions stay fixed. Buildings take precedence over random
 * treasure obstacles; larger buildings then stable IDs settle collisions.
 * Only positions and their derived keys change. Timers and contents stay intact. */
export function migrateSanguoSavedPlacement(home:Json,bounds:{width:number;height:number}):{changed:boolean;changes:PlacementChange[]}{
  assertPlacementVersion(home);
  // Only the second and later expansions got smaller. New builds reserve a
  // site before they have a building record. Upgrades share their existing site.
  const narrowed=yardExpansionCount(home.storedata)>=2;
  const jobs=new Map<string,Json>();
  if(narrowed)for(const job of home.construction??[])jobs.set(String(job.site),job);
  const entries:Entry[]=[];
  for(const [key,value]of Object.entries(home.buildingdata??{})){
    const source=value as Json,size=SANGUO_ALIGNMENT_V1_FOOTPRINTS[Number(source.t)];
    if(!size)throw new Error('Unknown saved building footprint: '+source.t);
    entries.push({key,type:Number(source.t),kind:'building',source,x:Number(source.X),y:Number(source.Y),width:size[0],height:size[1],priority:Number(source.t)===BUILDING.headquarters?-1:0});
  }
  for(const [key,source] of jobs){
    if(home.buildingdata?.[key])continue;
    const size=sanguoSavedFootprint(source.type);
    if(!size)throw new Error('Unknown construction footprint: '+source.type);
    entries.push({key,type:source.type,kind:'building',source,x:source.X,y:source.Y,width:size[0],height:size[1],priority:0});
  }
  for(const [index,source]of (home.mushrooms?.l??[]).entries()){
    const size=SANGUO_ALIGNMENT_V1_FOOTPRINTS[BUILDING.chest];
    entries.push({key:String(index),type:BUILDING.chest,kind:'chest',source,x:Number(source[1]),y:Number(source[2]),width:size[0],height:size[1],priority:1});
  }
  entries.sort((a,b)=>a.priority-b.priority||b.width*b.height-a.width*a.height||Number(a.key)-Number(b.key)||a.key.localeCompare(b.key));
  // A spacing change must not repack valid neighbours. Preserve the smaller
  // shared area for old overlap checks, but use the current base at the new
  // boundary and reserve its full size when relocating another site.
  const occupied:Rect[]=[],reserved:Rect[]=[],destinations=new Map<Entry,Rect>(),pending:Entry[]=[];
  for(const entry of entries){
    const size=narrowed&&sanguoSavedFootprint(entry.type);
    const overlap=size?{x:entry.x,y:entry.y,width:Math.min(entry.width,size[0]),height:Math.min(entry.height,size[1])}:entry;
    if(size)[entry.width,entry.height]=size;
    if(isQuarterCellCoordinate(entry.x)&&isQuarterCellCoordinate(entry.y)&&inside(entry,bounds)&&!occupied.some(r=>groundRectsOverlap(r,overlap))){
      destinations.set(entry,entry);occupied.push(overlap);reserved.push(entry);
    }else pending.push(entry);
  }
  for(const entry of pending){const rect=nearest(entry,reserved,bounds);reserved.push(rect);destinations.set(entry,rect);}
  const changes:PlacementChange[]=[];
  // All destinations are found before the original save object is mutated.
  for(const entry of entries){
    const rect=destinations.get(entry)!;
    if(Math.abs(rect.x-entry.x)<epsilon&&Math.abs(rect.y-entry.y)<epsilon)continue;
    changes.push({kind:entry.kind,key:entry.key,type:entry.type,from:[entry.x,entry.y],to:[rect.x,rect.y]});
    if(entry.kind==='building'){
      entry.source.X=rect.x;entry.source.Y=rect.y;
      const job=jobs.get(entry.key);
      if(job){job.X=rect.x;job.Y=rect.y;}
    }
    else{entry.source[1]=rect.x;entry.source[2]=rect.y;}
  }
  // The client's position key is an ordered concatenation of X + Y.
  // Recompute after relocation, preserving non-string keys from other saves.
  if(changes.some(entry=>entry.kind==='building'))refreshPlacementKey(home);
  const changed=changes.length>0||home.hysgQuarterPlacementVersion!==SANGUO_SAVED_PLACEMENT_VERSION;
  home.hysgQuarterPlacementVersion=SANGUO_SAVED_PLACEMENT_VERSION;
  return {changed,changes};
}
