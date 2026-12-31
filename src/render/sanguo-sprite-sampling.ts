export type SanguoSampling = 'nearest' | 'smooth' | 'crisp';
export type SpriteColorBand={hueShift:number;saturationGain:number;from:readonly number[];to:readonly number[]};
export type SpriteColorGrade=readonly SpriteColorBand[];

/** A color-only transform. Soft hue bands avoid seams between lacquer, brown
 * wood/rope and gold. Value mappings are monotone, retaining surface shading.
 * Alpha and pixel coordinates are never written. */
export function gradeSpritePixels(data:Uint8ClampedArray,grade:SpriteColorGrade):void {
  const clamp=(v:number)=>Math.max(0,Math.min(1,v));
  const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
  const tables=grade.map(band=>{
    const table=new Float32Array(256);
    for(let v=0;v<256;v++){
      let j=1;while(j<band.from.length-1&&v>band.from[j])j++;
      const width=band.from[j]-band.from[j-1],t=width>0?clamp((v-band.from[j-1])/width):1;
      table[v]=(band.to[j-1]+t*(band.to[j]-band.to[j-1]))/255;
    }
    return table;
  });
  for(let i=0;i<data.length;i+=4){
    if(!data[i+3])continue;
    const r=data[i]/255,g=data[i+1]/255,b=data[i+2]/255,max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
    if(delta<.01||max<.08)continue;
    const saturation=delta/max;
    let hue=(max===r?(g-b)/delta:max===g?(b-r)/delta+2:(r-g)/delta+4)*60;
    if(hue<0)hue+=360;
    const warmHue=hue>180?hue-360:hue;
    const amount=smooth(.12,.3,saturation)*smooth(.08,.22,max)*(1-smooth(78,90,warmHue));
    if(!amount||warmHue< -18)continue;
    const red=1-smooth(13,21,warmHue),gold=smooth(36,44,warmHue),wood=(1-red)*(1-gold);
    const weights=[red,wood,gold],value=Math.round(max*255);
    let rr=0,gg=0,bb=0;
    for(let j=0;j<3;j++){
      const weight=weights[j];if(!weight)continue;
      const band=grade[j],h=((hue+band.hueShift+360)%360)/60,s=clamp(saturation*band.saturationGain),v=tables[j][value],c=v*s,x=c*(1-Math.abs(h%2-1)),m=v-c;
      let cr=0,cg=0,cb=0;
      if(h<1){cr=c;cg=x;}else if(h<2){cr=x;cg=c;}else if(h<3){cg=c;cb=x;}else if(h<4){cg=x;cb=c;}else if(h<5){cr=x;cb=c;}else{cr=c;cb=x;}
      rr+=(cr+m)*weight;gg+=(cg+m)*weight;bb+=(cb+m)*weight;
    }
    data[i]=255*(r+(rr-r)*amount);data[i+1]=255*(g+(gg-g)*amount);data[i+2]=255*(b+(bb-b)*amount);
  }
}

function colorGradedSource(image:CanvasImageSource,grade:SpriteColorGrade):HTMLCanvasElement {
  const source=document.createElement('canvas'),size=image as HTMLImageElement;
  source.width=size.naturalWidth||size.width;source.height=size.naturalHeight||size.height;
  const context=source.getContext('2d',{willReadFrequently:true})!;context.drawImage(image,0,0);
  const pixels=context.getImageData(0,0,source.width,source.height);
  gradeSpritePixels(pixels.data,grade);context.putImageData(pixels,0,0);return source;
}

/** Resize once, then optionally restore a little local edge contrast. The
 * alpha-weighted neighborhood keeps transparent hidden RGB out of the edge.
 * Small limits avoid dark halos and amplified restoration texture noise. */
export function sampleSanguoSprite(image:CanvasImageSource,width:number,height:number,brightness=1,mode:SanguoSampling='smooth',contentWidth=width,contentHeight=height,colorGrade?:SpriteColorGrade):HTMLCanvasElement {
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d',{willReadFrequently:mode==='crisp'})!;
  context.imageSmoothingEnabled=mode!=='nearest';context.imageSmoothingQuality='high';
  if(brightness!==1)context.filter=`brightness(${brightness})`;
  // A fractional logical sprite size is drawn directly from the master into
  // an integer canvas with transparent remainder, not stretched to its ceil.
  context.drawImage(colorGrade?colorGradedSource(image,colorGrade):image,0,0,contentWidth,contentHeight);context.filter='none';
  if(mode==='crisp'){
    const pixels=context.getImageData(0,0,width,height),original=new Uint8ClampedArray(pixels.data),out=pixels.data;
    const limit=(value:number,max:number)=>Math.max(-max,Math.min(max,value));
    for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
      const i=(y*width+x)*4,a=original[i+3];if(!a)continue;
      const neighbors=[i-4,i+4,i-width*4,i+width*4],weight=neighbors.reduce((sum,j)=>sum+original[j+3],0);
      if(weight>0)for(let channel=0;channel<3;channel++){
        const mean=neighbors.reduce((sum,j)=>sum+original[j+channel]*original[j+3],0)/weight;
        const contrast=original[i+channel]-mean;
        if(Math.abs(contrast)>2)out[i+channel]=original[i+channel]+limit(contrast*.8,20);
      }
      if(a<255)out[i+3]=a+limit((a-weight/4)*.5,28);
    }
    context.putImageData(pixels,0,0);
  }
  return canvas;
}
