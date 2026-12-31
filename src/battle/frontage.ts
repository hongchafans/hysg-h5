import {onPerimeter,type Point,type Rect} from './contact';

type Claim={point:Point;radius:number};
export type ApproachPlan={id:number;path:Point[];next:number};

// A straight walk, including the turns between two faces of a building,
// is safe if its enclosing box does not enter any standing footprint.
function clear(a:Point,b:Point,obstacles:readonly Rect[]){
  const l=Math.min(a.x,b.x),r=Math.max(a.x,b.x),t=Math.min(a.y,b.y),d=Math.max(a.y,b.y);
  for(const o of obstacles)if(l<o.x+o.width&&r>o.x&&t<o.y+o.height&&d>o.y)return false;
  return true;
}

// Reserve while approaching. Waiting until contact makes a whole column
// choose the same point. Existing attackers never surrender their place.
export class Frontage {
  private claims=new Map<number,Claim>();
  release(i:number){this.claims.delete(i);}
  keep(i:number,point:Point,radius:number){this.claims.set(i,{point,radius});}

  reserve(i:number,id:number,radius:number,p:Point,frame:Rect,t:number,obstacles:readonly Rect[]):ApproachPlan{
    const start=onPerimeter(frame,t),w=frame.width,h=frame.height,total=2*(w+h);
    const stride=Math.max(2,Math.min(4,radius/2));
    const claims:Claim[]=[];
    for(const [actor,claim] of this.claims){
      const q=claim.point,margin=radius+claim.radius;
      if(actor!==i&&q.x>=frame.x-margin&&q.x<=frame.x+w+margin&&
          q.y>=frame.y-margin&&q.y<=frame.y+h+margin)claims.push(claim);
    }
    let best=Infinity,point=start,path=[start];
    // Search both ways, stopping at the first blocked segment. Distinct
    // places win over piling onto a full edge. In a completely surrounded
    // fight, distribute the remaining attackers over the available space.
    for(const sign of [1,-1]){
      const turns:Point[]=[];
      let prev=start;
      const corners=[0,w,w+h,2*w+h].map(c=>(sign*(c-t)+total)%total)
        .filter(d=>d>1e-6).sort((a,b)=>a-b);
      let corner=0;
      for(let d=0;d<=total/2&&d<best;d+=stride){
        const q=onPerimeter(frame,t+d*sign);
        if(d>=corners[corner]){
          const turn=onPerimeter(frame,t+sign*corners[corner++]);
          if(!clear(prev,turn,obstacles))break;
          turns.push(turn);
          prev=turn;
        }
        if(!clear(prev,q,obstacles))break;
        prev=q;
        let cost=d;
        for(const other of claims){
          const dx=q.x-other.point.x,dy=q.y-other.point.y;
          const gap=radius+other.radius;
          const dist=dx*dx+dy*dy;
          if(dist<gap*gap){
            const overlap=1-Math.sqrt(dist)/gap;
            // A full overlap costs more than walking halfway around the largest site.
            cost+=420*overlap*overlap;
            if(cost>=best)break;
          }
        }
        if(cost>=best)continue;
        best=cost;
        point=q;
        path=[start,...turns,q];
      }
    }
    // Fans on one face can aim straight at their own spot. Beyond a
    // corner, take the furthest visible turn and follow the perimeter.
    let next=path.length-1;
    while(next>0&&!clear(p,path[next],obstacles))next--;
    this.keep(i,point,radius);
    return {id,path,next};
  }
}
