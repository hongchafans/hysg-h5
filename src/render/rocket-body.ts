import type {GovernorFlagPainter} from './governor-flag-animation';

export const ROCKET_RECOIL_URLS=[
  '/assets/buildings/fire-tower/recoil-1.png',
  '/assets/buildings/fire-tower/recoil-2.png'
] as const;

// Two recorded bursts (19.367s and 34.833s) show four short strokes,
// then a fifth at 1.667s. The rim holds at (+3,-1) after its last peak.
export function rocketRecoilFrame(ms:number):0|1|2 {
  if(!(ms>=0&&ms<3000))return 0;
  if(ms>=1600)return ms<1650?0:ms<1750?1:ms<1850?2:1;
  const phase=ms%400;
  return phase<50||phase>=333?0:phase<150||phase>=233?1:2;
}

export class RocketBody {
  private start=-Infinity;
  private frame=-1;
  constructor(private images:HTMLImageElement[],private painter:GovernorFlagPainter,
    private now:()=>number,private brightness:number){}
  trigger(){this.start=this.now();}
  reset(){this.start=-Infinity;}
  prepare(bitmap:{width:number;height:number}){
    const index=rocketRecoilFrame(this.now()-this.start);
    if(index===this.frame)return;
    const image=this.images[index];
    this.painter.direct!(bitmap,[{image,source:{x:0,y:0,width:image.naturalWidth||image.width,height:image.naturalHeight||image.height},
      destination:{x:0,y:0,width:bitmap.width,height:bitmap.height}}],this.brightness);
    this.frame=index;
  }
}
