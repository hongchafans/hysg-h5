import {BUILDING as B} from '../core/ids';
import {SANGUO_CELL_GROUND_UNITS,SANGUO_FOOTPRINT_STEP as pitch} from '../core/geometry';
import type {Rect} from './contact';
import type {Objective,Siege} from './siege';
import type {Building} from './raid';

const side=496, half=side/2;
const cell=(x:number)=>Math.max(0,Math.min(side-1,Math.floor(x/pitch)+half));
const center=(i:number)=>(i-half+.5)*pitch;
const OPEN=-1, BUILDING=-2, WALL=-3;
const CORRIDOR=-1, CONTACT=1, RALLY=2, SHARED_ENTRY=3;
// Queued cells have no steering choice yet. Reuse the same byte to
// distinguish this search layer from the next until each cell is settled.
const FRONT=4, BACK=5;
const ARRIVED=-32768;
const sharedReach=4; // neighbouring wall segments on each side of a breach

const tileSteps=SANGUO_CELL_GROUND_UNITS/pitch;
// Allow a short sidestep even beside a wall. On longer approaches allow
// a little more lateral travel, with an absolute cap on the extra distance.
const detourLimit=(steps:number)=>Math.min(5*tileSteps,3*tileSteps+Math.floor(steps/8));

class Frontier {
  private data=new Int32Array(4096);
  private head=0;
  private tail=0;
  get length(){return this.tail-this.head;}
  clear(){this.head=this.tail=0;}
  take(){return this.data[this.head++];}
  at(offset:number){return this.data[this.head+offset];}
  add(n:number){
    if(this.tail===this.data.length){
      if(this.head>0){
        this.data.copyWithin(0,this.head);
        this.tail-=this.head;
        this.head=0;
      }else{
        const larger=new Int32Array(this.tail*2);
        larger.set(this.data);
        this.data=larger;
      }
    }
    this.data[this.tail++]=n;
  }
}

// Reverse searches shared by soldiers pursuing the same building. Only
// allocate the occupied part of the map, with a free ring and border guards.
export class Routes {
  stale=true;
  private left=0;
  private top=0;
  private stride=0;
  private rows=0;
  private queue=new Frontier();
  private layerRemaining=0;
  private distance=0;
  private steps=new Uint16Array(0);
  private allowances=new Uint8Array(0);
  private openQueue=new Frontier();
  private openDepth=0;
  private openNext=new Int16Array(0);
  private openSteps=new Uint16Array(0);
  private openReady=false;
  private mark=FRONT;
  private owner:Int16Array|Int32Array=new Int16Array(0);
  private terrain:Int16Array|Int32Array=new Int16Array(0);
  // Relative steps fit in a signed short even on the widest map.
  private next=new Int16Array(0);
  private direct=new Int8Array(0);
  private via?:Objective;
  private shared:Int32Array;

  constructor(readonly goal:number,private sites:Building[]){
    this.shared=new Int32Array(sites.length).fill(-1);
  }
  private index(col:number,row:number){return (row-this.top)*this.stride+col-this.left;}
  private col(n:number){return n%this.stride+this.left;}
  private row(n:number){return Math.floor(n/this.stride)+this.top;}
  private contains(col:number,row:number){
    return col>this.left&&col<this.left+this.stride-1&&row>this.top&&row<this.top+this.rows-1;
  }

  private rebuild(hp:Float64Array,army:Siege,col:number,row:number){
    let l=col,r=col,t=row,b=row;
    for(let i=0;i<this.sites.length;i++){
      if(!hp[i])continue;
      const box=this.sites[i].footprint;
      l=Math.min(l,cell(box.x));r=Math.max(r,cell(box.x+box.width));
      t=Math.min(t,cell(box.y));b=Math.max(b,cell(box.y+box.height));
    }
    for(let i=0;i<army.hp.length;i++){
      if(!army.hp[i])continue;
      const x=cell(army.groundX[i]),y=cell(army.groundY[i]);
      l=Math.min(l,x);r=Math.max(r,x);
      t=Math.min(t,y);b=Math.max(b,y);
    }
    this.left=l-4;this.top=t-4;
    this.stride=r-l+9;this.rows=b-t+9;
    const size=this.rows*this.stride;
    if(this.owner.length<size){
      const Cells=this.sites.length<=32766?Int16Array:Int32Array;
      this.owner=new Cells(size);
      this.terrain=new Cells(size);
      this.next=new Int16Array(size);
      this.steps=new Uint16Array(size);
      this.direct=new Int8Array(size);
    }
    this.queue.clear();
    this.openQueue.clear();
    this.layerRemaining=0;
    this.distance=-1;
    this.openDepth=0;
    this.openReady=false;
    if(this.allowances.length!==army.hp.length)this.allowances=new Uint8Array(army.hp.length);
    this.mark=FRONT;
    this.direct.fill(0,0,size);
    this.terrain.fill(OPEN,0,size);
    this.terrain.fill(BUILDING,0,this.stride);
    this.terrain.fill(BUILDING,size-this.stride,size);
    for(let n=this.stride;n<size;n+=this.stride)this.terrain[n-1]=this.terrain[n]=BUILDING;
    for(let i=0;i<this.sites.length;i++){
      if(!hp[i])continue;
      const site=this.sites[i],entry=this.shared[i];
      // After a breach the rest of that short front stays solid. The opposite
      // face has its own entry and is never suppressed by a distant opening.
      const canBreak=site.type===B.wall&&i!==this.goal&&(entry<0||hp[entry]>0);
      const box=site.footprint,first=cell(box.x),end=cell(box.x+box.width);
      for(let y=cell(box.y);y<cell(box.y+box.height);y++){
        this.terrain.fill(canBreak?WALL-i:BUILDING,this.index(first,y),this.index(end,y));
      }
    }
    this.owner.set(this.terrain.subarray(0,size));
    const box=this.sites[this.goal].footprint;
    const x0=cell(box.x),y0=cell(box.y),x1=cell(box.x+box.width),y1=cell(box.y+box.height);
    for(let y=y0;y<y1;y++){
      this.visit(this.index(x0-1,y),-1,this.goal);
      this.visit(this.index(x1,y),-1,this.goal);
    }
    for(let x=x0;x<x1;x++){
      this.visit(this.index(x,y0-1),-1,this.goal);
      this.visit(this.index(x,y1),-1,this.goal);
    }
    this.stale=false;
  }

  // A wall cell costs exactly one travel step like open ground. Search may
  // cross it, but the movement chain stops at the first wall facing the unit.
  private visit(n:number,parent:number,id:number){
    const tile=this.owner[n];
    if(tile===BUILDING)return;
    if(tile>=0){
      // Both parents offer the same distance. For two distinct breaches
      // at a corner, line up with the nearer face instead of letting the
      // order of the perimeter seeds send both columns round the same side.
      if(tile!==id&&tile!==this.goal&&id!==this.goal&&this.direct[n]===this.mark&&
          this.terrain[n]===OPEN&&this.alignsWithFace(n,parent)){
        this.next[n]=parent-n;
        this.owner[n]=id;
      }
      return;
    }
    this.direct[n]=this.mark;
    if(tile<=WALL){id=WALL-tile;parent=-1;}
    this.owner[n]=id;
    this.next[n]=parent<0?0:parent-n;
    this.queue.add(n);
    if(parent<0&&tile===OPEN)this.openQueue.add(n);
  }

  // Search from the same walkable goal edges, only when a soldier's
  // shortest route actually hits a wall. Share the result across units.
  private startOpenSearch(){
    const size=this.rows*this.stride;
    if(this.openNext.length<size){
      this.openNext=new Int16Array(size);
      this.openSteps=new Uint16Array(size);
    }else this.openNext.fill(0,0,size);
    for(let i=0;i<this.openQueue.length;i++){
      const seed=this.openQueue.at(i);
      this.openNext[seed]=ARRIVED;
      this.openSteps[seed]=0;
    }
    this.openReady=true;
  }
  private visitOpen(n:number,step:number){
    if(this.terrain[n]!==OPEN||this.openNext[n])return;
    this.openNext[n]=step;
    this.openSteps[n]=this.openDepth;
    this.openQueue.add(n);
  }
  private detour(n:number,actor:number){
    if(!this.openQueue.length&&!this.openReady)return false;
    if(!this.openReady)this.startOpenSearch();
    // Keep the allowance for this soldier and goal. Shrinking it during
    // the walk can make a unit abandon an opening halfway there.
    const steps=this.steps[n];
    const extra=actor<0?detourLimit(steps):(this.allowances[actor]||=detourLimit(steps));
    const limit=steps+extra;
    while(!this.openNext[n]&&this.openDepth<limit&&this.openQueue.length){
      this.openDepth++;
      for(let count=this.openQueue.length;count>0;count--){
        const p=this.openQueue.take();
        this.visitOpen(p-1,1);
        this.visitOpen(p+1,-1);
        this.visitOpen(p-this.stride,this.stride);
        this.visitOpen(p+this.stride,-this.stride);
      }
    }
    return this.openNext[n]!==0&&this.openSteps[n]<=limit;
  }

  private alignsWithFace(n:number,parent:number){
    const r=this.sites[this.goal].footprint,x=center(this.col(n)),y=center(this.row(n));
    const dx=Math.max(r.x-x,x-r.x-r.width),dy=Math.max(r.y-y,y-r.y-r.height);
    if(dx<=0||dy<=0||dx===dy)return false;
    // Close the shorter lateral offset first. A column coming mostly
    // from the north/south aligns its x coordinate, and vice versa.
    const axis=dx<dy?1:this.stride;
    return Math.abs(parent-n)===axis&&Math.abs(this.next[n])!==axis;
  }

  order(x:number,y:number,hp:Float64Array,army:Siege,targets:Objective[],actor:number){
    const col=cell(x),row=cell(y);
    if(this.stale||!this.contains(col,row))this.rebuild(hp,army,col,row);
    let to=this.index(col,row);
    // At a shared edge the floor operation may place a former attacker
    // inside the surviving wall. Start on the open side of that exact edge.
    if(this.terrain[to]!==OPEN){
      const left=x%pitch===0,above=y%pitch===0;
      if(left&&this.terrain[to-1]===OPEN)to--;
      else if(above&&this.terrain[to-this.stride]===OPEN)to-=this.stride;
      else if(left&&above&&this.terrain[to-this.stride-1]===OPEN)to-=this.stride+1;
      else return;
    }
    while((this.owner[to]===OPEN||this.direct[to]>=FRONT)&&this.queue.length){
      if(!this.layerRemaining){
        this.layerRemaining=this.queue.length;
        this.distance++;
        this.mark=this.mark===FRONT?BACK:FRONT;
      }
      this.layerRemaining--;
      const n=this.queue.take(),id=this.owner[n];
      this.direct[n]=0;
      this.visit(n-1,n,id);
      this.visit(n+1,n,id);
      this.visit(n-this.stride,n,id);
      this.visit(n+this.stride,n,id);
      this.steps[n]=this.distance;
    }
    const id=this.owner[to];
    if(id<0||!hp[id])return;
    if(id!==this.goal&&this.detour(to,actor)){
      const end=this.bypassWaypoint(to),via=this.steer(targets[this.goal]);
      const a=center(this.col(end)),b=center(this.row(end));
      via.finalApproach=false;
      via.waypoint!.x=a-b;via.waypoint!.y=(a+b)/2;
      return via;
    }
    return this.route(to,id,targets,x,y);
  }

  private empty(x:number,y:number,endX:number,endY:number){
    const left=Math.min(x,endX),right=Math.max(x,endX);
    const top=Math.min(y,endY),bottom=Math.max(y,endY);
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      if(this.terrain[this.index(i,j)]<OPEN)return false;
    }
    return true;
  }

  // The first approach picks its own nearest segment. A compact column can
  // converge on that breach, never around a corner or across an obstruction.
  private shareAt(n:number,id:number){
    const own=this.sites[id].footprint,goal=this.sites[this.goal].footprint;
    const horizontal=own.y+own.height<=goal.y||own.y>=goal.y+goal.height;
    if(this.shared[id]<0){
      this.shared[id]=id;
      const x=cell(own.x+own.width/2),y=cell(own.y+own.height/2);
      const step=horizontal?cell(own.x+own.width)-cell(own.x):cell(own.y+own.height)-cell(own.y);
      for(const sign of [-1,1])for(let k=1;k<=sharedReach;k++){
        const col=horizontal?x+sign*k*step:x,row=horizontal?y:y+sign*k*step;
        if(!this.contains(col,row))break;
        const i=WALL-this.terrain[this.index(col,row)];
        if(i<0||this.shared[i]>=0)break;
        const peer=this.sites[i].footprint;
        if(horizontal?peer.y!==own.y:peer.x!==own.x)break;
        if(horizontal!==(peer.y+peer.height<=goal.y||peer.y>=goal.y+goal.height))break;
        this.shared[i]=id;
      }
    }
    const entry=this.shared[id];
    if(entry===id)return id;
    const r=this.sites[entry].footprint,col=this.col(n),row=this.row(n);
    const tx=horizontal?cell(r.x+r.width/2):(col<cell(r.x)?cell(r.x)-1:cell(r.x+r.width));
    const ty=horizontal?(row<cell(r.y)?cell(r.y)-1:cell(r.y+r.height)):cell(r.y+r.height/2);
    if(this.empty(col,row,tx,ty)){this.direct[n]=SHARED_ENTRY;return entry;}
    return id;
  }

  // Cache one steering choice per cell. Outside the final two tiles the
  // column aims at a common point just short of the target face. The last
  // part of the approach keeps individual lateral offsets for spacing.
  private approach(n:number,r:Rect){
    const x=this.col(n),y=this.row(n);
    const left=cell(r.x),top=cell(r.y),right=cell(r.x+r.width),bottom=cell(r.y+r.height);
    const a=Math.max(left,Math.min(x,right-1)),b=Math.max(top,Math.min(y,bottom-1));
    if(Math.abs(x-a)>8&&y===b&&this.empty(x,y,x<left?left-1:right,cell(r.y+r.height/2)))return RALLY;
    if(Math.abs(y-b)>8&&x===a&&this.empty(x,y,cell(r.x+r.width/2),y<top?top-1:bottom))return RALLY;
    for(let j=Math.min(y,b);j<=Math.max(y,b);j++)for(let i=Math.min(x,a);i<=Math.max(x,a);i++){
      if(i===a&&j===b)continue;
      if(this.terrain[this.index(i,j)]<OPEN)return CORRIDOR;
    }
    return CONTACT;
  }

  // Aim diagonally at the entrance as soon as it is visible. Cutting a
  // bend is safe only when the whole intervening rectangle is walkable.
  private bypassWaypoint(n:number){
    const col=this.col(n),row=this.row(n);
    let end=n;
    for(let leg=0;leg<3;leg++){
      const step=this.openNext[end];
      if(!step||step===ARRIVED)break;
      let next=end+step;
      while(this.openNext[next]===step)next+=step;
      if(leg&&!this.empty(col,row,this.col(next),this.row(next)))break;
      end=next;
    }
    return end;
  }

  // Borrowed order, consumed immediately by the melee loop.
  private steer(target:Objective){
    const via=this.via??={...target,waypoint:{x:0,y:0}};
    via.wall=target.wall;via.frame=target.frame;via.index=target.index;
    return via;
  }

  private route(n:number,id:number,targets:Objective[],x:number,y:number){
    if(id!==this.goal)id=this.shareAt(n,id);
    const target=targets[id],dir=this.next[n];
    if(!dir&&this.owner[n]===id)return target;
    const via=this.steer(target);
    let a:number,b:number;
    let mode=this.direct[n];
    const box=target.wall.footprint;
    if(!mode)mode=this.direct[n]=this.approach(n,box);
    via.finalApproach=mode===CONTACT;
    if(mode===SHARED_ENTRY){
      a=box.x+box.width/2;b=box.y+box.height/2;
      const own=targets[this.owner[n]].wall.footprint;
      if(own.y===box.y)b=this.row(n)<cell(box.y)?box.y-pitch/2:box.y+box.height+pitch/2;
      else a=this.col(n)<cell(box.x)?box.x-pitch/2:box.x+box.width+pitch/2;
    }else if(mode===RALLY){
      a=box.x+box.width/2;b=box.y+box.height/2;
      if(this.col(n)<cell(box.x))a=box.x-6*pitch;
      else if(this.col(n)>=cell(box.x+box.width))a=box.x+box.width+6*pitch;
      else if(this.row(n)<cell(box.y))b=box.y-6*pitch;
      else b=box.y+box.height+6*pitch;
    }else if(mode===CONTACT){
      const r=target.frame;
      a=Math.max(r.x,Math.min(x,r.x+r.width));
      b=Math.max(r.y,Math.min(y,r.y+r.height));
      // The same contact solver can finish the last few units on a
      // corner as well as on a face, without crossing either edge.
      if(Math.abs(x-a)<pitch-1&&Math.abs(y-b)<pitch-1)return target;
    }else{
      // Look ahead along a straight corridor without pulling the whole
      // column to the centre of the same 5.25-unit lane.
      let end=n+dir;
      for(let k=1;k<5&&this.next[end]===dir&&this.terrain[end+dir]===OPEN;k++)end+=dir;
      a=Math.abs(dir)===1?center(this.col(end)):x;
      b=Math.abs(dir)===1?y:center(this.row(end));
    }
    via.waypoint!.x=a-b;via.waypoint!.y=(a+b)/2;
    return via;
  }
}
