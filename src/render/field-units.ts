import {FIELD_SHEETS} from '../assets/troops';
import {STEPS_PER_SECOND} from '../core/time';

// Guard's eight 72px views, packed frame-major into one 28x28 texture.
// 2016px on each side keeps all three clips below the GPU tiling threshold.
export const FIELD_ATLAS=FIELD_SHEETS.C12.field;
export const BEAST_CELL=72,BEAST_GRID=28,BEAST_X=36,BEAST_Y=48;
const idle=32,run=30,reach=36,contact=22;
// Spread simultaneous spawns across the stride without changing an actor's
// position, attack clock or RNG. Unit IDs are integer strings.
export function beastPhase(id:string){
  return (Math.imul(Number(id),31)>>>0)%STEPS_PER_SECOND;
}
export function beastPose(tick:number,moving:boolean,attacking:boolean,cooldown:number,delay:number){
  // 80 logic steps/s. Hold the original 2s breathing and 1s stride loops.
  if(!attacking)return moving?idle+Math.floor((tick%STEPS_PER_SECOND)*run/STEPS_PER_SECOND):Math.floor((tick%(2*STEPS_PER_SECOND))*idle/(2*STEPS_PER_SECOND));
  // The hit resets the actor's cooldown. Reach peaks at 550ms (22/36).
  // Start there, recover, then wind up for the next individual hit.
  const ticks=Math.max(0,Math.trunc(delay));
  const elapsed=Math.min(ticks,Math.max(0,ticks-cooldown));
  return idle+run+(contact+Math.floor(elapsed*reach/(ticks+1)))%reach;
}
export function beastDirection(dx:number,dy:number,last:number){
  // Undo 2:1 map projection. Source order SE, E, NE, N, NW, W, SW, S.
  return dx||dy?(1-Math.round(Math.atan2(2*dy,dx)*4/Math.PI))&7:last;
}

