import {ARCHER_BODY_TIMES} from './archer-component-frames';
import {ARCHER_EFFECT_TIMING as t} from './archer-effect-data';
/** Source-marked independent starts/ends, including pauses. */
export const ARCHER_ATTACK_TIMING=t;
export const ARCHER_ATTACK_PHASE_MS={roofUp:t.roofUp-t.roofStart,wallsIn:t.insetEnd-t.insetStart,heightDown:t.lowerEnd-t.lowerStart,heightUp:t.heightRestored-t.heightRestoreStart,wallsOut:t.wallsRestored-t.wallsRestoreStart,roofDown:t.roofDown-t.roofDownStart};
export const ARCHER_ATTACK_PHASE_ENDS=[t.roofUp,t.insetEnd,t.heightRestored,t.wallsRestored,t.end] as const;
export const ARCHER_ATTACK_MOTION_MS=t.end;
export const ARCHER_ATTACK_FRAME_MS=1000/60;
const ramp=(time:number,a:number,b:number)=>b<=a?(time>=b?1:0):Math.max(0,Math.min(1,(time-a)/(b-a)));
export function archerAttackPose(time:number){
 if(time<0||time>=t.end)return {roof:0,walls:0,height:0,phase:'idle'};
 const roof=ramp(time,t.roofStart,t.roofUp)-ramp(time,t.roofDownStart,t.roofDown),walls=ramp(time,t.insetStart,t.insetEnd)-ramp(time,t.wallsRestoreStart,t.wallsRestored),height=ramp(time,t.lowerStart,t.lowerEnd)-ramp(time,t.heightRestoreStart,t.heightRestored);
 let phase='idle';
 if(time>=t.roofDownStart&&time<t.roofDown)phase='roof-down';
 else if(time>=t.wallsRestoreStart&&time<t.wallsRestored)phase='walls-out';
 else if(time>=t.heightRestoreStart&&time<t.heightRestored)phase='height-up';
 else if(time>=t.insetStart&&time<t.insetEnd)phase='inset-lowering';
 else if(time>=t.roofStart&&time<t.roofUp)phase='roof-up';
 else if(roof>0)phase=time<t.insetStart?'roof-ready':height>0?'height-hold':walls>0?'height-ready':'walls-ready';
 return {roof,walls,height,phase};
}
export function archerAttackFrame(time:number):number {
 if(time<0||time>=t.end)return 0;
 let i=0;while(i+1<ARCHER_BODY_TIMES.length&&ARCHER_BODY_TIMES[i+1]<=time+1e-7)i++;
 return i+1;
}
