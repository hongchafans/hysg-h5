export type CatapultArcPoint={x:number;y:number};
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
/** Near-horizontal launch, then a downward bend to the chosen lower target. */
export function catapultFlatThrowPoint(from:CatapultArcPoint,to:CatapultArcPoint,progress:number):CatapultArcPoint {
 const t=clamp(progress);return{x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t*t};
}
