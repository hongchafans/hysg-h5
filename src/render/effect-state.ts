type Point={x:number;y:number};
export type Projectile=Point&{id:string;origin:Point;aim:Point;flightMs:number;progress?:number};
export type FlameSweep={origin:Point;aim:Point;elapsed:number;frame:number;height:number;angle?:number};
// Local to one scene. The simulation clock is measured in milliseconds.
export type EffectState={now:number;projectiles:Record<string,Projectile>};
