// Both combat loops spend one step striking and decrement the personal
// cooldown on subsequent contact steps. 70 steps at 80 Hz = 875 ms.
export const SANGUO_MELEE_COOLDOWN_TICKS=70-1;

// A unit can reach the last waypoint while it is still outside the actual
// footprint. No cooldown elapses until the target is really in reach.
export const HOLD=0, COUNT_DOWN=1, STRIKE=2;
export function meleeAction(remaining:number,contact:boolean){
  return !contact?HOLD:remaining<=0?STRIKE:COUNT_DOWN;
}

export function afterStrike(remaining:number,delay:number):number{
  return (remaining+(delay|0))|0;
}

export function afterWaiting(remaining:number):number{
  return (remaining-1)|0;
}
