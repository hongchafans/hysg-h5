export type Point={x:number;y:number};
export type Rect=Point&{width:number;height:number};
const inside=(p:Point,r:Rect)=>p.x>r.x&&p.x<r.x+r.width&&p.y>r.y&&p.y<r.y+r.height;
const sameRect=(a:Rect,b:Rect)=>a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
// One ground unit outside the real footprint. No artwork geometry or slots.
export function contactFrame(r:Rect):Rect{return{x:r.x-1,y:r.y-1,width:r.width+2,height:r.height+2};}
export function onPerimeter(r:Rect,t:number):Point {
  const w=r.width,h=r.height,total=2*(w+h);t=(t%total+total)%total;
  if(t<=w)return{x:r.x+t,y:r.y};t-=w;
  if(t<=h)return{x:r.x+w,y:r.y+t};t-=h;
  if(t<=w)return{x:r.x+w-t,y:r.y+h};t-=w;
  return{x:r.x,y:r.y+h-t};
}
export function closestContact(r:Rect,p:Point){
  const x=clamp(p.x,r.x,r.x+r.width),y=clamp(p.y,r.y,r.y+r.height),w=r.width,h=r.height;
  // Four stable comparisons preserve the former top/right/bottom/left tie
  // order without allocating four objects and sorting them on every check.
  let edge=0,best=Math.hypot(p.x-x,p.y-r.y);
  const right=Math.hypot(p.x-(r.x+w),p.y-y);if(right<best){best=right;edge=1;}
  const bottom=Math.hypot(p.x-x,p.y-(r.y+h));if(bottom<best){best=bottom;edge=2;}
  if(Math.hypot(p.x-r.x,p.y-y)<best)edge=3;
  if(edge===0)return{point:{x,y:r.y},t:x-r.x,tangent:{x:1,y:0}};
  if(edge===1)return{point:{x:r.x+w,y},t:w+y-r.y,tangent:{x:0,y:1}};
  if(edge===2)return{point:{x,y:r.y+h},t:w+h+r.x+w-x,tangent:{x:-1,y:0}};
  return{point:{x:r.x,y},t:2*w+h+r.y+h-y,tangent:{x:0,y:-1}};
}


type Contact=ReturnType<typeof closestContact>;
export function withinReach(p:Point,contact:Contact):boolean {
  return Math.hypot(p.x-contact.point.x,p.y-contact.point.y)<.01;
}

export function correctionStep(speed:number):number {
  return Math.min(.25,Math.max(.05,Number(speed||.6)*.35));
}

export function walkable(q:Point,obstacles:readonly Rect[],exit?:Rect):boolean {
  if(!(Math.abs(q.x)<1290&&Math.abs(q.y)<1290))return false;
  for(const r of obstacles)if(inside(q,r)&&!(exit&&sameRect(r,exit)))return false;
  return true;
}

// undefined means already in contact, null means a blocked approach.
export function approach(p:Point,contact:Contact,step:number,target:Rect,obstacles:readonly Rect[]):Point|null|undefined {
  const dx=contact.point.x-p.x,dy=contact.point.y-p.y,length=Math.hypot(dx,dy);
  if(length<.01)return;
  const amount=Math.min(step,length);
  const q={x:p.x+dx/length*amount,y:p.y+dy/length*amount};
  return walkable(q,obstacles,inside(p,target)?target:undefined)?q:null;
}

export function resolvePush(p:Point,dx:number,dy:number,step:number,contact:Contact|null,frame:Rect|null,obstacles:readonly Rect[]):Point|undefined {
  const length=Math.hypot(dx,dy);
  if(length<1e-6)return;
  dx=dx/length*step;dy=dy/length*step;
  const candidates=contact&&frame?[onPerimeter(frame,contact.t+(dx*contact.tangent.x+dy*contact.tangent.y))]:
    [{x:p.x+dx,y:p.y+dy},{x:p.x+dx,y:p.y},{x:p.x,y:p.y+dy}];
  for(const q of candidates)if(Math.hypot(q.x-p.x,q.y-p.y)>1e-6&&walkable(q,obstacles))return q;
}

// Keep the exact accumulation order for a moving roster. Defer ID access
// until an actual tie, as native IDs can be accessors.
type Identified={readonly id:string};
export function addPush(out:Point,tangent:Point|undefined,x:number,y:number,length:number,soft:number,
                        unit:Identified,other:Identified):void {
  const weight=(soft-length)/soft;
  if(tangent){
    const dot=x*tangent.x+y*tangent.y;
    const sign=Math.abs(dot)>.01?Math.sign(dot):(unit.id.localeCompare(other.id)<0?-1:1);
    out.x+=tangent.x*sign*weight;
    out.y+=tangent.y*sign*weight;
  }else if(length>.001){
    out.x+=x/length*weight;
    out.y+=y/length*weight;
  }else{
    const order=unit.id.localeCompare(other.id)<0?-1:1;
    out.x+=order*.7071;
    out.y-=order*.7071;
  }
}
