import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

class Element {
  children=[];
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  querySelector(name){return this[name]??=new Element();}
  addEventListener(){}
  setAttribute(){}
  showModal(){this.open=true;}
  close(){this.open=false;}
  remove(){}
}
globalThis.document=Object.assign(new Element(),{body:new Element(),createElement:()=>new Element()});
globalThis.window=globalThis;
const fetched=[];
globalThis.fetch=async url=>{
  fetched.push(url);
  return new Response(readFileSync('public'+url));
};
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
  export {Game} from './src/game';
  export {GameFlow} from './src/scene/game-flow';
  export {BattleResources} from './src/scene/battle-resources';
  export {deploymentRing} from './src/battle/deployment-area';
  export {canDrop} from './src/battle/deploy';
  export {catalog} from './src/catalog';
  export {APPROVED_BUILDING_TYPES} from './src/core/ids';
  export {plot} from './src/core/site';
  export {cityBattlefield} from './src/battle/city';
  export {expeditionRoster} from './src/battle/roster';
  export {sanguoPlacementToIso,sanguoPlacementFromIso} from './src/core/geometry';
`},bundle:true,platform:'node',format:'esm',loader:{'.css':'empty'},
  define:{'import.meta.url':'"http://localhost/entry.js"'},write:false});
const {Game,GameFlow,BattleResources,canDrop,deploymentRing,catalog,APPROVED_BUILDING_TYPES,plot,cityBattlefield,
  expeditionRoster,sanguoPlacementToIso:iso,sanguoPlacementFromIso:ground}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const tower={type:21,level:2,hp:100,footprint:{x:0,y:0,width:73.5,height:73.5}};
test('the painted circle must clear the ground footprint including tangency, never the roof',()=>{
  const allowed=(x,y,total=7,hp)=>canDrop({x,y},total,[tower],catalog,hp);
  for(const [population,width] of [[7,240],[800,240],[1600,480],[3500,1050]]){
    assert.deepEqual(deploymentRing(population),{width,height:width/2});
    const bottom=73.5+width/4;
    assert.equal(allowed(0,bottom,population),false);
    assert.equal(allowed(0,bottom+.01,population),true);
    for(const delta of [-.01,0,.01]){
      const edge=73.5+width/(2*Math.SQRT2)+delta;
      for(const p of [iso(edge,31),iso(31,edge)]){
        assert.equal(allowed(p.x,p.y,population),delta>0);
      }
    }
  }
  assert.equal(allowed(0,-90),true,'the tower roof is above clear ground');
  assert.equal(allowed(0,-60),false,'touching the back corner');
  assert.equal(allowed(0,-60.01),true,'clear of the back corner');
  assert.equal(allowed(0,-120),true);
  assert.equal(allowed(142,-82),true,'empty corner of the sprite');
  assert.equal(allowed(0,0,7,[0]),true,'replayed destruction frees the ground');
  assert.equal(allowed(0,0,7,[1]),false);
});

test('all layouts use the very same ground rectangles in building placement and deployment',()=>{
  for(const type of APPROVED_BUILDING_TYPES){
    const footprint=plot(type,-110,31);
    const buildingdata={hq:{t:14,l:1,X:327,Y:327},site:{t:type,l:1,X:footprint.x,Y:footprint.y}};
    if(type===14)delete buildingdata.hq;
    const b=cityBattlefield({buildingdata},catalog.buildings).buildings.at(-1);
    assert.deepEqual(b.footprint,footprint);
    const {x,y,width,height}=footprint,r=120/Math.SQRT2;
    for(const delta of [0,.001]){
      const d=r+delta;
      for(const point of [iso(x-d,y+height/2),iso(x+width+d,y+height/2),
        iso(x+width/2,y-d),iso(x+width/2,y+height+d)]){
        assert.equal(canDrop(point,7,[b],catalog),delta>0,'ground contact at type '+type);
      }
    }
  }
});
test('a resumed expedition includes deployed and reserve types and skips ruined defenses',()=>{
  const scene={units:[{kind:13},{kind:2},{kind:13}],buildings:[tower,{type:23,hp:0}]};
  assert.deepEqual(expeditionRoster(scene),{troops:['C2','C13'],towers:[21]});
});

const target={baseid:1,username:'城主'};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function setup(blocked){
  const events=[],gate=Promise.withResolvers();
  const game=Object.assign(Object.create(Game.prototype),{
    lifecycle:new AbortController(),flow:new GameFlow(),saving:false,sites:[tower],
    home:{expedition:{id:1,scene:{buildings:[tower],waves:[]}}},
    stage:{
      async prepareBattle(mode,progress){events.push(mode);progress(.5);await gate.promise;},
      async prepareVisit(){events.push('visit');await gate.promise;},
      center(){},city(){events.push('city');},resume(){},
      start(){events.push('start');},hold(){return 8;},reinforce(){events.push('reinforce');}
    },
    async request(route){events.push(route);return {buildings:[tower],blocked};},
    refresh(){},now(){return 0;},
    showBucket(){events.push('bucket');this.bucket={total:7,army:{C1:1}};},
    choosePractice(){events.push('choose');}
  });
  return {game,events,gate};
}

test('scouting waits before revealing the map, both drops use the prepared battle and the same live preview',async()=>{
  const {game,events,gate}=setup();
  const task=game.scout(target);
  await turn();
  assert.equal(game.flow.mode,'city');
  assert.equal(game.bucket,undefined);
  assert.deepEqual(events,['city/scout','attack']);
  gate.resolve();await task;
  assert.equal(game.flow.canDeploy,true);
  assert.deepEqual(events,['city/scout','attack','city','bucket']);
  const touch=ground(0,133.5),free=ground(0,134);
  game.hover(touch);
  assert.deepEqual(game.stage.zone,{x:0,y:133.5,width:240,height:120,valid:false});
  game.hover(free);
  assert.equal(game.stage.zone.valid,true);
  await game.drop(free);
  assert.equal(game.flow.mode,'attack');
  await game.drop(free);
  assert.deepEqual(events.slice(4),['city/march','bucket','start','city/drop','reinforce','bucket']);
});

test('inspection skips combat and practice cannot open the picker before it is ready',async()=>{
  const visit=setup('保护中'),practice=setup();
  const task=visit.game.scout(target);
  await turn();
  assert.deepEqual(visit.events,['city/scout','visit']);
  visit.gate.resolve();await task;
  assert.equal(visit.game.flow.canDeploy,false);
  assert.deepEqual(visit.events,['city/scout','visit','city']);
  const entering=practice.game.practice('5');
  await turn();
  assert.deepEqual(practice.events,['practice']);
  practice.gate.resolve();await entering;
  assert.deepEqual(practice.events,['practice','choose']);
});

test('cancellation ignores late completion and a failed attempt can be retried without switching maps twice',async()=>{
  const {game,events,gate}=setup();
  const pending=game.scout(target);
  await turn();
  const dialog=document.body.children.at(-1);
  dialog.children[3].children[1].onclick();
  await pending;
  gate.resolve();await turn();
  assert.equal(game.saving,false);
  assert.equal(game.flow.mode,'city');
  assert.equal(dialog.open,false);
  let attempts=0;
  game.stage.prepareBattle=async()=>{if(++attempts===1)throw Error('offline');};
  const retry=game.scout(target);
  await turn();
  assert.equal(game.flow.mode,'city');
  const button=document.body.children.at(-1).children[3].children[0];
  assert.equal(button.hidden,false);
  button.onclick();await retry;
  assert.equal(attempts,2);
  assert.deepEqual(events,['city/scout','attack','city/scout','city/scout','city','bucket']);
});

test('controls and all four hit sounds exist, and the ready worker is handed to the battle once',async()=>{
  const decoded=[],messages=[];
  globalThis.Image=class {
    async decode(){assert.ok(readFileSync('public'+this.src).length);decoded.push(this.src);}
  };
  globalThis.Worker=class {
    postMessage(value){messages.push(value);queueMicrotask(()=>this.onmessage({data:'ready'}));}
    terminate(){}
  };
  const resources=new BattleResources(),progress=[];
  await resources.prepare('attack',v=>progress.push(v));
  assert.equal(progress.at(-1),1);
  assert.equal(decoded.filter(url=>url.endsWith('-small.png')).length,14);
  for(let id=1;id<=4;id++)assert.match(resources.sound(id),/^blob:/);
  assert.ok(resources.takeWorker() instanceof Worker);
  assert.equal(resources.takeWorker(),undefined);
  await resources.prepare('practice',()=>{});
  assert.equal(decoded.filter(url=>url.endsWith('-medium.jpg')).length,14);
  assert.equal(fetched.filter(url=>url.endsWith('.mp3')).length,4);
  assert.deepEqual(messages,['prepare','prepare']);
  resources.dispose();
  assert.equal(resources.sound(1),undefined);
});
