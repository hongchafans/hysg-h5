import type {WorldRenderer} from '../render/world-renderer';
import type {Casualty,Scenario} from '../battle/raid';

type Context=CanvasRenderingContext2D;
type Mark={start:number;x:number;y:number;dx:number;dy:number;arc:number;
  flight:number;width:number;opacity:number};

// The reference has a round, highlighted drop in flight and a soft-edged
// footprint on impact. Rasterize both once, never during a battle frame.
export function prepareSplatArt(){
  function tile(size:number,paint:(c:Context)=>void){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const c=canvas.getContext('2d')!;
    c.scale(size/2,size/2);c.translate(1,1);
    paint(c);
    return canvas;
  }
  const pool=tile(128,c=>{
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'#ae0100');g.addColorStop(.56,'#ae0100');
    g.addColorStop(.68,'rgba(174,1,0,.95)');
    g.addColorStop(.8,'rgba(174,1,0,.54)');
    g.addColorStop(.925,'rgba(174,1,0,.20)');
    g.addColorStop(1,'rgba(174,1,0,0)');
    c.fillStyle=g;c.fillRect(-1,-1,2,2);
  });
  const drop=tile(48,c=>{
    const g=c.createRadialGradient(-.27,-.34,.02,0,0,1);
    g.addColorStop(0,'#f7382b');g.addColorStop(.45,'#d00604');
    g.addColorStop(.77,'#a50000');g.addColorStop(.93,'#820000');g.addColorStop(1,'rgba(130,0,0,0)');
    c.fillStyle=g;c.beginPath();c.arc(0,0,.995,0,2*Math.PI);c.fill();
    c.fillStyle='rgba(255,217,196,.85)';
    c.beginPath();c.ellipse(-.38,-.46,.20,.115,-.55,0,2*Math.PI);c.fill();
  });
  return {pool,drop};
}

// Interpolate the sampled widths and opacities at +0, 67, 100, 133
// and 200 ms after contact. One tick is 12.5 ms.
function spread(age:number,first:number,second:number,third:number){
  if(age>=16)return 1;
  const phase=age*3/8;
  if(phase<=2)return first;
  if(phase<=3)return first+(second-first)*(phase-2);
  if(phase<=4)return second+(third-second)*(phase-3);
  return third+(1-third)*(phase-4)*.5;
}

export class GroundMarks {
  private marks:Mark[]=[];
  private drawn=new Set<number>();
  private flying:Mark[]=[];
  constructor(private scene:Scenario,private art:ReturnType<typeof prepareSplatArt>,
              private sizeOffset=0){}

  accept(events:readonly Casualty[]){
    for(const {actor,tick,x,y} of events){
      if(this.drawn.has(actor))continue;
      this.drawn.add(actor);
      // Each landing is independent of Worker batching and battle RNG.
      let seed=this.scene.seed^Math.imul(actor+1,0x9e3779b1)^tick;
      const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const angle=random()*Math.PI*2,distance=22+random()*52;
      // Shift only the size draw on each battle restart. The sampled
      // footprint sets the in-flight diameter too (roughly 4:1 in the video).
      const size=(random()+this.sizeOffset)%1;
      const dx=Math.cos(angle)*distance,dy=Math.sin(angle)*distance*.5;
      // At 1x, 50 recorded pixels correspond to 42 world pixels. Sizes
      // include the outer feather. Density and radius vary independently.
      this.marks.push({start:tick,x,y,dx,dy,arc:20+random()*19,
        flight:20+random()*10,width:12+size*size*35,
        opacity:.36+random()*.29});
    }
  }

  draw(c:WorldRenderer,tick:number){
    this.flying.length=0;
    for(const m of this.marks){
      const age=tick-m.start-m.flight;
      if(age<0){this.flying.push(m);continue;}
      // 86.767–86.967 s. A faint spot holds briefly, spreads around
      // its landing point and settles. Smooth between the recorded poses.
      const w=m.width*spread(age,.18,.37,.79);
      const opacity=spread(age,.35,.56,.84);
      c.sprite(this.art.pool,{x:m.x+m.dx-w/2,y:m.y+m.dy-w/4,width:w,height:w/2},undefined,m.opacity*opacity);
    }
  }

  drawDrops(c:WorldRenderer,tick:number){
    for(const m of this.flying){
      const p=(tick-m.start)/m.flight;
      if(p<0||p>=1)continue;
      const w=m.width/4;
      const x=m.x+m.dx*p,y=m.y+m.dy*p-13*(1-p)-4*m.arc*p*(1-p);
      c.sprite(this.art.drop,{x:x-w/2,y:y-w/2,width:w,height:w});
    }
  }
}
