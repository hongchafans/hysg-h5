import {images} from '../assets/images';
export const BUILDING_WORK_FONT='Verdana, sans-serif';
const BUILDING_WORK_FILES=[
  '/assets/ui/building-work/repair-bar.png?display=1',
  '/assets/ui/building-work/upgrade-bar.png?display=1',
  '/assets/ui/building-work/empty-track.png',
  '/assets/ui/building-work/repair-fill.png',
  '/assets/ui/building-work/upgrade-fill.png'
] as const;
export const BUILDING_WORK_SIZE={width:66,height:36,sample:2} as const;
export type BuildingWorkState='repairing'|'upgrading'|'building'|'fortifying';
const TITLES:Record<BuildingWorkState,{text:string;color:string}>={repairing:{text:'修复中',color:'#ff351b'},upgrading:{text:'升级中',color:'#54ff06'},building:{text:'建造中',color:'#54ff06'},fortifying:{text:'加固中',color:'#54ff06'}};
export type BuildingWorkArt={repairBar:CanvasImageSource;upgradeBar:CanvasImageSource;track:CanvasImageSource;repairFill:CanvasImageSource;upgradeFill:CanvasImageSource};
/** Repaint only on progress changes. */
export function paintBuildingWorkStatus(canvas:HTMLCanvasElement,art:BuildingWorkArt,state:BuildingWorkState,progress:number):void {
  const {width,height,sample}=BUILDING_WORK_SIZE,c=canvas.getContext('2d')!;
  if(canvas.width!==width*sample)canvas.width=width*sample;
  if(canvas.height!==height*sample)canvas.height=height*sample;
  c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height);c.scale(sample,sample);
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  const repairing=state==='repairing',t=TITLES[state];
  c.font=`400 20px ${BUILDING_WORK_FONT}`;c.textAlign='center';c.textBaseline='alphabetic';c.lineJoin='round';c.lineWidth=1.7;c.strokeStyle='#30230e';c.strokeText(t.text,width/2,20);c.fillStyle=t.color;c.fillText(t.text,width/2,20);
  const bar=(repairing?art.repairBar:art.upgradeBar) as HTMLImageElement,barHeight=60*(repairing?87/698:88/699);
  c.drawImage(bar,3,25,60,barHeight);
  // A single pattern fill avoids seams between fractional tiles.
  const p=Math.max(0,Math.min(1,progress)),innerX=6,innerY=27,innerWidth=54,innerHeight=4;
  const tile=(image:CanvasImageSource,clipWidth:number)=>{c.save();c.beginPath();c.rect(innerX,innerY,clipWidth,innerHeight);c.clip();const original=image as HTMLImageElement,scale=innerHeight/original.height,pattern=c.createPattern(image,'repeat')!;pattern.setTransform({a:scale,b:0,c:0,d:scale,e:innerX,f:innerY});c.fillStyle=pattern;c.fillRect(innerX,innerY,innerWidth,innerHeight);c.restore();};
  tile(art.track,innerWidth);tile(repairing?art.repairFill:art.upgradeFill,innerWidth*p);
}

export type Work={state:BuildingWorkState;start:number;end:number;initial:number};
export async function loadBuildingWorkArt():Promise<BuildingWorkArt>{
  const [repairBar,upgradeBar,track,repairFill,upgradeFill]=await images.group(BUILDING_WORK_FILES);
  return {repairBar,upgradeBar,track,repairFill,upgradeFill};
}
export class WorkBar{
  private canvas=document.createElement('canvas');
  private painted=-1;
  constructor(readonly work:Work){}
  draw(ctx:CanvasRenderingContext2D,art:BuildingWorkArt,now:number,hpX:number,hpY:number){
    const {state,start,end,initial}=this.work;
    const p=Math.max(0,Math.min(1,(now-start)/Math.max(end-start,.001)));
    const progress=initial+(1-initial)*p;
    const key=Math.round(progress*1000);
    if(key!==this.painted){
      paintBuildingWorkStatus(this.canvas,art,state,progress);
      this.painted=key;
    }
    const {width,height}=BUILDING_WORK_SIZE;
    ctx.drawImage(this.canvas,hpX+25.5-width/2,hpY-18,width,height);
  }
}
