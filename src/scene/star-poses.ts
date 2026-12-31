export function starRow(dx:number,dy:number,last:number):number {
  return dx||dy?(Math.round(Math.atan2(2*dy,dx)*4/Math.PI)+5)&7:last;
}

export function starColumn(frame:number,attacking:boolean,cooldown:number,delay:number):number {
  if(!attacking)return Math.floor((frame*5%352)*53/352); // 80 ticks/s, 880 ms loop
  const ticks=Math.max(1,Math.trunc(delay));
  // Column zero is impact. A hit resets the individual cooldown, then the
  // simulation counts down to zero before the next impact.
  return Math.max(0,Math.min(59,Math.floor((ticks-cooldown)*60/(ticks+1))));
}

