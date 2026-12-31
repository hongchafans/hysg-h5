import type {Projectile} from '../render/effect-state';
import {images} from '../assets/images';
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
import {CATAPULT_ASSEMBLY,CATAPULT_IMPACT_ART,catapultImpactFrame,prepareCatapultEffectArt} from '../render/catapult-effect-art';
import {BuildingDamageSmoke,DAMAGE_SMOKE_ART,prepareDamageSmokeArt} from '../render/building-damage-smoke';
import {destructionPose,destructionFrame,BUILDING_DESTRUCTION_ART,prepareDestructionArt} from '../render/building-destruction-effects';
import {RocketFlameAttacks,ROCKET_FLAME_ATTACK,ROCKET_FLAME_ART,ROCKET_GROUND_FLAME_ART as ground,rocketFlamePose,rocketGroundFlamePose,
  rocketResidualFrame,prepareRocketFlameArt,prepareRocketGroundFlameArt} from '../render/rocket-flame';
import {prepareRocketAfterglowArt} from '../render/rocket-afterglow-art';
import {prepareRocketEdgeShadow} from '../render/rocket-edge-shadow';
import {RocketContactTrails} from '../render/rocket-contact-trails';
import type {CityArt} from './buildings';
import type {BuildingView} from '../render/building-view';

type Context=CanvasRenderingContext2D;
type Point={x:number;y:number};
const make=(width:number,height:number)=>Object.assign(document.createElement('canvas'),{width,height});

export class EffectArt {
  archer=new ArcherEffectArt();
  stone!:ReturnType<typeof prepareCatapultEffectArt>;
  smoke!:ReturnType<typeof prepareDamageSmokeArt>;
  fire!:ReturnType<typeof prepareDestructionArt>;
  flame!:NonNullable<ReturnType<typeof prepareRocketEdgeShadow>>;
  async load(){
    const sources=[CATAPULT_ASSEMBLY.ball,CATAPULT_IMPACT_ART.url,DAMAGE_SMOKE_ART.url,
      BUILDING_DESTRUCTION_ART.url,ROCKET_FLAME_ART.url,ground.url,ground.trailArt.url];
    const [ball,impact,haze,fire,beam,contact,trail]=await images.group(sources);
    const density=Math.max(1,Math.min(2,globalThis.devicePixelRatio||1));
    this.stone=prepareCatapultEffectArt(ball,impact,density,make);
    this.smoke=prepareDamageSmokeArt(haze,density,make);
    this.fire=prepareDestructionArt(fire,density,make);
    this.flame=prepareRocketEdgeShadow(prepareRocketFlameArt(beam,density,make),
      prepareRocketGroundFlameArt(contact,density,make),prepareRocketAfterglowArt(trail,density,make),make)!;
    images.release(sources);
    await this.archer.preload();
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
      const {source:r,dx,dy}=hit.frame,k=ARCHER_ART_SCALE;
      c.drawImage(hit.image,r.x,r.y,r.width,r.height,p.x+dx*k,p.y+dy*k,r.width*k/4,r.height*k/4);
    }));
  readonly bolts=new SanguoCrossbowEffects(this.state,kind=>
    this.surface<Parameters<CrossbowSurface['paint']>>((c,p,a,t,seed,distance)=>{
      if(kind==='arrow')drawCrossbowBolt(c,p,a,t,seed,distance);
      else drawCrossbowImpact(c,p,t,seed);
    }));
  readonly stones=new SanguoCatapultEffects(this.state,kind=>
    this.surface<Parameters<CatapultSurface['paint']>>((c,p,_,age,mouth)=>{
      const art=this.art.stone;
      if(kind==='impact'){
        const i=catapultImpactFrame(age);
        if(i>=0)c.drawImage(art.frames[i],p.x-art.impactWidth*.5,p.y-art.impactHeight*CATAPULT_IMPACT_ART.anchorY,art.impactWidth,art.impactHeight);
        return;
      }
      const w=art.stoneWidth,h=art.stoneHeight;
      c.translate(p.x-w/2,p.y-h/2);
      if(mouth){
        c.beginPath();c.moveTo(-1,-1000);c.lineTo(w+1,-1000);
        for(let x=w+1;x>=-1;x-=.2){
          const u=(p.x-w/2+x-mouth.cx)/mouth.rx;
          c.lineTo(x,mouth.cy-p.y+h/2+mouth.ry*Math.sqrt(Math.max(0,1-u*u)));
        }
        c.closePath();c.clip();
      }
      c.drawImage(art.stone,0,0,w,h);
    }));
  readonly smoke=new BuildingDamageSmoke(this.state,size=>this.surface((c,p:Point,frame:number,opacity:number)=>{
    const a=this.art.smoke[size];c.globalAlpha=opacity;c.drawImage(a.frames[frame],p.x-a.width/2,p.y-a.height,a.width,a.height);
  }));
  private readonly bursts=new Map<BuildingView,{pose:ReturnType<typeof destructionPose>;born:number}>();
  hasBurst(site:BuildingView){return this.bursts.has(site);}
  drawBurst(c:WorldRenderer,site:BuildingView,tick:number){
    const burst=this.bursts.get(site);
    if(!burst)return;
    const {pose,born}=burst,frame=destructionFrame(pose,(tick-born)*STEP_MS);
    if(frame>=BUILDING_DESTRUCTION_ART.frames){this.bursts.delete(site);return;}
    const set=this.art.fire[pose.size];
    const image=frame<0?set.intro:set.frames[frame];
    if(image)c.sprite(image,{x:pose.x,y:pose.y,width:pose.w,height:pose.h});
  }
  readonly trails=new RocketContactTrails(this.state,()=>this.surface((c,p:Point&{flowFrame:number;bornFrame:number;isFinal:boolean},scale:number,alpha:number,t:number)=>{
    const i=rocketResidualFrame(p.flowFrame,p.bornFrame,this.state.now/25,t,p.isFinal);
    const w=ground.cacheWidth*scale,h=ground.cacheHeight*ground.heightScale*scale;
    c.globalAlpha=alpha;c.drawImage(this.art.flame.residual[i],p.x-w*ground.anchorX,p.y-h*ground.anchorY,w,h);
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
        c.drawImage(this.art.flame.beam[beam.frame],0,0,beam.length,beam.width);c.restore();
      }
      if(end?.height)c.drawImage(this.art.flame.fire[end.frame],end.x,end.y,end.width,end.height);
    }
    for(const render of this.draws)render(c);
    if(!showNumbers)c.save();
    if(!showNumbers)c.globalAlpha=0;
    this.batch.update(c);
    if(!showNumbers)c.restore();
  }
}
