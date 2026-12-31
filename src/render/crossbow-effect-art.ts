/** Bolt and impact geometry in display pixels. */
export type CrossbowEffectPoint={x:number;y:number};
export const CROSSBOW_IMPACT_MS=390;
export const CROSSBOW_BOLT_PIXELS_PER_MS=.48;
const TAU=Math.PI*2;
const noise=(n:number)=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
function polygon(c:CanvasRenderingContext2D,p:number[],color:string){
 c.fillStyle=color;c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();c.fill();
}

// The bolt advances about 96 source pixels in 167 ms (game scale .831).
// Keep the narrow shaft visible behind a flickering, translucent orange head.
export function drawCrossbowBolt(c:CanvasRenderingContext2D,point:CrossbowEffectPoint,angle:number,ageMs:number,seed=1,distanceFromMuzzle=Infinity):void {
 const t=ageMs*.045+seed,flutter=Math.sin(t)*.8;
 c.save();c.translate(point.x,point.y);c.rotate(angle);
 // The shaft emerges from the rail. Its light already extends back over
 // the stock on the first visible frame, so clip only the shaft.
 c.save();
 if(distanceFromMuzzle<31){c.beginPath();c.rect(-Math.max(0,distanceFromMuzzle),-12,64,24);c.clip();}
  // The silver point leads the glow while the shaft extends through it.
 polygon(c,[-31,-.66,11,-.85,11,.85,-31,.59],'#754125ce');
 polygon(c,[-31,-.17,11,-.48,11,.49,-31,.65],'#efc87d');
 c.restore();
 polygon(c,[6,-1.1,11,-1.65,16,0,11,1.28,6,.92],'#698287');
 polygon(c,[6,0,11,-.46,16,0,11,1.3,6,.97],'#e3ece5');
 c.save();c.scale(1.72,.94);
 const halo=c.createRadialGradient(-1,0,0,-1,0,8);
 halo.addColorStop(0,'#ff813d');halo.addColorStop(.37,'#ff5419f5');
 halo.addColorStop(.67,'#ff440084');halo.addColorStop(1,'#ff460000');
 c.fillStyle=halo;c.fillRect(-9,-8,16,16);c.restore();
 c.save();c.translate(2,flutter*.4);c.scale(1.28,1);
 const hot=c.createRadialGradient(0,0,0,0,0,4.5);
 hot.addColorStop(0,'#ffd471');hot.addColorStop(.5,'#ff9842d6');hot.addColorStop(1,'#ff723300');
 c.fillStyle=hot;c.fillRect(-5,-5,10,10);c.restore();
 c.restore();
}

// The core contracts first, leaving a broken crown of gold sparks.
// Batch each family in one path. Only the geometry changes with the clock.
export function drawCrossbowImpact(c:CanvasRenderingContext2D,point:CrossbowEffectPoint,ageMs:number,seed=1):void {
 if(ageMs<0||ageMs>=CROSSBOW_IMPACT_MS)return;
 c.save();c.translate(point.x,point.y);
 const t=ageMs/CROSSBOW_IMPACT_MS;
 // Fade from a bright core to a pin-light.
 const fall=Math.max(0,ageMs-36);
 const bloom=.18+.82*Math.exp(-fall/73);
 const core=Math.min(1,Math.max(0,(326-ageMs)/98));
 if(core>0){
  const halo=c.createRadialGradient(0,0,1,0,0,25*bloom);
  halo.addColorStop(0,'#ffffec');halo.addColorStop(.26,'#fff23e');
  halo.addColorStop(.58,'rgba(255,213,0,.67)');halo.addColorStop(1,'rgba(255,198,0,0)');
  c.globalAlpha=core;c.fillStyle=halo;c.fillRect(-25,-25,50,50);
  for(let pass=0;pass<2;pass++){
   c.beginPath();
   for(let i=0;i<31;i++){
    const key=seed*41+i*19,angle=(i+noise(key)*1.12)/31*TAU+.04*Math.sin(t*7+i);
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const lobe=1+.18*Math.cos(3*angle+.31)+.12*Math.cos(5*angle-1);
    const r=Math.min(35,(i%8===1?31:11+noise(key+13)*14)*lobe)*(pass ? .78 : 1)*bloom;
    const w=(.55+noise(key+29)*(i%8===1?4.6:3.1))*(pass ? .48 : 1)*bloom;
    c.moveTo(0,0);c.lineTo(5*bloom*dx-w*dy,5*bloom*dy+w*dx);
    c.lineTo(r*dx,r*dy);c.lineTo(5*bloom*dx+w*dy,5*bloom*dy-w*dx);c.closePath();
   }
   c.fillStyle=pass?'#fffed8':'#ffea13';c.fill();
  }
  const r=2.2+4.6*bloom;
  c.fillStyle='#fffff5';c.beginPath();c.arc(0,0,r,0,TAU);c.fill();
 }
 for(let pass=0;pass<2;pass++){
  c.beginPath();
  for(let i=pass;i<66;i+=2){
   const key=seed*53+i*17,angle=i%3===0?noise(key)*TAU:Math.PI*(1.14+.68*noise(key));
   const p=t/(.69+noise(key+5)*.31);
   if(p>=1)continue;
   const dx=Math.cos(angle),dy=Math.sin(angle);
   const d=(12+noise(key+7)*20)*(.60+.4*(1-(1-p)**3));
   const x=dx*d-5*p,y=dy*d-12*p+11*p*p;
   const length=(1+noise(key+13)*4)*(1-.86*p);
   c.moveTo(x-dx*length,y-dy*length);c.lineTo(x,y);
  }
  c.globalAlpha=Math.min(1,(1-t)*4);
  c.lineWidth=pass?1:1.5;c.strokeStyle=pass?'#ffffcc':'#ffde09';c.stroke();
 }
 c.restore();
}
