import type {Building} from '../battle/raid';
import {sanguoPlacementToIso,type Rect} from '../core/geometry';
import type {DirectSpriteSource} from './sprite-draw-cache';

export type BuildingSurface={width:number;height:number;source?:DirectSpriteSource};
export type BuildingLayer='shadow'|'body'|'weapon';
type Layer={offset:Rect;surface:BuildingSurface};

// Scene-local visual state. Only snapshots update health, never the renderer.
export class BuildingView {
  readonly bar={x:0,y:0};
  readonly anchor;
  readonly type:number;
  readonly level:number;
  readonly range:number;
  readonly footprint:Rect;
  readonly layers:Partial<Record<BuildingLayer,Layer>>={};
  readonly maxHealth:number;
  readonly cooldownTicks:number;
  depth:number;
  health:number;
  aim?:{x:number;y:number};

  constructor(b:Building,readonly index:number){
    const {x,y,width,height}=b.footprint;
    this.anchor=sanguoPlacementToIso(x,y);
    this.depth=this.anchor.y+(width+height)/4;
    this.footprint={x:0,y:0,width,height};
    this.type=b.type;
    this.level=b.level;
    this.range=b.defense?.range??0;
    this.cooldownTicks=b.defense?.rate??0;
    this.health=b.hp;
    this.maxHealth=Math.max(b.hp,b.maxHp??b.hp);
  }
  position(x:number,y:number){
    Object.assign(this.anchor,sanguoPlacementToIso(x,y));
    const {width,height}=this.footprint;
    this.depth=this.anchor.y+(width+height)/4;
  }
  setLayer(key:BuildingLayer,offset:Rect,surface:BuildingSurface){
    this.layers[key]={offset,surface};
  }
}
