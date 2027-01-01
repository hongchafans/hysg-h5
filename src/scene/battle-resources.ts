import {TROOP_IDS,type TroopId} from '../core/ids';
import {images} from '../assets/images';

export type BattleEntry='attack'|'practice';
const shapes=(...ids:number[])=>ids.map(id=>'/bym-original/embedded/shapes/'+id+'.svg');
const buttons=shapes(8,9,10,1389);
const deployment=[...shapes(2095,2096,2097,2098),
  '/bym-original/embedded/images/2149.png','/bym-original/embedded/images/2151.png'];
const practice=[...shapes(11,12,1249,1248,1250,250,1245,2183,2186,2188,531,718),
  ...['2053_frame2_top_left','2051_frame2_top_right','2061_frame2_bottom_left','2045_frame2_bottom_right',
    '2047_frame2_filler_top','2059_frame2_filler_left','2058_frame2_filler_right','2054_frame2_filler_bottom',
    '2052_frame2_background','2050_frame_button_close'].map(key=>'/bym-original/embedded/bitmaps/'+key+'_'+key.slice(5)+'.png')];

export function battleControls(mode:BattleEntry|'visit',troops:readonly TroopId[]=TROOP_IDS){
  if(mode==='visit')return buttons;
  const suffix=mode==='attack'?'-small.png':'-medium.jpg';
  return [...buttons,...(mode==='attack'?deployment:practice),
    ...troops.map(key=>'/bym-original/assets/monsters/'+key+suffix)];
}

// The worker has loaded its module before the map opens. A handshake does
// not create a Raid, roll the seed, advance any ticks or reserve soldiers.
export class BattleResources {
  private next?:Worker;
  private warming?:Promise<void>;
  private stopWarmup?:()=>void;
  private sounds=new Map<number,string>();
  private audio?:Promise<void>;
  private disposed=false;

  private warmWorker(){
    if(this.warming)return this.warming;
    return this.warming=new Promise<void>(resolve=>{
      let worker:Worker;
      try{worker=new Worker(new URL('./raid-worker.ts',import.meta.url),{type:'module',name:'siege'});}
      catch{resolve();return;}
      const finish=(ready:boolean)=>{
        clearTimeout(timer);
        this.stopWarmup=undefined;
        worker.onmessage=null;
        if(ready&&!this.disposed)this.next=worker;
        else {worker.terminate();this.next=undefined;}
        resolve();
      };
      // Browsers without an available worker use the existing in-page engine.
      const timer=setTimeout(()=>finish(false),15000);
      this.stopWarmup=()=>finish(false);
      worker.onmessage=e=>finish(e.data==='ready');
      worker.onmessageerror=()=>finish(false);
      worker.onerror=e=>{e.preventDefault();finish(false);};
      try{worker.postMessage('prepare');}catch{finish(false);}
    });
  }
  takeWorker(){
    const worker=this.next;
    this.next=undefined;
    this.warming=undefined;
    return worker;
  }

  private async loadSounds(){
    // Siege uses hit sounds 1..4. Keep the bytes local even if sound is
    // switched on mid-battle or several hits need concurrent audio elements.
    const blobs=await Promise.all([1,2,3,4].map(async id=>{
      const response=await fetch('/bym-original/assets/sounds/attacksounds/sound_hit'+id+'.mp3');
      if(!response.ok)throw Error('战斗音效加载失败');
      const blob=await response.blob();
      if(!blob.size)throw Error('战斗音效文件为空');
      return blob;
    }));
    if(!this.disposed)blobs.forEach((blob,i)=>this.sounds.set(i+1,URL.createObjectURL(blob)));
  }
  sound(id:number){return this.sounds.get(id);}
  async prepare(mode:BattleEntry,progress:(fraction:number)=>void,troops?:readonly TroopId[]){
    if(!this.audio)this.audio=this.loadSounds().catch(error=>{this.audio=undefined;throw error;});
    const controls=battleControls(mode,troops);
    let loaded=0;
    const complete=()=>progress(++loaded/(controls.length+2));
    await Promise.all([this.warmWorker().then(complete),this.audio.then(complete),images.group(controls,complete)]);
  }
  dispose(){
    this.disposed=true;
    this.stopWarmup?.();
    this.next?.terminate();this.next=undefined;
    for(const url of this.sounds.values())URL.revokeObjectURL(url);
    this.sounds.clear();
  }
}
