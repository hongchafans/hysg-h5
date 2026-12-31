import type {DirectSpriteLayer} from './governor-flag-animation';
type Base={image:CanvasImageSource;signature:string;patches:DirectSpriteLayer['destination'][]};
const bases=new WeakMap<HTMLCanvasElement,Base>();
/** Restore only changed source rectangles over an unchanged master.
 * All component copies remain integer source-size copies. */
export function composeSourceSprite(canvas:HTMLCanvasElement,layers:ReadonlyArray<DirectSpriteLayer>):void {
  const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
  for(const {source:s,destination:d}of layers)if(s.width!==d.width||s.height!==d.height)throw new Error('High-resolution component composition must remain 1:1');
  const [base,...patches]=layers,previous=bases.get(canvas);
  const rectValues=(r:DirectSpriteLayer['source'])=>[r.x,r.y,r.width,r.height];
  const signature=base?[canvas.width,canvas.height,...rectValues(base.source),...rectValues(base.destination)].join(','):'';
  // Canvas sources can mutate without changing identity. Fractional copy edges
  // need the full reference path to preserve their antialias coverage.
  const reusable=Boolean(base)&&!('getContext' in base.image)&&layers.every(l=>[...rectValues(l.source),...rectValues(l.destination)].every(Number.isInteger));
  if(reusable&&previous?.image===base.image&&previous.signature===signature){
    const dirty=new Map<string,DirectSpriteLayer['destination']>();
    for(const r of [...previous.patches,...patches.map(p=>p.destination)])dirty.set(rectValues(r).join(','),r);
    for(const r of dirty.values()){
      const d=base.destination,s=base.source,left=Math.max(r.x,d.x),top=Math.max(r.y,d.y),right=Math.min(r.x+r.width,d.x+d.width),bottom=Math.min(r.y+r.height,d.y+d.height);
      c.clearRect(r.x,r.y,r.width,r.height);
      if(right>left&&bottom>top)c.drawImage(base.image,s.x+left-d.x,s.y+top-d.y,right-left,bottom-top,left,top,right-left,bottom-top);
    }
    for(const {image,source:s,destination:d,replace}of patches){if(replace)c.clearRect(d.x,d.y,d.width,d.height);c.drawImage(image,s.x,s.y,s.width,s.height,d.x,d.y,d.width,d.height);}
  }else{
    c.clearRect(0,0,canvas.width,canvas.height);
    for(const {image,source:s,destination:d,replace}of layers){if(replace)c.clearRect(d.x,d.y,d.width,d.height);c.drawImage(image,s.x,s.y,s.width,s.height,d.x,d.y,d.width,d.height);}
  }
  if(reusable)bases.set(canvas,{image:base.image,signature,patches:patches.map(p=>({...p.destination}))});else bases.delete(canvas);
}
