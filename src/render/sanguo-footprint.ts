import {sanguoPlacementToIso,type Rect} from '../core/geometry';
import type {WorldRenderer} from './world-renderer';

// One reusable diamond per footprint and validity, independent of map position.
// The same sprite sits below shadows on both renderers.
export class PlacementGuides {
  private readonly tiles=new Map<string,HTMLCanvasElement>();
  draw(world:WorldRenderer,{x,y,width,height}:Rect,valid:boolean){
    const key=[width,height,valid].join('/');
    let tile=this.tiles.get(key);
    if(!tile){
      tile=document.createElement('canvas');
      tile.width=Math.ceil(width+height)+2;
      tile.height=Math.ceil((width+height)/2)+2;
      const ctx=tile.getContext('2d')!;
      ctx.translate(height+1,1);
      ctx.lineJoin='round';
      ctx.strokeStyle=valid?'#fff':'#f00';
      ctx.fillStyle=valid?'#ffffff40':'#ff00007f';
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.lineTo(width,width/2);
      ctx.lineTo(width-height,(width+height)/2);
      ctx.lineTo(-height,height/2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.tiles.set(key,tile);
    }
    const origin=sanguoPlacementToIso(x,y);
    world.sprite(tile,{x:origin.x-height-1,y:origin.y-1,width:tile.width,height:tile.height});
  }
}
