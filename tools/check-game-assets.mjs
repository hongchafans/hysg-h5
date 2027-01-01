// Validate the same resource selectors as the game without starting a browser or a world.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';

const root=fileURLToPath(new URL('../',import.meta.url));
const publicDir=resolve(root,'public');
const data=file=>JSON.parse(readFileSync(resolve(publicDir,'bym-original',file),'utf8'));
const index=dir=>new Set(readdirSync(resolve(publicDir,dir),{recursive:true,withFileTypes:true})
  .filter(f=>f.isFile()).map(f=>resolve(f.parentPath,f.name).slice(publicDir.length).replaceAll('\\','/')));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

const result=await build({
  stdin:{resolveDir:root,loader:'ts',contents:[
    'core/ids','quest-images','core/geometry','sanguo-names','assets/buildings','assets/effects','assets/troops'
  ].map(path=>"export * from './src/"+path+"';").join('\n')},
  bundle:true,write:false,format:'esm',platform:'node'
});
const model=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
const catalog=data('catalog.json');
const original=index('bym-original');
const custom=index('assets');
const manifest=data('asset-manifest.json');
// The full symbol index is an offline verification input, separate from public artwork.
const symbols=readFileSync(new URL('./data/embedded-symbols.json.gz',import.meta.url));
const embedded=JSON.parse(gunzipSync(symbols).toString('utf8'));
const eagerFiles=new Set([
  '/bym-original/embedded/bitmaps/1667_bmp_healthbarsmall_bmp_healthbarsmall.png',
  '/bym-original/embedded/bitmaps/1704_bmp_healthbarlarge_bmp_healthbarlarge.png',
  ...model.TROOP_IDS.filter(id=>!model.FIELD_SHEETS[id]).map(id=>catalog.sprites[id].url)
]);
const declared=new Set([...eagerFiles,...Object.values(model.questImages)]);
for(const key of model.TROOP_IDS)for(const size of ['medium','portrait'])
  declared.add('/bym-original/assets/monsters/'+key+'-'+size+'.jpg');
for(let image=1;image<=41;image++)assert.ok(original.has('/bym-original/assets/alliances/'+image+'_small.png'),'Missing alliance emblem '+image);
for(const entry of Object.values(embedded.definitions)) {
  if(entry.image) declared.add('/bym-original/embedded/'+entry.image);
}
for(const file of readdirSync(resolve(root,'src'),{recursive:true}).filter(f=>f.endsWith('.css'))){
  const css=readFileSync(resolve(root,'src',file),'utf8');
  for(const [,url] of css.matchAll(/url\(['"]?(\/bym-original\/[^'")]+)['"]?\)/g))declared.add(url);
}
for(const url of declared) assert.ok(original.has(url),'Missing embedded asset '+url);

const files=new Set();
for(const {path,bytes,sha256} of manifest) {
  const url='/bym-original/assets/'+path;
  assert.ok(original.has(url),'Missing upstream asset '+url);
  assert.ok(!files.has(url),'Duplicate manifest entry '+url);
  files.add(url);
  const content=readFileSync(resolve(publicDir,url.slice(1)));
  assert.equal(content.length,bytes,url);
  assert.equal(sha(content),sha256,url);
}
const unmapped=[...original].filter(url=>url.startsWith('/bym-original/assets/')&&!files.has(url));
assert.deepEqual(unmapped,[],'Unregistered files in the upstream asset directory');
const rows=model.buildingAssets({paint:true,direct:true});
const {catapult,archer,flame,chest}=model.BUILDING;
const effects=new Map([[catapult,model.CATAPULT_IMAGES],[archer,model.ARCHER_IMAGES],[flame,model.FLAME_IMAGES]]);
for(const [type,urls] of effects) for(const url of urls) rows.push({type,role:'attack',url});
function checkFile(url) {
  assert.ok(custom.has(url.split(/[?#]/)[0]),'Missing game asset '+url);
}
const masters={...JSON.parse(readFileSync(resolve(root,'tools/data/city-art.json'))).masters,
  ...JSON.parse(readFileSync(resolve(root,'tools/data/effect-art.json'))).masters};
function checkMaster(url){
  const key=url.split(/[?#]/)[0];
  assert.match(masters[key]??'',/^[a-f0-9]{64}$/,'Missing archived art '+url);
  assert.ok(!custom.has(key),'Unexpected full-size art '+url);
}
for(const row of rows){
  assert.ok(model.isApprovedBuilding(row.type),'Unexpected art for building '+row.type);
  checkMaster(row.url);
}
for(const url of model.DAMAGE_IMAGES) checkMaster(url);
// Catalog candidates are useful for comparing art, but not evidence that a file can be deleted.
const catalogRefs=new Set();
function originalImages(type) {
  const data=catalog.buildings[type].imageData;
  if(!data) return [];
  const urls=new Set();
  for(const [level,layer] of Object.entries(data)) {
    if(level==='baseurl' || !layer) continue;
    for(const item of Object.values(layer)) {
      if(!Array.isArray(item) || typeof item[0]!=='string') continue;
      const url='/bym-original/assets/'+(data.baseurl??'')+item[0];
      assert.ok(files.has(url),'Missing catalog image '+url);
      catalogRefs.add(url);
      urls.add(url);
    }
  }
  return [...urls];
}
const buildings=model.APPROVED_BUILDING_TYPES.map(type=>{
  const assets=rows.filter(row=>row.type===type);
  assert.ok(model.SANGUO_FOOTPRINTS[type] && catalog.buildings[type] && model.SANGUO_BUILDING_NAMES[type],
    'Missing building data '+type);
  for(const role of type===chest?['body','shadow']:['body','shadow','ruin'])
    assert.ok(assets.some(row=>row.role===role),'Missing '+role+' for '+type);
  return {type,name:model.SANGUO_BUILDING_NAMES[type],footprint:model.SANGUO_FOOTPRINTS[type],original:originalImages(type),assets};
});
const troops=model.TROOP_IDS.map(id=>{
  const sprite=catalog.sprites[id]?.url;
  assert.ok(catalog.monsters[id] && model.SANGUO_TROOP_NAMES[id] && files.has(sprite),'Unknown troop '+id);
  catalogRefs.add(sprite);
  const sheets=model.FIELD_SHEETS[id];
  if(sheets) for(const url of Object.values(sheets)) checkFile(url);
  return {id,name:model.SANGUO_TROOP_NAMES[id],original:sprite,field:sheets??null};
});
const upstream=[...original].filter(f=>/\.(png|jpe?g|svg|webp|gif)$/i.test(f)).sort().map(url=>({
  url,usage:eagerFiles.has(url)?'preload':declared.has(url)?'embedded':catalogRefs.has(url)?'catalog':'upstream'
}));
const summary={buildings:buildings.length,troops:troops.length,custom:custom.size,
  upstreamManifest:files.size,upstreamImages:upstream.length,preloadImages:upstream.filter(f=>f.usage==='preload').length};
if(process.argv.includes('--json')){
  console.log(JSON.stringify({summary,buildings,troops,damage:model.DAMAGE_IMAGES,upstream},null,2));
} else {
  console.log('建筑 %d 类，兵种 %d 类。原版清单 %d 项校验通过，原版图片 %d 个，其中兵种和血条预载 %d 个。',
    summary.buildings,summary.troops,summary.upstreamManifest,summary.upstreamImages,summary.preloadImages);
}
