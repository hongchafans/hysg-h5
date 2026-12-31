import {CATAPULT_ATTACK_HD,CATAPULT_ATTACK_FRAMES} from './catapult-attack-frames';
import {CATAPULT_ASSEMBLY} from './catapult-effect-art';
import {IRON_EXHAUST_HD} from './iron-exhaust-frames';
import {QUARRY_CART_HD} from './quarry-cart-frames';
import {GRAIN_WINDMILL_HD,GRAIN_WINDMILL_SHADOW_HD} from './grain-windmill-frames';
import {GUARD_POST_FLAG_HD} from './guard-post-flag-frames';
import {ARCHER_COMPONENT_HD,ARCHER_ATTACK_FRAMES} from './archer-component-frames';
import {SOURCE_ANIMATION_PATCHES} from './source-animation-patches';
import {GOVERNOR_FLAG_FRAMES,type BuildingFlagFrames} from './governor-flag-animation';
import type {HighResolutionBuildingFrames} from './governor-flag-animation';

// The idle atlases share a 30 Hz source clock with individual loop lengths.
const recordedMs=(ticks:number)=>ticks*1000/30;
const windClock={columns:12,startup:0,loop:96,frameMs:recordedMs(18)/16};
const windOrder=Array.from({length:96},(_,n)=>(96-n)%96);
const academyTop:HighResolutionBuildingFrames={
  frameWidth:240,frameHeight:304,columns:6,frameMap:Array.from({length:30},(_,i)=>i),
  cropX:520,patchY:0,splitSourceY:0,sourceWidth:1333,sourceHeight:1180,
  sourcePadding:0,nativeWidth:182,nativeHeight:161,paddingTop:0,
};

/** Frame sizes describe logical bounds. HD sources keep independent physical
 * rectangles; logical bounds must never become a reduced intermediate atlas. */
export const BUILDING_FLAG_SHEETS:Readonly<Record<number,{url:string;baseUrl?:string;frames:BuildingFlagFrames;paddingTop?:number;highResolution?:HighResolutionBuildingFrames;shadow?:{url:string;x:number;y:number;frames:BuildingFlagFrames;highResolution:HighResolutionBuildingFrames}}>>={
  8:{url:'/assets/buildings/military-academy/idle.png',highResolution:academyTop,
    frames:{width:182,height:161,columns:6,startup:0,loop:30,frameMs:recordedMs(29*18/23)/30}},
  3:{url:'/assets/buildings/iron-mine/exhaust.png?v=2b94863a',frames:{"width":123,"height":116,"columns":8,"startup":0,"loop":80,"frameMs":recordedMs(34)/80},paddingTop:8,highResolution:IRON_EXHAUST_HD},
  2:{url:'/assets/buildings/quarry/cart-track.png?v=e457b45e',frames:{"width":123,"height":94,"columns":8,"startup":0,"loop":96,"frameMs":recordedMs(44)/96},highResolution:QUARRY_CART_HD},
  1:{url:SOURCE_ANIMATION_PATCHES[1].url,highResolution:SOURCE_ANIMATION_PATCHES[1].hd,frames:{...GOVERNOR_FLAG_FRAMES,width:123,height:108,frameMs:recordedMs(18)/48}},
  4:{url:'/assets/buildings/grain-farm/windmill.png?v=9cbe0de4',frames:{"width":123,"height":86,...windClock},highResolution:{...GRAIN_WINDMILL_HD,frameMap:windOrder},shadow:{url:'/assets/buildings/grain-farm/windmill-shadow.png',x:9.293238434163701,y:28.027758007117438,frames:{"width":114,"height":52,...windClock},highResolution:{...GRAIN_WINDMILL_SHADOW_HD,frameMap:windOrder}}},
  15:{url:SOURCE_ANIMATION_PATCHES[15].url,highResolution:SOURCE_ANIMATION_PATCHES[15].hd,frames:{...GOVERNOR_FLAG_FRAMES,width:280,height:170,frameMs:recordedMs(38*18/23)/48}},
  26:{url:SOURCE_ANIMATION_PATCHES[26].url,highResolution:SOURCE_ANIMATION_PATCHES[26].hd,frames:{...GOVERNOR_FLAG_FRAMES,width:154,height:131,frameMs:recordedMs(32*18/23)/48}},
  20:{url:CATAPULT_ATTACK_FRAMES[0],baseUrl:CATAPULT_ASSEMBLY.base,frames:{width:78,height:112,columns:8,startup:0,loop:39,frameMs:25},paddingTop:13,highResolution:CATAPULT_ATTACK_HD},
  21:{url:ARCHER_ATTACK_FRAMES[0],frames:{width:88,height:109,columns:6,startup:0,loop:77,frameMs:1000/60},paddingTop:6,highResolution:ARCHER_COMPONENT_HD},
  22:{url:'/assets/buildings/guard-post/flag.png?v=aafc25cc',frames:{"width":160,"height":114,"columns":8,"startup":12,"loop":48,"frameMs":60},highResolution:GUARD_POST_FLAG_HD},
  13:{url:SOURCE_ANIMATION_PATCHES[13].url,highResolution:SOURCE_ANIMATION_PATCHES[13].hd,frames:{width:172,height:132,columns:12,startup:0,loop:96,frameMs:recordedMs(25)/48}}
};
