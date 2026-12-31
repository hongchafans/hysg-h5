import {Routes} from './routes';
import type {Wave} from './deploy';
import {BUILDING as BUILDING_TYPE} from '../core/ids';
import {sanguoPlacementToIso} from '../core/geometry';
import {contactFrame,type Rect} from './contact';
import {Siege,type Battlefield,type Objective,type Soldier,type Hit} from './siege';

export type Defense={range:number;rate:number;speed:number;damage:number;splash:number;lift?:number;burst?:{shots:number;recovery:number}};
export type Building={type:number;level:number;hp:number;maxHp?:number;footprint:Rect;defense?:Defense};
export type Scenario={waves?:Wave[];units:Soldier[];buildings:Building[];seed:number;limit:number};
export type Shot={source:number;victim:number;tick:number;arrival:number;x:number;y:number;victims?:number};
export type Casualty={actor:number;tick:number;x:number;y:number};
export type Result='running'|'victory'|'defeat'|'timeout';
export {STEP_MS} from '../core/time';

// Garrison occupancy and production stock are not yet targeting inputs.
// Native target groups: 1 ordinary, 2 walls, 3 lootable, 4 defenses.
function preference(type:number){
  if(type===BUILDING_TYPE.wall)return 2;
  if((type>=BUILDING_TYPE.lumber&&type<=BUILDING_TYPE.grain)||type===BUILDING_TYPE.warehouse||type===BUILDING_TYPE.headquarters)return 3;
  if(type===BUILDING_TYPE.catapult||type===BUILDING_TYPE.archer||type===BUILDING_TYPE.flame||type===BUILDING_TYPE.crossbow)return 4;
  return 1;
}

// The usual one-unit melee offset can land inside a flush wall. On a
// blocked face use the real boundary so troops entering through a breach can
// turn along the inside edge without occupying either footprint.
function meleeFrame(building:Building,sites:Building[]){
  const r=building.footprint,frame=contactFrame(r);
  if(building.type===BUILDING_TYPE.wall)return frame;
  let left=frame.x,top=frame.y,right=left+frame.width,bottom=top+frame.height;
  for(const other of sites){
    if(other.type!==BUILDING_TYPE.wall||other.hp<=0)continue;
    const w=other.footprint;
    if(w.x<r.x+r.width&&w.x+w.width>r.x){
      if(w.y+w.height===r.y)top=r.y;
      if(w.y===r.y+r.height)bottom=r.y+r.height;
    }
    if(w.y<r.y+r.height&&w.y+w.height>r.y){
      if(w.x+w.width===r.x)left=r.x;
      if(w.x===r.x+r.width)right=r.x+r.width;
    }
  }
  return {x:left,y:top,width:right-left,height:bottom-top};
}

export class Raid implements Battlefield {
  readonly army:Siege;
  readonly hp:Float64Array;
  readonly targets:Objective[];
  readonly launches:Shot[]=[];
  readonly impacts:Shot[]=[];
  readonly damage:Hit[]=[];
  private readonly casualties:Casualty[]=[];
  private readonly routes=new Map<number,Routes>();
  private readonly goals:Int32Array;
  private readonly ready:Int32Array;
  // Zero while idle or cooling down, otherwise the next shot number (1-based).
  private readonly pulses:Uint16Array;
  private readonly towers:number[]=[];
  private readonly pending:Shot[]=[];
  private remainingSites=0;
  private dirty=true;
  private revision=0;
  get routeRevision(){return this.dirty?undefined:this.revision;}
  obstacles:Rect[]=[];
  status:Result='running';
  alive:number;

  constructor(readonly input:Scenario,
    private readonly onBuildingHit?:(index:number,amount:number,remaining:number)=>void){
    const hq=input.buildings.findIndex(b=>b.type===BUILDING_TYPE.headquarters);
    if(hq<0)throw Error('缺少主城');
    this.targets=input.buildings.map((b,index)=>{
      const {footprint:r,hp}=b;
      if(!(hp>=0&&Number.isFinite(hp)&&r.width>0&&r.height>0&&r.x>=-1280&&r.y>=-1280&&r.x+r.width<1280&&r.y+r.height<1280))
        throw Error('无效建筑');
      if(b.defense)this.towers.push(index);
      if(hp>0&&b.type!==BUILDING_TYPE.wall)this.remainingSites++;
      const x=r.x+r.width/2,y=r.y+r.height/2;
      return {index,frame:meleeFrame(b,input.buildings),wall:{footprint:r,hp,...sanguoPlacementToIso(x,y),middle:0}};
    });
    this.goals=new Int32Array(input.units.length).fill(-1);
    this.ready=new Int32Array(this.targets.length);
    this.pulses=new Uint16Array(this.targets.length);
    this.hp=Float64Array.from(input.buildings,b=>b.hp);
    this.army=new Siege({units:input.units,wall:this.targets[hq].wall,obstacles:[],cellSize:40,seed:input.seed});
    this.alive=input.units.length;
    if(input.waves){
      this.alive=0;
      this.army.hp.fill(0);
      this.deployDue();
    }
  }

  private nextWave=0;
  private deployed=0;
  private deployDue(){
    const waves=this.input.waves;
    while(waves&&waves[this.nextWave]?.tick===this.army.tick){
      for(const {i,x,y,landing} of waves[this.nextWave++].entries){
        this.army.deploy(i,x,y,landing);
        this.deployed++;this.alive++;
      }
      this.dirty=true;
    }
  }
  reinforce(wave:Wave){
    if(!this.input.waves||this.status!=='running'||wave.tick!==this.army.tick)throw Error('投兵时间无效');
    this.input.waves.push(wave);
    this.advance(0);
    this.deployDue();
  }

  // Select before routing. Measure from the soldier to the closest point
  // of each footprint in ground space, using stable building order for ties.
  private nearestSite(x:number,y:number,group:number,skip?:Set<number>){
    let best=-1,distance=Infinity,preferred=false;
    for(let i=0;i<this.targets.length;i++){
      if(!this.hp[i]||skip?.has(i))continue;
      const b=this.input.buildings[i],category=preference(b.type);
      if(category===2&&group!==2)continue;
      const match=category===group||group===1;
      if(preferred&&!match)continue;
      const r=b.footprint;
      const dx=Math.max(0,r.x-x,x-r.x-r.width),dy=Math.max(0,r.y-y,y-r.y-r.height);
      const d=dx*dx+dy*dy;
      if((match&&!preferred)||d<distance){best=i;distance=d;preferred=match;}
    }
    return best;
  }

  order(x:number,y:number,group=1,actor=-1):Objective|undefined{
    let goal=actor>=0?this.goals[actor]:-1;
    // Finish this step against the same obstacle snapshot. Survivors on
    // another front can still strike while a destroyed objective is retired.
    if(goal>=0&&!this.hp[goal]&&this.dirty)return;
    if(goal<0||!this.hp[goal])goal=this.nearestSite(x,y,group);
    let skip:Set<number>|undefined;
    while(goal>=0){
      if(actor>=0)this.goals[actor]=goal;
      const target=this.targets[goal],f=target.frame;
      if(x>=f.x&&x<=f.x+f.width&&y>=f.y&&y<=f.y+f.height)return target;
      let routes=this.routes.get(goal);
      if(!routes)this.routes.set(goal,routes=new Routes(goal,this.input.buildings));
      const order=routes.order(x,y,this.hp,this.army,this.targets,actor);
      if(order)return this.hp[order.index]?order:undefined;
      // Destruction invalidates every field at the start of the next tick.
      if(this.dirty)return;
      // A solid enclosure of non-wall buildings cannot be breached.
      (skip??=new Set()).add(goal);
      goal=this.nearestSite(x,y,group,skip);
    }
  }

  private hurt(index:number,amount:number){
    if(!this.hp[index])return;
    this.hp[index]=Math.max(0,this.hp[index]-amount);
    if(!this.hp[index]){
      if(this.input.buildings[index].type!==BUILDING_TYPE.wall)this.remainingSites--;
      this.dirty=true;
    }
  }

  private fallen(actor:number){
    const a=this.army;
    this.alive--;
    this.casualties.push({actor,tick:a.tick,x:a.x[actor],y:a.y[actor]});
  }

  hit(index:number,actor:number,amount:number){
    this.hurt(index,amount);
    this.onBuildingHit?.(index,amount,this.hp[index]);
    if(this.input.units[actor].kind===5){
      this.army.hp[actor]=0;
      this.fallen(actor);
      if(this.input.buildings[index].type!==BUILDING_TYPE.wall)return this.hp[index];
      for(const b of this.targets){
        if(b.index===index||this.hp[b.index]<=0||this.input.buildings[b.index].type!==BUILDING_TYPE.wall)continue;
        const r=b.wall.footprint,dx=this.army.groundX[actor]-r.x,dy=this.army.groundY[actor]-r.y;
        const d=dx*dx+dy*dy;
        if(d<3600)this.hurt(b.index,Math.round(amount*(1-d/3600)));
      }
    }
    return this.hp[index];
  }

  private nearest(source:number,range:number){
    const a=this.army,wall=this.targets[source].wall;
    let victim=-1,best=range**2;
    for(let i=0;i<a.hp.length;i++){
      if(a.hp[i]<=0)continue;
      const d=(a.x[i]-wall.x)**2/2+2*(a.y[i]-wall.y)**2;
      if(d<best){best=d;victim=i;}
    }
    return victim;
  }

  private endBurst(source:number,recovery:number){
    this.pulses[source]=0;
    this.ready[source]=this.army.tick+recovery+1;
  }

  private defend(){
    const a=this.army,tick=a.tick;
    for(const source of this.towers){
      if(!this.hp[source]||this.ready[source]>tick)continue;
      const spec=this.input.buildings[source].defense!,wall=this.targets[source].wall;
      const victim=this.nearest(source,spec.range);
      if(victim<0){
        if(spec.burst&&this.pulses[source])this.endBurst(source,spec.burst.recovery);
        continue;
      }
      // The acquisition step counts toward the first firing interval. A
      // switch between live targets never restarts the pulse clock.
      if(spec.burst&&!this.pulses[source]){
        this.pulses[source]=1;
        this.ready[source]=tick+spec.rate-1;
        if(this.ready[source]>tick)continue;
      }
      this.ready[source]=tick+spec.rate;
      if(spec.burst){
        if(this.pulses[source]===spec.burst.shots)this.endBurst(source,spec.burst.recovery);
        else this.pulses[source]++;
      }
      const best=(a.x[victim]-wall.x)**2/2+2*(a.y[victim]-wall.y)**2;
      const flight=spec.speed>0?Math.ceil(Math.sqrt(best)/spec.speed):0;
      const shot={source,victim,tick,arrival:tick+(spec.lift??0)+flight,x:a.x[victim],y:a.y[victim]};
      this.launches.push(shot);
      this.pending.push(shot);
    }
    let keep=0;
    for(const shot of this.pending){
      if(shot.arrival>tick){this.pending[keep++]=shot;continue;}
      const i=shot.victim;
      if(a.hp[i]<=0)continue;
      const {splash,damage,burst,range}=this.input.buildings[shot.source].defense!;
      const impact={...shot,x:a.x[i],y:a.y[i],victims:0};
      this.impacts.push(impact);
      for(let j=splash?0:i;j<(splash?a.hp.length:i+1);j++){
        if(a.hp[j]<=0)continue;
        if(i!==j&&(a.groundX[j]-a.groundX[i])**2+(a.groundY[j]-a.groundY[i])**2>splash*splash)continue;
        impact.victims++;
        a.hp[j]=Math.max(0,a.hp[j]-damage);
        if(!a.hp[j])this.fallen(j);
      }
      if(burst&&this.pulses[shot.source]&&!a.hp[i]&&this.nearest(shot.source,range)<0)
        this.endBurst(shot.source,burst.recovery);
    }
    this.pending.length=keep;
  }

  advance(steps:number){
    this.launches.length=this.impacts.length=this.damage.length=this.casualties.length=0;
    for(let n=0;n<steps&&this.status==='running';n++){
      if(this.dirty){
        for(const [id,routes] of this.routes){
          if(this.hp[id]>0)routes.stale=true;
          else this.routes.delete(id);
        }
        this.obstacles=this.targets.filter(t=>this.hp[t.index]>0).map(t=>t.wall.footprint);
        this.revision++;
        this.dirty=false;
      }
      for(const event of this.army.step(this))this.damage.push(event);
      this.defend();
      if(this.input.waves)this.deployDue();
      if(!this.remainingSites)this.status='victory';
      else if(!this.alive&&(!this.input.waves||this.deployed===this.input.units.length))this.status='defeat';
      else if(this.army.tick>=this.input.limit)this.status='timeout';
    }
  }

  snapshot(){
    const a=this.army,units=new Float32Array(a.hp.length*7);
    for(let i=0,j=0;i<a.hp.length;i++){
      units[j++]=a.x[i];units[j++]=a.y[i];units[j++]=a.dx[i];units[j++]=a.dy[i];
      units[j++]=a.hp[i];units[j++]=a.attacking[i];units[j++]=a.cooldown[i];
    }
    return {units,buildings:this.hp.slice(),alive:this.alive,tick:a.tick,status:this.status,
      launches:this.launches.slice(),impacts:this.impacts.slice(),damage:this.damage.slice(),casualties:this.casualties.slice()};
  }
}
export type Snapshot=ReturnType<Raid['snapshot']>;
