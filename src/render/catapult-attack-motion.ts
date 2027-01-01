import {CATAPULT_RELEASE_MS,STEP_MS} from '../core/time';
export {CATAPULT_RELEASE_MS} from '../core/time';
/** Game-clock phases; ammunition leaves only after the complete lift. */
export const CATAPULT_ATTACK_PHASE_MS={lift:CATAPULT_RELEASE_MS,topHold:50,lower:225,reload:325} as const;
export const CATAPULT_ATTACK_MOTION_MS=950;
export const CATAPULT_ATTACK_FRAME_MS=25;
export const CATAPULT_RISE_PX=378*99/1415;
// The cup reaches its loaded plateau in source frames 529–532.
// Keep the 350ms release. The final loaded cell is 13, before the empty cup.
const LOADED_RISE_MS=250;
// Capture 19.35s + t. Follow the travel between distinct source poses,
// without repeating the held frames of the recording on the way down.
function travel(t:number){
 // The ball top is level in 19.433–19.500 and 8px short of peak at
 // 19.533–19.567. Interpolate across the gap instead of jumping 16px.
 if(t<100)return t/400;
 if(t<150)return .25+(t-100)/50*.12;
 if(t<190)return .37+(t-150)/40*.38;
 if(t<LOADED_RISE_MS)return .75+(t-190)/(LOADED_RISE_MS-190)*.25;
 const down=t-CATAPULT_RELEASE_MS-CATAPULT_ATTACK_PHASE_MS.topHold;
 if(down<=0)return 1;
 if(down<50)return 1-down/50*(10/32);
 return 22/32*Math.max(0,1-(down-50)/(CATAPULT_ATTACK_PHASE_MS.lower-50));
}
export function catapultAttackPose(elapsedMs:number){
 const {lift,topHold,lower}=CATAPULT_ATTACK_PHASE_MS;
 if(elapsedMs<0||elapsedMs>=CATAPULT_ATTACK_MOTION_MS)return{height:0,loaded:true,phase:'idle' as const};
 if(elapsedMs<lift)return{height:travel(elapsedMs),loaded:true,phase:'lift' as const};
 if(elapsedMs<lift+topHold)return{height:1,loaded:false,phase:'released' as const};
 if(elapsedMs<lift+topHold+lower)return{height:travel(elapsedMs),loaded:false,phase:'lower' as const};
 return{height:0,loaded:false,phase:'reload' as const};
}
// The baked sprite heights follow smoothstep. Invert it for linear travel.
function cell(height:number){
 return Math.round(14*(.5-Math.sin(Math.asin(1-2*height)/3)));
}
// The first two timeline cells contain the empty cradle. Cell 2 is the
// first loaded pose and also the first frame of the lift.
export const CATAPULT_IDLE_FRAME=2;
export function catapultAttackFrame(elapsedMs:number):number{
 if(elapsedMs<0||elapsedMs>=CATAPULT_ATTACK_MOTION_MS)return CATAPULT_IDLE_FRAME;
 const i=cell(travel(elapsedMs));
 if(elapsedMs<CATAPULT_RELEASE_MS)return 1+Math.min(13,Math.max(1,i));
 return i===14?15:33-i;
}
export const CATAPULT_EMPTY_FRAME=catapultAttackFrame(CATAPULT_ATTACK_PHASE_MS.lift+CATAPULT_ATTACK_PHASE_MS.topHold+CATAPULT_ATTACK_PHASE_MS.lower);
export function catapultCooldownMs(tower:{cooldownTicks:number}):number {
 return tower.cooldownTicks>0?tower.cooldownTicks*STEP_MS:CATAPULT_ATTACK_MOTION_MS;
}
