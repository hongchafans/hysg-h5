import {meleeAction,STRIKE,afterStrike,afterWaiting} from './melee-cadence';
import {type Rect,addPush,contactFrame,closestContact,correctionStep,approach,resolvePush,withinReach} from './contact';
import {Frontage,type ApproachPlan} from './frontage';
import {TroopSpatialIndex} from './troop-spatial-index';

export interface Soldier {
  id:string;
  kind:number;
  targetGroup?:number;
  x:number;
  y:number;
  hp:number;
  radius:number;
  speed:number;
  cooldown:number;
  delay:number;
  damage:number;
  // One final waypoint leading to the building. Omit for units already at the wall.
  waypoint?:{x:number;y:number};
}
export interface SiegeInput {
  units:readonly Soldier[];
  wall:{x:number;y:number;middle:number;hp:number;footprint:Rect};
  obstacles:readonly Rect[];
  cellSize:number;
  seed:number;
}
export type Hit={tick:number;actor:number;amount:number;remaining:number;x:number;y:number;sound:number;volume:number};

export interface Objective {
  wall: SiegeInput['wall'];
  frame:Rect;
  index:number;
  finalApproach?:boolean;
  waypoint?:{x:number;y:number};
}
export interface Battlefield {
  // Only static fields can reuse a stationary contact. Disable on any demolition.
  readonly routeRevision?:number;
  obstacles:readonly Rect[];
  order(x:number,y:number,group:number,actor:number):Objective | undefined;
  hit(index:number,actor:number,amount:number):number;
}

// Ground melee. The host owns target selection,
// routing and presentation. Never give this simulation native actor references.
export class Siege {
  private readonly units:readonly Readonly<Soldier>[];
  private readonly wall:SiegeInput['wall'];
  private readonly frame:Rect;
  private readonly obstacles:Rect[];
  private readonly grid=new TroopSpatialIndex();
  private readonly maxRadius:number;
  private readonly cellSize:number;
  readonly groundX:Float64Array;
  readonly groundY:Float64Array;
  readonly x:Float64Array;
  readonly y:Float64Array;
  readonly hp:Float64Array;
  readonly cooldown:Int32Array;
  private readonly landing:Uint32Array;
  // -1 means already stationed or not yet approaching a building.
  private readonly approaching:Int32Array;
  private readonly stationed:(Objective|undefined)[]=[];
  private readonly revisions:Int32Array;
  private readonly frontage=new Frontage();
  private readonly plans:(ApproachPlan|undefined)[]=[];
  readonly hits:Uint32Array;
  readonly atTarget:Uint8Array;
  readonly attacking:Uint8Array;
  readonly dx:Float64Array;
  readonly dy:Float64Array;
  readonly speed:Float64Array;
  readonly cellX:Int32Array;
  readonly cellY:Int32Array;
  readonly events:Hit[]=[];
  tick=0;
  seed:number;
  remaining:number;

  constructor(input:SiegeInput){
    this.units=input.units.map(u=>({...u,waypoint:u.waypoint&&{...u.waypoint}}));
    this.wall={...input.wall,footprint:{...input.wall.footprint}};
    this.frame=contactFrame(this.wall.footprint);
    this.obstacles=[this.wall.footprint,...input.obstacles.map(r=>({...r}))];
    this.remaining=this.wall.hp;
    if(!(input.cellSize>0)||!(input.wall.footprint.width>0&&input.wall.footprint.height>0))
      throw Error('Invalid siege map');
    this.cellSize=input.cellSize;
    this.seed=input.seed>>>0;
    const units=this.units,n=units.length;
    this.groundX=new Float64Array(n);
    this.groundY=new Float64Array(n);
    this.x=Float64Array.from(units,u=>u.x);
    this.y=Float64Array.from(units,u=>u.y);
    this.hp=Float64Array.from(units,u=>u.hp);
    this.cooldown=Int32Array.from(units,u=>u.cooldown);
    this.landing=new Uint32Array(n);
    this.atTarget=Uint8Array.from(units,u=>u.waypoint?0:1);
    this.attacking=new Uint8Array(n);
    this.approaching=new Int32Array(n).fill(-1);
    this.revisions=new Int32Array(n);
    this.hits=new Uint32Array(n);
    this.cellX=new Int32Array(n);this.cellY=new Int32Array(n);
    this.dx=new Float64Array(n);this.dy=new Float64Array(n);
    this.speed=new Float64Array(n);
    this.grid.reset(n);
    let radius=0;
    for(let i=0;i<n;i++){
      const u=units[i];
      if(!Number.isFinite(u.x)||!Number.isFinite(u.y)||Math.abs(u.x)>4096||Math.abs(u.y)>4096||
         !(u.radius>0&&u.radius<1290)||!(u.speed>=0&&u.speed<1290)||
         (u.waypoint&&(!Number.isFinite(u.waypoint.x)||!Number.isFinite(u.waypoint.y))))throw Error('Invalid siege geometry');
      radius=Math.max(radius,u.radius);
      this.place(i,u.x,u.y);
    }
    this.maxRadius=radius;
  }

  private random():number {
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/4294967296;
  }

  deploy(i:number,x:number,y:number,landing:number){
    this.landing[i]=this.tick+landing;
    this.place(i,x,y);
    this.hp[i]=this.units[i].hp;
  }

  private place(i:number,x:number,y:number,gx=y+x/2,gy=y-x/2):void {
    this.x[i]=x;this.y[i]=y;
    this.groundX[i]=gx;this.groundY[i]=gy;
    this.grid.move(i,gx,gy);
  }

  private placeGround(i:number,x:number,y:number){
    this.place(i,x-y,(x+y)/2,x,y);
  }

  private strike(i:number,field?:Battlefield,order?:Objective):void {
    const u=this.units[i];
    this.cooldown[i]=afterStrike(this.cooldown[i],u.delay);
    this.hits[i]++;
    const remaining=field&&order?field.hit(order.index,i,u.damage):(this.remaining-=u.damage);
    const r=this.random();
    const sound=u.kind<5?1+(r*3|0):u.kind<10?3+(r*2|0):4;
    this.events.push({tick:this.tick,actor:i,amount:u.damage,remaining,
      x:this.x[i],y:this.y[i]-5,sound,volume:.1+this.random()*.1});
  }

  private walkToPlace(i:number,plan:ApproachPlan){
    while(plan.next<plan.path.length){
      const q=plan.path[plan.next];
      const dx=q.x-q.y-this.x[i],dy=(q.x+q.y)/2-this.y[i];
      const length=Math.hypot(dx,dy);
      if(length<.0001){plan.next++;continue;}
      const speed=Math.min(length,this.units[i].speed*.5);
      this.attacking[i]=0;
      this.dx[i]=dx;this.dy[i]=dy;this.speed[i]=speed;
      // Interpolate in ground space. A walk along a shared wall edge
      // must stay exactly on the edge, including at the last corner.
      const x=this.groundX[i],y=this.groundY[i];
      if(speed===length)this.placeGround(i,q.x,q.y);
      else this.placeGround(i,x+(q.x-x)*speed/length,y+(q.y-y)*speed/length);
      return true;
    }
    return false;
  }

  // One logical turn. The returned array is borrowed until the next turn.
  step(field?:Battlefield):readonly Hit[] {
    this.events.length=0;
    if(!field&&this.remaining<=0)return this.events;
    this.tick++;
    for(let i=0;i<this.units.length&&(field||this.remaining>0);i++){
      if(this.hp[i]<=0){
        if(this.plans[i]||this.attacking[i])this.frontage.release(i);
        this.plans[i]=this.stationed[i]=undefined;
        this.attacking[i]=0;this.speed[i]=0;continue;
      }
      if(this.tick<=this.landing[i])continue;
      const u=this.units[i];
      this.cellX[i]=Math.ceil(this.groundX[i])/this.cellSize;
      this.cellY[i]=Math.ceil(this.groundY[i])/this.cellSize;
      // When the positions and topology have not changed the same
      // stationary attack and cooldown need no new route or contact test.
      const revision=field?.routeRevision;
      const locked=this.stationed[i];
      if(locked&&revision!==undefined&&this.revisions[i]===revision){
        if(meleeAction(this.cooldown[i],true)===STRIKE)this.strike(i,field,locked);
        else this.cooldown[i]=afterWaiting(this.cooldown[i]);
        continue;
      }
      const wasAttacking=this.attacking[i];
      this.stationed[i]=undefined;
      let p={x:this.groundX[i],y:this.groundY[i]};
      const order=field?.order(p.x,p.y,u.targetGroup??(u.kind===5?2:1),i);
      if(field&&!order){
        this.attacking[i]=0;this.speed[i]=0;
        this.frontage.release(i);this.plans[i]=undefined;this.approaching[i]=-1;
        continue;
      }
      const frame=order?.frame??this.frame,wall=order?.wall??this.wall;
      const obstacles=field?.obstacles??this.obstacles;
      const waypoint=order?order.waypoint:u.waypoint;
      if(order)this.atTarget[i]=waypoint?0:1;
      let contact=this.atTarget[i]?closestContact(frame,p):null;
      const ready=contact!==null&&withinReach(p,contact);
      if(order&&u.kind!==5){
        let plan=this.plans[i];
        if((plan&&plan.id!==order.index)||(wasAttacking&&!ready)){
          this.frontage.release(i);
          this.plans[i]=plan=undefined;
        }
        const arriving=!ready||this.approaching[i]===order.index;
        // Only fan out on a clear final approach, within two ground tiles.
        // Obstacles only disappear during a raid, so an existing walk stays
        // valid until its objective changes.
        if(!plan&&arriving&&(!waypoint||order.finalApproach)){
          const edge=contact??closestContact(frame,p);
          const dx=p.x-edge.point.x,dy=p.y-edge.point.y;
          if(dx*dx+dy*dy<=42*42){
            plan=this.plans[i]=this.frontage.reserve(i,order.index,u.radius,p,frame,edge.t,obstacles);
          }
        }
        if(!ready)this.approaching[i]=order.index;
        if(plan&&this.walkToPlace(i,plan))continue;
        if(ready){
          this.frontage.keep(i,p,u.radius);
          this.plans[i]=undefined;
        }
      }
      this.attacking[i]=ready?1:0;
      if(ready){
        // Facing still drives the attack pose. A strike and every cooldown
        // step end here, before any steering, contact correction or push.
        this.approaching[i]=-1;
        this.speed[i]=0;
        this.dx[i]=wall.x-this.x[i];
        this.dy[i]=wall.y+wall.middle-this.y[i];
        if(revision!==undefined&&order&&!order.waypoint){
          this.stationed[i]=order;
          this.revisions[i]=revision;
        }
        if(meleeAction(this.cooldown[i],true)===STRIKE)this.strike(i,field,order);
        else this.cooldown[i]=afterWaiting(this.cooldown[i]);
        continue;
      }
      this.speed[i]=u.speed*.5;
      if(!this.atTarget[i]&&waypoint){
        const dx=waypoint.x-this.x[i],dy=waypoint.y-this.y[i];
        if(!order&&dx*dx+dy*dy<=100){
          this.atTarget[i]=1;
          contact=closestContact(frame,p);
        }else{
          this.dx[i]=dx;this.dy[i]=dy;
          if(order)this.speed[i]=Math.min(this.speed[i],Math.hypot(dx,dy));
          const angle=Math.atan2(dy,dx);
          const x=this.x[i]+Math.cos(angle)*this.speed[i],y=this.y[i]+Math.sin(angle)*this.speed[i];
          // Keep the stationary axis exact while travelling along a wall.
          const gx=y+x/2,gy=y-x/2;
          this.place(i,x,y,Math.abs(gx-p.x)<1e-9?p.x:gx,Math.abs(gy-p.y)<1e-9?p.y:gy);
          p={x:this.groundX[i],y:this.groundY[i]};
        }
      }else{
        this.dx[i]=wall.x-this.x[i];
        this.dy[i]=wall.y+wall.middle-this.y[i];
      }
      const step=correctionStep(u.speed);
      if(contact){
        const next=approach(p,contact,step,wall.footprint,obstacles);
        if(next)this.placeGround(i,next.x,next.y);
        continue;
      }
      // Only the approaching soldier yields. The stationary fighter
      // stays in the spatial index as a neighbour for new arrivals.
      const count=this.grid.query(p.x,p.y,(u.radius+this.maxRadius)*.65);
      const indices=this.grid.indices;
      const push={x:0,y:0};
      for(let k=0;k<count;k++){
        const j=indices[k];
        if(i===j||this.hp[j]<=0)continue;
        const x=p.x-this.groundX[j],y=p.y-this.groundY[j],other=this.units[j];
        const soft=(u.radius+other.radius)*.65;
        if(Math.abs(x)>=soft||Math.abs(y)>=soft)continue;
        const length=Math.hypot(x,y);
        if(length>=soft)continue;
        addPush(push,undefined,x,y,length,soft,u,other);
      }
      const next=resolvePush(p,push.x,push.y,step,null,null,obstacles);
      if(next)this.placeGround(i,next.x,next.y);
    }
    return this.events;
  }
}
