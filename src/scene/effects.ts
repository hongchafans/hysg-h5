import type {Projectile} from '../render/effect-state';
import {images} from '../assets/images';
import {BUILDING} from '../core/ids';
import {effectTiles,effectDensity,effectUrl,paintTile,type Tile} from '../assets/effect-sheet';
import type {WorldRenderer} from '../render/world-renderer';
import {STEP_MS,type Scenario,type Shot,type Snapshot} from '../battle/raid';
import {CombatNumberAvoidance} from '../render/combat-number-avoidance';
import {CombatNumberBatch} from '../render/combat-number-batch';
import {SanguoCombatPresentation} from '../render/sanguo-combat-presentation';
import {SanguoArcherEffects,type ArcherSurface} from '../render/archer-attack-effects';
import {ArcherEffectArt,archerImpactFrame,ARCHER_ART_SCALE} from '../render/archer-projectile-art';
import {SanguoCrossbowEffects,type CrossbowSurface} from '../render/crossbow-attack-effects';
import {drawCrossbowBolt,drawCrossbowImpact} from '../render/crossbow-effect-art';
import {SanguoCatapultEffects,type CatapultSurface} from '../render/catapult-attack-effects';
import {CATAPULT_STONE_HEIGHT,CATAPULT_IMPACT_ART,catapultImpactFrame} from '../render/catapult-effect-art';
import {BuildingDamageSmoke,DAMAGE_SMOKE_ART} from '../render/building-damage-smoke';
import {destructionPose,destructionFrame,BUILDING_DESTRUCTION_ART,DESTRUCTION_WIDTHS} from '../render/building-destruction-effects';
import {RocketFlameAttacks,ROCKET_FLAME_ATTACK,ROCKET_FLAME_ART,ROCKET_GROUND_FLAME_ART as ground,rocketFlamePose,rocketGroundFlamePose,
  rocketResidualFrame} from '../render/rocket-flame';
import {RocketContactTrails} from '../render/rocket-contact-trails';
import type {CityArt} from './buildings';
import type {BuildingView} from '../render/building-view';

type Context=CanvasRenderingContext2D;
type Point={x:number;y:number};
// Burst frames are drawn by both Pixi and Canvas. Give each its own texture
// boundary so that filtering a fractional destination cannot sample its neighbour.
async function burstFrames(key:string){
  const a=BUILDING_DESTRUCTION_ART;
  const density=effectDensity();
  const tiles=await effectTiles(key,a.frames,a.columns,density);
  const frames=tiles.map(tile=>{
    const {width,height}=tile.source;
    const canvas=Object.assign(document.createElement('canvas'),{width,height});
    paintTile(canvas.getContext('2d')!,tile,0,0,width,height);
    return canvas;
  });
  images.release([effectUrl(key,density)]);
  return frames;
}
export class EffectArt {
  archer=new ArcherEffectArt();
  stone!:Tile;
  impacts!:Tile[];
  smoke!:{width:number;height:number;frames:Tile[]}[];
  fire!:HTMLCanvasElement[][];
  hq!:HTMLCanvasElement[];
  intro!:Tile;
  flame!:{beam:Tile[];fire:Tile[];residual:Tile[]};
  private smokeReady?:Promise<void>;
  loadSmoke(){
    if(!this.smokeReady)this.smokeReady=this.loadSmokeSheets().catch(error=>{this.smokeReady=undefined;throw error;});
    return this.smokeReady;
  }
  private async loadSmokeSheets(){
    const a=DAMAGE_SMOKE_ART;
    this.smoke=await Promise.all(a.widths.map(async(width,i)=>({
      width,height:width*a.frameHeight/a.frameWidth,frames:await effectTiles('smoke-'+i,a.frames,a.columns)
    })));
  }
  // Cache each family separately. After a partial load, visiting a different
  // town adds its towers without rebuilding the shared destruction frames.
  private readonly groups=new Map<string,Promise<void>>();
  private once(key:string,load:()=>Promise<void>){
    const previous=this.groups.get(key);
    if(previous)return previous;
    const task=load().catch(error=>{this.groups.delete(key);throw error;});
    this.groups.set(key,task);
    return task;
  }
  async load(progress?:(fraction:number)=>void,towers?:readonly number[]){
    const tasks:{ready:Promise<void>;weight:number}[]=[];
    const add=(key:string,weight:number,load:()=>Promise<void>)=>tasks.push({ready:this.once(key,load),weight});
    const uses=(type:number)=>!towers||towers.includes(type);
    add('destruction',3,async()=>{
      this.fire=await Promise.all(DESTRUCTION_WIDTHS.map((_,i)=>burstFrames('break-'+i)));
    });
    add('headquarters',2,async()=>{this.hq=await burstFrames('headquarters');});
    add('shards',1,async()=>{[this.intro]=await effectTiles('shards',1,1);});
    add('smoke',1,()=>this.loadSmoke());
    if(uses(BUILDING.archer))add('archer',1,()=>this.archer.preload());
    if(uses(BUILDING.catapult))add('catapult',1,async()=>{
      const a=CATAPULT_IMPACT_ART;
      [[this.stone],this.impacts]=await Promise.all([effectTiles('stone',1,1),effectTiles('impact',a.frames,a.columns)]);
    });
    if(uses(BUILDING.flame))add('flame',10,async()=>{
      const beam=ROCKET_FLAME_ART,trail=ground.trailArt;
      const [sweep,contact,residual]=await Promise.all([
        effectTiles('sweep',beam.frames,beam.columns),effectTiles('fire',ground.frames,ground.columns),
        effectTiles('embers',trail.frames,trail.columns,Math.min(1.5,effectDensity()))
      ]);
      this.flame={beam:sweep,fire:contact,residual};
    });
    const total=tasks.reduce((sum,t)=>sum+t.weight,0);
    let complete=0;
    await Promise.all(tasks.map(async({ready,weight})=>{
      await ready;complete+=weight;progress?.(complete/total);
    }));
  }
}

type Travel={shot:Shot;projectile:Projectile;impact?:Shot;bound?:boolean};
const key=(s:Shot)=>s.source+'/'+s.tick;
function laserFor(site:BuildingView,s:Shot){
  const center={x:site.anchor.x,y:site.depth};
  // Damage has already been applied by the worker. The sweep only reads the launch aim.
  return {origin:center,aim:{x:s.x,y:s.y},elapsed:0,frame:0,height:60};
}

export class Effects {
  private latest?:Snapshot;
  private readonly live:Record<string,Projectile>={};
  private readonly state={now:0,projectiles:this.live};
  private readonly traveling=new Map<string,Travel>();
  private readonly lasers=new Map<ReturnType<typeof laserFor>,number>();
  private readonly flames:Array<{beam:ReturnType<typeof rocketFlamePose>;end:ReturnType<typeof rocketGroundFlamePose>}>=[];
  private readonly sweeps=new RocketFlameAttacks();
  private readonly actors;
  private readonly batch=new CombatNumberBatch(new CombatNumberAvoidance(),()=>this.state.now);
  private readonly numbers=new SanguoCombatPresentation(
    (x,y,amount,source,burst)=>this.batch.show(x,y,amount,source,burst));

  // Keep the last pose for stationary frames, pause, zoom or a context switch.
  private readonly draws=new Set<(c:Context)=>void>();
  private readonly wakes=new Set<(c:Context)=>void>();
  private surface<T extends unknown[]>(draw:(ctx:Context,...args:T)=>void,layer=this.draws){
    let state:T|undefined;
    const render=(ctx:Context)=>{if(state){ctx.save();try{draw(ctx,...state);}finally{ctx.restore();}}};
    const hide=()=>{state=undefined;layer.delete(render);};
    return {paint:(...args:T)=>{state=args;layer.add(render);},hide,dispose:hide};
  }
  readonly arrows=new SanguoArcherEffects(this.state,kind=>
    this.surface<Parameters<ArcherSurface['paint']>>((c,p,angle,age,_seed,distance,round)=>{
      if(kind==='arrow'){this.art.archer.drawArrow(c,p.x,p.y,angle,distance);return;}
      if(!round)return;
      const hit=this.art.archer.impact(round,archerImpactFrame(age,round));
      if(!hit)return;
      const {source:r,frame:{source:original,dx,dy}}=hit,k=ARCHER_ART_SCALE;
      c.drawImage(hit.image,r.x,r.y,r.width,r.height,p.x+dx*k,p.y+dy*k,original.width*k/4,original.height*k/4);
    }));
  readonly bolts=new SanguoCrossbowEffects(this.state,kind=>
    this.surface<Parameters<CrossbowSurface['paint']>>((c,p,a,t,seed,distance)=>{
      if(kind==='arrow')drawCrossbowBolt(c,p,a,t,seed,distance);
      else drawCrossbowImpact(c,p,t,seed);
    }));
  readonly stones=new SanguoCatapultEffects(this.state,kind=>
    this.surface<Parameters<CatapultSurface['paint']>>((c,p,_,age,mouth)=>{
      const art=CATAPULT_IMPACT_ART;
      if(kind==='impact'){
        const i=catapultImpactFrame(age);
        const h=art.width*art.frameHeight/art.frameWidth;
        if(i>=0)paintTile(c,this.art.impacts[i],p.x-art.width*.5,p.y-h*art.anchorY,art.width,h);
        return;
      }
      const h=CATAPULT_STONE_HEIGHT,w=h*933/936;
      c.translate(p.x-w/2,p.y-h/2);
      if(mouth){
        c.beginPath();c.moveTo(-1,-1000);c.lineTo(w+1,-1000);
        for(let x=w+1;x>=-1;x-=.2){
          const u=(p.x-w/2+x-mouth.cx)/mouth.rx;
          c.lineTo(x,mouth.cy-p.y+h/2+mouth.ry*Math.sqrt(Math.max(0,1-u*u)));
        }
        c.closePath();c.clip();
      }
      paintTile(c,this.art.stone,0,0,w,h);
    }));
  readonly smoke=new BuildingDamageSmoke(this.state,size=>this.surface((c,p:Point,frame:number,opacity:number)=>{
    const a=this.art.smoke[size];c.globalAlpha=opacity;paintTile(c,a.frames[frame],p.x-a.width/2,p.y-a.height,a.width,a.height);
  }));
  private readonly bursts=new Map<BuildingView,{pose:ReturnType<typeof destructionPose>;born:number}>();
  hasBurst(site:BuildingView){return this.bursts.has(site);}
  drawBurst(c:WorldRenderer,site:BuildingView,tick:number){
    const burst=this.bursts.get(site);
    if(!burst)return;
    const {pose,born}=burst,frame=destructionFrame(pose,(tick-born)*STEP_MS);
    if(frame>=BUILDING_DESTRUCTION_ART.frames){this.bursts.delete(site);return;}
    const image=frame<0?this.art.intro.image:(site.type===14?this.art.hq:this.art.fire[pose.size])[frame];
    if(image)c.sprite(image,{x:pose.x,y:pose.y,width:pose.w,height:pose.h});
  }
  readonly trails=new RocketContactTrails(this.state,()=>this.surface((c,p:Point&{flowFrame:number;bornFrame:number;isFinal:boolean},scale:number,alpha:number,t:number)=>{
    const i=rocketResidualFrame(p.flowFrame,p.bornFrame,this.state.now/25,t,p.isFinal);
    const w=ground.cacheWidth*scale,h=ground.cacheHeight*ground.heightScale*scale;
    c.globalAlpha=alpha;paintTile(c,this.art.flame.residual[i],p.x-w*ground.anchorX,p.y-h*ground.anchorY,w,h);
  },this.wakes));

  constructor(private readonly art:EffectArt,private readonly city:CityArt,private readonly sites:BuildingView[],private scene:Scenario){
    for(const site of sites)this.smoke.register(site);
    this.actors=scene.units.map(u=>({troopId:'C'+u.kind,x:u.x,y:u.y}));
  }

  private at(tick:number){
    this.state.now=tick*STEP_MS;
    this.city.at(this.state.now);
  }

  accept(s:Snapshot){
    this.latest=s;
    for(const shot of s.launches){
      const site=this.sites[shot.source];
      this.at(shot.tick);
      this.city.fire(site,shot);
      if(site.type===25){this.bolts.launch(site,shot);continue;}
      if(site.type===23){
        const laser=laserFor(site,shot);this.sweeps.begin(laser,site);this.lasers.set(laser,shot.tick);continue;
      }
      const start={x:site.anchor.x,y:site.depth};
      const projectile={id:key(shot),flightMs:(shot.arrival-shot.tick)*STEP_MS,origin:start,aim:{x:shot.x,y:shot.y},x:start.x,y:start.y};
      this.traveling.set(projectile.id,{shot,projectile});
      if(site.type===21){
        this.live[projectile.id]=projectile;
        this.arrows.bind(projectile,site);
      }
    }
    for(const hit of s.impacts){
      this.state.now=hit.arrival*STEP_MS;
      const site=this.sites[hit.source],amount=this.scene.buildings[hit.source].defense!.damage;
      const path=this.traveling.get(key(hit));if(path)path.impact=hit;
      this.numbers.damage(amount,site,hit.victims??1);
    }
    for(const event of s.damage){
      this.state.now=event.tick*STEP_MS;
      const actor=this.actors[event.actor];
      actor.x=event.x;actor.y=event.y+5;
      this.numbers.damage(event.amount,actor);
    }
    this.at(s.tick);
    for(let i=0;i<s.buildings.length;i++){
      const site=this.sites[i];
      if(site.health===s.buildings[i])continue;
      site.health=s.buildings[i];
      this.smoke.register(site);
      if(!site.health){
        const pose=destructionPose(site);
        this.bursts.set(site,{pose,born:s.tick});
        this.batch.showDestruction(pose.labelX,pose.labelY,site.maxHealth);
        this.city.destroy(site);
      }
    }
  }

  draw(c:Context,tick:number,showNumbers:boolean){
    this.at(tick);
    for(const [id,travel] of this.traveling){
      const {shot,projectile:p,impact}=travel;
      const catapult=this.sites[shot.source].type===20;
      const delay=this.scene.buildings[shot.source].defense?.lift??0;
      if(catapult&&!travel.bound){
        if(tick<shot.tick+delay)continue;
        this.live[id]=p;
        this.stones.bind(p,this.sites[shot.source]);
        travel.bound=true;
      }
      const t=Math.min(1,Math.max(0,(tick-shot.tick-delay)/Math.max(1,shot.arrival-shot.tick-delay)));
      // Match the same unit snapshot that is drawn beneath the projectiles.
      // Freeze the confirmed impact, never write back into a worker event.
      const j=shot.victim*7,u=this.latest?.units,aim=p.aim;
      if(!impact&&u&&u[j+4]>0){aim.x=u[j];aim.y=u[j+1];}
      if(impact){aim.x=impact.x;aim.y=impact.y;}
      p.progress=t;
      p.x=p.origin.x+(aim.x-p.origin.x)*t;
      p.y=p.origin.y+(aim.y-p.origin.y)*t;
      if(tick<shot.arrival)continue;
      if(impact){
        this.at(impact.arrival);
        if(catapult)this.stones.hit(p,impact);
        else this.arrows.hit(p,impact);
        this.at(tick);
      }
      delete this.live[id];this.traveling.delete(id);
    }
    this.arrows.update();this.bolts.update();this.stones.update();
    this.smoke.update();
    // Queue this frame's beams and columns so a newly handed-off
    // afterglow is drawn immediately, underneath the live fire.
    const flames=this.flames;
    flames.length=0;
    for(const [laser,born] of this.lasers){
      const age=Math.min(ROCKET_FLAME_ATTACK.durationSteps,tick-born);
      if(age===ROCKET_FLAME_ATTACK.durationSteps)this.lasers.delete(laser);
      this.sweeps.step(laser,age-laser.elapsed);
      laser.elapsed=laser.frame=age;
      this.sweeps.endpoint(laser);
      const beam=rocketFlamePose(laser),end=rocketGroundFlamePose(laser);
      flames.push({beam,end});
      if(!end)continue;
      const point={x:end.contactX,y:end.contactY};
      if(end.afterglow)this.trails.finish(laser,point,1,end.opacity,end.afterglowMs,end.afterglowProgress,end.flowFrame);
      else if(end.trailActive)this.trails.capture(laser,point,1,end.opacity,end.trailProgress,end.flowFrame);
    }
    this.trails.update();
    for(const wake of this.wakes)wake(c);
    for(const {beam,end} of flames){
      if(beam&&beam.length>0){
        c.save();c.globalAlpha*=beam.opacity;c.translate(beam.x,beam.y);c.rotate(beam.angle*Math.PI/180);
        paintTile(c,this.art.flame.beam[beam.frame],0,0,beam.length,beam.width);c.restore();
      }
      if(end?.height)paintTile(c,this.art.flame.fire[end.frame],end.x,end.y,end.width,end.height);
    }
    for(const render of this.draws)render(c);
    if(!showNumbers)c.save();
    if(!showNumbers)c.globalAlpha=0;
    this.batch.update(c);
    if(!showNumbers)c.restore();
  }
}
