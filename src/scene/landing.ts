import {LANDING_STEPS} from '../battle/deploy';

// Surface troops enter 90 px above their committed ground point. The visual
// bounce never changes the map coordinate used for targeting or pathfinding.
export function landingHeight(remaining:number){
  if(!(remaining>0))return 0;
  const t=1-Math.min(1,remaining/LANDING_STEPS);
  if(t<4/11)return 90*(1-7.5625*t*t);
  if(t<8/11)return 90*(.25-7.5625*(t-6/11)**2);
  if(t<10/11)return 90*(.0625-7.5625*(t-9/11)**2);
  return 90*(.015625-7.5625*(t-10.5/11)**2);
}
