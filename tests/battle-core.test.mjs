import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';

const result=await build({entryPoints:['src/battle/siege.ts'],bundle:true,format:'esm',platform:'neutral',write:false,metafile:true});
const source='data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64');
const {Siege}=await import(source);
const soldier=(id='a')=>({id,kind:1,x:-11,y:4.5,hp:100,radius:4,speed:.6,damage:23,cooldown:0,delay:7});
const world=(units=[soldier()])=>({units,wall:{x:0,y:0,middle:0,hp:10000,footprint:{x:0,y:0,width:70,height:60}},obstacles:[],cellSize:40,seed:12345});

test('Battle code compiles against ES only and imports no client or compatibility modules',()=>{
 const check=spawnSync(process.execPath,['node_modules/typescript/bin/tsc','-p','tsconfig.battle.json'],{encoding:'utf8'});
 assert.equal(check.status,0,check.stdout+check.stderr);
 for(const input of Object.keys(result.metafile.inputs))assert.match(input,/^src\/battle\//);
});

test('Approach pauses personal cooldown until contact, then fires at the native interval',()=>{
 const scene=world([{...soldier(),x:-12,y:4,cooldown:1}]);
 const battle=new Siege(scene);
 const ticks=[];
 for(let i=1;i<=24;i++){
   for(const hit of battle.step())ticks.push(hit.tick);
   if(i<=5)assert.equal(battle.cooldown[0],1);
 }
 assert.deepEqual(ticks,[7,15,23]);
 assert.equal(battle.remaining,10000-3*23);
 assert.equal(scene.wall.hp,10000);
});

test('A final waypoint transitions to contact before the first strike, and blocked movement causes no hit',()=>{
 const u={...soldier(),x:-13,y:3.5,waypoint:{x:-11,y:4.5}};
 const s=world([u]),b=new Siege(s);
 s.obstacles.push({x:-2.95,y:8,width:1.5,height:4});
 const blocked=new Siege(s);
 for(let i=0;i<11;i++){
   b.step();blocked.step();
   assert.equal(blocked.hits[0],0);
   if(i<10)assert.equal(b.hits[0],0);
 }
 assert.equal(b.hits[0],1);
 assert.equal(blocked.x[0],u.x);
});

test('Defeated units do not attack and destruction stops later attackers in the same turn',()=>{
 const s=world([{...soldier('a'),hp:0},soldier('b'),soldier('c')]);
 s.wall.hp=23;
 const b=new Siege(s);
 assert.deepEqual(b.step().map(e=>e.actor),[1]);
 assert.equal(b.remaining,0);
 assert.equal(b.step().length,0);
 assert.deepEqual(Array.from(b.hits),[0,1,0]);
});

test('A separate JS worker can reproduce the positions and ordered events from serializable input alone',async()=>{
 const scene=world(Array.from({length:96},(_,i)=>({...soldier(String(i)),cooldown:i%8,kind:i%14+1})));
 scene.wall.hp=1e6;
 function run(Type,input){
   const s=new Type(input),events=[];
   for(let i=0;i<24;i++)events.push(...s.step());
   return {events,hp:s.remaining,x:s.x,y:s.y,seed:s.seed};
 }
 const code="import {parentPort,workerData} from 'node:worker_threads';import {Siege} from '"+source+"';parentPort.postMessage(("+run.toString()+")(Siege,workerData));";
 const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(code)),{workerData:scene});
 try{
   const [reply]=await once(worker,'message');
   assert.deepEqual(reply,run(Siege,scene));
   assert.equal(reply.events.length,288);
 }finally{await worker.terminate();}
});

test('Avoidance grid matches an ordered full scan across moves, overflow, word boundaries and resets',async()=>{
 const bundle=await build({entryPoints:['src/battle/troop-spatial-index.ts'],bundle:true,format:'esm',write:false});
 const {TroopSpatialIndex}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
 const grid=new TroopSpatialIndex();
 const cell=v=>Math.floor(v/16);
 const points=[[-1537,-1],[-1536,0],[-1,0],[0,0],[15.99,0],[16,16],[1535,1535],[1536,1536],[0,-1537],[1536,-1],[0,1536]];
 for(const count of [0,31,32,33,480,100,1024,1025,0,100]){
   grid.reset(count);
   const roster=[];
   function check(x,y,r){
     const expected=[];
     for(let i=0;i<roster.length;i++){
       const [a,b]=roster[i];
       if(cell(a)>=cell(x-r)&&cell(a)<=cell(x+r)&&cell(b)>=cell(y-r)&&cell(b)<=cell(y+r))expected.push(i);
     }
     const n=grid.query(x,y,r);
     assert.deepEqual(Array.from(grid.indices.subarray(0,n)),expected);
   }
   for(const [x,y] of points)check(x,y,40);
   for(let pass=0;pass<4;pass++){
     for(let i=0;i<count;i++){
       const p=roster[i]=points[pass===1?3:(i*7+pass)%points.length];
       assert.equal(grid.move(i,...p),cell(p[0]));
       if(i%31===0)check(...p,16);
     }
     for(const [x,y] of points)for(const reach of [0,8,40])check(x,y,reach);
   }
 }
});
