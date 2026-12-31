import type {NumberSource} from './combat-number';
type Particle={anchor:{x:number;y:number}};
type Size={width:number;height:number};
type Label=Size&{particle:Particle;source:NumberSource;anchorX:number;shiftX?:number;shiftY?:number;group?:object;centerDistance?:number};
export type CompactNumberBurst={group:object;index:number;count:number};
export const DAMAGE_NUMBER_MAX_SHIFT=8;
export const DAMAGE_NUMBER_COMPACT_X_SHIFT=14;
export const DAMAGE_NUMBER_COMPACT_Y_SHIFT=14;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
function overlap(a:{x:number;y:number}&Size,b:{x:number;y:number}&Size):number {
  const width=Math.max(0,Math.min(a.x+a.width/2,b.x+b.width/2)-Math.max(a.x-a.width/2,b.x-b.width/2));
  const height=Math.max(0,Math.min(a.y+a.height/2,b.y+b.height/2)-Math.max(a.y-a.height/2,b.y-b.height/2));
  return width*height;
}

/** Default attacker lanes keep their x offset. Rocket hits get a fresh small
 * birth offset, then keep their own straight float path. No queue or merge. */
export class CombatNumberAvoidance {
  private labels=new Map<Particle,Label>();
  private lanes=new WeakMap<object,number>();
  private compactGroups=new WeakMap<object,{x:number;y:number}>();
  constructor(private random:()=>number=Math.random){}
  release(particle:Particle):void{this.labels.delete(particle);}
  private prune():void {
    for(const [particle]of this.labels)if(!Number.isFinite(particle.anchor?.x)||particle.anchor.x<=-9000)this.labels.delete(particle);
  }
  place(particle:Particle,source:NumberSource,size:Size):void {
    this.release(particle);this.prune();
    const mc=particle.anchor,anchorX=mc.x,min=anchorX-DAMAGE_NUMBER_MAX_SHIFT,max=anchorX+DAMAGE_NUMBER_MAX_SHIFT;
    if(!Number.isFinite(anchorX)||!Number.isFinite(mc.y))return;
    const fixed=this.lanes.get(source);
    if(fixed!==undefined){mc.x=anchorX+fixed;this.labels.set(particle,{particle,source,anchorX,...size});return;}
    // Outside this horizontal interval even the nearest allowed shift
    // cannot overlap. Both clamped candidates are already in the set.
    const preferred=anchorX,near:Label[]=[];
    for(const row of this.labels.values()){
      const other=row.particle.anchor;
      if(Math.abs(other.x-anchorX)<=(row.width+size.width)/2+1+DAMAGE_NUMBER_MAX_SHIFT&&
         Math.abs(other.y-mc.y)<(row.height+size.height)/2+1)near.push(row);
    }
    const candidates=new Set([anchorX,preferred,min,max]);
    for(const row of near){
      const distance=(row.width+size.width)/2+1;
      candidates.add(clamp(row.particle.anchor.x-distance,min,max));candidates.add(clamp(row.particle.anchor.x+distance,min,max));
    }
    const score=(x:number)=>{
      const area=near.reduce((total,row)=>total+overlap({x,y:mc.y,...size},{x:row.particle.anchor.x,y:row.particle.anchor.y,width:row.width+2,height:row.height+2}),0);
      return area*100+Math.abs(x-preferred)*.25+Math.abs(x-anchorX)*.05;
    };
    let chosen=preferred,best=score(chosen);
    for(const x of candidates){const cost=score(x);if(cost<best-1e-6){chosen=x;best=cost;}}
    mc.x=chosen;this.lanes.set(source,chosen-anchorX);this.labels.set(particle,{particle,source,anchorX,...size});
  }
  /** Spread one burst naturally in a bounded patch. Birth positions stay put;
   * only display depth changes, with nearer-to-middle numbers painted later. */
  placeCompact(particle:Particle,source:NumberSource,size:Size,burst?:CompactNumberBurst):number {
    this.release(particle);this.prune();const mc=particle.anchor,anchorX=mc.x,anchorY=mc.y;
    if(!Number.isFinite(anchorX)||!Number.isFinite(anchorY))return 0;
    const group=burst?.group??{},sample=(limit:number)=>Math.round((this.random()*2-1)*limit);
    let center=this.compactGroups.get(group),point:{x:number;y:number};
    if(!center){center={x:anchorX+sample(2),y:anchorY+sample(2)};this.compactGroups.set(group,center);point={x:center.x,y:center.y};}
    else{
      // 19.367 s and 38.100 s: the groups span about 44x18 and 42x28
      // recording pixels. Two hits on one baseline read as a longer number.
      const dense=(burst?.count??1)>4;
      const gap=clamp(Math.round(size.height*.5),5,7);
      const spread=clamp(Math.round(size.width*.24),5,8);
      const radius=dense?10:8;
      const candidate=()=>{
        const angle=this.random()*Math.PI*2,r=Math.sqrt(this.random());
        return {x:center!.x+Math.round(Math.cos(angle)*r*(dense?8.5:10)),
          y:center!.y+Math.round(Math.sin(angle)*r*(dense?10:7))};
      };
      const preferred=candidate(),near=[...this.labels.values()].filter(row=>row.group===group);
      const score=(p:{x:number;y:number})=>near.reduce((cost,row)=>{
        const other=row.particle.anchor,dx=Math.abs(p.x-other.x),dy=Math.abs(p.y-other.y);
        // A vertical stack also hides digits. Small groups fan diagonally.
        return cost+Math.max(0,radius-Math.hypot(dx,dy))**2+
          (dense?0:Math.max(0,spread-dx)**2*1.4)+
          Math.max(0,gap-dy)**2*(near.length===1?3:.45);
      },0)+.025*((p.x-preferred.x)**2+(p.y-preferred.y)**2);
      point=preferred;let best=score(point);for(let i=0;i<40;i++){const p=candidate(),cost=score(p);if(cost<best){point=p;best=cost;}}
      if(!dense&&near.length===1&&(Math.abs(point.x-center.x)<4||Math.abs(point.y-center.y)<4)){
        point={x:center.x+Math.sign(preferred.x-center.x||1)*spread,y:center.y+Math.sign(preferred.y-center.y||1)*gap};
      }
    }
    mc.x=point.x;mc.y=point.y;this.labels.set(particle,{particle,source,anchorX,shiftX:point.x-anchorX,shiftY:point.y-anchorY,group,centerDistance:Math.hypot(point.x-center.x,point.y-center.y),...size});
    return this.labels.get(particle)!.centerDistance!;
  }
  get snapshot(){
    this.prune();
    const rows=[...this.labels.values()].map(row=>({sourceId:String(row.source.index??''),x:row.particle.anchor.x,y:row.particle.anchor.y,anchorX:row.anchorX,width:row.width,height:row.height,offset:row.particle.anchor.x-row.anchorX,offsetY:row.shiftY??0,centerDistance:row.centerDistance}));
    const fixedColumnDeviation=Math.max(0,...[...this.labels.values()].map(row=>Math.abs(row.particle.anchor.x-row.anchorX-(row.shiftX??this.lanes.get(row.source)??0))));
    let beforeOverlapArea=0,overlapArea=0,beforeSevereOverlaps=0,severeOverlaps=0;
    for(let i=0;i<rows.length;i++)for(let j=0;j<i;j++){
      const a=rows[i],b=rows[j],threshold=Math.min(a.width*a.height,b.width*b.height)*.25;
      const before=overlap({...a,x:a.anchorX},{...b,x:b.anchorX}),after=overlap(a,b);
      beforeOverlapArea+=before;overlapArea+=after;if(before>threshold)beforeSevereOverlaps++;if(after>threshold)severeOverlaps++;
    }
    return {count:rows.length,shifted:rows.filter(row=>Math.abs(row.offset)>.01||Math.abs(row.offsetY)>.01).length,maxOffset:Math.max(0,...rows.map(row=>Math.abs(row.offset))),maxVerticalOffset:Math.max(0,...rows.map(row=>Math.abs(row.offsetY))),fixedColumnDeviation,beforeOverlapArea,overlapArea,beforeSevereOverlaps,severeOverlaps,rows};
  }
}
