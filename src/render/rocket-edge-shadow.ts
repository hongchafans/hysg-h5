import {ROCKET_FLAME_ART,ROCKET_GROUND_FLAME_ART} from './rocket-flame';
export type RocketShadedFrames={beam:HTMLCanvasElement[];fire:HTMLCanvasElement[];residual:HTMLCanvasElement[]};
/** Cache the faint outline once, so painting needs no live filters or blur.
 * Original images and the approved fire atlas remain untouched. */
export function prepareRocketEdgeShadow(beam:HTMLCanvasElement[],fire:HTMLCanvasElement[],residual:HTMLCanvasElement[],make:(w:number,h:number)=>HTMLCanvasElement):RocketShadedFrames|undefined {
 const options=ROCKET_FLAME_ART.edgeShadow;if(!options)return undefined;
 const smooth=(lo:number,hi:number,v:number)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return t*t*(3-2*t);};
 const shade=(images:HTMLCanvasElement[],nativeHeight:number,strength=1)=>images.map(source=>{
  const w=source.width,h=source.height,c=make(w,h),ctx=c.getContext('2d')!,density=h/nativeHeight;
  ctx.drawImage(source,0,0);const pixels=ctx.getImageData(0,0,w,h),p=pixels.data,mask=new Float32Array(w*h),horizontal=new Float32Array(w*h),sigma=options.blurPx*density,radius=Math.ceil(sigma*2.5),kernel=[];let sum=0;
  // Build support from the visible volume, rather than shading every thin
  // internal bright line. A soft threshold retains irregular animated edges.
  for(let i=0;i<mask.length;i++)mask[i]=smooth(0,.10,p[i*4+3]/255);
  for(let dx=-radius;dx<=radius;dx++){const v=Math.exp(-.5*(dx/sigma)**2);kernel.push(v);sum+=v;}
  for(let i=0;i<kernel.length;i++)kernel[i]/=sum;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let dx=-radius;dx<=radius;dx++){const xx=x+dx;if(xx>=0&&xx<w)v+=mask[y*w+xx]*kernel[dx+radius];}horizontal[y*w+x]=v;}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const k=(y*w+x)*4,a=p[k+3]/255;if(a>=.22)continue;let v=0;
   for(let dy=-radius;dy<=radius;dy++){const yy=y+dy;if(yy>=0&&yy<h)v+=horizontal[yy*w+x]*kernel[dy+radius];}
   const border=smooth(0,1.6*density,Math.min(x+.5,w-x-.5,y+.5,h-y-.5)),shadow=v*options.opacity*strength*(1-smooth(.01,.22,a))*border,out=a+shadow*(1-a);if(out<.5/255)continue;
   for(let channel=0;channel<3;channel++)p[k+channel]=(p[k+channel]*a+[55,42,22][channel]*shadow*(1-a))/out;
   p[k+3]=255*out;
  }
  ctx.putImageData(pixels,0,0);return c;
 });
 return {beam:shade(beam,ROCKET_FLAME_ART.cacheHeight,.6),fire:shade(fire,ROCKET_GROUND_FLAME_ART.cacheHeight),residual:shade(residual,ROCKET_GROUND_FLAME_ART.cacheHeight)};
}
