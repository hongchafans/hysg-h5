import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const catalog=JSON.parse(readFileSync('public/bym-original/catalog.json','utf8'));
async function bundle(file){
  const result=await build({entryPoints:[file],bundle:true,format:'esm',write:false,loader:{'.css':'empty'}});
  return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
}
const {practiceRules,practiceBattle}=await bundle('src/battle/practice.ts');
const {Raid}=await bundle('src/battle/raid.ts');
const site=(type,level,x)=>({type,level,hp:100,footprint:{x,y:0,width:42,height:42}});
const yard=level=>[site(14,1,0),site(19,level,84)];
const bounds={width:1000,height:800};
const plan=(level,army,direction=0,levels={})=>practiceBattle(yard(level),bounds,army,direction,levels,catalog,77);

test('Practice unlocks cardinal approaches at level 3 and uses the actual yard capacity',()=>{
  const capacities=[600,900,1200,1500,2100,3200,4800];
  for(const [i,capacity] of capacities.entries()){
    const level=i+1,rules=practiceRules(level,{},catalog);
    assert.equal(rules.capacity,capacity);
    assert.equal(rules.directions.length,level<3?4:8);
    assert.equal(plan(level,{C1:capacity/10}).units.length,capacity/10);
    assert.throws(()=>plan(level,{C1:capacity/10,C2:1}),/容量/);
    assert.throws(()=>plan(level,{C1:1},rules.directions.length),/方向/);
  }
  assert.equal(plan(1,{C12:3,C5:2}).units.length,5);
  assert.equal(plan(7,{C1:685},7,{C1:6}).units.length,685);
  assert.throws(()=>plan(7,{C1:686},7,{C1:6}),/容量/);
  for(const army of [{},{C1:-1},{C1:0.5},{C1:NaN},{C15:1}])assert.throws(()=>plan(3,army));
  assert.throws(()=>plan(3,{C1:1},-1),/方向/);
});

test('Each original arrow sends one mixed wave to the selected edge of the expanded yard',()=>{
  const signs=[[-1,-1],[1,-1],[1,1],[-1,1],[0,-1],[1,0],[0,1],[-1,0]];
  const buildings=yard(7),original=structuredClone(buildings);
  const expanded={width:1580,height:1240};
  for(const [direction,[sx,sy]] of signs.entries()){
    const scene=practiceBattle(buildings,expanded,{C1:470,C2:10},direction,{},catalog,123);
    assert.equal(scene.waves.length,1);
    const {point,entries,tick}=scene.waves[0];
    assert.deepEqual([Math.sign(point.x),Math.sign(point.y)],[sx,sy]);
    assert.equal(tick,0);
    assert.equal(entries.length,480);
    const radius=Math.floor((470*7+10*10)/8)/2;
    const expectedEdge=(sx&&sy?(sx===sy?expanded.width:expanded.height):expanded.height)/2;
    assert.ok(Math.abs(Math.abs(point.y)+Math.abs(point.x)/2-expectedEdge-21-Math.sqrt(1.25)*radius)<1e-8);
    for(const {i,x,y,landing} of entries){
      assert.equal(scene.units[i].kind,i<470?1:2);
      assert.equal(landing,48);
      assert.ok(Math.hypot(x-point.x,y-point.y)<=radius);
      assert.ok(Math.abs(y+x/2)>=expanded.width/2+21||Math.abs(y-x/2)>=expanded.height/2+21);
    }
    const raid=new Raid(scene);
    assert.equal(raid.alive,480);
    raid.advance(50);
    assert.equal(raid.status,'running');
  }
  assert.deepEqual(buildings,original);
});

test('Practice setup defaults to the upper left, holds to repeat, and clears only troops',async t=>{
  class Element {
    children=[];style={removeProperty(){}};
    append(child){this.children.push(child);}
    replaceChildren(){this.children=[];}
    setAttribute(key,value){this[key]=value;}
    querySelector(key){return this[key]??=new Element();}
    addEventListener(){}
    showModal(){this.open=true;}
    setPointerCapture(){}
    all(){return [this,...this.children.flatMap(child=>child.all())];}
  }
  const dom=new Element();
  dom.createElement=tag=>Object.assign(new Element(),{tag});
  globalThis.document=dom;globalThis.window=globalThis;globalThis.innerWidth=1280;globalThis.innerHeight=720;
  t.after(()=>{delete globalThis.window;delete globalThis.document;delete globalThis.innerWidth;delete globalThis.innerHeight;});
  t.mock.timers.enable({apis:['setTimeout']});
  const {openPractice}=await bundle('src/practice-panel.ts');
  const panel=dom.querySelector('#panel');
  const find=name=>panel.section.all().filter(b=>b.className===name);
  const click=b=>b.onclick({detail:0});
  let sent;
  openPractice(practiceRules(2,{},catalog),()=>assert.fail());
  assert.equal(find('practice-arrow').length,4);
  openPractice(practiceRules(7,{},catalog),(army,dir)=>{sent={army,dir};});
  const arrows=find('practice-arrow'),plus=find('practice-more'),minus=find('practice-less');
  const [send]=find('practice-send'),[clear]=find('practice-clear');
  assert.equal(arrows.length,8);assert.equal(plus.length,14);assert.equal(minus.length,14);
  assert.equal(arrows[0]['aria-pressed'],'true');
  assert.equal(send.disabled,true);
  click(arrows[7]);
  assert.deepEqual(arrows.filter(b=>b['aria-pressed']==='true'),[arrows[7]]);
  plus[0].onpointerdown({isPrimary:true,button:0,pointerId:1});
  t.mock.timers.tick(300);t.mock.timers.tick(50);
  plus[0].onpointerup();t.mock.timers.tick(50);
  assert.equal(find('practice-meter')[0]['aria-valuenow'],'30');
  click(clear);
  assert.equal(send.disabled,true);assert.equal(arrows[7]['aria-pressed'],'true');
  for(let i=0;i<30;i++)click(plus[11]);
  assert.ok(plus.every(b=>b.disabled));
  click(minus[11]);click(plus[1]);click(send);
  assert.equal(sent.army.C1,0);assert.equal(sent.army.C12,29);assert.equal(sent.army.C2,1);
  assert.equal(sent.dir,7);
});
