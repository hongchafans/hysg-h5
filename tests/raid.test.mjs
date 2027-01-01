import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {build} from 'esbuild';

async function bundle(name){
  const r=await build({entryPoints:[name],bundle:true,format:'esm',platform:'neutral',write:false,metafile:true});
  return {code:r.outputFiles[0].text,files:Object.keys(r.metafile.inputs)};
}
const url=code=>new URL('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const core=await bundle('src/battle/raid.ts');
const {Raid}=await import(url(core.code));
const soldier={id:'0',kind:1,x:-11.5,y:4.75,hp:100,radius:4,speed:1.2,delay:4,damage:20,cooldown:0};
const site=(type,x,hp=20)=>({type,level:1,hp,footprint:{x,y:0,width:21,height:21}});
const setup=(buildings,units=[soldier])=>({units,buildings,limit:500,seed:77});

test('Shared routes invalidate after demolition and advance onto the next objective',()=>{
  for(const file of core.files)assert.match(file,/^src\/(?:battle\/|core\/(?:geometry|ids|time)\.ts$)/);
  const r=new Raid(setup([site(14,42),site(15,0)]));
  r.advance(1);
  assert.deepEqual(Array.from(r.hp),[20,0]);
  r.advance(500);
  assert.equal(r.status,'victory');
  assert.equal(r.army.hits[0],2);
  const end=r.army.tick;
  r.advance(5);assert.equal(r.army.tick,end);
});

const fromGround=(x,y,i=0,targetGroup=1)=>({...soldier,id:String(i),targetGroup,x:x-y,y:(x+y)/2,speed:3});
const placed=(type,x,y)=>({...site(type,x),footprint:{x,y,width:21,height:21}});
const enclosure=()=>[placed(14,42,0),placed(17,21,0),placed(17,63,0),placed(17,42,-21),placed(17,42,21)];

test('Ground attackers take a detour through a gap, even against an adjacent wall',()=>{
  for(const targetGroup of [1,3,4]){
    const r=new Raid(setup([site(14,42),placed(17,0,0),placed(17,0,21),placed(17,0,-21)],
      [{...soldier,targetGroup}]));
    for(let step=0;step<500&&r.status==='running';step++){
      r.advance(1);
      assert.ok(!r.obstacles.some(b=>r.army.groundX[0]>b.x&&r.army.groundX[0]<b.x+b.width&&
        r.army.groundY[0]>b.y&&r.army.groundY[0]<b.y+b.height));
    }
    assert.equal(r.status,'victory');
    assert.deepEqual([...r.hp],[0,20,20,20]);
  }
});

test('A fallen HQ leaves live sites and towers active but no need to clear stray walls',()=>{
  const tower={...site(21,63),defense:{range:200,rate:60,damage:1,speed:0,splash:0}};
  const r=new Raid(setup([site(14,0),tower,site(17,-63)]));
  r.advance(1);
  assert.deepEqual([...r.hp],[0,20,20]);
  assert.equal(r.status,'running');
  assert.equal(r.launches[0].source,1);
  r.advance(500);
  assert.equal(r.status,'victory');
  assert.deepEqual([...r.hp],[0,0,20]);
  const partial=new Raid({...setup([site(14,0),tower]),limit:3});
  partial.advance(8);
  assert.equal(partial.status,'timeout');
});

test('Near gaps spare the wall while distant gaps do not pull a column away',()=>{
  for(const swap of [false,true])for(const gap of [0,3,14]){
    const tracks=[];
    for(const level of [1,5]){
      const buildings=[{...site(14,0,1000),footprint:{x:-84,y:-252,width:168,height:168}}];
      for(let i=-20;i<=20;i++)if(i!==gap)
        buildings.push({...placed(17,i*21-10.5,0),level,hp:level*60});
      if(swap)for(const {footprint:r} of buildings)[r.x,r.y]=[r.y,r.x];
      const units=(gap===0?[-6,-3,0,3,6]:[0,-21,21,-42,42]).map((x,i)=>({...soldier,id:String(i),kind:13,
        x:(swap?-1:1)*(x-177),y:(x+177)/2,speed:3}));
      const r=new Raid({...setup(buildings,units),limit:2000}),path=[],walls=new Set();
      const hit=r.hit.bind(r);
      r.hit=(id,i,amount)=>{if(id)walls.add(id);return hit(id,i,amount)};
      while(r.status==='running'){
        r.advance(1);
        if(!walls.size)path.push(...r.army.x,...r.army.y);
        for(let i=0;i<units.length;i++){
          const x=r.army.groundX[i],y=r.army.groundY[i];
          assert.ok(!r.obstacles.some(b=>x>b.x&&x<b.x+b.width&&y>b.y&&y<b.y+b.height));
        }
      }
      assert.equal(r.status,'victory');
      assert.deepEqual([...walls],gap===14?[21]:[]);
      tracks.push(path);
    }
    assert.deepEqual(...tracks);
  }
});

test('a marcher who chose a nearby gap keeps that route as the remaining distance shrinks',()=>{
  for(const [x,y,gap,width] of [[1,129,3,42],[25,249,4,42],[-15,129,4,168]]){
    const buildings=[{...site(14,0,1000),footprint:{x:-width/2,y:-189,width,height:105}}];
    for(let j=-9;j<=9;j++)if(j!==gap)buildings.push(placed(17,j*21-10.5,0));
    const r=new Raid(setup(buildings,[fromGround(x,y)]));
    r.advance(10);
    assert.ok(r.army.groundX[0]>x&&r.army.groundY[0]<y,'start heading toward the opening before reaching the wall');
    r.advance(490);
    assert.ok(r.hp[0]<1000);
    assert.ok(r.hp.slice(1).every(hp=>hp===20));
  }
});

test('Marchers converge on a common approach and separate into stationary contacts',()=>{
  const units=[-42,0,42].map((x,i)=>({...soldier,id:String(i),kind:13,
    x:x-177,y:(x+177)/2,speed:3}));
  const r=new Raid(setup([{...site(14,0,100000),footprint:{x:-84,y:-168,width:168,height:168}}],units));
  const span=()=>Math.max(...r.army.groundX)-Math.min(...r.army.groundX);
  const start=span();
  r.advance(80);
  assert.ok(span()<start*.7);
  r.advance(220);
  assert.deepEqual([...r.army.attacking],[1,1,1]);
  assert.ok(span()>5);
  const frozen=r.army.x.slice();
  let calls=0;
  const order=r.order.bind(r);
  r.order=(...args)=>{calls++;return order(...args)};
  r.advance(30);
  assert.deepEqual(r.army.x,frozen);
  assert.equal(calls,0);
});

test('A single incoming column uses the clear frontage before striking and holds through cooldown',()=>{
  const frame={x:-84,y:-168,width:168,height:168};
  const units=Array.from({length:14},(_,i)=>{
    const y=65+12*i;
    return {...soldier,kind:13,id:String(i),radius:7.2,speed:3,x:-y,y:y/2};
  });
  const r=new Raid({...setup([{...site(14,0,1000000),footprint:frame}],units),limit:800});
  const a=r.army,spots=new Map();
  for(let t=0;t<600;t++){
    r.advance(1);
    for(let i=0;i<units.length;i++){
      if(spots.has(i))assert.deepEqual([a.x[i],a.y[i]],spots.get(i));
      if(!a.attacking[i])continue;
      spots.set(i,[a.x[i],a.y[i]]);
      for(let j=0;j<i;j++)if(a.attacking[j]){
        assert.ok(Math.hypot(a.groundX[i]-a.groundX[j],a.groundY[i]-a.groundY[j])>=10);
      }
    }
  }
  assert.equal(spots.size,14);
  assert.ok(Math.max(...a.groundX)-Math.min(...a.groundX)>145);
});

test('Casualties arc into a soft ground mark at a fixed point, independent of Worker batching',async()=>{
  const {GroundMarks}=await import(url((await bundle('src/scene/casualties.ts')).code));
  const units=[soldier,{...soldier,id:'1',x:-24}];
  const tower={...site(14,42,1000),defense:{range:200,rate:10,damage:100,speed:0,splash:80}};
  const scene=setup([tower],units),r=new Raid(scene);
  r.advance(6);
  const s=r.snapshot();
  assert.deepEqual(s.casualties.map(c=>c.actor),[0,1]);
  const art={pool:'ground',drop:'air'};
  const marks=new GroundMarks(scene,art),split=new GroundMarks(scene,art);
  const draw=(layer,tick)=>{
    const list=[];
    const c={globalAlpha:.8,sprite(image,{x,y,width:w,height:h},_,opacity=1){
      list.push({image,x:x+w/2,y:y+h/2,w,h,alpha:this.globalAlpha*opacity});
    }};
    layer.draw(c,tick);layer.drawDrops(c,tick);
    assert.equal(c.globalAlpha,.8);
    return list;
  };
  marks.accept(s.casualties);marks.accept(s.casualties);
  const [a,b]=s.casualties;
  split.accept([a]);split.accept([b]);
  const flight=draw(marks,a.tick+10);
  assert.equal(flight.length,2);
  assert.ok(flight.every(m=>m.image==='air'&&m.w===m.h));
  assert.ok(flight[0].y<a.y-13);
  assert.deepEqual(flight,draw(split,a.tick+10));
  const settled=draw(marks,200);
  assert.equal(settled.length,2);
  assert.ok(settled.every(m=>m.image==='ground'&&m.w===2*m.h&&m.w<=47));
  assert.notEqual(flight[0].w,flight[1].w);
  const later=draw(marks,a.tick+15);
  for(const [i,m] of settled.entries()){
    assert.ok(m.w>=12&&m.w<=47);
    assert.equal(m.w,4*flight[i].w);
    assert.equal(flight[i].w,later[i].w);
  }
  const replay=new GroundMarks(scene,art,.25);
  replay.accept(s.casualties);
  const changed=draw(replay,200);
  for(const [i,m] of changed.entries()){
    assert.notEqual(m.w,settled[i].w);
    assert.ok(Math.abs(m.x-settled[i].x)<1e-6&&Math.abs(m.y-settled[i].y)<1e-6);
    assert.equal(m.alpha,settled[i].alpha);
  }
  assert.deepEqual(settled,draw(split,200));
  assert.deepEqual(settled,draw(marks,9500));
  const single=new GroundMarks(scene,art);single.accept([a]);
  let last;
  for(let t=a.tick;t<=a.tick+50;t++){
    const [m]=draw(single,t);
    if(m.image==='ground'){
      assert.ok(Math.abs(m.x-settled[0].x)<1e-6&&Math.abs(m.y-settled[0].y)<1e-6);
      if(last.image==='air'){
        assert.ok(Math.hypot(m.x-last.x,m.y-last.y)<12);
        assert.ok(m.w<settled[0].w*.2&&m.alpha<settled[0].alpha*.4);
      }else assert.ok(m.w>=last.w&&m.alpha>=last.alpha);
    }
    last=m;
  }
  assert.deepEqual(last,settled[0]);
  assert.equal(draw(new GroundMarks(scene,art),0).length,0);
  r.advance(1);assert.deepEqual(r.snapshot().casualties,[]);
});

test('Rubble never blocks travel or fires, whether ruined on entry or destroyed this turn',()=>{
  for(const hp of [0,20]){
    const ruin={...site(21,0,hp),defense:{range:200,damage:1000,rate:1,speed:0,splash:0}};
    const r=new Raid(setup([site(14,42),ruin]));
    let crossed=false;
    for(let i=0;i<500&&r.status==='running';i++){
      r.advance(1);
      assert.equal(r.launches.length,0);
      const x=r.army.groundX[0],y=r.army.groundY[0];
      if(x>0&&x<21&&y>0&&y<21){
        assert.equal(r.hp[1],0);
        assert.ok(!r.obstacles.includes(ruin.footprint));
        crossed=true;
      }
    }
    assert.equal(crossed,true);
    assert.equal(r.army.hits[0],hp?2:1);
    assert.equal(r.status,'victory');
  }
});

test('Clear diagonal advances both ground axes, with a live corner blocking the shortcut',()=>{
  const start={...soldier,x:0,y:-63};
  for(const wall of [false,true]){
    const r=new Raid(setup([placed(14,0,0),...(wall?[placed(17,-42,-42)]:[])],[start]));
    r.advance(1);
    if(!wall){
      assert.ok(r.army.groundX[0]>-63&&r.army.groundY[0]>-63);
      assert.ok(Math.abs(r.army.x[0])<1e-6);
    }
    while(r.status==='running'){
      r.advance(1);
      const x=r.army.groundX[0],y=r.army.groundY[0];
      assert.ok(!r.obstacles.some(b=>x>b.x&&x<b.x+b.width&&y>b.y&&y<b.y+b.height));
    }
    if(wall)assert.equal(r.hp[1],20);
    assert.equal(r.status,'victory');
  }
});

test('Attackers hold their exact positions at corners through strikes and cooldowns',()=>{
  const units=[{...soldier,x:1,y:-.5},{...soldier,id:'1',x:-1,y:-.5}];
  const r=new Raid(setup([site(14,0,1000)],units));
  for(let tick=1;tick<=12;tick++){
    r.advance(1);
    for(let i=0;i<2;i++){
      assert.equal(r.army.attacking[i],1);
      assert.equal(r.army.speed[i],0);
      assert.equal(r.army.x[i],units[i].x);
      assert.equal(r.army.y[i],units[i].y);
      assert.equal(r.army.hits[i],Math.ceil(tick/5));
    }
  }
});

test('A late arrival adjusts before attacking, never displaces a fighter, and moves again after demolition',()=>{
  const units=[soldier,{...soldier,id:'1',x:-15.5,y:2.75}];
  const r=new Raid(setup([site(14,84,100),site(15,0,520)],units));
  const positions=[null,null];
  let movedAgain=false;
  for(let tick=1;tick<=500&&r.status==='running';tick++){
    const before=units.map((_,i)=>[r.army.x[i],r.army.y[i]]);
    const standing=r.hp[1]>0;
    r.advance(1);
    for(let i=0;i<2;i++){
      const p=[r.army.x[i],r.army.y[i]];
      if(r.army.attacking[i])assert.deepEqual(p,before[i]);
      if(standing){
        if(r.army.attacking[i])positions[i]??=p;
        if(positions[i])assert.deepEqual(p,positions[i]);
      }else if(!r.army.attacking[i]&&p[0]!==positions[i]?.[0])movedAgain=true;
    }
  }
  assert.ok(positions.every(Boolean));
  assert.notDeepEqual(positions[0],positions[1]);
  assert.ok(movedAgain);
  assert.equal(r.status,'victory');
});

test('When surrounded, breach the blocking ring, ignore a closer stray wall and stop once open',()=>{
  const r=new Raid(setup([...enclosure(),site(17,-42)]));
  r.advance(500);
  assert.equal(r.status,'victory');
  assert.equal(r.hp[5],20);
  assert.equal(r.army.hits[0],2);
});

test('Two concentric rings require only one opening per layer',()=>{
  const buildings=enclosure();
  for(const x of [21,42,63])for(const y of [-42,42])buildings.push(placed(17,x,y));
  for(const x of [0,84])for(const y of [-21,0,21])buildings.push(placed(17,x,y));
  // Close the corners between the inner and outer segments.
  for(const x of [21,63])for(const y of [-21,21])buildings.push(placed(17,x,y));
  const r=new Raid(setup(buildings));
  r.advance(500);
  assert.equal(r.status,'victory');
  assert.equal(r.army.hits[0],3);
});

test('a nearer enclosed site takes priority over a farther exposed one',()=>{
  const r=new Raid(setup([...enclosure(),site(15,-84)]));
  r.advance(1);
  assert.equal(r.order(-1,10.5)?.index,1);
  r.advance(500);
  assert.equal(r.status,'victory');
  assert.equal(r.hp[5],0);
  assert.equal(r.army.hits[0],3);
});

const rocket=(x=0,y=0)=>({...site(23,x,100000),footprint:{x,y,width:73.5,height:73.5}});

test('both fronts keep their own closest breach after the faster side opens',()=>{
  for(const mirror of [false,true]){
    const buildings=enclosure();
    const near=mirror?2:1,opposite=mirror?1:2;
    buildings[0].hp=100000;
    buildings[opposite].hp=100;
    const a=fromGround(20,10.5),b=fromGround(85,10.5,1);
    const r=new Raid(setup(buildings,[a,b]));
    r.advance(1);
    assert.equal(r.hp[near],0);
    assert.equal(r.hp[opposite],80,'the other front still hits on the same tick');
    r.advance(60);
    assert.equal(r.hp[opposite],0);
    assert.deepEqual([...r.hp.slice(3)],[20,20]);
  }
});

test('a sealed rocket tower four tiles away wins over an exposed tower eight tiles away',()=>{
  for(const targetGroup of [1,4]){
    const tower={...rocket(-241.5,-36.75),type:21};
    const buildings=[placed(14,504,504),rocket(84,-36.75),tower];
    for(const y of [-42,-21,0,21])for(const x of [63,168])buildings.push(placed(17,x,y));
    for(const y of [-63,42])for(let x=63;x<=168;x+=21)buildings.push(placed(17,x,y));
    const r=new Raid(setup(buildings,[fromGround(0,0,0,targetGroup)]));
    r.advance(350);
    assert.ok(r.hp[1]<buildings[1].hp);
    assert.equal(r.hp[2],tower.hp);
    const holes=buildings.filter((b,i)=>b.type===17&&r.hp[i]===0);
    assert.equal(holes.length,1);
    assert.equal(holes[0].footprint.x,63);
  }
});

function ring(tower,gap=0){
  const buildings=[{...placed(14,504,504),hp:1000000},tower];
  const min=-21-gap,max=84+gap;
  const wall=(x,y)=>({...placed(17,x,y),hp:1000});
  for(let i=min;i<=max;i+=21)for(const edge of [min,max]){
    buildings.push(wall(i,edge));
    if(i!==min&&i!==max)buildings.push(wall(edge,i));
  }
  return buildings;
}

test('an open side of a ring is used only for a short detour, with the same tower as the objective',()=>{
  for(const [gapX,gapY,shouldBypass] of [[63,-21,true],[-21,0,true],[0,84,false]]){
    const buildings=ring(rocket(5.25,5.25)).filter(({footprint:b})=>b.x!==gapX||b.y!==gapY);
    const other={...rocket(-31.5,-283.5),type:21};
    buildings.push(other);
    const r=new Raid(setup(buildings,[fromGround(8,-99,0,4)]));
    r.advance(500);
    const damaged=buildings.filter((b,i)=>b.type===17&&r.hp[i]<b.hp);
    assert.equal(damaged.length,shouldBypass?0:1);
    if(!shouldBypass)assert.equal(damaged[0].footprint.y,-21);
    assert.ok(r.hp[1]<buildings[1].hp);
    assert.equal(r.hp.at(-1),other.hp);
  }
});

test('a new nearby gap releases attackers even when the wall they are hitting is still standing',()=>{
  const buildings=ring(rocket(5.25,5.25));
  const wall=x=>buildings.findIndex(b=>b.footprint.x===x&&b.footprint.y===-21);
  const r=new Raid(setup(buildings,[fromGround(10.5,-22)]));
  r.advance(6);
  const hp=r.hp[wall(0)];
  assert.ok(hp<1000&&hp>0);
  r.hit(wall(21),0,1000);
  r.advance(250);
  assert.equal(r.hp[wall(0)],hp);
  assert.ok(r.hp[1]<buildings[1].hp);
});

test('reinforcements from a new direction breach their own nearest segment after the first gap is open',()=>{
  for(const [x,y,wallX,wallY] of [[73.5,190,63,84],[190,52.5,84,42],[-110,31.5,-21,21]]){
    const buildings=ring(rocket(5.25,5.25));
    const units=[fromGround(10.5,-90),fromGround(x,y,1)].map(u=>({...u,damage:200}));
    const wave=(i,tick)=>{
      const {x,y}=units[i];
      return {tick,point:{x,y},entries:[{i,x,y,landing:48}]};
    };
    const r=new Raid({...setup(buildings,units),waves:[wave(0,0)]});
    const holes=()=>buildings.filter((b,i)=>b.type===17&&!r.hp[i]).map(b=>[b.footprint.x,b.footprint.y]);
    r.advance(175);
    assert.deepEqual(holes(),[[0,-21]]);
    r.reinforce(wave(1,175));
    r.advance(220);
    assert.deepEqual(holes(),[[0,-21],[wallX,wallY]]);
    assert.ok(r.hp[1]>0);
  }
});

test('two oblique approaches to a corner choose their own near faces in either deployment order',()=>{
  for(const east of [false,true])for(const south of [false,true])for(const reverse of [false,true]){
    const buildings=ring(rocket(5.25,5.25));
    const x=d=>east?84+d:-d,y=d=>south?84+d:-d;
    const units=[fromGround(x(50),y(120)),fromGround(x(120),y(50),1)];
    if(reverse)units.reverse();
    const r=new Raid(setup(buildings,units)),hit=r.hit.bind(r);
    const walls=[new Set(),new Set()];
    r.hit=(id,i,amount)=>{
      const {type,footprint:b}=buildings[id];
      if(type===17)walls[Number(units[i].id)].add([b.x,b.y].join(','));
      return hit(id,i,amount);
    };
    r.advance(460);
    assert.deepEqual([...walls[0]],[[east?63:0,south?84:-21].join(',')]);
    assert.deepEqual([...walls[1]],[[east?84:-21,south?63:0].join(',')]);
    assert.ok(r.hp[1]<buildings[1].hp);
  }
});

test('one breach feeds all four faces, even flush against a wall, then everyone can leave',()=>{
  for(const gap of [0,21])for(let side=0;side<4;side++){
    const x0=[5.25,10.5,5.25,0][side],y0=[0,5.25,10.5,5.25][side];
    const buildings=ring(rocket(x0,y0),gap);
    const units=Array.from({length:24},(_,i)=>{
      const across=42+(i%8-3.5)*4,depth=-101-gap-Math.floor(i/8)*15;
      const [x,y]=[[across,depth],[84-depth,across],[across,84-depth],[depth,across]][side];
      return {...fromGround(x,y,i),radius:6};
    });
    const r=new Raid({...setup(buildings,units),limit:2100}),a=r.army;
    const advanceTo=tick=>{
      while(a.tick<tick&&r.status==='running'){
        r.advance(1);
        for(let i=0;i<units.length;i++){
          const x=a.groundX[i],y=a.groundY[i];
          assert.ok(!r.obstacles.some(b=>x>b.x&&x<b.x+b.width&&y>b.y&&y<b.y+b.height),'crossed a wall or building');
        }
      }
    };
    advanceTo(800);
    const damaged=buildings.filter((b,i)=>b.type===17&&r.hp[i]<b.hp);
    assert.equal(damaged.length,1);
    const {x,y}=damaged[0].footprint;
    assert.equal([y,x,y,x][side],[-21-gap,84+gap,84+gap,-21-gap][side]);
    const sides=new Set(),positions=new Set();
    for(let i=0;i<units.length;i++){
      assert.equal(a.attacking[i],1);
      const x=a.groundX[i],y=a.groundY[i];
      positions.add(Math.round(x)+','+Math.round(y));
      sides.add(y<=y0?'top':y>=y0+73.5?'bottom':x<=x0?'left':'right');
    }
    assert.equal(sides.size,4);
    assert.equal(positions.size,units.length);
    advanceTo(2050);
    assert.equal(r.hp[1],0);
    assert.ok(a.groundX.every(x=>x>=503)&&a.groundY.every(y=>y>=503),'a fighter stayed behind');
  }
});

test('Preferred groups select defenses or loot before generic buildings and fall back after destruction',()=>{
  for(const [group,expected] of [[1,0],[3,1],[4,2]]){
    const r=new Raid(setup([site(15,0,100),site(6,42),site(21,84),site(14,126)],[{...soldier,targetGroup:group}]));
    r.advance(1);
    assert.equal(r.order(r.army.groundX[0],r.army.groundY[0],group)?.index,expected);
  }
  const r=new Raid(setup([site(14,42),site(21,0)],[{...soldier,targetGroup:4}]));
  r.advance(500);
  assert.equal(r.status,'victory');assert.equal(r.army.hits[0],2);
});

test('Ram is spent on contact, with splash limited to adjacent walls',()=>{
  const r=new Raid(setup([site(14,42),site(17,0),site(17,21),site(17,84)],[{...soldier,kind:5}]));
  r.advance(10);assert.equal(r.status,'defeat');assert.equal(r.alive,0);
  assert.equal(r.hp[0],20);assert.equal(r.hp[1],0);
  assert.ok(r.hp[2]>0&&r.hp[2]<20);assert.equal(r.hp[3],20);
});

test('A ram seeks a wall past another target, and has only a single hit without walls',()=>{
  const ram={...soldier,kind:5,targetGroup:2};
  const wall=new Raid(setup([site(14,0),site(17,42)],[ram]));
  wall.advance(500);
  assert.deepEqual([...wall.hp],[20,0]);
  const single=new Raid(setup([site(14,42),site(15,0)],[ram]));
  single.advance(1);
  assert.deepEqual([...single.hp],[20,0]);assert.equal(single.alive,0);
});

test('A projectile only applies damage at arrival. A lost target cannot be killed twice',()=>{
  const tower={...site(14,42,1000),defense:{damage:100,speed:5,range:100,rate:1,splash:0}};
  const r=new Raid(setup([tower]));r.advance(1);
  assert.equal(r.launches.length,1);
  const due=r.launches[0].arrival;
  r.advance(due-2);
  assert.equal(r.army.hp[0],100);
  r.advance(1);assert.equal(r.status,'defeat');assert.equal(r.impacts.length,1);
  assert.equal(r.alive,0);
});

test('Timeout freezes the result and transferred buffers never detach simulation state',()=>{
  const r=new Raid({...setup([site(14,105)]),limit:3});
  r.advance(2);const s=r.snapshot();
  structuredClone(s,{transfer:[s.units.buffer,s.buildings.buffer]});
  r.advance(3);
  assert.equal(r.army.tick,3);assert.equal(r.status,'timeout');assert.equal(r.hp[0],20);
  assert.equal(r.army.hp[0],100);
});

const crossbowScene=units=>({
  ...setup([site(14,210,1e6),{...site(25,0,1e6),defense:{
    range:100,rate:20,damage:10,speed:0,splash:0,burst:{shots:44,recovery:360}
  }}],units.map((u,i)=>({...soldier,id:String(i),speed:0,damage:0,hp:1e6,...u}))),
  limit:3000
});

test('Crossbow matches two native 11s bursts separated by 4.5s recovery, including target switches',()=>{
  const r=new Raid(crossbowScene([{hp:10},{x:-45}]));
  r.advance(2120);
  const cycle=begin=>Array.from({length:44},(_,i)=>begin+(i+1)*20);
  const ticks=[...cycle(0),...cycle(1240)];
  assert.deepEqual(r.launches.map(s=>s.tick),ticks);
  assert.deepEqual(r.impacts.map(s=>s.arrival),ticks);
  assert.equal(r.launches[0].victim,0);
  assert.equal(r.launches[1].victim,1);
});

test('Killing the only in-range target starts cooldown immediately and resets the next burst',()=>{
  const r=new Raid(crossbowScene([{hp:10},{x:-400}]));
  r.advance(20);
  assert.deepEqual(r.launches.map(s=>s.tick),[20]);
  r.army.x[1]=-45;
  r.advance(379);
  assert.equal(r.launches.length,0);
  r.advance(881);
  assert.deepEqual(r.launches.map(s=>s.tick),Array.from({length:44},(_,i)=>400+i*20));
});

test('Web Worker bridge runs the same 480-unit battle as direct execution through settlement',async()=>{
  const config=await bundle('tests/simulation/config.ts');
  const {scenario}=await import(url("const fetch=async()=>({ok:true,json:async()=>("+readFileSync('public/bym-original/catalog.json','utf8')+")});"+config.code));
  const scene=scenario(480,0,4);
  assert.deepEqual(scene.units.filter((_,i)=>i<56&&i%4===0).map(u=>u.targetGroup),
    [1,4,3,1,2,4,1,1,3,4,4,1,1,1]);
  assert.equal(scene.buildings.length,71);
  assert.equal(scene.buildings.filter(b=>b.defense).length,5);
  const tower=type=>scene.buildings.find(b=>b.type===type).defense;
  assert.equal(tower(21).rate,160);
  assert.equal(tower(20).rate,80);
  assert.equal(tower(20).lift,28);
  assert.equal(tower(23).rate,240);
  assert.equal(tower(25).rate,20);
  assert.deepEqual(tower(25).burst,{shots:44,recovery:360});
  assert.deepEqual(scenario(480,0,4),scene);
  const code=(await bundle('src/scene/raid-worker.ts')).code;
  const thread=new Worker(url(`import {parentPort} from 'node:worker_threads';
    const self={postMessage:(data,options)=>parentPort.postMessage(data,options.transfer)};
    ${code}
    parentPort.on('message',data=>self.onmessage({data}));`));
  const call=async data=>{const ready=once(thread,'message');thread.postMessage(data);return (await ready)[0];};
  try{
    const r=new Raid(scene);
    const hit=r.hit.bind(r),wallAttackers=new Set(),breaches=new Set();
    r.hit=(target,actor,amount)=>{
      if(scene.buildings[target].type===17){
        wallAttackers.add(scene.units[actor].kind);
        if(scene.units[actor].kind!==5)breaches.add(target);
      }
      return hit(target,actor,amount);
    };
    assert.equal(await call('prepare'),'ready');
    assert.deepEqual(await call({start:scene}),r.snapshot());
    const previous=new Map(),types=new Set(),fallen=new Set();
    let steps=0,shots=0;
    while(r.status==='running'){
      const n=steps++%2?8:5;
      const frame=call({steps:n});
      r.advance(n);
      const snap=r.snapshot();
      assert.deepEqual(await frame,snap);
      assert.equal(snap.alive,r.army.hp.filter(x=>x>0).length);
      for(const death of snap.casualties){
        assert.ok(!fallen.has(death.actor));
        assert.ok(death.tick>snap.tick-n&&death.tick<=snap.tick);
        assert.equal(r.army.hp[death.actor],0);
        assert.equal(r.army.x[death.actor],death.x);
        assert.equal(r.army.y[death.actor],death.y);
        fallen.add(death.actor);
      }
      assert.equal(fallen.size,480-r.alive);
      shots+=snap.launches.length;
      for(const shot of snap.launches){
        const b=scene.buildings[shot.source];
        if(previous.has(shot.source))assert.ok(shot.tick-previous.get(shot.source)>=b.defense.rate);
        assert.ok(shot.arrival>=shot.tick+b.defense.lift);
        previous.set(shot.source,shot.tick);
        types.add(b.type);
      }
      for(let i=0;i<480;i++)if(r.army.hp[i]>0){
        const x=r.army.groundX[i],y=r.army.groundY[i];
        assert.ok(!r.obstacles.some(o=>x>o.x&&x<o.x+o.width&&y>o.y&&y<o.y+o.height));
      }
    }
    assert.equal(r.status,'victory');assert.equal(shots,63);
    assert.deepEqual([...wallAttackers].sort((a,b)=>a-b),[1,3,4,5,8,13,14]);
    // The short southern and eastern walls can be bypassed. The remaining
    // breaches are on the long northern barrier or its corner.
    assert.deepEqual([...breaches],[52,57,43,39]);
    assert.ok(scene.buildings.every((b,i)=>b.type===17||r.hp[i]===0));
    assert.deepEqual([...types].sort(),[20,21,23,25]);
    // Check every attack and intervening cooldown step, including steps
    // skipped by the rendering clock. Compare against batched execution.
    const single=new Raid(scene);
    const x=new Float64Array(480),y=new Float64Array(480);
    while(single.status==='running'){
      const a=single.army;
      x.set(a.x);y.set(a.y);
      single.advance(1);
      for(let i=0;i<480;i++)if(a.attacking[i]){
        assert.equal(a.x[i],x[i]);
        assert.equal(a.y[i],y[i]);
        assert.equal(a.speed[i],0);
      }
      for(const h of single.damage){
        assert.equal(a.x[h.actor],h.x);
        assert.equal(a.y[h.actor]-5,h.y);
      }
    }
    assert.equal(single.army.tick,r.army.tick);
    assert.deepEqual(single.snapshot().units,r.snapshot().units);
    assert.deepEqual(single.hp,r.hp);
  }finally{await thread.terminate();}
});

test('Sustained melee shows every hit for its full life with no third row on the next strike',async()=>{
  const {CombatNumberBatch}=await import(url((await bundle('src/render/combat-number-batch.ts')).code));
  const {CombatNumberAvoidance}=await import(url((await bundle('src/render/combat-number-avoidance.ts')).code));
  const config=await bundle('tests/simulation/config.ts');
  const {scenario}=await import(url("const fetch=async()=>({ok:true,json:async()=>("+readFileSync('public/bym-original/catalog.json','utf8')+")});"+config.code));
  const {STEP_MS}=await import(url(core.code));
  const glyph={width:28,height:16};
  for(const u of scenario(14,0,1).units){
    if(u.kind===5)continue;
    const source={troopId:'C'+u.kind},hits=[];
    const unit={...u,x:15,y:5},target={...site(14,-84,1e6),footprint:{x:-84,y:0,width:84,height:84}};
    const raid=new Raid(setup([target],[unit]));
    let now=0,draws=0,peak=0;
    const batch=new CombatNumberBatch(new CombatNumberAvoidance(),()=>now,()=>{});
    batch.glyphs.set(u.damage,glyph);
    for(let i=0;i<380;i++){
      raid.advance(1);now=raid.army.tick*STEP_MS;draws=0;
      for(const hit of raid.damage){
        if(hits.length)assert.equal(now-hits.at(-1),875);
        hits.push(now);batch.show(100,100,hit.amount,source);
      }
      batch.update({drawImage:()=>draws++});
      assert.equal(draws,hits.filter(t=>now-t<1640).length);
      peak=Math.max(peak,draws);
    }
    assert.ok(hits.length>=4);
    assert.equal(peak,2);assert.equal(batch.stats.created,hits.length);
  }
});

test('Battle overlay draws the cached glyph once per hit with the original rise and lifetime',async()=>{
  const {CombatNumberBatch}=await import(url((await bundle('src/render/combat-number-batch.ts')).code));
  const {CombatNumberAvoidance}=await import(url((await bundle('src/render/combat-number-avoidance.ts')).code));
  let time=0;
  const glyph={width:28,height:16},drawn=[];
  const batch=new CombatNumberBatch(new CombatNumberAvoidance(),()=>time,()=>{});
  batch.glyphs.set(120,glyph);
  const draw=ms=>{
    time=ms;drawn.length=0;
    batch.update({drawImage:(image,x,y)=>{assert.equal(image,glyph);drawn.push([x,y]);}});
    return drawn;
  };
  batch.show(100,100,120,{troopId:'C1'});
  batch.show(200,100,120,{footprint:[{}]});
  batch.show(300,100,120,{troopId:'C13'});
  assert.deepEqual(draw(0),[[86,92],[186,92],[286,92]]);
  assert.deepEqual(draw(1000),[[86,67],[186,67],[286,67]]);
  assert.deepEqual(draw(1640),[[186,51]]);
  assert.equal(draw(2000).length,0);
  assert.equal(batch.stats.active,0);
});

test('Building HP has its own glyph and lifetime and never emits another attack',async()=>{
  const {CombatNumberBatch}=await import(url((await bundle('src/render/combat-number-batch.ts')).code));
  const {CombatNumberAvoidance}=await import(url((await bundle('src/render/combat-number-avoidance.ts')).code));
  const red={width:32,height:16},blue={width:28,height:16},drawn=[];
  let time=0,attacks=0;
  const batch=new CombatNumberBatch(new CombatNumberAvoidance(),()=>time,()=>attacks++);
  batch.glyphs.set(64000,blue);batch.glyphs.set(-64000,red);
  batch.show(0,10,64000,{});
  batch.showDestruction(150,120,64000);
  const draw=ms=>{
    time=ms;drawn.length=0;
    batch.update({drawImage:(image,x,y)=>drawn.push([image,x,y])});
    return drawn.filter(([image])=>image===red);
  };
  assert.deepEqual(draw(0),[[red,134,112]]);
  assert.deepEqual(draw(800),[[red,134,92]]);
  assert.deepEqual(draw(1640),[]);
  assert.equal(drawn[0][0],blue);assert.equal(attacks,1);
});
