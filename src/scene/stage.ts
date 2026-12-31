import {images} from '../assets/images';
import {MAX_STEPS_PER_BATCH} from '../core/time';
import type {Work} from '../render/building-work-status';
import type {Wave} from '../battle/deploy';
import type {YardBounds} from '../core/geometry';
import {Art,BattleView} from './view';
import {CITY_ZOOM} from './buildings';
import {STEP_MS,type Scenario,type Snapshot} from '../battle/raid';
import {BattleSession,type Command,type Frame} from '../battle/session';
import {CanvasWorld} from '../render/world-renderer';
import type {PixiBattleRenderer} from '../render/pixi-battle-renderer';
import {sanguoFootprintCenter,sanguoPlacementFromIso as ground,sanguoPlacementToIso as iso} from '../core/geometry';
import {RESOURCE_IDS} from '../core/ids';
import type {Rect,Point} from '../battle/contact';

export class Stage {
  private readonly observer=new ResizeObserver(()=>this.resize());
  private resetClock=()=>{this.last=0;this.next=0;};
  private animationFrame?:number;
  private disposed=false;
  private art=new Art();
  private rings:HTMLImageElement[]=[];
  private view?:BattleView;
  private gpu?:PixiBattleRenderer;
  private cpu?:CanvasRenderingContext2D;
  private layer=document.createElement('canvas');
  private fx=this.layer.getContext('2d')!;
  private job?:Worker;
  private engine?:BattleSession;
  private busy=false;
  private holding=false;
  zone?:Point&{diameter:number;valid:boolean};
  get health(){return this.view?.frame?.buildings;}
  screen(p:Point){
    const v=iso(p.x,p.y);
    return {x:this.layer.width/2+this.zoom*(v.x-this.cx),y:this.layer.height/2-40+this.zoom*(v.y-this.cy)};
  }
  thumbnail(type:number,level=1,card=true){return this.art.city.thumbnail(type,level,card);}
  place(type:number,index:number,rect:Rect,valid:boolean,bounds:YardBounds){
    this.outline={...rect,valid};
    this.view?.place(type,index,rect,valid,bounds);
  }
  cancelPlacement(){
    this.outline=undefined;
    this.view?.cancelPlacement();
  }
  async hold(){
    this.holding=true;
    while(this.busy)await new Promise(requestAnimationFrame);
    const frame=this.view?.frame;
    if(!frame||frame.status!=='running')throw Error('战斗已结束');
    return frame.tick;
  }
  resume(){this.holding=false;this.last=0;}
  reinforce(wave:Wave){
    this.view!.scene.waves!.push(wave);
    this.send({wave});
  }
  private tail=0;
  private last=0;
  private bank=0;
  private next=0;
  private final=false;
  private cx=0;
  private cy=0;
  private down?:Point;
  private dragging=false;
  private effects:HTMLAudioElement[]=[];
  private audioStep=0;
  private idleStart=0;
  private generation=0;
  private probe?:Point;
  private overview=false;
  get zoom(){return this.overview?CITY_ZOOM.overview:CITY_ZOOM.normal;}
  get zoomedOut(){return this.overview;}
  set zoomedOut(value:boolean){this.overview=value;this.clearInspection();}
  muted=false;
  onSelect:(index:number,p:Point)=>void=()=>{};
  onProgress:(snapshot:Snapshot)=>void=()=>{};
  onEnd:(snapshot:Snapshot)=>void=()=>{};
  onError:(error:Error)=>void=()=>{};
  onHover:(p:Point)=>void=()=>{};
  outline?:Rect&{valid:boolean};
  constructor(private field:HTMLElement){
    field.append(this.layer);
    this.observer.observe(field);
    document.addEventListener('visibilitychange',this.resetClock);
    field.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      this.clearInspection();
      this.down={x:e.clientX,y:e.clientY};this.dragging=false;
      field.setPointerCapture(e.pointerId);
    };
    field.onpointermove=e=>{
      if(!e.isPrimary)return;
      if(!this.down||!field.hasPointerCapture(e.pointerId)){
        const point=this.point(e.clientX,e.clientY);
        if(this.view?.canInspect&&!this.pan&&e.pointerType!=='touch')this.probe=point;
        this.onHover(point);return;
      }
      const x=e.clientX-this.down.x,y=e.clientY-this.down.y;
      if(!this.dragging&&Math.hypot(x,y)<4)return;
      this.pan=undefined;this.dragging=true;
      this.cx=Math.max(-1200,Math.min(1200,this.cx-x/this.zoom));
      this.cy=Math.max(-670,Math.min(670,this.cy-y/this.zoom));
      this.down={x:e.clientX,y:e.clientY};
      this.onHover(this.point(e.clientX,e.clientY));
    };
    field.onpointerup=e=>{
      if(!this.down||!field.hasPointerCapture(e.pointerId))return;
      this.down=undefined;
      if(this.dragging||!this.view)return;
      const p=this.point(e.clientX,e.clientY);
      if(this.view.scene.units.length){this.onSelect(-1,p);return;}
      let index=this.hitSite(p),depth=-Infinity;
      if(index>=0||this.outline){this.onSelect(index,p);return;}
      this.view.sites.forEach((site,i)=>{
        const r=this.view!.scene.buildings[i].footprint;
        if(p.x>=r.x&&p.y>=r.y&&p.x<=r.x+r.width&&p.y<=r.y+r.height&&site.depth>depth){
          depth=site.depth;index=i;
        }
      });
      this.onSelect(index,p);
    };
    field.onpointercancel=()=>{this.down=undefined;this.zone=undefined;this.clearInspection();};
    field.onpointerleave=()=>{if(!this.down)this.zone=undefined;this.clearInspection();};
  }
  private clearInspection(){this.probe=undefined;this.view?.inspect(-1);}
  private hitSite(p:Point){
    let index=-1,depth=-Infinity;
    const screen=iso(p.x,p.y);
    this.view!.sites.forEach((site,i)=>{
      if(site.depth>depth&&this.art.city.hit(site,screen)){depth=site.depth;index=i;}
    });
    return index;
  }
  point(x:number,y:number){
    return ground((x-this.layer.width/2)/this.zoom+this.cx,(y-this.layer.height/2+40)/this.zoom+this.cy);
  }
  private pan?:{from:Point;to:Point;start:number;duration:number};
  focus(rect:Rect,duration:number){
    this.clearInspection();
    this.pan={from:{x:this.cx,y:this.cy},to:sanguoFootprintCenter(rect),start:performance.now(),duration};
  }
  center(){this.pan=undefined;this.cx=0;this.cy=0;}
  private fallback=()=>{
    this.gpu?.canvas.remove();this.gpu=undefined;
    const canvas=document.createElement('canvas');this.field.prepend(canvas);
    this.cpu=canvas.getContext('2d')!;
    this.resize();
  };
  private resize(){
    const w=this.field.clientWidth,h=this.field.clientHeight;
    if(w<1||h<1)return;
    for(const canvas of [this.layer,this.cpu?.canvas]){
      if(canvas&&(canvas.width!==w||canvas.height!==h)){canvas.width=w;canvas.height=h;}
    }
    if(this.gpu&&(this.gpu.canvas.width!==w||this.gpu.canvas.height!==h))this.gpu.resize(w,h);
  }
  async load(progress?:(fraction:number)=>void){
    const renderer=import('../render/pixi-battle-renderer').then(m=>m.createPixiBattleRenderer());
    const rings=images.group(['/bym-original/embedded/shapes/1634.svg','/bym-original/embedded/shapes/1635.svg']);
    let gpu:PixiBattleRenderer|undefined;
    try{
      [this.rings,gpu]=await Promise.all([rings,renderer,this.art.load(progress)]);
    }catch(error){
      // Release a renderer that finishes loading after a failed art request.
      void renderer.then(loaded=>loaded?.dispose(),()=>{});
      throw error;
    }
    if(this.disposed){gpu?.dispose();return;}
    // Context loss can precede the end of asset loading and handler registration.
    if(gpu?.active){
      this.gpu=gpu;
      this.field.prepend(gpu.canvas);gpu.onFallback=this.fallback;
    }else this.fallback();
    this.resize();
  }
  async prepareCity(progress?:(fraction:number)=>void){
    const view=this.view!;
    const upload=this.gpu?(pixels:HTMLCanvasElement)=>this.gpu?.prepareSprite(pixels):undefined;
    await this.art.city.prewarm(view.sites,progress,upload);
    // Overview exposes more map tiles. Visit them under the loading overlay
    // without changing the camera, then present the actual starting view.
    if(this.gpu&&!this.zoomedOut)this.paint(CITY_ZOOM.overview);
    this.paint();
  }
  beginRendering(){
    // No animation or battle time elapses while the cache is being filled.
    if(this.disposed||this.animationFrame!==undefined)return;
    this.idleStart=performance.now();
    this.animationFrame=requestAnimationFrame(this.loop);
  }
  private close(){
    this.probe=undefined;this.pan=undefined;this.generation++;
    this.job?.terminate();this.job=undefined;this.engine=undefined;
    this.busy=false;this.last=this.tail=this.bank=this.next=this.audioStep=0;
    this.final=false;this.outline=undefined;this.zone=undefined;this.holding=false;
    for(const audio of this.effects)audio.pause();
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    if(this.animationFrame!==undefined)cancelAnimationFrame(this.animationFrame);
    this.observer.disconnect();
    document.removeEventListener('visibilitychange',this.resetClock);
    const field=this.field;
    field.onpointerdown=field.onpointermove=field.onpointerup=null;
    field.onpointercancel=field.onpointerleave=null;
    this.close();
    this.view=undefined;
    this.layer.remove();
    this.cpu?.canvas.remove();
    this.gpu?.canvas.remove();
    this.gpu?.dispose();
    this.gpu=undefined;
  }
  updateStock(resources:Record<string,number>,bounds:YardBounds){
    if(!this.view)return;
    this.view.setYard(bounds);
    this.art.city.updateStock(resources,this.view.sites);
  }
  city(buildings:Scenario['buildings'],resources:Record<string,number>,work:Map<number,Work>,epoch:number,bounds?:YardBounds){
    this.close();
    for(const k of RESOURCE_IDS)Object.assign(this.art.city.resources,{[k]:resources[k],[k+'max']:resources[k+'max']});
    const scene={buildings,units:[],limit:0,seed:1};
    this.view=new BattleView(scene,this.art,work,epoch);
    if(bounds)this.view.setYard(bounds);
    this.view.accept({tick:0,status:'running',alive:0,units:new Float32Array(),buildings:Float64Array.from(buildings,b=>b.hp),
      launches:[],impacts:[],casualties:[],damage:[]});
    this.idleStart=performance.now();
  }
  start(scene:Scenario,bounds?:YardBounds){
    this.close();if(!scene.waves)this.center();
    this.view=new BattleView(scene,this.art);
    if(bounds)this.view.setYard(bounds);
    const generation=this.generation;
    const fallback=()=>{
      if(this.generation!==generation||this.engine)return;
      this.job?.terminate();this.job=undefined;
      // Replay only computation, not effects or settlement, up to the last
      // presented tick. A mid-flight command can then be re-issued exactly.
      const last=this.view?.frame?.tick??0;
      this.engine=new BattleSession();
      const first=this.engine.handle({start:scene});
      for(let tick=0;tick<last;tick+=MAX_STEPS_PER_BATCH){
        this.engine.handle({steps:Math.min(last-tick,MAX_STEPS_PER_BATCH)});
      }
      if(!this.view?.frame)this.accept(first);
      else {this.busy=false;this.bank+=this.inFlight*STEP_MS;this.inFlight=0;}
    };
    try{
      const job=this.job=new Worker(new URL('./raid-worker.ts',import.meta.url),{type:'module',name:'siege'});
      job.onmessage=({data}:MessageEvent<Frame>)=>{
        if(this.job!==job||this.generation!==generation)return;
        if('error' in data){this.close();this.onError(Error(data.error));return;}
        this.accept(data);
      };
      job.onmessageerror=fallback;
      job.onerror=e=>{e.preventDefault();fallback();};
      this.send({start:scene});
    }catch{fallback();}
  }
  private inFlight=0;
  private send(data:Command){
    this.busy=true;this.inFlight='steps' in data?data.steps:0;
    if(this.job)this.job.postMessage(data);
    else this.accept(this.engine!.handle(data));
  }
  private accept(s:Snapshot){
    this.busy=false;this.inFlight=0;
    this.view!.accept(s);this.onProgress(s);
    if(!this.muted&&s.damage.length&&s.tick>=this.audioStep){
      this.audioStep=s.tick+4;
      const a=this.effects.find(a=>a.paused||a.ended)??(this.effects.length<8?new Audio():null);
      if(a){
        if(!this.effects.includes(a))this.effects.push(a);
        const hit=s.damage[0];
        a.src='/bym-original/assets/sounds/attacksounds/sound_hit'+hit.sound+'.mp3';a.volume=hit.volume;
        void a.play().catch(()=>{});
      }
    }
    if(s.status!=='running'){this.job?.terminate();this.job=undefined;}
  }
  private paint(zoom=this.zoom):void{
    const {layer,fx,gpu}=this;
    const x=layer.width/2-zoom*this.cx,y=layer.height/2-40-zoom*this.cy;
    for(const c of [this.cpu,fx]){
      if(!c)continue;
      c.resetTransform();
      c.clearRect(0,0,layer.width,layer.height);
      c.setTransform(zoom,0,0,zoom,x,y);
    }
    gpu?.begin(zoom,x,y);
    const field=gpu??new CanvasWorld(this.cpu!);
    // Pointer events can arrive much faster than presentation. Hit test once
    // per rendered frame, and never traverse city masks during a battle.
    if(this.probe){
      if(this.view!.canInspect)this.view!.inspect(this.hitSite(this.probe));
      this.probe=undefined;
    }
    this.view!.draw(field,fx,true,this.tail);
    gpu?.end();
    // Context loss or a failed submit may have replaced the backend. The
    // CPU frame uses the same snapshot, without advancing the simulation.
    if(gpu&&!this.gpu&&this.cpu)return this.paint(zoom);
    const zone=this.zone;
    if(zone){
      const width=zone.diameter*1.2,height=width*.5;
      fx.drawImage(this.rings[zone.valid?0:1],zone.x-width/2,zone.y-height/2,width,height);
    }
  }
  private loop=(t:number)=>{
    if(this.disposed)return;
    this.animationFrame=requestAnimationFrame(this.loop);
    if(document.hidden||!this.view?.frame)return;
    try{
      const view=this.view,elapsed=this.last?t-this.last:0;
      this.last=t;
      const battle=view.scene.units.length>0;
      if(!battle)view.frame.tick=Math.max(0,Math.floor((t-this.idleStart)/STEP_MS));
      else if(view.frame.status==='running'){
        if(!this.holding)this.bank+=elapsed;
        if(!this.holding&&!this.busy&&this.bank>=STEP_MS){
          const steps=Math.min(MAX_STEPS_PER_BATCH,Math.floor(this.bank/STEP_MS));
          this.bank-=steps*STEP_MS;
          this.send({steps});
        }
      }else if(!this.final){
        this.tail=Math.min(200,this.tail+elapsed/STEP_MS);
        if(this.tail===200){this.final=true;this.onEnd(view.frame);}
      }
      if(t+.25>=this.next&&this.view===view){
        const period=1000/(battle?60:40);
        this.next=this.next&&t-this.next<period?this.next+period:t+period;
        if(this.pan){
          const {from,to,start,duration}=this.pan;
          const fraction=Math.max(0,Math.min(1,(t-start)/duration));
          const eased=1-(1-fraction)**2;
          this.cx=from.x+(to.x-from.x)*eased;
          this.cy=from.y+(to.y-from.y)*eased;
          if(fraction===1)this.pan=undefined;
        }
        this.paint();
      }
    }catch(e){
      this.close();
      this.view=undefined;
      this.onError(e as Error);
    }
  };
}
