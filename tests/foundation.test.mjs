import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const bundle=await build({
  stdin:{loader:'ts',resolveDir:process.cwd(),contents:`
    export * from './src/scene/game-flow';
    export * from './src/assets/images';
    export * from './src/protocol/game';
    export * from './src/protocol/city-order';
  `},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {GameFlow,ImageStore,parseCityOrder,routes,isEndpoint}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const target={name:'城池',baseid:17,buildings:[]};
const scene={buildings:[],units:[],seed:42,limit:100};
test('placement cannot overlap scouting or a drill, and a blocked scout cannot march',()=>{
  const flow=new GameFlow();
  const placing={type:21,site:'15',offset:{x:5,y:0}};
  flow.place(placing);
  assert.ok(flow.atHome);
  assert.throws(()=>flow.scout(target,false));
  assert.throws(()=>flow.practice(scene));
  assert.equal(flow.placement,placing);
  flow.cancelPlacement();
  flow.scout(target,true);
  assert.equal(flow.target,target);
  assert.equal(flow.canDeploy,false);
  assert.throws(()=>flow.attack(scene,target));
  assert.equal(flow.settle(),false);
  flow.home();
  assert.equal(flow.target,undefined);
  assert.equal(flow.placement,undefined);
});

test('a battle has one pending settlement, retries retain its context and home clears it',()=>{
  for(const entry of ['practice','scout','restore']){
    const flow=new GameFlow();
    if(entry==='scout'){
      flow.scout(target,false);
      assert.ok(flow.canDeploy);
    }
    if(entry==='practice')flow.practice(scene);
    else flow.attack(scene,target);
    const mode=entry==='practice'?'practice':'attack';
    assert.equal(flow.mode,mode);
    assert.ok(flow.settle());
    assert.equal(flow.mode,'settling');
    assert.equal(flow.canDeploy,false);
    assert.equal(flow.settle(),false);
    assert.equal(flow.scene,scene);
    assert.equal(flow.target,entry==='practice'?undefined:target);
    flow.retry();
    assert.equal(flow.mode,mode);
    assert.equal(flow.canDeploy,mode==='attack');
    assert.ok(flow.settle());
    flow.home();
    flow.retry();
    assert.equal(flow.mode,'city');
    assert.equal(flow.scene,undefined);
    assert.equal(flow.target,undefined);
  }
});

test('art bundles share concurrent decodes, evict failures and release derived sources',async()=>{
  let created=0;
  const store=new ImageStore(()=>({id:++created,async decode(){
    if(this.id===1)throw Error('decode failed');
  }}));
  const first=store.load('/body');
  assert.equal(first,store.load('/body'));
  await assert.rejects(first,/body/);
  const progress=[];
  const [one,two,three]=await store.group(['/body','/hud','/body'],p=>progress.push(p));
  assert.equal(one,three);
  assert.deepEqual(progress,[1/3,2/3,1]);
  assert.equal(created,3);
  store.release(['/body']);
  assert.notEqual(await store.load('/body'),one);
  assert.equal(await store.load('/hud'),two);
  store.clear();
  assert.notEqual(await store.load('/hud'),two);
});

test('an old failed decode cannot evict a replacement request',async()=>{
  let rejectFirst;
  const store=new ImageStore(()=>({decode(){
    if(!rejectFirst)return new Promise((_,reject)=>{rejectFirst=reject;});
    return Promise.resolve();
  }}));
  const before=store.load('/a');
  store.release(['/a']);
  const after=store.load('/a');
  rejectFirst(Error('late'));
  await assert.rejects(before);
  assert.equal(store.load('/a'),after);
  await after;
});

test('the shared command schema rejects incomplete orders and the route list has no inherited keys',()=>{
  const move={kind:'move',site:1,x:2,y:5};
  assert.deepEqual(parseCityOrder({...move,credits:999}),move);
  const speed={kind:'speedUp',task:'construction',site:'5',end:4,price:3};
  assert.deepEqual(parseCityOrder(speed),speed);
  for(const input of [null,{kind:'collect'},{kind:'noop'},{...move,x:Infinity},
    {...speed,task:'study'},{...speed,task:'unknown'}]){
    assert.throws(()=>parseCityOrder(input));
  }
  for(const path of ['__proto__','toString','constructor','debug','city/order/'])assert.equal(isEndpoint(path),false);
  assert.equal(routes['city/scout'],'read');
  assert.equal(routes['city/order'],'write');
});
