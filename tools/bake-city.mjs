// Compile the approved master renderer into display pixels. No game startup
// or save data is involved. Rebuild only when the artwork or its recipe changes.
import {build} from 'esbuild';
import {createCanvas,Image,Path2D} from '@napi-rs/canvas';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const master=resolve(process.env.HYSG_ART_ROOT??'../hysg-h5-art-originals');
const local=url=>resolve(master,decodeURIComponent(url.split('?')[0]).slice(1));
const sha=b=>createHash('sha256').update(b).digest('hex');
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:[
  'scene/source-buildings','assets/city-art','core/ids','core/geometry','assets/buildings','skin-definitions',
  'render/building-flag-sheets','render/governor-flag-animation','render/sanguo-presentation',
  'render/source-animation-patches','render/rocket-body','render/crossbow-direction'
].map(path=>"export * from './src/"+path+"'").join(';')+";export {CityArt as DisplayArt} from './src/scene/buildings'"},format:'esm',platform:'node',bundle:true,write:false});
globalThis.Image=class extends Image{set src(url){super.src=local(url);}get src(){return super.src;}};
globalThis.HTMLImageElement=Image;
globalThis.Path2D=Path2D;
globalThis.document={createElement:()=>createCanvas(1,1)};
const {CityArt,DisplayArt,CitySprites,APPROVED_BUILDING_TYPES,SANGUO_FOOTPRINTS,buildingAssets,approvedSkins,skinForLevel,warehouseFillSkins,
  GovernorFlagAnimation,BUILDING_FLAG_SHEETS,SANGUO_SKIN_BRIGHTNESS,GOVERNOR_FLAG_FRAMES,GOVERNOR_FLAG_SHEET,
  SOURCE_ANIMATION_PATCHES,ROCKET_RECOIL_URLS,CROSSBOW_DIRECTION_FRAMES}=await import(
    'data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const art=new CityArt({}),src=art.presentation;
const masters={};
for(const url of new Set(buildingAssets({paint:true,direct:true}).map(row=>row.url.split('?')[0]))){
  assert.ok(existsSync(local(url)),'Missing art master '+local(url));
  masters[url]=sha(readFileSync(local(url)));
}
assert.ok(readFileSync(local('/assets/animation-frames.json')).equals(readFileSync('tools/data/animation-frames.json')));
await art.load();

const records=[],blocks=[],lookup=new Map(),variants={},icons={};
function store(bytes,w,h,left=0,top=0,base=-1){
  const key=[w,h,left,top,sha(bytes)].join('/');
  if(lookup.has(key))return lookup.get(key);
  const id=blocks.length;
  if(base>=0&&bytes.length!==blocks[base].length)base=-1;
  records.push([w,h,left,top,base,bytes.length]);
  blocks.push(bytes);lookup.set(key,id);
  return id;
}
function save(canvas,left=0,top=0,base){
  const {width:w,height:h}=canvas;
  return store(Buffer.from(canvas.getContext('2d').getImageData(0,0,w,h).data),w,h,left,top,base);
}
function sequence(sources){
  const frames=sources.map(()=>[]);
  for(const z of [1,.5]){
    let base=-1;
    for(const [i,s] of sources.entries()){
      const {pixels,left,top}=art.cache.sample(s,z,z);
      base=save(pixels,left,top,base);
      frames[i].push(base);
    }
  }
  return frames;
}
function layers(layer,animation){
  const {offset,surface}=layer;
  const {width,height}=surface;
  return {offset,width,height,frames:animation??sequence([surface.source])};
}
const image=url=>{const img=src.images.get(url);assert.ok(img,url);return img;};
function animated(spec,original,brightness){
  const hd=spec.highResolution;
  const player=new GovernorFlagAnimation(image(spec.url),art.painter,brightness,spec.frames);
  player.useHighResolution(image(original),hd,hd.fullFrameUrls?.map(image));
  const bitmap={width:spec.frames.width,height:spec.frames.height};
  player.attach(bitmap);
  const frames=[];
  // Sample immediately. The painter reuses a full-size scratch canvas.
  for(const z of [1,.5]){
    let base=-1;
    for(let i=0;i<hd.frameMap.length;i++){
      player.prepare(bitmap,i);
      const {pixels,left,top}=art.cache.sample(bitmap.source,z,z);
      base=save(pixels,left,top,base);
      (frames[i]??=[]).push(base);
    }
  }
  return frames;
}
function capture(type,level,state,fill='empty',facing=3){
  const [width,height]=SANGUO_FOOTPRINTS[type];
  Object.assign(art.resources,{r1:fill==='full'?100:fill==='medium'?65:0,r1max:100});
  const site=art.mount({type,level,hp:1,footprint:{x:0,y:0,width,height}});
  const destroyed=state==='ruin';
  if(destroyed)art.destroy(site);
  if(type===25&&!destroyed){
    const angle=facing*Math.PI/4;
    site.aim={x:(width-height)/2+100*Math.cos(angle),y:(width+height)/4+50*Math.sin(angle)};
    src.apply(site);
    assert.equal(site.layers.weapon.surface.width,CROSSBOW_DIRECTION_FRAMES[facing].width);
  }
  for(const l of Object.values(site.layers))src.prepareRaster(l.surface);
  const skin=type===6&&!destroyed?warehouseFillSkins[fill]:skinForLevel(type,level,destroyed?'destroyed':'normal');
  const w=Math.ceil(skin.width),h=Math.ceil(skin.height);
  const mask=src.hitMask(type,level,destroyed);
  assert.equal(mask.length,w*h);
  const hit=src.bodyOffset(type,skin,site.footprint,type===17?skin.width:w,type===17?skin.height:h);
  const bar=src.bodyOffset(type,skin,site.footprint,w,h);
  const spec=destroyed?undefined:type===119?{url:GOVERNOR_FLAG_SHEET,frames:GOVERNOR_FLAG_FRAMES,
    highResolution:SOURCE_ANIMATION_PATCHES[119].hd}:BUILDING_FLAG_SHEETS[type];
  let body,shadow;
  if(spec){
    body=animated(spec,spec.baseUrl??skin.url,SANGUO_SKIN_BRIGHTNESS);
    if(spec.shadow)shadow=animated(spec.shadow,spec.shadow.url,1);
  }else if(type===23&&!destroyed){
    const surface=site.layers.body.surface;
    body=sequence([skin.url,...ROCKET_RECOIL_URLS].map(url=>{
      const bitmap={width:surface.width,height:surface.height};
      const img=image(url);
      art.painter.direct(bitmap,[{image:img,source:{x:0,y:0,width:img.width,height:img.height},
        destination:{x:0,y:0,width:bitmap.width,height:bitmap.height}}],SANGUO_SKIN_BRIGHTNESS);
      return bitmap.source;
    }));
  }
  return {width,height,hit,mask:store(Buffer.from(mask),w,h),bar:{x:bar.x+w/2-26,y:bar.y+12},
    body:layers(site.layers.body,body),shadow:site.layers.shadow&&layers(site.layers.shadow,shadow),
    weapon:site.layers.weapon&&layers(site.layers.weapon),clock:spec?.frames};
}
for(const type of APPROVED_BUILDING_TYPES){
  for(let level=1;level<=(type===17?5:1);level++){
    const key=type+'-'+level;
    icons[key]=[save(art.thumbnail(type,level,true)),save(art.thumbnail(type,level,false))];
    variants[key+'-ruin']=capture(type,level,'ruin');
    if(type===6){
      for(const fill of Object.keys(warehouseFillSkins))variants[key+'-'+fill]=capture(type,level,'normal',fill);
    }else if(type===25){
      for(let i=0;i<8;i++)variants[key+'-'+i]=capture(type,level,'normal','empty',i);
    }else variants[key+'-normal']=capture(type,level,'normal');
  }
}
// RGB and alpha differences are stored modulo 256. Use the previous image only
// when it is the same size. Animation order and repeated holds remain explicit.
const info=Buffer.from(JSON.stringify({version:1,records,variants,icons}));
const length=Buffer.alloc(4);length.writeUInt32LE(info.length);
const reference=process.argv.includes('--check')?blocks.map(sha):null;
for(let i=blocks.length-1;i>=0;i--){
  const b=blocks[i],prev=blocks[records[i][4]];
  if(prev)for(let j=0;j<b.length;j++)b[j]-=prev[j];
}
const packed=gzipSync(Buffer.concat([length,info,...blocks]),{level:9});
const filename='public/assets/city.bin';
const metadata=JSON.stringify({sha256:sha(packed),masters},null,2)+'\n';
if(reference){
  const published=readFileSync(filename);
  assert.ok(packed.equals(published),'Published city cache differs from master render');
  // Exercise the game decoder too. Compare every display sample and hit mask
  // against its independent source render, before delta coding.
  globalThis.fetch=async url=>{
    assert.equal(url,'/assets/city.bin');
    return new Response(published);
  };
  const decoded=await CitySprites.load();
  for(const [id,[w,h,left,top,,size]] of records.entries()){
    if(size===w*h){
      assert.equal(sha(decoded.mask(id)),reference[id],'hit mask '+id);
    }else{
      const sample=decoded.sample(id),canvas=sample.pixels;
      assert.deepEqual([canvas.width,canvas.height,sample.left,sample.top],[w,h,left,top]);
      const data=canvas.getContext('2d').getImageData(0,0,w,h).data;
      assert.equal(sha(data),reference[id],'rendered pixels '+id);
    }
  }
  console.log('Round trip verified:',reference.length,'records');
  const display=new DisplayArt({});
  display.sprites=decoded;
  let compared=0;
  const snapshot=(renderer,site)=>{
    const rows=[];
    const world={building(cache,source,x,y){
      for(const z of [1,.5]){
        const {pixels,left,top}=cache.sample(source,z,z);
        const {width:w,height:h}=pixels;
        const bytes=pixels.getContext('2d').getImageData(0,0,w,h).data;
        rows.push([x,y,left,top,w,h,sha(bytes)]);
      }
    }};
    for(const layer of ['shadow','body','weapon'])renderer.draw(world,site,layer);
    return rows;
  };
  for(const type of APPROVED_BUILDING_TYPES){
    for(let level=1;level<=(type===17?5:1);level++){
      const [width,height]=SANGUO_FOOTPRINTS[type];
      const b={type,level,hp:1,footprint:{x:55,y:-15,width,height}};
      art.at(0);display.at(0);
      Object.assign(art.resources,{r1:0,r1max:100});
      Object.assign(display.resources,art.resources);
      const old=art.mount(b),site=display.mount(b);
      assert.deepEqual(site.bar,old.bar,'Health bar '+type+' level '+level);
      const compare=ms=>{
        art.at(ms);display.at(ms);
        assert.deepEqual(snapshot(display,site),snapshot(art,old),'Sprite '+type+' level '+level+' at '+ms);
        compared++;
      };
      compare(0);
      if(type===6)for(const r1 of [65,100]){
        art.updateStock({r1},[old]);display.updateStock({r1},[site]);compare(0);
      }
      if(type===25)for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        const aim={x:site.anchor.x+(width-height)/2+100*Math.cos(a),y:site.anchor.y+(width+height)/4+50*Math.sin(a)};
        art.fire(old,aim);display.fire(site,aim);compare(0);
      }
      if([20,21,23].includes(type)){
        art.fire(old,{x:0,y:0});display.fire(site,{x:0,y:0});
        for(let i=0;i<=(type===23?3000:1400);i+=type===23?50:10)compare(i);
      }else{
        const clock=type===119?GOVERNOR_FLAG_FRAMES:BUILDING_FLAG_SHEETS[type]?.frames;
        if(clock)for(let i=1;i<=clock.loop+clock.startup;i++)compare((i+.1)*clock.frameMs);
      }
      art.destroy(old);display.destroy(site);compare(0);
    }
  }
  console.log('Master and runtime layers at both zooms:',compared,'poses');
  assert.equal(readFileSync('tools/data/city-art.json','utf8').replaceAll('\r',''),metadata);
}else{
  writeFileSync(filename,packed);
  writeFileSync('tools/data/city-art.json',metadata);
}
console.log('City:',Object.keys(variants).length,'variants,',records.length,'images and masks,',packed.length,'bytes');
