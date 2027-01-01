import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {localGame} from '../local-server/run.mjs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {build} from 'esbuild';
import {gameHandler} from '../local-server/server.mjs';
import {gameRoute} from '../tools/game-entry.mjs';

const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:[
  "export {initialHome} from './local-server/new-world'",
  "export {LocalPlayerWorld} from './local-server/world'",
  "export {guestHandler} from './local-server/guests.mjs'",
  "export {BattleSession} from './src/battle/session'",
  "export {MAX_STEPS_PER_BATCH,STEPS_PER_SECOND} from './src/core/time'",
  "export {ATTACK_TIMEOUT} from './local-server/original-player-rules.js'",
  "export {landingHeight} from './src/scene/landing'",
  "export {productionAt,collectable,troopSpace} from './src/core/city-stock'",
  "export {LocalServerHost} from './src/data/local-server-host'",
].join(';')},bundle:true,platform:'node',format:'esm',write:false});
const {initialHome,LocalPlayerWorld,guestHandler,BattleSession,LocalServerHost,landingHeight,productionAt,collectable,troopSpace,
  MAX_STEPS_PER_BATCH,STEPS_PER_SECOND,ATTACK_TIMEOUT}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const data=JSON.parse(readFileSync('public/bym-original/offline-data.json','utf8'));
const catalog=JSON.parse(readFileSync('public/bym-original/catalog.json','utf8'));

function fixture(mixed=false,configure=()=>{}){
  let time=1800000000,json=null,world;
  const storage={read:()=>json,write:v=>{json=v;}};
  const now=()=>time;
  const seeds=[1001,1002,1003].map(uid=>{
    const save=JSON.parse(initialHome(data,time));
    if(mixed&&uid===1002)save.home.monsters=Object.fromEntries(
      Array.from({length:14},(_,i)=>['C'+(i+1),i<8?36:32]));
    configure(uid,save.home);
    return {uid,token:String(uid),name:'城主 '+uid,save:JSON.stringify(save)};
  });
  const restart=()=>{
    world=new LocalPlayerWorld(catalog,storage,seeds,now,()=>.27,[[1001,1003]]);
  };
  restart();
  const send=(path,body={},id=crypto.randomUUID())=>world.request(1002,'1002',path,body,id);
  const home=(uid=1002)=>world.inspect(uid).savedHome;
  return {home,send,restart,storage,get world(){return world;},wait:t=>{time+=t;},
    order:(kind,body={},id)=>send('city/order',{kind,...body},id)};
}
test('one game document, no query-selectable battle or test page',()=>{
  assert.equal(gameRoute('/').status,0);
  for(const url of ['/?battle=drill&count=480','/index.html','/?uid=1001'])
    assert.deepEqual(gameRoute(url),{status:302,location:'/'});
  for(const url of ['/tests/raid.test.mjs','/qa-local-game/session','/local-server/world.ts','/drill.html'])
    assert.equal(gameRoute(url).status,404);
});
test('city production, construction and reservations survive a restart',async()=>{
  const f=fixture();
  await f.order('sync');
  const before=f.home();
  assert.equal(Object.keys(before.buildingdata).length,13);
  await assert.rejects(f.order('build',{type:17,x:0,y:0}),/重叠/);
  assert.deepEqual(f.home(),before);
  await f.order('build',{type:17,x:360,y:260},'wall');
  const q=f.home().construction[0];
  assert.equal(f.home().resources.r1,before.resources.r1-1000);
  await assert.rejects(f.order('move',{site:'1',x:360,y:260}),/重叠/);
  f.wait(4);f.restart();await f.order('sync');
  assert.equal(f.home().buildingdata[q.site],undefined);
  f.wait(6);await f.order('collect',{site:'1'});
  assert.equal(f.home().buildingdata[q.site].t,17);
  assert.equal(f.home().resources.r1,before.resources.r1-1000+catalog.buildings[1].produce[2]);
  await f.order('move',{site:q.site,x:-380,y:220});
  const x=f.home().buildingdata[q.site].X;
  await f.order('upgrade',{site:q.site});
  f.wait(5);await f.order('sync');
  assert.equal(f.home().buildingdata[q.site].l,2);
  assert.equal(f.home().buildingdata[q.site].X,x);
});
test('each producer has its own stock, even for two buildings of the same type',async()=>{
  const f=fixture(false,(uid,h)=>{
    h.buildingdata[15]={id:15,t:1,l:3,X:340,Y:150};
  });
  await f.order('sync');
  const initial=f.home();
  f.wait(35);
  const expected=productionAt(catalog.buildings[1],3,initial.production[1],initial.production[1].time+35);
  assert.equal(expected.count,21);
  for(const site of [undefined,'0','5','nope']){
    await assert.rejects(f.order('collect',{site}),/资源场/);
    assert.deepEqual(f.home(),initial);
  }
  const collect=()=>f.order('collect',{site:'1',amount:99999},'collect1');
  await collect();await collect();
  const h=f.home();
  assert.equal(h.production[1].count,0);
  for(const site of [2,3,4,15])assert.equal(h.production[site].count,21);
  assert.deepEqual(h.resources,{...initial.resources,r1:initial.resources.r1+21});
  f.wait(5);f.restart();
  await f.order('collect',{site:'3'});
  const after=f.home();
  assert.equal(after.production[1].count,7);
  assert.equal(after.production[15].count,28);
  assert.equal(after.production[3].count,0);
  assert.equal(after.resources.r3,initial.resources.r3+28);
  assert.equal(after.resources.r1,h.resources.r1);
});
test('collection respects available warehouse space and keeps the remainder on the selected site',async()=>{
  const f=fixture(false,(uid,h)=>{h.resources.r2=h.resources.r2max-3;});
  await f.order('sync');f.wait(10);
  assert.equal(collectable(f.home().resources,2,7),3);
  await f.order('collect',{site:'2'});
  assert.equal(f.home().production[2].count,4);
  assert.equal(f.home().resources.r2,f.home().resources.r2max);
  assert.equal(collectable(f.home().resources,2,4),0);
  await f.order('collect',{site:'2'});
  assert.equal(f.home().production[2].count,4);
});
test('barracks capacity counts both active and queued troops with the same weights as recruitment',async()=>{
  const f=fixture(),before=troopSpace(f.home(),catalog);
  assert.equal(before.capacity,catalog.buildings[15].capacity[1]);
  assert.equal(before.used,8*before.size('C1')+3*before.size('C2'));
  await f.order('train',{unit:'C1',count:2});
  const queued=troopSpace(f.home(),catalog);
  assert.equal(queued.free,before.free-2*before.size('C1'));
  f.wait(1000);await f.order('sync');
  const ready=troopSpace(f.home(),catalog);
  assert.equal(ready.reserved,0);
  assert.equal(ready.used,before.used+2*before.size('C1'));
  assert.equal(ready.free,queued.free);
});
test('recruitment clocks, refunds and waiting slots belong to the selected building',async()=>{
  const f=fixture(false,(uid,h)=>{
    if(uid===1002)h.buildingdata[67]={...h.buildingdata[9],id:67,X:330,Y:220};
  });
  const queue=site=>f.home().recruits.filter(q=>q.site===site);
  await assert.rejects(f.order('train',{unit:'C1',count:1}),/招兵场/);
  await assert.rejects(f.order('train',{site:'10',unit:'C1',count:1}),/招兵场/);
  await f.order('train',{site:'9',unit:'C1',count:3});
  f.wait(5);
  await f.order('train',{site:'67',unit:'C2',count:2});
  f.restart();
  assert.deepEqual(f.home().recruits.map(q=>q.end-1800000000),[15,20,30,35,45]);
  const id=queue('9')[0].id;
  await assert.rejects(f.order('cancelRecruit',{site:'67',id}),/变更/);
  const grain=f.home().resources.r4;
  await f.order('cancelRecruit',{site:'9',id});
  assert.equal(f.home().resources.r4,grain+250);
  assert.deepEqual(queue('9').map(q=>q.end-1800000000),[20,35]);
  await f.order('cancelRecruit',{site:'9',id:queue('9')[1].id});
  assert.deepEqual(queue('67').map(q=>q.end-1800000000),[20,35]);
  f.wait(15);await f.order('sync');
  assert.equal(f.home().monsters.C1,9);
  assert.equal(f.home().monsters.C2,4);
  assert.equal(queue('9').length,0);
  f.wait(15);await f.order('sync');
  assert.equal(f.home().monsters.C2,5);
  assert.equal(troopSpace(f.home(),catalog).reserved,0);
});
test('recruitment stacks cap at twenty and a rejected batch consumes no grain or slots',async()=>{
  const f=fixture(false,(uid,h)=>{
    h.buildingdata[9].l=1;
    for(const b of Object.values(h.buildingdata))if(b.t===15)b.l=5;
  });
  await f.order('train',{site:'9',unit:'C1',count:40});
  const before=f.home();
  await assert.rejects(f.order('train',{site:'9',unit:'C1',count:2}),/队列已满/);
  assert.deepEqual(f.home().recruits,before.recruits);
  assert.equal(f.home().resources.r4,before.resources.r4);
  await f.order('train',{site:'9',unit:'C1',count:1});
  assert.equal(f.home().recruits.length,41);
  await assert.rejects(f.order('train',{site:'9',unit:'C2',count:1}),/队列已满/);
});
test('boost speeds all queues but finish now only settles the quoted building',async()=>{
  const f=fixture(false,(_,h)=>{h.buildingdata[67]={...h.buildingdata[9],id:67,X:330,Y:220};});
  const balance=f.home().credits;
  const queue=site=>f.home().recruits.filter(q=>q.site===site);
  await f.order('train',{site:'9',unit:'C1',count:2});
  await f.order('train',{site:'67',unit:'C2',count:1});
  f.wait(3);
  await assert.rejects(f.order('buy',{item:'HOD',price:1}),/价格/);
  await f.order('buy',{item:'HOD',price:30});f.restart();
  assert.equal(f.home().storedata.HOD.e,1800003603);
  assert.deepEqual(f.home().recruits.map(q=>q.end-1800000000),[6,6,10]);
  await assert.rejects(f.order('buy',{item:'HOD2',price:50}),/叠加/);
  const ids=queue('9').map(q=>q.id).join(',');
  await assert.rejects(f.order('finishRecruit',{site:'67',ids,price:4}),/队列/);
  await assert.rejects(f.order('finishRecruit',{site:'9',ids,price:1}),/价格/);
  await f.order('finishRecruit',{site:'9',ids,price:4});
  assert.equal(f.home().credits,balance-34);
  assert.equal(f.home().monsters.C1,10);
  assert.equal(f.home().monsters.C2,3);
  assert.equal(queue('67')[0].end,1800000006);
  f.wait(3598);await f.order('train',{site:'9',unit:'C1',count:2});
  assert.equal(f.home().monsters.C2,4);
  // Two seconds at 4x, seven at 1x, followed by a normal fifteen seconds.
  assert.deepEqual(queue('9').map(q=>q.end-1800003601),[9,24]);
  f.wait(25);f.restart();await f.order('sync');
  assert.equal(f.home().monsters.C1,12);
  await f.order('buy',{item:'HOD',price:30});
  assert.equal(f.home().credits,balance-64);
});
test('instant research and completion preserve the correct resource and reject stale jobs',async()=>{
  const f=fixture(false,(_,h)=>{h.resources.r3=0;});
  const balance=f.home().credits;
  const price=40+Math.ceil(Math.pow(Math.sqrt(8000),.75));
  const unlock={site:'10',unit:'C3',level:1,price};
  await assert.rejects(f.order('instantStudy',{...unlock,level:3}),/等级/);
  await f.order('instantStudy',unlock);
  await assert.rejects(f.order('instantStudy',unlock),/解锁/);
  assert.equal(f.home().credits,balance-price);
  assert.equal(f.home().resources.r3,0);
  assert.equal(f.home().lockerdata.C3.t,2);
  const g=fixture();
  await g.order('study',{site:'11',unit:'C1'});
  const {site,unit,end}=g.home().studies[0];
  const job={task:'study',site,unit,end,price:40};
  await assert.rejects(g.order('speedUp',{...job,price:0}),/价格/);
  await g.order('speedUp',job);
  await assert.rejects(g.order('speedUp',job),/已完成/);
  assert.equal(g.home().credits,balance-40);
  assert.equal(g.home().academy.C1.level,2);
  assert.equal(g.home().resources.r3,16000);
  await g.order('study',{site:'10',unit:'C3'});
  g.wait(6900);
  await g.order('speedUp',{task:'study',site:'10',unit:'C3',end:g.home().studies[0].end,price:0});
  assert.equal(g.home().credits,balance-40);
  assert.equal(g.home().lockerdata.C3.t,2);
  await g.order('build',{type:17,x:388,y:301});
  const work=g.home().construction[0];
  await g.order('speedUp',{task:'construction',site:work.site,end:work.end,price:0});
  assert.equal(g.home().buildingdata[work.site].t,17);
  assert.equal(g.home().construction.length,0);
});
test('orders without a building in older saves keep their original paid deadline',async()=>{
  const f=fixture(false,(uid,h)=>{h.recruits=[{key:'C1',count:1,end:1800000011}];});
  await f.order('sync');f.restart();await f.order('sync');
  assert.equal(f.home().recruits[0].site,'9');
  f.wait(11);await f.order('sync');await f.order('sync');
  assert.equal(f.home().monsters.C1,9);
  assert.equal(f.home().resources.r4,20000);
});
test('recruitment and research respect resources, capacity, time and idempotency',async()=>{
  const f=fixture();
  await assert.rejects(f.order('train',{unit:'C3',count:1}),/解锁/);
  await assert.rejects(f.order('train',{unit:'C1',count:480}),/容量/);
  const train=()=>f.order('train',{unit:'C1',count:2},'two');
  await Promise.all([train(),train()]);
  assert.equal(f.home().recruits.length,2);
  assert.equal(f.home().resources.r4,19500);
  await f.order('study',{site:'10',unit:'C3'});
  f.wait(15);await f.order('sync');
  assert.equal(f.home().monsters.C1,9);
  f.wait(7200);f.restart();await f.order('sync');
  assert.equal(f.home().monsters.C1,10);
  assert.equal(f.home().academy.C3.level,1);
  assert.equal(f.home().resources.r4,19500);
  assert.equal(f.home().resources.r3,4000);
  await f.order('train',{unit:'C3',count:1});
});
test('Academy unlocks and training grounds advance troops independently with metal',async()=>{
  const f=fixture(false,(uid,h)=>{
    if(uid!==1002)return;
    h.resources.r3=40000;
    h.buildingdata[67]={...h.buildingdata[11],id:67,X:330,Y:220};
  });
  const start=(site,unit)=>f.order('study',{site,unit});
  await assert.rejects(start('9','C1'),/学院或训练场/);
  await assert.rejects(start('10','C2'),/已解锁/);
  await assert.rejects(start('11','C3'),/先在兵法学院解锁/);
  await assert.rejects(start('10','C12'),/兵法学院需要 4 级/);
  await start('10','C3');
  await start('11','C1');
  await assert.rejects(start('67','C1'),/正在训练/);
  await assert.rejects(start('11','C2'),/训练场正在训练/);
  await start('67','C2');
  await assert.rejects(f.order('upgrade',{site:'11'}),/研习任务/);
  assert.equal(f.home().studies.length,3);
  assert.equal(f.home().resources.r3,12000);
  assert.equal(f.home().resources.r4,20000);
  f.restart();f.wait(7200);await f.order('sync');
  assert.equal(f.home().lockerdata.C3.t,2);
  assert.equal(f.home().academy.C1.level,2);
  assert.equal(f.home().academy.C2.level,1);
  assert.equal(f.home().studies.length,1);
  await start('11','C1');
  f.wait(10800);await f.order('sync');
  assert.equal(f.home().academy.C2.level,2);
  assert.equal(f.home().academy.C1.level,3);
  await assert.rejects(start('11','C1'),/训练场需要 3 级/);
});

test('Cancelled studies refund the original payment once, with storage and stale-action checks',async()=>{
  const f=fixture();
  await f.order('study',{unit:'C3',site:'10'});
  const {site,unit,end}=f.home().studies[0];
  await assert.rejects(f.order('cancelStudy',{site,unit,end:end+1}),/变更/);
  await f.order('cancelStudy',{site,unit,end,paid:999999,resource:'r4'});
  assert.equal(f.home().resources.r3,20000);
  assert.equal(f.home().resources.r4,20000);
  f.wait(1);
  await f.order('study',{unit,site});
  await assert.rejects(f.order('cancelStudy',{site,unit,end}),/变更/);
  const g=fixture(false,(uid,h)=>{
    if(uid===1002){
      h.resources.r4=39900;
      h.research={unit:'C1',level:2,end:1800000042};
    }
  });
  await g.order('sync');g.restart();await g.order('sync');
  assert.equal(g.home().studies.length,1);
  assert.equal(g.home().research,undefined);
  await g.order('cancelStudy',{site:'11',unit:'C1',end:1800000042});
  assert.equal(g.home().resources.r4,40000);
  assert.equal(g.home().resources.r3,20000);
  assert.equal(g.home().academy.C1.level,1);
  assert.equal(g.home().studies.length,0);
});

test('A previously paid study completes once even without a training ground',async()=>{
  const f=fixture(false,(uid,h)=>{
    if(uid!==1002)return;
    delete h.buildingdata[11];
    h.research={unit:'C1',level:2,end:1800000042};
  });
  await f.order('sync');
  assert.equal(f.home().studies[0].end,1800000042);
  f.restart();f.wait(42);await f.order('sync');await f.order('sync');
  assert.equal(f.home().academy.C1.level,2);
  assert.equal(f.home().resources.r4,20000);
  assert.equal(f.home().studies.length,0);
});

test('rejected orders cannot take troops or lock another city',async()=>{
  const f=fixture(),before=f.home(),target=f.home(1001);
  for(const army of [{C1:9},{C1:-1},{C1:.1},{C15:1},{C1:481},{}]){
    await assert.rejects(f.send('city/march',{point:{x:0,y:350},army,baseid:target.baseid}));
    assert.deepEqual(f.home(),before);
    assert.deepEqual(f.home(1001),target);
  }
});
test('both orders permit the clear ground behind the tower even when the ring crosses its roof',async()=>{
  const f=fixture(),baseid=f.home(1001).baseid,point={x:-293,y:-47},army={C1:1};
  const {result:{roster}}=await f.send('city/scout',{baseid});
  assert.deepEqual(roster,{troops:['C1','C2'],towers:[21,20]});
  const before=f.home(),target=f.home(1001);
  for(const stale of [{...roster,troops:['C1']},{...roster,towers:[21]}]){
    await assert.rejects(f.send('city/march',{baseid,point,army,roster:stale}),/重新侦察/);
    assert.deepEqual(f.home(),before);
    assert.deepEqual(f.home(1001),target);
  }
  const {result:{id}}=await f.send('city/march',{baseid,point,army,roster});
  assert.ok(id);
  await f.send('city/drop',{id,point,army,tick:8});
  assert.deepEqual(f.home().monsters,{C1:6,C2:3});
  assert.deepEqual(f.home().expedition.scene.waves.map(w=>w.point),[point,point]);
});
test('scout preloads recruits and defenses that can complete before marching',async()=>{
  const f=fixture(false,(uid,h)=>{
    if(uid===1002)h.recruits=[{id:1,site:'9',key:'C13',count:1,end:1800000005,seconds:5,paid:100}];
    if(uid===1001)h.construction=[{site:'99',type:23,level:1,X:340,Y:230,start:1800000000,end:1800000005}];
  });
  const baseid=f.home(1001).baseid;
  const {result:{roster}}=await f.send('city/scout',{baseid});
  assert.deepEqual(roster,{troops:['C1','C2','C13'],towers:[21,20,23]});
  f.wait(6);
  await f.send('city/march',{baseid,point:{x:0,y:500},army:{C1:1},roster});
  const {scene}=f.home().expedition;
  assert.ok(scene.buildings.some(b=>b.type===23));
});
test('scouting is read-only, one click commits only that bucket and live reinforcements replay exactly',async()=>{
  const f=fixture(),before=f.home(),target=f.home(1001),baseid=target.baseid;
  const preview=(await f.send('city/scout',{baseid})).result;
  assert.equal(preview.buildings.length,13);
  // The old two small ellipses accepted this gap between the HQ and archer.
  const overlap={x:-159,y:19};
  await assert.rejects(f.send('city/march',{baseid,army:{C1:1},point:overlap}),/空地投兵/);
  assert.deepEqual(f.home(),before);assert.deepEqual(f.home(1001),target);
  for(const extra of [{directions:4},{point:{x:0,y:0}},{point:{x:1e6,y:0}},{point:null}]){
    await assert.rejects(f.send('city/march',{baseid,army:{C1:1},...extra}));
    assert.deepEqual(f.home(),before);assert.deepEqual(f.home(1001),target);
  }
  const {result:{id}}=await f.send('city/march',{baseid,army:{C1:2},point:{x:-385,y:222}});
  const first=f.home(),session=new BattleSession();
  assert.deepEqual(first.monsters,{C1:6,C2:3});
  const start=session.handle({start:first.expedition.scene});
  assert.equal(start.alive,2);
  for(let i=0;i<2;i++){
    assert.ok(Math.hypot(start.units[7*i]+385,start.units[7*i+1]-222)<50);
  }
  let prior=start;
  for(let i=0;i<6;i++){
    prior=session.handle({steps:8});
    assert.deepEqual(prior.units.slice(0,2),start.units.slice(0,2),'do not march before landing');
  }
  assert.equal(landingHeight(48),90);assert.equal(landingHeight(0),0);
  assert.ok(landingHeight(22)>20);
  for(let i=0;i<2;i++)prior=session.handle({steps:8});
  const extra={id,tick:64,point:{x:402,y:-220},army:{C1:1,C2:1}};
  await assert.rejects(f.send('city/drop',{...extra,point:overlap}),/空地投兵/);
  await assert.rejects(f.send('city/drop',{...extra,army:{C1:7}}));
  await assert.rejects(f.send('city/drop',{...extra,point:{x:0,y:0}}));
  assert.deepEqual(f.home(),first);
  const {result:{wave}}=await f.send('city/drop',extra,'repeated');
  await f.send('city/drop',extra,'repeated');
  assert.deepEqual(f.home().monsters,{C1:5,C2:2});
  const reinforced=session.handle({wave});
  assert.equal(reinforced.alive,prior.alive+2);
  assert.equal(reinforced.tick,prior.tick);
  for(const e of wave.entries)assert.ok(reinforced.units[7*e.i+4]>0);
  await assert.rejects(f.send('city/drop',{...extra,tick:63}));
  await assert.rejects(f.send('city/settle',{id,retreat:63}));
  const replay=new BattleSession();
  replay.handle({start:f.home().expedition.scene});
  for(let i=0;i<8;i++)replay.handle({steps:8});
  for(let i=0;i<120;i++)assert.deepEqual(session.handle({steps:8}),replay.handle({steps:8}));
  await f.send('city/settle',{id,retreat:1024});
  assert.deepEqual(f.home().monsters,{C1:5,C2:2});
});
test('transport capacity applies per bucket',async()=>{
  const f=fixture(true),baseid=f.home(1001).baseid;
  const point={x:0,y:350};
  await assert.rejects(f.send('city/march',{baseid,army:{C1:36},point}),/容量/);
  await f.send('city/march',{baseid,army:{C1:35},point});
  assert.equal(f.home().monsters.C1,1);
});
test('a retreat closes the correct battle exactly once, ignoring client rewards',async()=>{
  const f=fixture(),before=f.home(),target=f.home(1001);
  const body={army:{C1:1},point:{x:0,y:350},baseid:target.baseid};
  const {result:{id}}=await f.send('city/march',body);
  await assert.rejects(f.order('sync'),/出战/);
  await assert.rejects(f.send('city/settle',{id,retreat:-1}));
  assert.equal(f.home().expedition.id,id);
  const {result}=await f.send('city/settle',{id,retreat:0,damage:100,loot:{r1:9900}});
  assert.equal(result.result,'retreat');
  assert.equal(result.damage,0);
  assert.deepEqual(f.home().resources,before.resources);
  assert.equal(f.home().monsters.C1,7);
  assert.equal(f.home(1001).attackid,0);
  await assert.rejects(f.send('city/settle',{id}));
});
test('the local session selects one city and ignores mismatched snapshots',async()=>{
  const session={uid:1002,token:'test',savedHome:{userid:1002,points:123}};
  const foreign={savedHome:{userid:1001,points:999}};
  for(const invalid of [{...session,...foreign},{...session,token:''},{...session,uid:null},null]){
    await assert.rejects(LocalServerHost.connect(async()=>Response.json(invalid)));
  }
  const host=await LocalServerHost.connect(async path=>{
    if(path==='/local-game/session')return Response.json(session);
    assert.equal(path,'/local-game/request');
    return Response.json(foreign);
  });
  await assert.rejects(host.request('friends'),/不匹配/);
  assert.deepEqual(host.savedHome,session.savedHome);
});

test('guest cities survive a server restart and cannot share credentials or progress',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'hysg-guests-'));
  let handler;
  const server=createServer((req,res)=>handler(req,res));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{
    server.closeAllConnections();server.close();
    assert.equal(dirname(directory),resolve(tmpdir()));
    rmSync(directory,{recursive:true,force:true});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const restart=()=>{handler=guestHandler({origin,directory,data,catalog});};
  restart();
  const session=async(cookie='')=>{
    const res=await fetch(origin+'/local-game/session',{headers:{cookie}});
    assert.equal(res.status,200);
    const header=res.headers.get('set-cookie');
    assert.match(header,/HttpOnly; SameSite=Lax/);
    return {cookie:header.split(';')[0],...await res.json()};
  };
  const a=await session(),b=await session('hysg='+'1'.repeat(64));
  assert.notEqual(b.cookie,'hysg='+'1'.repeat(64));
  assert.notEqual(a.token,b.token);
  const order=(cookie,token,from=origin)=>fetch(origin+'/local-game/request',{
    method:'POST',headers:{cookie,origin:from,'content-type':'application/json',authorization:'Bearer '+token},
    body:JSON.stringify({uid:1002,requestId:'wall',url:'city/order',values:{kind:'build',type:17,x:360,y:260}})
  });
  assert.equal((await order(a.cookie,b.token)).status,401);
  assert.equal((await order('',a.token)).status,401);
  assert.equal((await order(a.cookie,a.token,'https://other.invalid')).status,403);
  assert.equal((await order(a.cookie,a.token)).status,200);
  restart();
  assert.equal((await order(a.cookie,a.token)).status,200);
  assert.equal((await session(a.cookie)).savedHome.resources.r1,a.savedHome.resources.r1-1000);
  assert.equal((await session(b.cookie)).savedHome.resources.r1,b.savedHome.resources.r1);
});

test('a browser without randomUUID can still sync and retry the same request',async()=>{
  const home={userid:1002},ids=[];
  const host=await LocalServerHost.connect(async(path,options)=>{
    if(!options)return Response.json({uid:1002,token:'test',savedHome:home});
    ids.push(JSON.parse(options.body).requestId);
    if(ids.length===1)throw Error('lost response');
    return Response.json({savedHome:home,result:{}});
  });
  const original=Object.getOwnPropertyDescriptor(crypto,'randomUUID');
  try{
    Object.defineProperty(crypto,'randomUUID',{value:undefined,configurable:true});
    await host.request('city/order',{kind:'sync'});
    await host.request('friends');
  }finally{
    if(original)Object.defineProperty(crypto,'randomUUID',original);
    else delete crypto.randomUUID;
  }
  assert.match(ids[0],/^[a-f0-9]{32}$/);
  assert.equal(ids[0],ids[1]);
  assert.notEqual(ids[0],ids[2]);
});

test('a malformed reply cannot replace the last confirmed home and a retry uses the same transaction',async()=>{
  const home={userid:1002,points:123},requests=[];
  const host=await LocalServerHost.connect(async(path,options)=>{
    if(path==='/local-game/session')return Response.json({uid:1002,token:'test',savedHome:home});
    requests.push(options.body);
    return Response.json({savedHome:{...home,points:888},result:null});
  });
  await assert.rejects(host.request('city/order',{kind:'sync'}),/操作结果/);
  assert.equal(requests.length,2);
  assert.equal(requests[0],requests[1]);
  assert.deepEqual(host.savedHome,home);
});

test('reinforcements reuse the committed simulation and survive a failed write, restart and same-tick drops',async()=>{
  const f=fixture(),baseid=f.home(1001).baseid,army={C1:1},point={x:402,y:-220};
  const {result:{id}}=await f.send('city/march',{baseid,army,point});
  const drop=(tick,key)=>f.send('city/drop',{id,army,point,tick},key);
  await drop(53,'a');
  const warm=f.world.replays.get(1002);
  assert.ok(warm);
  await drop(53,'b');
  assert.equal(f.world.replays.get(1002),warm);
  await drop(76,'c');
  assert.equal(f.world.replays.get(1002),warm);
  const cold=new BattleSession();
  cold.handle({start:f.home().expedition.scene});
  let snapshot;
  for(let t=0;t<76;t+=8)snapshot=cold.handle({steps:Math.min(8,76-t)});
  const cached=warm.sim.snapshot();
  for(const key of ['units','buildings','alive','status','tick'])assert.deepEqual(cached[key],snapshot[key],key);
  const before=f.home(),write=f.storage.write;
  f.storage.write=()=>{throw Error('disk full');};
  await assert.rejects(drop(103,'d'),/disk full/);
  f.storage.write=write;
  assert.deepEqual(f.home(),before);
  assert.equal(f.world.replays.size,0);
  await drop(83,'e');
  await drop(83,'e');
  assert.equal(f.home().expedition.scene.waves.length,5);
  const committed=f.home().expedition.scene;
  const live=new BattleSession();
  live.handle({start:committed});
  for(let i=0;i<13;i++)live.handle({steps:8});
  f.restart();
  const {result:{wave}}=await drop(104,'f');
  const expected=live.handle({wave});
  const restored=new BattleSession();
  restored.handle({start:f.home().expedition.scene});
  for(let i=0;i<13;i++)restored.handle({steps:8});
  assert.deepEqual(restored.handle({steps:1}),live.handle({steps:1}));
  const {result}=await f.send('city/settle',{id,retreat:104});
  assert.equal(result.alive,expected.alive);
  assert.equal(result.steps,104);
  assert.equal(f.world.replays.size,0);
});

test('layout revision follows construction, completion and movement without resetting on sync',async()=>{
  const f=fixture();
  await f.order('sync');
  const version=()=>f.home().layoutRevision??0;
  const before=version();
  await f.order('build',{type:17,x:388,y:301});
  assert.ok(version()>before);
  const started=version(),[job]=f.home().construction;
  await f.order('sync');
  assert.equal(version(),started);
  f.wait(5);
  await f.order('sync');
  assert.ok(version()>started);
  const complete=version();
  f.restart();
  assert.equal(version(),complete);
  await f.order('move',{site:job.site,x:441,y:301});
  assert.ok(version()>complete);
  const moved=version();
  await f.order('sync');
  assert.equal(version(),moved);
  assert.equal(f.home().construction.length,0);
});

test('trained units keep the same stats across orders, replay and a partial final batch',async()=>{
  const f=fixture(false,(uid,h)=>{if(uid===1002)h.academy.C1.level='4';});
  await f.order('train',{site:'9',unit:'C1',count:1});
  const [q]=f.home().recruits;
  assert.deepEqual([q.paid,q.seconds,troopSpace(f.home(),catalog).reserved],[800,7,9]);
  const {result:{id}}=await f.send('city/march',{baseid:f.home(1001).baseid,army:{C1:1},point:{x:-385,y:222}});
  const {scene}=f.home().expedition;
  assert.equal(scene.limit,ATTACK_TIMEOUT*STEPS_PER_SECOND);
  assert.equal(scene.units[0].hp,260);
  const battle=new BattleSession();
  battle.handle({start:scene});
  for(const steps of [0,1.5,MAX_STEPS_PER_BATCH+1])assert.throws(()=>battle.handle({steps}),/步数/);
  assert.equal(battle.handle({steps:MAX_STEPS_PER_BATCH}).tick,MAX_STEPS_PER_BATCH);
  const tick=MAX_STEPS_PER_BATCH+1;
  await f.send('city/drop',{id,tick,army:{C1:1},point:{x:402,y:-220}});
  f.restart();
  assert.equal(f.home().expedition.scene.waves.at(-1).tick,tick);
  await assert.rejects(f.send('city/settle',{id,retreat:tick-1}),{status:400});
  const {result}=await f.send('city/settle',{id,retreat:tick+1});
  assert.deepEqual([result.steps,result.alive],[tick+1,2]);
});

test('480 troops through the real HTTP host, retry, save reload, client battle and authoritative settlement',async t=>{
  const f=fixture(true,(uid,home)=>{if(uid===1002)home.buildingdata[7].l=5;});
  const server=createServer((req,res)=>gameHandler(f.world)(req,res));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  let fail=true;
  const connect=()=>LocalServerHost.connect(async(path,options)=>{
    const r=await fetch('http://127.0.0.1:'+server.address().port+path,options);
    if(fail&&options&&JSON.parse(options.body).url==='city/march'){
      fail=false;await r.text();throw Error('response lost after commit');
    }
    return r;
  });
  const host=await connect();
  assert.equal((await host.request('base/save',{})).error,1);
  const {bases}=await host.request('bm/neighbours/get');
  const {baseid,userid}=bases[0],army=host.savedHome.monsters;
  const preview=await host.request('city/scout',{baseid});
  assert.equal(preview.buildings.length,13);
  assert.equal(preview.blocked,undefined);
  assert.deepEqual(host.savedHome.monsters,army);
  const batches=[];
  let batch={},space=0;
  for(const [key,count] of Object.entries(army)){
    const cost=catalog.monsters[key].props.bucket[0];
    for(let i=0;i<count;i++){
      if(space+cost>3500){batches.push(batch);batch={};space=0;}
      batch[key]=(batch[key]??0)+1;space+=cost;
    }
  }
  batches.push(batch);
  // A 3500-population ring extends 262.5px above the pointer. At y=490
  // it overlaps the grain field, whose bottom corner is at y=258.5.
  await assert.rejects(f.send('city/march',{baseid,army:batches[0],point:{x:0,y:490}}),/空地投兵/);
  const point={x:0,y:545};
  const {id,message}=await host.request('city/march',{baseid,army:batches.shift(),point});
  assert.ok(id,message);
  let tick=0;
  for(const troops of batches){
    const answer=await host.request('city/drop',{id,army:troops,tick:tick+=8,point});
    assert.ok(answer.wave,answer.message);
  }
  assert.ok(id);assert.equal(fail,false);
  const scene=host.savedHome.expedition.scene;
  assert.equal(scene.units.length,480);assert.equal(scene.buildings.length,13);
  assert.equal(scene.waves.flatMap(w=>w.entries).filter(e=>e.landing===48).length,480,
    'every troop including C13 and C14 enters on the ground');
  assert.ok(Object.values(host.savedHome.monsters).every(n=>n===0));
  f.restart();
  const resumed=await connect();
  assert.deepEqual(resumed.savedHome.expedition,host.savedHome.expedition);
  const session=new BattleSession();
  let frame=session.handle({start:scene});
  while(frame.status==='running')frame=session.handle({steps:5});
  const action={id,damage:0,loot:{r1:9000000}};
  const report=(await f.send('city/settle',action,'settled')).result;
  assert.equal(report.result,frame.status);
  assert.equal(report.steps,frame.tick);assert.equal(report.alive,frame.alive);
  assert.equal(report.result,'victory');
  const target=f.home(userid),after=f.home();
  assert.equal(after.expedition,undefined);
  assert.ok(after.resources.r1<=after.resources.r1max);
  host.savedHome.expedition.ids.forEach((key,i)=>assert.equal(target.buildinghealthdata[key],frame.buildings[i]));
  f.restart();
  assert.deepEqual((await f.send('city/settle',action,'settled')).result,report);
  assert.deepEqual(f.home().resources,after.resources);
  assert.equal((await resumed.request('attacklogs')).attackLogs.length,1);
  assert.equal(resumed.savedHome.expedition,undefined);
  await assert.rejects(f.send('city/settle',action));
});

test('resource shop verifies quantity and price, applies rewards once and never truncates overfull saves',async()=>{
  const f=fixture(),before=f.home();
  const cost=amount=>Math.ceil(Math.pow(Math.sqrt(amount/2),.75));
  const buy=(item,amount,price=cost(amount),id)=>f.order('buy',{item,amount,price},id);
  await assert.rejects(buy('BR51',4000),/商品/);
  await assert.rejects(buy('BR11',4000,1),/价格/);
  await assert.rejects(buy('BR11',4001),/库存/);
  await assert.rejects(buy('BR12',20000),/空间/);
  await buy('BR11',4000,cost(4000),'first');
  await buy('BR11',4000,cost(4000),'first');
  assert.equal(f.home().resources.r1,24000);
  assert.equal(f.home().credits,before.credits-cost(4000));
  assert.equal(Number(f.home().points),Number(before.points)+1200);
  await assert.rejects(buy('BR13',20000),/库存/);
  await buy('BR13',16000);f.restart();
  assert.equal(f.home().resources.r1,40000);
  assert.equal(f.home().resources.r2,20000);
  await assert.rejects(buy('BR13',16000),/空间/);
  const old=fixture(false,(_,h)=>{h.resources.r2=2732902;h.resources.r3=0;});
  await assert.rejects(old.order('buy',{item:'BR23',price:0,amount:-2692902}),/空间/);
  assert.equal(old.home().resources.r2,2732902);
  await old.order('buy',{item:'BR32',amount:20000,price:cost(20000)});
  assert.equal(old.home().resources.r3,20000);
});
test('permanent purchases use the catalog price and grant independent work slots',async()=>{
  const f=fixture(),before=f.home().credits;
  const buy=(item,price,id)=>f.order('buy',{item,price},id);
  await assert.rejects(buy('BEW',1),/价格/);
  const cost=data.storeItems.BEW.c[0];
  await buy('BEW',cost,'hire');
  await buy('BEW',cost,'hire');
  await assert.rejects(buy('BEW',cost),/价格/);
  assert.equal(f.home().credits,before-cost);
  assert.equal(f.home().storedata.BEW.q,1);
  const wall={type:17,x:512,y:301};
  await assert.rejects(f.order('build',wall),/越界/);
  await buy('ENL',data.storeItems.ENL.c[0]);
  await f.order('build',wall);
  await f.order('build',{...wall,x:388});
  const [a,b]=f.home().construction;
  assert.notEqual(a.site,b.site);
  await assert.rejects(f.order('build',{...wall,x:441}),/工人/);
  f.wait(5);await f.order('sync');
  assert.equal(Object.keys(f.home().buildingdata).length,15);
  f.restart();
  assert.equal(f.home().buildingdata[a.site].X,a.X);
});
test('Five expansions survive restart and the server enforces the entire wall footprint at the new limit',async()=>{
  const f=fixture(),before=f.home().credits;
  for(const price of [50,100,150,200,250])await f.order('buy',{item:'ENL',price});
  f.restart();
  assert.equal(f.home().storedata.ENL.q,5);
  assert.equal(f.home().credits,before-750);
  const full=f.storage.read();
  await assert.rejects(f.order('buy',{item:'ENL',price:300}),/上限/);
  await assert.rejects(f.order('build',{type:17,x:771.75,y:598.5}),/越界/);
  await assert.rejects(f.order('build',{type:17,x:766.5,y:603.75}),/越界/);
  assert.equal(f.storage.read(),full);
  await f.order('build',{type:17,x:766.5,y:598.5});
  const {site}=f.home().construction[0];
  f.wait(10);f.restart();await f.order('sync');
  await assert.rejects(f.order('move',{site,x:-792.75,y:-619.5}),/越界/);
  await f.order('move',{site,x:-787.5,y:-619.5});
  assert.equal(f.home().buildingdata[site].X,-787.5);
});

test('A former sixth expansion keeps paid work and places only outlying sites back inside the yard',async()=>{
  const f=fixture(),saved=JSON.parse(f.storage.read()),h=saved.players[1002].state.home;
  h.storedata.ENL={q:6};
  // The practice building's former footprint was taller. Its current base fits exactly.
  h.buildingdata[16]={id:16,t:19,l:1,X:0,Y:546};
  const fixed=structuredClone(h.buildingdata);
  // Old tower spacing alone would fit, but the actual 73.5-unit footprint crosses the line.
  h.buildingdata[14].X=735;
  h.construction=[
    {site:'14',type:21,level:3,X:735,Y:h.buildingdata[14].Y,start:1800000000,end:1800000010},
    {site:'15',type:17,level:1,X:861,Y:687.75,start:1800000000,end:1800000010},
  ];
  f.storage.write(JSON.stringify(saved));
  const write=f.storage.write;
  f.storage.write=()=>{throw Error('write failed');};
  assert.throws(f.restart,/write failed/);
  assert.equal(f.storage.read(),JSON.stringify(saved));
  f.storage.write=write;
  f.restart();
  const migrated=f.home(),[tower,wall]=migrated.construction;
  assert.equal(migrated.credits,h.credits);
  assert.equal(migrated.storedata.ENL.q,6);
  assert.equal(tower.X,714);
  assert.equal(tower.X,migrated.buildingdata[14].X);
  assert.deepEqual([wall.X,wall.Y],[766.5,598.5]);
  for(const [id,b] of Object.entries(fixed))if(id!=='14')assert.deepEqual(migrated.buildingdata[id],b);
  f.restart();assert.deepEqual(f.home(),migrated);
  await assert.rejects(f.order('buy',{item:'ENL',price:300}),/上限/);
  f.wait(10);await f.order('sync');
  assert.equal(f.home().buildingdata[14].X,tower.X);
  assert.equal(f.home().buildingdata[14].l,3);
  assert.equal(f.home().buildingdata[15].Y,wall.Y);
});

test('repair uses the level repair time and does not change the building level',async()=>{
  const f=fixture(false,(uid,h)=>{if(uid===1002)h.buildinghealthdata={1:0};});
  const repair=catalog.buildings[1].repairTime[2];
  await f.order('repair',{site:'1'});
  f.wait(repair-1);await f.order('sync');
  assert.equal(f.home().buildinghealthdata[1],0);
  const repairing=f.home().layoutRevision;
  f.wait(1);await f.order('sync');
  assert.equal(f.home().buildinghealthdata[1],undefined);
  assert.ok(f.home().layoutRevision>repairing);
  assert.equal(f.home().buildingdata[1].l,3);
});
test('presentation preserves the original per-hit position and fire tower burst lanes',async()=>{
  const b=await build({entryPoints:['src/render/sanguo-combat-presentation.ts'],bundle:true,write:false,format:'esm'});
  const {SanguoCombatPresentation}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'));
  const rows=[],numbers=new SanguoCombatPresentation((...args)=>rows.push(args));
  numbers.damage(60,{troopId:'C1',x:30,y:50});
  assert.deepEqual(rows[0].slice(0,3),[46,34,60]);
  const tower={type:23,anchor:{x:100,y:100},footprint:{},layers:{body:{offset:{x:-50,y:-80},surface:{width:100,height:120}}}};
  numbers.damage(125,tower,10);
  assert.equal(rows.length,9);
  for(let n=0;n<8;n++){
    assert.deepEqual(rows[n+1].slice(0,3),[133,68,125]);
    assert.equal(rows[n+1][4].index,n);
    assert.equal(rows[n+1][4].group,rows[1][4].group);
  }
  numbers.damage(23,{...tower,type:21},3);
  assert.equal(rows.length,10);
  assert.deepEqual(rows.at(-1).slice(0,3),[114,80,23]);
});

test('friends keep online priority, request direction and the latest outgoing gift cooldown',async()=>{
  const f=fixture(),now=1800000000;
  const w=JSON.parse(f.storage.read());
  w.friendRows=[
    {id:2,requester:1001,recipient:1002,status:'accepted',createdAt:1,respondedAt:7},
    {id:3,requester:1002,recipient:1003,status:'accepted',createdAt:2,respondedAt:0}
  ];
  w.friendships=['1001/1002','1002/1003'];
  w.gifts=[
    {id:1,sender:1002,recipient:1003,createdAt:now-10},
    {id:2,sender:1002,recipient:1003,createdAt:now-30},
    {id:3,sender:1003,recipient:1002,createdAt:now},
    {id:4,sender:1002,recipient:1001,createdAt:now-86400}
  ];
  w.players[1001].lastSeen=now-61;
  w.players[1003].lastSeen=now-60;
  f.storage.write(JSON.stringify(w));
  f.restart();
  const {friends}= (await f.send('friends')).result;
  assert.deepEqual(friends.map(x=>[x.user_id,x.online,x.gift_ready_at,Number(x.since)]),
    [[1003,true,now+86390,0],[1001,false,null,7000]]);
  w.friendships=[];
  for(const row of w.friendRows)row.status='pending';
  f.storage.write(JSON.stringify(w));
  f.restart();
  const {incoming,outgoing}= (await f.send('friends')).result;
  assert.deepEqual(incoming.map(x=>[x.request_id,x.user_id,Number(x.sent_at)]),[[2,1001,1000]]);
  assert.deepEqual(outgoing.map(x=>[x.request_id,x.user_id,Number(x.sent_at)]),[[3,1003,2000]]);
});

test('zero points or zero base value do not hide a level in friend and alliance lists',async()=>{
  const f=fixture(false,(uid,h)=>{
    h.points=uid===1001?0:33749097;
    h.basevalue=uid===1001?'33749097':0;
  });
  assert.equal((await f.order('sync')).result.level,30);
  const {bases}=(await f.send('bm/neighbours/get')).result;
  for(const b of bases){
    assert.equal(b.level,30);
    assert.equal(b.blocked,undefined);
    const {friends}=(await f.world.request(b.userid,String(b.userid),'friends',{},'friends')).result;
    assert.equal(friends.length,1);
    assert.equal(friends[0].level,30);
  }
  await f.send('alliance/manage',{action:'createalliance',alliance_name:'北地军团',alliance_desc:'同心协力',alliance_image:41});
  const {groups,candidates}=(await f.send('alliance/roster')).result;
  assert.equal(groups[0].points,33749097);
  assert.deepEqual(candidates.map(m=>[m.level,m.points]),[[30,33749097],[30,33749097]]);
});

test('old default level and stock migrate once, distant neighbours are scoutable but cannot be attacked',async()=>{
  const f=fixture(false,(uid,h)=>{
    delete h.buildingdata[7].l;
    h.buildingdata[1].st=1100;
    if(uid===1002){h.points=35353021;h.basevalue=8008571;h.credits=88368;}
    if(uid===1001){h.points=222000;h.basevalue=375096;}
  });
  assert.equal(f.home().buildingdata[7].l,1);
  assert.equal(f.home().production[1].count,1100);
  await f.order('collect',{site:'1'});
  f.restart();
  assert.equal(f.home().production[1].count,0);
  assert.equal(f.home().credits,88368);
  const before=f.home();
  const {bases}= (await f.send('bm/neighbours/get')).result;
  assert.deepEqual(bases.map(b=>b.level),[18,12]);
  for(const base of bases){
    const {baseid}=base,scout=(await f.send('city/scout',{baseid})).result;
    assert.match(base.blocked,/等级/);
    assert.equal(scout.blocked,base.blocked);
    assert.equal(scout.buildings.length,13);
    await assert.rejects(f.send('city/march',{baseid,army:{C1:1},point:{x:0,y:490}}),/等级/);
  }
  assert.deepEqual(f.home(),before);
  assert.equal((await f.send('attacklogs')).result.attackLogs.length,0);
});
test('original quest IDs, completed flags and server rewards survive retries and reloads',async()=>{
  const f=fixture(false,(_,h)=>{h.quests={C17:1,T1:2};h.stats.mp=5;});
  await f.order('sync');
  const h=f.home();
  for(const key of ['M1','C3','U1','C18','UC2','C17'])assert.equal(h.quests[key],1);
  assert.equal(h.quests.T1,2);
  assert.equal(h.quests.C4,undefined);
  await assert.rejects(f.order('claimQuest',{id:'T1'}),/已经领取/);
  await assert.rejects(f.order('claimQuest',{id:'C4'}),/未完成/);
  await assert.rejects(f.order('claimQuest',{id:'__proto__'}),/未开放/);
  for(let i=0;i<2;i++)await f.order('claimQuest',{id:'U1',reward:[9999999]},'reward');
  f.restart();
  const after=f.home();
  assert.equal(after.resources.r1,h.resources.r1+4000);
  assert.equal(after.resources.r2,h.resources.r2+4600);
  assert.equal(after.resources.r3,h.resources.r3+500);
  assert.equal(after.points,Number(h.points)+182);
  assert.equal(after.quests.U1,2);
  await assert.rejects(f.order('claimQuest',{id:'U1'}),/已经领取/);
  await f.order('claimQuest',{id:'UC2'});
  assert.equal(f.home().monsters.C2,h.monsters.C2+10);
  await f.order('claimQuest',{id:'C17'});
  assert.equal(f.home().resources.r4,h.resources.r4+1000);
});
test('one collection sets the record, troop rewards respect reserved housing',async()=>{
  const f=fixture(false,(_,h)=>{
    h.production={1:{count:800,time:1800000000},2:{count:800,time:1800000000},3:{count:1200,time:1800000000}};
    h.recruits=[{key:'C2',count:22,end:1800000050}];
  });
  await f.order('collect',{site:'1'});await f.order('collect',{site:'2'});
  assert.equal(f.home().quests.BK1,undefined);
  await f.order('collect',{site:'3'});
  assert.equal(f.home().quests.BK1,1);
  const before=f.home();
  await assert.rejects(f.order('claimQuest',{id:'UC2'}),/容量不足/);
  assert.deepEqual(f.home(),before);
});
test('legion management uses the original scoped requests, roles and invitations',async()=>{
  const f=fixture();
  const act=async(uid,action,values={})=>(await f.world.request(uid,String(uid),'alliance/manage',{action,...values},crypto.randomUUID())).result;
  const roster=async(uid)=>(await f.world.request(uid,String(uid),'alliance/roster',{},crypto.randomUUID())).result;
  await act(1002,'createalliance',{alliance_name:'北地军团',alliance_desc:'同心协力',alliance_image:41});
  const {mine,candidates,groups}=await roster(1002);
  assert.equal(groups[0].image,41);
  assert.equal(groups[0].rank,1);
  assert.ok(Number.isFinite(groups[0].points));
  assert.equal(candidates.length,2);
  await act(1001,'requestjoin',{alliance_id:mine});
  const {invite_id}= (await roster(1002)).messages[0];
  await assert.rejects(act(1003,'changeinvitestatus',{invite_id,status:'accepted'}));
  await act(1002,'changeinvitestatus',{invite_id,status:'accepted'});
  await act(1002,'inviteuser',{userid:1003});
  assert.equal((await roster(1003)).messages[0].type,'invite');
  await assert.rejects(act(1001,'kickmember',{userid:1002}));
  await assert.rejects(act(1002,'leavealliance'));
  await act(1002,'promotemember',{userid:1001});
  await act(1001,'editalliance',{alliance_image:7,alliance_desc:'镇守北地'});
  f.restart();
  assert.equal((await roster(1001)).leader,true);
  assert.equal((await roster(1002)).groups[0].description,'镇守北地');
  await act(1001,'kickmember',{userid:1002});
  await act(1001,'leavealliance');
  assert.equal((await roster(1002)).groups.length,0);
  await assert.rejects(act(1002,'purchasepowerup',{powerup_id:1}));
});

test('rebuilding at the same server bundle path loads the new scout handler',async t=>{
  const temp=resolve(tmpdir()),root=mkdtempSync(join(temp,'hysg-world-'));
  t.after(()=>{
    assert.equal(dirname(root),temp);
    rmSync(root,{recursive:true,force:true});
  });
  for(const dir of ['public/bym-original','local-server'])mkdirSync(join(root,dir),{recursive:true});
  for(const name of ['catalog.json','offline-data.json'])writeFileSync(join(root,'public/bym-original',name),'{}');
  writeFileSync(join(root,'local-server/new-world.ts'),'export const initialHome=()=>""');
  const file=join(root,'local-server/world.ts');
  const make=revision=>writeFileSync(file,
    'export class LocalPlayerWorld { async request(uid,token,path){return {revision:'+revision+',path}} }');
  const app=localGame();
  let listener;
  const mount=()=>app.configureServer({config:{root},middlewares:{use(handler){listener=handler;}}});
  const scout=async()=>{
    const request={url:'/local-game/request',method:'POST',headers:{'content-type':'application/json'},
      async *[Symbol.asyncIterator](){
        yield Buffer.from(JSON.stringify({uid:1002,url:'city/scout',values:{},requestId:'read'}));
      }};
    let result;
    await listener(request,{writeHead(status){assert.equal(status,200);},end(text){result=JSON.parse(text);}},err=>{throw err;});
    return result;
  };
  make(1);mount();
  assert.deepEqual(await scout(),{revision:1,path:'city/scout'});
  make(2);app.handleHotUpdate({file});
  assert.deepEqual(await scout(),{revision:2,path:'city/scout'});
  make(3);
  localGame().configureServer({config:{root},middlewares:{use(handler){listener=handler;}}});
  assert.deepEqual(await scout(),{revision:3,path:'city/scout'});
});
