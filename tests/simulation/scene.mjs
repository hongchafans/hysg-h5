// Decode the shipped sprites. Master frame metadata is used only for assertions.
// This file is a Node test. It never installs a browser hook or an HTTP route.
import assert from 'node:assert/strict';
import {compareWorld} from './pixi.mjs';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {createCanvas,Image as Sprite,Path2D} from '@napi-rs/canvas';

const bundle=await build({stdin:{contents:[
  "export * from './src/scene/view'",
  "export * from './src/render/world-renderer'",
  "export * from './src/render/sanguo-background'",
  "export * from './src/battle/session'",
  "export * from './tests/simulation/config'",
  "export * from './src/render/catapult-attack-frames'",
  "export * from './src/render/catapult-attack-motion'",
  "export * from './src/core/ids'",
  "export * from './src/render/governor-flag-animation'",
  "export * from './src/render/source-animation-patches'",
  "export * from './src/render/building-flag-sheets'",
].join(';'),resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,format:'esm',platform:'node'});
const local=url=>resolve('public'+decodeURIComponent(url.split('?')[0]));
globalThis.fetch=async url=>new Response(readFileSync(local(url)));
globalThis.Path2D=Path2D;
globalThis.HTMLImageElement=Sprite;
globalThis.Image=class extends Sprite{
  set src(url){super.src=local(url);}
  get src(){return super.src;}
};
globalThis.document={createElement:tag=>tag==='canvas'?createCanvas(1,1):{}};
const {CanvasWorld,Art,BattleView,BattleSession,scenario,SANGUO_BACKGROUND:ground,CATAPULT_ATTACK_HD,CATAPULT_ATTACK_HD_POSES,
  catapultAttackFrame,APPROVED_BUILDING_TYPES,GOVERNOR_FLAG_FRAMES,SOURCE_ANIMATION_PATCHES,BUILDING_FLAG_SHEETS}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const art=new Art();
const verifyProgress=values=>{
  assert.equal(values.at(-1),1);
  for(let i=0;i<values.length;i++)assert.ok(values[i]>=0&&values[i]<=1&&(!i||values[i]>=values[i-1]));
};
const assets=[];
await art.loadCity(value=>assets.push(value));
verifyProgress(assets);
assert.ok(assets.length>=5);
assert.equal(art.images.size,2);
const terrain=JSON.parse(readFileSync('tools/data/ground-art.json','utf8'));
assert.equal(ground.sha256,terrain.original);
assert.equal(ground.url,'/assets/ground/courtyard.png?v='+terrain.original.slice(0,16));
assert.equal(ground.overview,'/assets/ground/overview.png?v='+terrain.sha256.slice(0,16));
assert.deepEqual([art.get(ground.url).width,art.get(ground.url).height],[3636,2226]);
assert.deepEqual([ground.width,ground.height],[3636,2226]);
assert.deepEqual([ground.sourceWorldOrigin.x-ground.courtyardCenter.x,
  ground.sourceWorldOrigin.y-ground.courtyardCenter.y],[-1818,-1113]);
await art.loadOverview();
assert.deepEqual([art.get(ground.overview).width,art.get(ground.overview).height],[1818,1113]);
assert.equal(art.effects.flame,undefined);
await art.prepareDamage([{hp:0,maxHp:20},{hp:20,maxHp:20}]);
assert.equal(art.effects.smoke,undefined);
const damaged=new Art();
await damaged.prepareDamage([{hp:19,maxHp:20}]);
assert.equal(damaged.effects.smoke[2].frames.length,48);
// The first target has only the starting types. A later target can need
// additional towers and troops without re-decoding the destruction frames.
const limited=new Art(),firstRoster={troops:['C1','C2'],towers:[21,20]};
const partial=[];
await limited.loadBattle(f=>partial.push(f),firstRoster);
verifyProgress(partial);
assert.equal(limited.effects.flame,undefined);
assert.equal(limited.effects.impacts.length,52);
assert.ok(limited.effects.archer.arrow);
assert.equal(limited.images.size,3);
const shared=limited.effects.hq;
await limited.loadBattle(undefined,{troops:['C12','C13'],towers:[23]});
assert.equal(limited.effects.hq,shared);
assert.equal(limited.effects.flame.residual.length,1536);
assert.equal(limited.images.size,6);
await limited.loadBattle(undefined,firstRoster);
assert.equal(limited.effects.hq,shared);
const loaded=[];
const combat=art.loadBattle(f=>loaded.push(f));
assert.equal(combat,art.loadBattle());
await combat;
verifyProgress(loaded);
assert.ok(loaded.length>16);
assert.equal(art.effects.smoke[2].frames.length,48);
assert.equal(art.effects.flame.residual.length,1536);
assert.equal(art.effects.impacts.length,52);
assert.equal(art.effects.archer.impact('first',10).source.width,75);
assert.equal(art.effects.archer.impact('second',60).source.height,59);
// A single centre sample misses the left edge entirely at this reduction.
// A second, empty frame must also stay clear when reusing the scratch canvas.
{
  const target=createCanvas(1,1).getContext('2d');
  const edgeAlpha=width=>{
    const tile=createCanvas(8,8);
    tile.getContext('2d').fillRect(0,0,width,8);
    target.clearRect(0,0,1,1);
    art.city.cache.draw(target,{brightness:1,layers:[{image:tile,
      source:{x:0,y:0,width:8,height:8},destination:{x:0,y:0,width:1,height:1}}]});
    return target.getImageData(0,0,1,1).data[3];
  };
  const alpha=edgeAlpha(3);
  assert.ok(alpha>0&&alpha<255,'reduced building edges should retain partial coverage');
  assert.equal(edgeAlpha(0),0,'a transparent frame must not inherit prior pixels');
}
const field=createCanvas(1158,901).getContext('2d'),fx=createCanvas(1158,901).getContext('2d');
const scene=scenario(480,0,4),session=new BattleSession(),view=new BattleView(scene,art);
const canvasWorld=new CanvasWorld(field),comparison=compareWorld(field,canvasWorld);
let drawCount=0;
function draw(tail=0){
  const compare=drawCount%10===0,scale=drawCount%20===10 ? .5 : 1;
  for(const c of [field,fx]){
    c.resetTransform();
    c.clearRect(0,0,1158,901);
    c.setTransform(scale,0,0,scale,579,410);
  }
  if(compare)comparison.draw(view,fx,tail);
  else view.draw(canvasWorld,fx,true,tail);
  drawCount++;
}
let frame=session.handle({start:scene});
view.accept(frame);draw();
assert.equal(view.sites.length,71);
assert.ok(view.sites.every(site=>site.layers.body?.surface));
const home={...scene,units:[]};
const work=new Map([
  [0,{state:'upgrading',start:10,end:20,initial:0}],
  [1,{state:'repairing',start:9,end:15,initial:.35}],
  [2,{state:'building',start:9,end:12,initial:0}],
]);
const city=new BattleView(home,art,work,11);
city.accept({tick:0,status:'running',alive:0,units:new Float32Array(),buildings:Float64Array.from(home.buildings,b=>b.hp),
  launches:[],impacts:[],casualties:[],damage:[]});
// Preparing the visible city is separate from playback. The hidden first
// draw and the following idle cycles must only consume existing samples.
const progress=[],uploads=new Set();
await art.city.prewarm(city.sites,f=>progress.push(f),pixels=>{
  assert.ok(!uploads.has(pixels),'one GPU upload per distinct set of display pixels');
  uploads.add(pixels);
});
verifyProgress(progress);
assert.ok(progress.some(f=>f>0&&f<1));
assert.equal(city.frame.tick,0);
const prepared=art.city.cache.stats.samples;
const target=createCanvas(12,12).getContext('2d');
const seen=new Set();
const targetWorld=new CanvasWorld(target);
target.drawImage=(pixels)=>seen.add(pixels);
// Exercise the first zoom and both return trips before the per-building
// image checks below can accidentally populate a missing size.
for(const scale of [1,.5,1,.5]){
  target.setTransform(scale,0,0,scale,0,0);
  seen.clear();
  for(let ms=0;ms<6000;ms+=12.5){
    art.city.at(ms);
    for(const site of city.sites)for(const layer of ['shadow','body','weapon'])art.city.draw(targetWorld,site,layer);
  }
  assert.equal(art.city.cache.stats.samples,prepared,'uncached idle frames at zoom '+scale);
  assert.ok(seen.size>100);
  for(const pixels of seen)assert.ok(uploads.has(pixels),'unprepared GPU source at zoom '+scale);
  console.log('Idle zoom',scale,'reused',seen.size,'additional samples',art.city.cache.stats.samples-prepared);
}
field.resetTransform();field.clearRect(0,0,1158,901);field.translate(579,410);
comparison.draw(city,fx,0);
for(const bar of city.work.values())assert.ok(bar.painted>0);
// Test the same draw cache as the game, including the full-size animation masters.
const index=city.sites.findIndex(site=>site.type===3);
const iron=city.sites[index];
const catapult=city.sites.find(site=>site.type===20);
const sample=(site,scale,ms)=>{
  const data=site.layers.body?.surface;
  const ctx=createCanvas(Math.ceil(scale*data.width),Math.ceil(scale*data.height)).getContext('2d');
  art.city.at(ms);
  ctx.scale(scale,scale);
  ctx.translate(-site.anchor.x-site.layers.body?.offset.x,-site.anchor.y-site.layers.body?.offset.y);
  art.city.draw(new CanvasWorld(ctx),site,'body');
  return ctx;
};
const schedules={...BUILDING_FLAG_SHEETS,119:{frames:GOVERNOR_FLAG_FRAMES,highResolution:SOURCE_ANIMATION_PATCHES[119].hd}};
let checked=0;
for(const type of APPROVED_BUILDING_TYPES){
  art.city.at(0);
  const site=art.city.mount({type,level:1,hp:1,footprint:{x:0,y:0,width:80,height:80}});
  const spec=schedules[type],hd=spec?.highResolution;
  const icon=art.city.thumbnail(type);
  assert.equal(icon,art.city.thumbnail(type),'Opening the menu must reuse its thumbnail');
  for(const scale of [1,.5]){
    const ctx=sample(site,scale,0),{width,height}=ctx.canvas;
    const original=ctx.getImageData(0,0,width,height).data;
    assert.ok(original.some((value,i)=>i%4===3&&value>0),'missing building '+type);
    const samples=art.city.cache.stats.samples;
    sample(site,scale,0);
    assert.equal(art.city.cache.stats.samples,samples,'unchanged frame must be a cache hit');
    if(!hd||hd.fullFrameUrls)continue;
    const mask=new Uint8Array(width*height);
    const mark=({x,y,width:w,height:h})=>{
      const dx=hd.nativeWidth/hd.sourceWidth,dy=hd.nativeHeight/hd.sourceHeight;
      const l=Math.max(0,Math.floor(x*dx*scale)),r=Math.min(width,Math.ceil((x+w)*dx*scale));
      const top=Math.max(0,Math.floor((hd.paddingTop+y*dy)*scale));
      const bottom=Math.min(height,Math.ceil((hd.paddingTop+(y+h)*dy)*scale));
      for(let row=top;row<bottom;row++)mask.fill(1,row*width+l,row*width+r);
    };
    if(hd.patchFrames)for(const frame of hd.patchFrames)for(const patch of frame)mark(patch.destination);
    else mark({x:hd.cropX,y:hd.patchY??-hd.sourcePadding,width:hd.frameWidth,height:hd.frameHeight});
    assert.ok(mask.includes(0));
    let changed=0;
    for(let f=0;f<hd.frameMap.length;f++){
      const pixels=sample(site,scale,(f+.1)*spec.frames.frameMs).getImageData(0,0,width,height).data;
      checked++;
      for(let i=0;i<original.length;i++){
        if(original[i]===pixels[i])continue;
        if(!mask[i>>2]||hd.frameMap[f]<0&&hd.frameMap[0]<0&&!hd.patchFrames)
          assert.fail('Static pixel changed at type '+type+' frame '+f+' pixel '+(i>>2)+' scale '+scale);
        changed++;
      }
    }
    assert.ok(changed,'animation must remain visible for '+type+' at '+scale);
  }
}
console.log('Building types',APPROVED_BUILDING_TYPES.length,'animated frames at both zooms',checked);
function checkStone(ms,loaded){
  sample(catapult,1,ms);
  const src=catapult.layers.body?.surface.source.layers[0].image;
  const pose=CATAPULT_ATTACK_HD.frameMap[catapultAttackFrame(ms)];
  assert.equal(CATAPULT_ATTACK_HD_POSES[pose].loaded,loaded);
  const frame=art.city.sprites.index.variants['20-1-normal'].body.frames[catapultAttackFrame(ms)];
  assert.equal(src,art.city.sprites.sample(frame[0]).pixels);
}
checkStone(-1,true);
art.city.at(0);
art.city.fire(catapult,{tick:0,x:0,y:0});
checkStone(0,true);checkStone(349,true);checkStone(350,false);checkStone(800,false);checkStone(10000,true);
const old={...iron.anchor},footprint={...home.buildings[index].footprint};
const bounds={width:1000,height:800};
assert.equal(city.canInspect,false,'scouted cities do not expose local defence guides');
city.setYard(bounds);
assert.equal(city.canInspect,true);
assert.equal(view.canInspect,false);
const defended=home.buildings.findIndex((b,i)=>b.defense&&b.hp&&!work.has(i));
assert.ok(defended>=0);
const guideRing=(index,ms)=>{
  const before=city.frame.tick;
  city.inspect(index);
  city.frame.tick=before+ms/12.5;
  const images=[];
  const original=field.drawImage;
  field.drawImage=function(image,...args){images.push([image,...args]);original.call(this,image,...args);};
  try{city.draw(new CanvasWorld(field),fx);}finally{field.drawImage=original;city.frame.tick=before;city.inspect(-1);}
  // The ground is followed by four instances of the 1x4 edge sprite.
  assert.ok(images.slice(1,5).every(([image])=>image.width===1&&image.height===4));
  return images[5];
};
const radius=home.buildings[defended].defense.range;
const rangeWidth=Math.ceil(2*Math.SQRT2*radius)+2;
assert.notEqual(guideRing(defended,200)[0].width,rangeWidth);
assert.equal(guideRing(defended,500)[0].width,rangeWidth);
assert.notEqual(guideRing(-1,500)[0].width,rangeWidth);
city.place(3,index,{...footprint,x:126,y:252},false,bounds);
assert.equal(city.canInspect,false);
assert.equal(iron.anchor.x,-126);assert.equal(iron.anchor.y,189);
const checkPlacement=()=>{
  for(const zoom of [1,.5]){
    for(const ctx of [field,fx]){
      ctx.resetTransform();ctx.clearRect(0,0,1158,901);
      ctx.setTransform(zoom,0,0,zoom,579,410);
    }
    comparison.draw(city,fx,0);
    assert.equal(fx.globalAlpha,1);
    assert.equal(field.globalAlpha,1);
  }
};
checkPlacement();
assert.deepEqual(home.buildings[index].footprint,footprint);
city.cancelPlacement();assert.equal(city.canInspect,true);assert.deepEqual(iron.anchor,old);
city.place(3,-1,footprint,true,bounds);checkPlacement();city.cancelPlacement();
checkPlacement();
assert.equal(city.sites.length,71);
for(const type of new Set(city.sites.map(s=>s.type)))assert.equal(art.city.thumbnail(type).width,120);
const hq=view.sites.find(site=>site.type===14);
const offset=hq.layers.body?.offset,body=hq.layers.body?.surface;
const center={x:hq.anchor.x+offset.x+body.width/2,y:hq.anchor.y+offset.y+body.height/2};
assert.equal(art.city.hit(hq,center),true);
assert.equal(art.city.hit(hq,{x:-1000,y:-1000}),false);
let hits=0,impacts=0,arrowLaunches=0,arrowHits=0;
const towers=new Set();
while(frame.status==='running'){
  frame=session.handle({steps:8});view.accept(frame);
  hits+=frame.damage.length;impacts+=frame.impacts.length;
  for(const shot of frame.launches){
    const type=view.sites[shot.source].type;
    towers.add(type);
    if(type===21)arrowLaunches++;
  }
  for(const shot of frame.impacts)if(view.sites[shot.source].type===21)arrowHits++;
  draw();
}
for(let tick=5;tick<=200;tick+=5)draw(tick);
comparison.finish();
const {batch,arrows}=view.effects;
assert.equal(frame.status,'victory');
assert.deepEqual(towers,new Set([20,21,23,25]));
assert.ok(view.sites.every(site=>site.layers.body?.surface));
assert.equal(impacts,63);
assert.equal(arrowLaunches,5);assert.equal(arrowHits,5);
assert.equal(arrows.stats.launches,arrowLaunches);assert.equal(arrows.stats.hits,arrowHits);
assert.ok(batch.stats.created>hits);assert.equal(batch.stats.active,0);
console.log({result:frame.status,steps:frame.tick,alive:frame.alive,hits,impacts,labels:batch.stats.created});
