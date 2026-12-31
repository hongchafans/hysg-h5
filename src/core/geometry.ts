// The default unit is a 42×21 screen-pixel diamond. It is a measurement
// unit for footprints, not a transform of the map or of restored artwork.
export const SANGUO_CELL_WIDTH = 42;
export const SANGUO_CELL_HEIGHT = 21;
export const SANGUO_CELL_GROUND_UNITS = SANGUO_CELL_WIDTH / 2;
export const SANGUO_FOOTPRINT_STEP = SANGUO_CELL_GROUND_UNITS / 4;
export const PLACEMENT_EPSILON = 1e-7;
type Position = {x:number;y:number};
/** Placement/save coordinates must retain fractions; native GRID conversions
 * round for path cells and cannot represent quarter-cell building positions. */
export function sanguoPlacementFromIso(x:number,y:number):Position {
  return {x:y+x/2,y:y-x/2};
}
export function sanguoPlacementToIso(x:number,y:number):Position {
  return {x:x-y,y:(x+y)/2};
}
export function sanguoSnapGroundPlacement(x:number,y:number):Position {
  const snap=(value:number)=>Math.round(value/SANGUO_FOOTPRINT_STEP)*SANGUO_FOOTPRINT_STEP||0;
  return {x:snap(x),y:snap(y)};
}
/** Snap along the two ground axes of the diamond, independently of zoom. */
export function sanguoSnapPlacement(x:number,y:number):Position {
  const ground=sanguoPlacementFromIso(x,y),snapped=sanguoSnapGroundPlacement(ground.x,ground.y);
  return sanguoPlacementToIso(snapped.x,snapped.y);
}
export function measuredFootprint(width:number,height:number):readonly [number,number] {
  const round=(value:number)=>Math.ceil((value-PLACEMENT_EPSILON)/SANGUO_FOOTPRINT_STEP)*SANGUO_FOOTPRINT_STEP;
  return [round(width),round(height)];
}
export const SANGUO_FOOTPRINTS: Readonly<Record<number, readonly [number, number]>> = Object.freeze({
  // Placement spacing is independent of source art size.
  1:[73.5,73.5],2:[73.5,73.5],3:[73.5,73.5],4:[73.5,73.5],
  5:[73.5,84],
  6:[73.5,84],
  7:[15.75,15.75],
  8:[94.5,94.5],
  19:[73.5,73.5],
  13:[94.5,94.5],
  14:[168,168],15:[157.5,157.5],17:[21,21],
  11:measuredFootprint(90,90),12:measuredFootprint(70,70),24:[21,21],51:measuredFootprint(90,90),
  // Shared tower spacing: 3.5 × 3.5 cells.
  20:[73.5,73.5],21:[73.5,73.5],22:[94.5,94.5],23:[73.5,73.5],25:[73.5,73.5],
  26:[94.5,94.5],
  119:[105,105]
});

// Frozen ordinary surface-yard sizes for unmapped buildings. Save migration
// and server bounds must use the same geometry as the presentation adapter.
const LEGACY_MAIN_YARD_FOOTPRINTS:Readonly<Record<number,readonly [number,number]>>={
  1:[70,70],2:[70,70],3:[70,70],4:[70,70],5:[90,90],6:[80,80],8:[100,100],
  9:[80,80],10:[100,100],11:[90,90],12:[70,70],13:[100,100],14:[130,130],
  15:[160,160],16:[120,120],17:[20,20],18:[20,20],19:[80,80],20:[70,70],
  21:[70,70],22:[90,90],23:[70,70],24:[20,20],25:[70,70],26:[100,100],
  27:[140,140],51:[90,90],52:[40,40],113:[80,80],115:[70,70],117:[20,20],118:[70,70]
};
export function sanguoSavedFootprint(type:number):readonly [number,number]|null{
  const old=LEGACY_MAIN_YARD_FOOTPRINTS[type];
  return SANGUO_FOOTPRINTS[type]??(old?measuredFootprint(old[0],old[1]):null);
}
/** The saved quarter-cell position is the footprint corner. Artwork must
 * follow this frame; its source dimensions never offset the placement grid. */
export function sanguoFootprintRect(_type:number,width:number,height:number):Rect {
  return {x:0,y:0,width,height};
}
export function sanguoSavedFootprintRect(type:number):Rect|null {
  const size=sanguoSavedFootprint(type);
  return size?sanguoFootprintRect(type,size[0],size[1]):null;
}

export type Rect = {x:number;y:number;width:number;height:number};
/** Keep path costs and corner/inner shapes, fit them to the new footprint.
 * Five ground units remain the native path grid; no snapping rule is changed. */
export function resizedGroundRect(rect:Rect, old:Rect, width:number, height:number,originX=0,originY=0):Rect {
  const snap=(value:number)=>Math.round(value/5)*5;
  const oldX=old.x??0,oldY=old.y??0;
  const x=originX+snap((rect.x-oldX)/old.width*width),y=originY+snap((rect.y-oldY)/old.height*height);
  // Preserve the outer edge when a measured footprint ends between native
  // path cells. Rounding it inward would leave its last path cell unblocked.
  const endX=originX+(rect.x+rect.width===oldX+old.width?width:snap((rect.x+rect.width-oldX)/old.width*width));
  const endY=originY+(rect.y+rect.height===oldY+old.height?height:snap((rect.y+rect.height-oldY)/old.height*height));
  return {x,y,width:Math.max(5,endX-x),height:Math.max(5,endY-y)};
}

/** Project the ground footprint center, independently of the sprite height. */
export function sanguoFootprintCenter(rect:Rect):{x:number;y:number} {
  const gx=rect.x+rect.width/2,gy=rect.y+rect.height/2;
  return sanguoPlacementToIso(gx,gy);
}
export function sanguoRangeDiameter(radius:number):{x:number;y:number} {
  return {x:2*Math.SQRT2*radius,y:Math.SQRT2*radius};
}

export type YardBounds = {width:number;height:number};
export function groundRectsOverlap(a:Rect,b:Rect):boolean {
  const e=PLACEMENT_EPSILON;
  return a.x < b.x+b.width-e && b.x < a.x+a.width-e &&
    a.y < b.y+b.height-e && b.y < a.y+a.height-e;
}
// Server writes use strict bounds. Projection round trips may have sub-pixel error.
export function fitsYard(r:Rect,bounds:YardBounds,tolerance=0):boolean {
  return Number.isFinite(r.x) && Number.isFinite(r.y) &&
    r.x >= -bounds.width/2-tolerance && r.y >= -bounds.height/2-tolerance &&
    r.x+r.width <= bounds.width/2+tolerance && r.y+r.height <= bounds.height/2+tolerance;
}
