import {sanguoFootprintCenter} from '../core/geometry';
import type {BuildingView} from './building-view';
export const BUILDING_DESTRUCTION_ART={url:'/assets/effects/destruction.png?v=84c1a8e0',frameWidth:256,frameHeight:300,columns:8,frames:32,frameMs:25} as const;
export const DESTRUCTION_WIDTHS=[72,165,215] as const;

// Register the flash against the ground, independently of intact/ruined sprite offsets.
export function destructionPose(building:BuildingView){
  const rect=building.footprint,center=rect?sanguoFootprintCenter(rect):{x:0,y:0};
  const x=Number(building.anchor.x)+center.x,y=Number(building.anchor.y)+center.y;
  const width=Number(building.layers.body?.surface?.width??80);
  const type=Number(building.type),hq=type===14;
  const size=hq?2:type===17||width<64?0:width<128?1:2;
  const w=DESTRUCTION_WIDTHS[size]*(hq?1.26:1),h=w*BUILDING_DESTRUCTION_ART.frameHeight/BUILDING_DESTRUCTION_ART.frameWidth;
  return {size,x:x-w*.56,y:y-h*(hq ? .63 : .59),w,h,
    introMs:hq?133:0,stretch:hq?1.55:1,
    labelX:x+w*.12,labelY:y-h*(hq ? .19 : type===15 ? .26 : .14)};
}
type Pose=ReturnType<typeof destructionPose>;
export function destructionFrame(pose:Pose,elapsed:number){
  if(elapsed<pose.introMs)return -1;
  return Math.floor((elapsed-pose.introMs)/(BUILDING_DESTRUCTION_ART.frameMs*pose.stretch));
}
// Hold the gold shards until the first fire cloud. Tips are local to the atlas.
function hqShards(canvas:HTMLCanvasElement){
  const c=canvas.getContext('2d')!;
  c.scale(canvas.width/256,canvas.height/300);
  const tips=[[58,98,4],[79,126,4],[109,64,2],[118,115,8],[134,86,3],
    [152,108,6],[169,95,2],[196,106,4],[218,105,3],[247,121,3],
    [196,145,3],[222,158,4],[232,179,2],[195,189,4],[223,211,2],
    [174,199,5],[185,233,3],[157,208,2],[134,232,5],[117,211,3],
    [82,216,2],[97,184,3],[61,182,5],[77,161,3],[63,137,2]];
  for(const [x,y,w] of tips){
    const a=Math.atan2(y-169,x-143),u=Math.cos(a),v=Math.sin(a);
    const bx=143+u*24,by=169+v*19;
    c.beginPath();c.moveTo(bx,by);c.lineTo(x-v*w,y+u*w);
    c.lineTo(x+u*w*1.6,y+v*w*1.6);c.lineTo(x+v*w,y-u*w);
    c.closePath();c.fillStyle=v<0?'#f5c500':'#a17b02';c.fill();
  }
  return canvas;
}
export function prepareDestructionArt(image:HTMLImageElement,density:number,make:(w:number,h:number)=>HTMLCanvasElement){
  const a=BUILDING_DESTRUCTION_ART;
  return DESTRUCTION_WIDTHS.map(width=>{
    const height=width*a.frameHeight/a.frameWidth;
    const frames=Array.from({length:a.frames},(_,i)=>{
      const canvas=make(Math.ceil(width*density),Math.ceil(height*density)),c=canvas.getContext('2d')!;c.imageSmoothingQuality='high';
      c.drawImage(image,i%a.columns*a.frameWidth,Math.floor(i/a.columns)*a.frameHeight,a.frameWidth,a.frameHeight,0,0,canvas.width,canvas.height);
      return canvas;
    });
    const intro=width===DESTRUCTION_WIDTHS[2]?hqShards(make(frames[0].width,frames[0].height)):undefined;
    return {width,height,frames,density,intro};
  });
}
