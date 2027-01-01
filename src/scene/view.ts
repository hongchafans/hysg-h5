import {images} from '../assets/images';
import type {WorldRenderer} from '../render/world-renderer';
import {WorkBar,loadBuildingWorkArt,type Work,type BuildingWorkArt} from '../render/building-work-status';
import {FIELD_SHEETS} from '../assets/troops';
import {FIELD_ATLAS,BEAST_CELL,BEAST_GRID,BEAST_X,BEAST_Y,beastDirection,beastPose,beastPhase} from '../render/field-units';
import {GroundMarks,prepareSplatArt} from './casualties';
import {catalog} from '../catalog';
import {BUILDING,TROOP_IDS} from '../core/ids';
import type {BattleRoster} from '../battle/roster';
import {YardGuides} from '../render/yard-guides';
import {SANGUO_BACKGROUND as ground,courtyardRect} from '../render/sanguo-background';
import {STEP_MS,type Scenario,type Snapshot} from '../battle/raid';
import {starRow,starColumn} from './star-poses';
import {CityArt} from './buildings';
import type {BuildingView} from '../render/building-view';
import type {Rect,YardBounds} from '../core/geometry';
import {PlacementGuides} from '../render/sanguo-footprint';
import {landingHeight} from './landing';
import {EffectArt,Effects} from './effects';
import type {WarehouseResources} from '../warehouse-fill-skins';

type Context=CanvasRenderingContext2D;
const {glide,strike}=FIELD_SHEETS.C13;
const small='/bym-original/embedded/bitmaps/1667_bmp_healthbarsmall_bmp_healthbarsmall.png';
const large='/bym-original/embedded/bitmaps/1704_bmp_healthbarlarge_bmp_healthbarlarge.png';

// SpriteData registration relative to the original 52 x 50 troop surface.
// C13 uses an 80 x 80 sprite with a separate ground contact.
const anchors=[[0,0],[8,14],[19,15],[7,20],[15,21],[11,15],[11,17],[11,17],
  [16,19],[16,13],[15,18],[24,22],[BEAST_X,BEAST_Y],[40,69],[15,14]];

export class Art {
  work!:BuildingWorkArt;
  readonly images=new Map<string,HTMLImageElement>();
  readonly effects=new EffectArt();
  readonly splats=prepareSplatArt();
  readonly city:CityArt;
  constructor(resources:WarehouseResources={}){this.city=new CityArt(resources);}
  private battle?:Promise<void>;
  async loadCity(progress?:(fraction:number)=>void){
    const urls=[ground.url,large];
    let city=0,other=0;
    const report=()=>progress?.(.5*city+.5*other/(urls.length+1));
    const complete=()=>{other++;report();};
    await Promise.all([loadBuildingWorkArt().then(art=>{this.work=art;complete();}),
      this.city.load(value=>{city=value;report();}),...urls.map(async url=>{
      this.images.set(url,await images.load(url));complete();
    })]);
  }
  // Only damaged, surviving buildings emit smoke. A battle can damage any
  // building, so it always waits for these sheets before the first tick.
  async prepareDamage(buildings:Scenario['buildings']){
    if(buildings.some(b=>b.hp>0&&b.hp<(b.maxHp??b.hp)))await this.effects.loadSmoke();
  }
  get hasOverview(){return this.images.has(ground.overview);}
  async loadOverview(){
    if(this.hasOverview)return;
    this.images.set(ground.overview,await images.load(ground.overview));
  }
  loadBattle(progress?:(value:number)=>void,roster?:BattleRoster){
    if(roster)return this.loadCombatSheets(progress,roster);
    if(!this.battle)this.battle=this.loadCombatSheets(progress).catch(error=>{this.battle=undefined;throw error;});
    return this.battle;
  }
  private async loadCombatSheets(progress?:(value:number)=>void,roster?:BattleRoster){
    const urls=[small];
    for(const key of roster?.troops??TROOP_IDS){
      if(key==='C13')urls.push(glide,strike);
      else urls.push(key==='C12'?FIELD_ATLAS:catalog.sprites[key].url);
    }
    let units=0,effects=0;
    const report=()=>progress?.(.35*units/urls.length+.65*effects);
    await Promise.all([this.effects.load(value=>{effects=value;report();},roster?.towers),...urls.map(async url=>{
      this.images.set(url,await images.load(url));
      units++;report();
    })]);
  }
  get(url:string){return this.images.get(url)!;}
}

export class BattleView {
  readonly sites;
  readonly effects:Effects;
  private readonly sprites;
  private nextDrop=0;
  private readonly marks:GroundMarks;
  frame!:Snapshot;
  private work=new Map<number,WorkBar>();
  constructor(readonly scene:Scenario,readonly art:Art,orders:Map<number,Work>=new Map(),private epoch=0){
    for(const [i,w] of orders)this.work.set(i,new WorkBar(w));
    this.marks=new GroundMarks(scene,art.splats,Math.random());
    art.city.at(0);
    this.sites=scene.buildings.map((b,index)=>art.city.mount(b,index));
    this.effects=new Effects(art.effects,art.city,this.sites,scene);
    this.sprites=scene.units.map(u=>{
      const spec=catalog.sprites['C'+u.kind],image=art.get(u.kind===12?FIELD_ATLAS:u.kind===13?glide:spec.url);
      const [ax,ay]=anchors[u.kind];
      return {image,landed:0,w:spec.width,h:Math.min(image.height,spec.height),ax,ay,row:0,phase:u.kind===12?beastPhase(u.id):0};
    });
  }

  private yard?:YardGuides;
  setYard(bounds:YardBounds){
    if(this.yard?.bounds.width!==bounds.width||this.yard.bounds.height!==bounds.height)
      this.yard=new YardGuides(bounds);
  }
  get canInspect(){return !!this.yard&&!this.placement&&!this.scene.units.length;}
  inspect(index:number){
    const b=this.scene.buildings[index];
    const range=b?.type===BUILDING.guard?catalog.buildings[b.type].stats?.[b.level-1]?.range:b?.defense?.range;
    if(this.canInspect&&range&&b.hp>0&&!this.work.has(index))
      this.yard!.over(b.footprint,range,this.frame.tick*STEP_MS);
    else this.yard?.out();
  }

  private readonly guides=new PlacementGuides();
  private placement?:{site:BuildingView;index:number;rect:Rect;valid:boolean};
  place(type:number,index:number,rect:Rect,valid:boolean,bounds:YardBounds){
    const site=this.sites[index]??this.placement?.site??this.art.city.mount({type,level:1,hp:1,footprint:rect});
    site.position(rect.x,rect.y);
    this.setYard(bounds);this.yard!.out();
    this.placement={site,index,rect,valid};
  }
  cancelPlacement(){
    if(this.placement&&this.placement.index>=0){
      const {site,index}=this.placement;
      const r=this.scene.buildings[index].footprint;
      site.position(r.x,r.y);
    }
    this.placement=undefined;
  }

  accept(s:Snapshot){
    const waves=this.scene.waves;
    while(waves&&this.nextDrop<waves.length&&waves[this.nextDrop].tick<=s.tick){
      const wave=waves[this.nextDrop++];
      for(const {i,landing} of wave.entries)this.sprites[i].landed=wave.tick+landing;
    }
    this.marks.accept(s.casualties);
    this.effects.accept(s);this.frame=s;
  }

  draw(c:WorldRenderer,fx:Context,labels=true,tail=0,zoom=1){
    const {units,buildings}=this.frame,tick=this.frame.tick+tail,city=this.art.city;
    city.at(tick*STEP_MS);
    c.layer('ground');
    const terrain=(zoom===.5&&this.art.get(ground.overview))||this.art.get(ground.url);
    c.sprite(terrain,courtyardRect);
    this.yard?.paint(c,tick*STEP_MS);
    this.marks.draw(c,tick);
    const order:number[]=[];
    // The move preview borrows the real animated site. Only its presentation
    // moves, so cancel restores its position without resetting the animation.
    const moving=this.placement;
    if(moving){
      this.scene.buildings.forEach((b,i)=>{
        if(i!==moving.index)this.guides.draw(c,b.footprint,true);
      });
      this.guides.draw(c,moving.rect,moving.valid);
    }
    const opacity=moving ? .5 : 1;
    c.layer('shadows',opacity);
    if(moving&&moving.index<0)city.draw(c,moving.site,'shadow');
    for(const site of this.sites)city.draw(c,site,'shadow');
    for(let i=0;i<this.sites.length;i++){
      if(buildings[i])order.push(~i);
      else {
        // Ruins are ground. Only the flash retains the old building's depth.
        city.draw(c,this.sites[i],'body');
        if(this.effects.hasBurst(this.sites[i]))order.push(~i);
      }
    }
    for(let i=0;i<units.length;i+=7)if(units[i+4]>0)order.push(i);
    c.layer('actors',opacity);
    const depth=(i:number)=>i<0?this.sites[~i].depth:units[i+1];
    order.sort((a,b)=>depth(a)-depth(b));
    for(const i of order){
      if(i<0){
        const site=this.sites[~i];
        if(!site.health){this.effects.drawBurst(c,site,tick);continue;}
        city.draw(c,site,'body');city.draw(c,site,'weapon');continue;
      }
      const sprite=this.sprites[i/7],{image,w,h,ax,ay}=sprite;
      const x=Math.trunc(units[i]),y=Math.trunc(units[i+1]-landingHeight(sprite.landed-tick)),dx=units[i+2],dy=units[i+3];
      const soldier=this.scene.units[i/7];
      if(soldier.kind===12){
        sprite.row=beastDirection(dx,dy,sprite.row);
        const pose=beastPose(this.frame.tick+sprite.phase,!!(dx||dy),!!units[i+5],units[i+6],soldier.delay);
        const tile=pose*8+sprite.row;
        c.sprite(image,{x:x-ax,y:y-ay,width:BEAST_CELL,height:BEAST_CELL},
          {x:tile%BEAST_GRID*BEAST_CELL,y:Math.floor(tile/BEAST_GRID)*BEAST_CELL,width:BEAST_CELL,height:BEAST_CELL});
      }else if(soldier.kind===13){
        const row=sprite.row=starRow(dx,dy,sprite.row);
        const attacking=!!units[i+5];
        const pose=starColumn(this.frame.tick,attacking,units[i+6],soldier.delay);
        c.sprite(this.art.get(attacking?strike:glide),{x:x-ax,y:y-ay,width:80,height:80},{x:pose*80,y:row*80,width:80,height:80});
      }else{
        const angle=(Math.trunc(Math.atan2(dy,dx)*180/Math.PI+360))%360;
        const col=Math.trunc(angle*(soldier.kind===14?1/11.25:1/12));
        // C9 row 1 is invisibility, never a walking frame. Only C14 flaps.
        const row=soldier.kind===14?Math.floor(this.frame.tick%9/3):0;
        c.sprite(image,{x:x-ax,y:y-ay,width:w,height:h},{x:col*w,y:row*h,width:w,height:h});
      }
      const ratio=units[i+4]/soldier.hp;
      if(ratio<1){
        const star=soldier.kind===13;
        const width=star?14:17,height=star?4:5;
        c.sprite(this.art.get(small),{x:Math.round(x-width/2),y:Math.round(y-(star?31:30)),width,height},
          {x:0,y:5*(11-Math.trunc(11*ratio)),width:17,height:5});
      }
    }
    if(moving&&moving.index<0){
      city.draw(c,moving.site,'body');
      city.draw(c,moving.site,'weapon');
    }
    c.layer('foreground');
    this.marks.drawDrops(c,tick);
    this.effects.draw(fx,tick,labels);
    for(const [i,site] of this.sites.entries()){
      const work=this.work.get(i);
      const x=site.anchor.x+site.bar.x,y=site.anchor.y+site.bar.y;
      if(work)work.draw(fx,this.art.work,this.epoch+tick*STEP_MS/1000,x,y);
      if(work?.work.state==='repairing'||!site.health||site.health===site.maxHealth)continue;
      const row=19-Math.trunc(19*site.health/site.maxHealth);
      fx.drawImage(this.art.get(large),0,6*row,51,6,x,y+(work?19:0),51,6);
    }
  }
}
