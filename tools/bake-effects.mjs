import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import assert from 'node:assert/strict';

const root=resolve(process.env.HYSG_ART_ROOT??'../hysg-h5-art-originals');
const modules=['catapult-effect-art','building-damage-smoke','building-destruction-effects',
  'rocket-flame','rocket-afterglow-art','rocket-edge-shadow','archer-effect-data'];
const {outputFiles}=await build({stdin:{contents:modules.map(m=>"export * from './src/render/"+m+"'").join(';'),
  resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,write:false,format:'esm'});
const m=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const masters={},files={};
async function source(raw){
  const url=raw.split('?')[0];
  const bytes=readFileSync(resolve(root,url.slice(1)));
  masters[url]=sha(bytes);
  return loadImage(bytes);
}
const [ball,impact,haze,fire,beam,contact,trail,arrow,first,second]=await Promise.all([
  m.CATAPULT_ASSEMBLY.ball,m.CATAPULT_IMPACT_ART.url,m.DAMAGE_SMOKE_ART.url,m.BUILDING_DESTRUCTION_ART.url,
  m.ROCKET_FLAME_ART.url,m.ROCKET_GROUND_FLAME_ART.url,m.ROCKET_GROUND_FLAME_ART.trailArt.url,
  m.ARCHER_EFFECT_ARROW.url,m.ARCHER_EFFECT_IMPACTS.first.url,m.ARCHER_EFFECT_IMPACTS.second.url
].map(source));
const make=(w,h)=>createCanvas(w,h);
function store(folder,key,bytes){
  const url='/assets/effects/'+folder+'/'+key+'.png';
  mkdirSync('public/assets/effects/'+folder,{recursive:true});
  writeFileSync('public'+url,bytes);
  files[url]={sha256:sha(bytes),bytes:bytes.length};
}
function sheet(folder,key,frames,columns){
  const {width:w,height:h}=frames[0];
  const out=make(w*columns,Math.ceil(frames.length/columns)*h);
  const c=out.getContext('2d');
  c.imageSmoothingEnabled=false;
  for(const [i,frame] of frames.entries()){
    assert.ok(frame.width===w&&frame.height===h);
    c.drawImage(frame,i%columns*w,Math.floor(i/columns)*h);
  }
  store(folder,key,out.toBuffer('image/png'));
}
// Isolate tiles before filtering. Adjacent impact poses must never bleed into
// one another. Coordinates and the two independent impact clocks stay intact.
async function arrows(folder,key,img,density){
  const k=m.ARCHER_EFFECT_SCALE*density/4,w=Math.ceil(360*k),h=Math.ceil(280*k);
  const out=make(img.width/360*w,img.height/280*h);
  const ctx=out.getContext('2d');
  for(let y=0;y<img.height;y+=280)for(let x=0;x<img.width;x+=360){
    const tile=make(360,280),t=tile.getContext('2d');
    t.drawImage(img,-x,-y);
    const scaled=await sharp(tile.toBuffer('image/png')).resize(w,h,{fit:'fill',kernel:sharp.kernel.lanczos3}).png().toBuffer();
    ctx.drawImage(await loadImage(scaled),x/360*w,y/280*h);
  }
  store(folder,key,out.toBuffer('image/png'));
}
for(const density of [1,1.25,1.5,1.75,2]){
  global.gc?.();
  const folder='density-'+density*100;
  const cat=m.prepareCatapultEffectArt(ball,impact,density,make);
  sheet(folder,'stone',[cat.stone],1);
  sheet(folder,'impact',cat.frames,8);
  for(const [i,set] of m.prepareDamageSmokeArt(haze,density,make).entries())sheet(folder,'smoke-'+i,set.frames,8);
  for(const [i,set] of m.prepareDestructionArt(fire,density,(w,h)=>make(Math.min(w,256),Math.min(h,300))).entries()){
    sheet(folder,'break-'+i,set.frames,8);
    if(set.intro){
      const intro=m.prepareDestructionArt(fire,1.26*density,make)[2].intro;
      sheet(folder,'shards',[intro],1);
    }
  }
  // Headquarters use a 1.26x flash. Do not enlarge the ordinary 215px version.
  sheet(folder,'headquarters',Array.from({length:32},(_,i)=>{
    const w=Math.min(256,Math.ceil(215*1.26*density)),h=Math.min(300,Math.ceil(215*1.26*300/256*density));
    const canvas=make(w,h);canvas.getContext('2d').drawImage(fire,i%8*256,Math.floor(i/8)*300,256,300,0,0,w,h);
    return canvas;
  }),8);
  const flame=m.prepareRocketEdgeShadow(m.prepareRocketFlameArt(beam,density,make),
    m.prepareRocketGroundFlameArt(contact,density,make),density<=1.5?m.prepareRocketAfterglowArt(trail,density,make):[],make);
  sheet(folder,'sweep',flame.beam,4);sheet(folder,'fire',flame.fire,8);
  if(density<=1.5)sheet(folder,'embers',flame.residual,32);
  const k=m.ARCHER_EFFECT_SCALE*density;
  store(folder,'arrow',await sharp(readFileSync(resolve(root,m.ARCHER_EFFECT_ARROW.url.slice(1)))).resize(Math.ceil(24*k),Math.ceil(8*k),{fit:'fill'}).png().toBuffer());
  await arrows(folder,'first',first,density);
  await arrows(folder,'second',second,density);
  console.log(folder,Object.entries(files).filter(([p])=>p.includes(folder)).reduce((s,[,i])=>s+i.bytes,0));
}
writeFileSync('tools/data/effect-art.json',JSON.stringify({masters,files},null,2)+'\n');
