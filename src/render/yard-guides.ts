import {sanguoFootprintCenter,sanguoPlacementToIso,sanguoRangeDiameter,type Rect,type YardBounds} from '../core/geometry';
import type {WorldRenderer} from './world-renderer';
type Point={x:number;y:number};

// Two white rows with transparent neighbours keep the sloped edges smooth.
// Four instances of this strip avoid a city-sized transparent texture.
let strip:HTMLCanvasElement|undefined;
function whiteLine(){
  if(!strip){
    strip=document.createElement('canvas');strip.width=1;strip.height=4;
    const c=strip.getContext('2d')!;
    c.fillStyle='#fff';c.fillRect(0,1,1,2);
  }
  return strip;
}

function rangeSprite(radius:number){
  const diameter=sanguoRangeDiameter(radius);
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(diameter.x)+2;canvas.height=Math.ceil(diameter.y)+2;
  const c=canvas.getContext('2d')!;
  c.beginPath();c.ellipse(canvas.width/2,canvas.height/2,diameter.x/2,diameter.y/2,0,0,2*Math.PI);
  c.fillStyle='rgba(255,255,255,.1)';c.fill();
  c.strokeStyle='rgba(255,255,255,.25)';c.lineWidth=1;c.stroke();
  return canvas;
}

export class YardGuides {
  private readonly edges;
  private hover?:{rect:Rect;radius:number;center:Point;start:number};
  private ring?:{radius:number;image:HTMLCanvasElement};
  constructor(readonly bounds:YardBounds){
    const x=bounds.width/2,y=bounds.height/2;
    const corners=[sanguoPlacementToIso(-x,-y),sanguoPlacementToIso(x,-y),
      sanguoPlacementToIso(x,y),sanguoPlacementToIso(-x,y)];
    this.edges=corners.map((p,i)=>{
      const q=corners[(i+1)%4],dx=q.x-p.x,dy=q.y-p.y,length=Math.hypot(dx,dy);
      return {x:p.x,y:p.y,cos:dx/length,sin:dy/length,length};
    });
  }
  over(rect:Rect,radius:number,time:number){
    if(this.hover?.rect!==rect)this.hover={rect,radius,center:sanguoFootprintCenter(rect),start:time+250};
  }
  out(){this.hover=undefined;}
  paint(world:WorldRenderer,time:number){
    const source=whiteLine();
    for(const edge of this.edges){
      world.sprite(source,{x:0,y:-2,width:edge.length,height:4},undefined,.5,edge);
    }
    const h=this.hover;
    if(!h||time<=h.start)return;
    if(this.ring?.radius!==h.radius)this.ring={radius:h.radius,image:rangeSprite(h.radius)};
    const {image}=this.ring;
    // Original 250 ms delay followed by the 250 ms Expo.easeOut reveal.
    const fraction=(time-h.start)/250,ease=fraction>=1?1:1-2**(-10*fraction);
    const w=image.width*(.25+.75*ease),height=image.height*ease;
    world.sprite(image,{x:h.center.x-w/2,y:h.center.y-height/2,width:w,height},undefined,.5+.5*ease);
  }
}
