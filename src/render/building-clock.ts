export function loopFrame(elapsedMs:number,frames:{startup:number;loop:number;frameMs:number}):number{
  const n=Math.floor(Math.max(0,elapsedMs)/frames.frameMs);
  return n<frames.startup?n:frames.startup+(n-frames.startup)%frames.loop;
}
