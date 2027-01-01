import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import {GlobalFonts,createCanvas} from '@napi-rs/canvas';
import {build} from 'esbuild';

// Drive the same DOM callbacks as the game, using in-memory city fixtures. There
// is no alternate document, development URL or inspection hook in the bundle.
class Element{
  children=[];dataset={};classList={add(){},toggle(){}};
  style={removeProperty(k){delete this[k];},setProperty(k,v){this[k]=v;}};
  querySelectorAll(name){
    return name==='[data-friend-index]'?this.all().filter(el=>'friendIndex' in el.dataset):[];
  }
  get childElementCount(){return this.children.length;}
  append(...elements){this.children.push(...elements);}
  prepend(el){this.children.unshift(el);}
  replaceChildren(){this.children=[];}
  setAttribute(k,v){this[k]=v;}
  addEventListener(){}
  querySelector(name){return this[name]??=new Element();}
  remove(){}
  showModal(){this.open=true;}
  scrollIntoView(){}
  all(){return [this,...this.children.flatMap(el=>el.all())];}
  group(name){return this.all().find(el=>el.className===name);}
  button(label){return this.all().find(el=>el.tag==='button'&&el.textContent===label);}
}
const bundle=await build({stdin:{loader:'ts',resolveDir:process.cwd(),contents:[
  'panel','shop-panel','construction-panel','military-panels','quest-panel','alliance-panel','render/sanguo-hud','render/sanguo-hud-controls',
  'render/typography',
].map(module=>"export * from './src/"+module+"';").join('\n')},
  loader:{'.css':'empty'},bundle:true,write:false,format:'esm'});
const catalog=JSON.parse(readFileSync('public/bym-original/catalog.json','utf8'));
const dom=new Element();
dom.createElement=tag=>Object.assign(new Element(),{tag});
globalThis.document=dom;globalThis.innerWidth=640;globalThis.innerHeight=480;
const savedFetch=globalThis.fetch;
globalThis.fetch=async url=>{
  assert.equal(url,'/bym-original/catalog.json');return {ok:true,json:()=>catalog};
};
const {panel,list,show,shop,construction,hatchery,housing,studyWindow,questWindow,openAlliance,
  CREDIT_TEXT:creditStyle,
  SanguoHud,hudSnapshot,hudWorkers,hudControlState}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
globalThis.fetch=savedFetch;
const home={
  buildingdata:{0:{t:14,l:4},8:{t:15,l:2},9:{t:13,l:2},10:{t:8,l:4},11:{t:26,l:2},12:{t:13,l:1}},
  resources:{r1:20000,r2:20000,r3:20000,r4:20000,r4max:30000},
  lockerdata:{C1:{t:2},C2:{t:2}},monsters:{C1:3},
  recruits:[{site:'9',id:1,key:'C2',end:10,seconds:15,count:1,paid:300},
    {site:'12',id:2,key:'C1',end:12,seconds:15,count:1,paid:250}],
};
const preview=(type,level=1,card=true)=>Object.assign(new Element(),{type,level,card});
const time=n=>n+'秒';

test('construction uses all three original tabs, returns to its category and resets window size',async()=>{
  construction(home,preview,time,()=>assert.fail());
  assert.ok(Number(panel.style.zoom)<1);
  const all=[];
  for(const name of ['资源','建筑','防御']){
    await list.button(name).onclick();
    const cards=list.group('build-cards').children;
    all.push(...cards.map(btn=>btn.children[1].type));
    await cards[0].onclick();
    assert.equal(panel.className,'classic building-info');
    assert.equal(list.group('cost-strip').children.length,6);
    await list.button('返回').onclick();
    assert.equal(list.button(name)['aria-pressed'],'true');
  }
  assert.equal(new Set(all).size,18);
  assert.ok(!all.includes(7)&&!all.includes(14));
  show('主城','building-menu');
  assert.equal(panel.style.zoom,undefined);assert.equal(panel.style.width,undefined);
});

test('the selected recruiter owns both directions of the order, barracks have no train buttons',async()=>{
  const sent=[];
  const actions={home,site:'12',time,now:()=>1,order:async c=>{sent.push(c);},watch(){}};
  hatchery(actions,()=>{},'C1',()=>{});
  assert.equal(list.group('troop-grid').children.length,14);
  const slots=list.group('recruit-line').children;
  assert.equal(slots.filter(slot=>slot.textContent==='升级解锁').length,2);
  await slots[0].onclick();
  await list.group('troop-grid').children[1].onclick();
  assert.deepEqual(sent,[{kind:'cancelRecruit',site:'12',id:2},{kind:'train',site:'12',unit:'C2',count:1}]);
  housing(actions,()=>{});
  assert.ok(list.group('housing-summary').textContent.includes('预留 20'));
  assert.equal(list.all().filter(e=>e.tag==='button').length,0);
  studyWindow({...actions,site:'10'},()=>{},()=>{});
  assert.equal(list.group('study-choices').children.length,7);
  studyWindow({...actions,site:'11'},()=>{},()=>{});
  assert.equal(list.all().filter(e=>e.className==='stat-bar').length,12);
});
test('quest categories, selected objective and rewards share a single panel',async()=>{
  let claimed;
  questWindow({home,preview,collect:async id=>{claimed=id;},tasks(){},refresh(){}});
  assert.equal(list.group('quest-groups').children.length,7);
  assert.ok(list.group('quest-list').children.length);
  const right=list.group('quest-details');
  assert.equal(right.group('quest-rewards').children.length,5);
  await right.button('领取').onclick();
  assert.equal(claimed,'U1');
});
test('alliance browse, members and invitation tabs follow membership and leader permissions',async()=>{
  const guild={id:1,name:'联盟',rank:1,image:1,count:2,points:0,members:[]};
  const roster={mine:null,groups:[guild],candidates:[],messages:[],leader:false};
  const request=async path=>{assert.equal(path,'alliance/roster');return roster;};
  await openAlliance(request);
  assert.ok(list.button('申请加入'));assert.equal(list.button('推荐成员'),undefined);
  roster.mine=1;await openAlliance(request);
  assert.ok(list.button('成员 (2)'));assert.equal(list.button('申请加入'),undefined);
  roster.leader=true;await openAlliance(request);
  await list.button('推荐成员').onclick();
  assert.equal(list.button('推荐成员')['aria-pressed'],'true');
});

test('The shop shows the last yard expansion and disables purchases at five even for older saves',async()=>{
  const sent=[];
  function open(storedata){
    shop({storedata,credits:1000},0,()=>{},async cmd=>{sent.push(cmd);},()=>{},1);
    return list.group('shop-item ENL');
  }
  const last=open({ENL:{q:4}});
  assert.equal(last.group('shop-tier').textContent,'4 / 5');
  assert.ok(last.all().some(el=>el.textContent?.includes('1440 × 1140')));
  assert.equal(last.button('购买').disabled,false);
  await last.button('购买').onclick();
  assert.equal(sent[0].price,250);
  for(const data of [{ENL:{q:5}},{ENL:{q:6}},{ENL:{q:4},ENLI:{q:1}}]){
    const card=open(data);
    assert.equal(card.group('shop-tier').textContent,'5 / 5');
    assert.ok(card.all().some(el=>el.textContent?.includes('1580 × 1240')));
    assert.equal(card.group('shop-price').textContent,'已达上限');
    assert.equal(card.button('购买').disabled,true);
    await card.button('购买').onclick();
  }
  assert.equal(sent.length,1);
});

test('resource plus buttons focus their three offers and use only the displayed resource',async()=>{
  const sent=[];
  const h={resources:{r1:0,r1max:1000,r2:0,r2max:1000,r3:2000,r3max:1000,r4:0,r4max:1000},credits:100};
  shop(h,4,()=>{},async cmd=>{sent.push(cmd);},()=>{},1);
  const items=list.group('shop-items');
  assert.equal(items.children.length,12);
  assert.equal(items.children.filter(c=>c.className.endsWith('featured')).length,3);
  assert.equal(items.children[8].button('购买').disabled,true);
  await items.children[9].button('购买').onclick();
  assert.deepEqual(sent,[{kind:'buy',item:'BR41',amount:100,price:5}]);
});

test('hatchery and study shortcuts confirm the selected queue, building, unit and charge before sending',async()=>{
  const sent=[];
  const actions={home,site:'12',time,now:()=>1,order:async c=>{sent.push(c);},watch(){}};
  hatchery(actions,()=>{},'C1',()=>{});
  await list.button('立即完成').onclick();
  assert.equal(panel.className,'classic speed-confirm');
  assert.equal(sent.length,0);
  await list.button('确认立即完成').onclick();
  assert.deepEqual(sent[0],{kind:'finishRecruit',site:'12',ids:'2',price:4});
  studyWindow({...actions,site:'11'},()=>{},()=>{});
  await list.group('study-instant').onclick();
  assert.equal(sent.length,1);
  await list.button('确认立即训练').onclick();
  assert.deepEqual(sent[1],{kind:'instantStudy',site:'11',level:2,unit:'C1',price:58});
});

function creditHud(){
  const parent=new Element(),hud=new SanguoHud(parent,()=>{});
  const balance=parent.all().find(el=>el.style['--credit-font']);
  const defense=parent.all().find(el=>el.title==='当前建筑耐久总比例');
  const present=(credits,percent=80)=>hud.present(hudSnapshot({...home,credits},1,percent),hudWorkers([],3),
    hudControlState({muted:false,fullscreen:false,zoomed:false,saving:false}),true);
  return {hud,balance,defense,present};
}

test('defense renders the original badge font as live text at its source baseline',()=>{
  const {defense,present}=creditHud();
  const font=readFileSync('public/assets/ui/hud/profile/defense.woff');
  assert.ok(GlobalFonts.register(font,'City Defense'));
  const ctx=createCanvas(153,50).getContext('2d');
  ctx.font='24.25px "City Defense"';
  for(let i=0;i<=100;i++){
    const text=String(i);
    assert.ok(Math.abs(ctx.measureText(text).width-text.length*12.72)<.02,text);
  }
  for(const [value,text] of [[0,'0'],[9,'9'],[72.6,'73'],[100,'100'],[120,'100'],[NaN,'0']]){
    present(7,value);
    assert.equal(defense.textContent,text);
    assert.equal(defense['aria-label'],'城防 '+text);
    assert.equal(defense.style.backgroundImage,undefined);
    assert.equal(defense.childElementCount,0);
    assert.equal(parseFloat(defense.style.left)+parseFloat(defense.style.width)/2,97.625);
    assert.equal(parseFloat(defense.style.top)+20,26);
    assert.equal(defense.style.fontSize,'24.25px');
  }
});

test('the credit balance is live text with a fixed size and the selected font',()=>{
  const {hud,balance,present}=creditHud();
  assert.equal(balance.tag,'span');
  assert.deepEqual([creditStyle.weight,creditStyle.size,creditStyle.tracking,creditStyle.stroke],[700,12.5,.5,2.75]);
  assert.match(creditStyle.family,/Microsoft YaHei/);
  assert.equal(balance.style['--credit-font'],creditStyle.family);
  for(const credits of [0,88360,12345678,98765432,7]){
    present(credits);
    hud.resize();
    assert.equal(balance.textContent,String(credits));
    assert.equal(balance.title,'急速令 '+credits);
    assert.equal(balance['aria-label'],balance.title);
    assert.equal(balance.childElementCount,0);
    assert.deepEqual([balance.style.left,balance.style.top,balance.style.width,balance.style.height],
      ['112px','52px','66px','22px']);
  }
});

test('an eight-digit balance tightens tracking and a shorter balance restores it',()=>{
  const {balance,present}=creditHud();
  for(const [value,compact] of [[9999999,false],[10000000,true],[88888888,true],[88360,false]]){
    present(value);
    assert.equal(balance.dataset.compact,String(compact));
    assert.equal(balance.style['--credit-size'],'12.5px');
  }
});

test('HUD artwork covers navigation, workers, friends and utility states',()=>{
  const parent=new Element(),hud=new SanguoHud(parent,()=>{});
  const seen=new Set();
  const collect=value=>{
    for(const [url] of String(value).matchAll(/\/assets\/ui\/hud\/[\w./-]+\.(?:png|svg)/g))seen.add(url);
  };
  collect(readFileSync('src/render/sanguo-hud.css','utf8'));
  for(const [count,muted,fullscreen,zoomed] of [[0,false,false,false],[1,true,false,true],[8,false,true,false]]){
    hud.contacts(Array.from({length:count},(_,i)=>({id:i+1,name:String(i),pic:'',level:1})));
    hud.present(hudSnapshot(home,1,80),hudWorkers(['1'],3),hudControlState({muted,fullscreen,zoomed,saving:false}),true);
    for(const el of parent.all()){
      assert.doesNotMatch(String(el.style.backgroundImage??''),/undefined/);
      collect(el.style.backgroundImage);
      collect(el.style.maskImage);
    }
  }
  const balance=parent.all().find(el=>el.style['--credit-font']);
  assert.equal(balance.style['--credit-weight'],String(creditStyle.weight));
  assert.equal(balance.style['--credit-size'],creditStyle.size+'px');
  assert.equal(balance.style['--credit-tracking'],creditStyle.tracking+'px');
  assert.equal(balance.style['--credit-stroke'],creditStyle.stroke+'px '+creditStyle.outline);
  assert.equal(balance.style['--credit-fill'],creditStyle.fill);
  assert.equal(balance['aria-label'],'急速令 '+balance.textContent);
  const files=readdirSync('public/assets/ui/hud',{recursive:true}).filter(f=>/\.(png|svg)$/.test(f));
  const expected=new Set(files.map(f=>'/assets/ui/hud/'+f.replaceAll('\\','/')));
  assert.deepEqual(seen,expected);
});
