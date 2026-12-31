import {attackNumberMotion,paintCombatNumber,type NumberSource as Actor} from './combat-number';
import {COMBAT_DIGITS} from './typography';
import {CombatNumberAvoidance,type CompactNumberBurst} from './combat-number-avoidance';

type Label={cacheKey:number;amount:number;anchor:{x:number;y:number};glyph:HTMLCanvasElement;born:number;start:number;rise:number;duration:number;distance:number};
export class CombatNumberBatch {
  private groups:{burst:Label[];ordinary:Label[]}={burst:[],ordinary:[]};
  private glyphs=new Map<number,HTMLCanvasElement>();
  private pool:Label[]=[];
  get entries(){return this.glyphs.size;}
  readonly stats={created:0,paintedGlyphs:0,active:0};
  constructor(private layout:CombatNumberAvoidance,private clock:()=>number,
    private emitted?:(label:Label,source:Actor)=>void){}
  private retire(label:Label){
    this.layout.release(label);
    this.stats.active--;
    if(this.pool.length<512&&this.glyphs.has(label.cacheKey))this.pool.push(label);
  }
  show(x:number,y:number,amount:number,source:Actor,burst?:CompactNumberBurst){
    this.enqueue(x,y,amount,source,burst,false);
  }
  showDestruction(x:number,y:number,hp:number){
    if(Number.isFinite(hp)&&hp>0)this.enqueue(x,y,Math.ceil(hp),{},undefined,true);
  }
  private enqueue(x:number,y:number,amount:number,source:Actor,burst:CompactNumberBurst|undefined,red:boolean){
    if(!Number.isSafeInteger(Math.floor(x))||!Number.isSafeInteger(Math.floor(y)))return;
    const rows=burst?this.groups.burst:this.groups.ordinary;
    const cacheKey=red?-amount:amount;
    let glyph=this.glyphs.get(cacheKey);
    if(!glyph){
      glyph=paintCombatNumber(String(amount),red?COMBAT_DIGITS.destruction:COMBAT_DIGITS.damage);
      this.stats.paintedGlyphs++;
      if(this.glyphs.size>=128)this.glyphs.delete(this.glyphs.keys().next().value!);
      this.glyphs.set(cacheKey,glyph);
    }
    const motion=red?{rise:41,seconds:1.64}:attackNumberMotion(source),label=this.pool.pop()??{cacheKey,amount,anchor:{x,y},glyph,born:0,start:0,rise:0,duration:0,distance:0};
    label.cacheKey=cacheKey;label.amount=amount;label.anchor.x=x;label.anchor.y=y;label.glyph=glyph;
    const size={width:glyph.width-4,height:glyph.height-4};
    if(burst)label.distance=this.layout.placeCompact(label,source,size,burst);
    else if(!red)this.layout.place(label,source,size);
    label.start=label.anchor.y;label.born=this.clock();
    label.rise=motion.rise;label.duration=motion.seconds*1000;
    rows.push(label);
    // Only the current volley is ordered, farthest from centre first.
    if(burst&&burst.index+1===burst.count){
      const start=rows.length-burst.count;
      if(start>=0)rows.push(...rows.splice(start).sort((a,b)=>b.distance-a.distance));
    }
    this.stats.created++;this.stats.active++;if(!red)this.emitted?.(label,source);
  }
  update(context:CanvasRenderingContext2D){
    if(!this.stats.active)return;
    const now=this.clock();
    for(const rows of [this.groups.burst,this.groups.ordinary]){
      let n=0;
      for(const row of rows){
        const age=(now-row.born)>>>0;
        if(age>=row.duration){this.retire(row);continue;}
        row.anchor.y=row.start-row.rise*(age/row.duration);
        rows[n++]=row;
        const {glyph,anchor}=row;
        context.drawImage(glyph,Math.round(anchor.x-glyph.width/2),Math.round(anchor.y-glyph.height/2));
      }
      rows.length=n;
    }
  }
}
