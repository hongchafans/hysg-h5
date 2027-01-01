import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {build} from 'esbuild';

const compiled=await build({stdin:{resolveDir:process.cwd(),contents:[
  "export {YardGuides} from './src/render/yard-guides'",
  "export {CanvasWorld} from './src/render/world-renderer'",
  "export {ordinaryYardBounds} from './src/core/city-rules'",
].join(';')},bundle:true,format:'esm',write:false});
const {YardGuides,CanvasWorld,ordinaryYardBounds}=await import(
  'data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
globalThis.document={createElement:tag=>{assert.equal(tag,'canvas');return createCanvas(1,1);}};

test('The six observed white-line sizes include the unexpanded yard',()=>{
  const sizes=[[1000,800],[1100,880],[1200,960],[1320,1040],[1440,1140],[1580,1240]];
  for(const [q,[width,height]] of sizes.entries()){
    assert.deepEqual(ordinaryYardBounds({ENL:{q}}),{width,height});
  }
  const full={width:1580,height:1240};
  assert.deepEqual(ordinaryYardBounds({ENL:{q:6}}),full);
  assert.deepEqual(ordinaryYardBounds({ENL:{q:3},ENLI:{q:3}}),full);
  assert.throws(()=>ordinaryYardBounds({ENL:{q:-1}}),/Invalid yard/);
});

test('A panned and zoomed yard has four semi-transparent edges, aligned to its actual build limits',()=>{
  for(const q of [0,1,2,3,4,5]){
    const bounds=ordinaryYardBounds({ENL:{q}}),guides=new YardGuides(bounds);
    for(const zoom of [1,.5]){
      const x=bounds.width/2,y=bounds.height/2;
      const ctx=createCanvas(160,160).getContext('2d');
      for(const [u,v] of [[x,0],[0,y],[-x,0],[0,-y]]){
        ctx.resetTransform();ctx.clearRect(0,0,160,160);
        ctx.setTransform(zoom,0,0,zoom,80-zoom*(u-v),80-zoom*(u+v)/2);
        ctx.imageSmoothingEnabled=false;
        guides.paint(new CanvasWorld(ctx),0);
        assert.equal(ctx.globalAlpha,1);
        assert.equal(ctx.imageSmoothingEnabled,false);
        const pixel=ctx.getImageData(78,78,4,4).data;
        const alpha=pixel.filter((_,i)=>i%4===3);
        assert.ok(Math.max(...alpha)>60&&Math.max(...alpha)<=130);
        assert.ok(pixel.some((v,i)=>i%4!==3&&v===255));
        assert.ok(ctx.getImageData(78,86,4,4).data.every(v=>v===0));
      }
    }
  }
});

test('World sprites reuse one thin strip and delay the footprint-centred tower ring until hover',()=>{
  const commands=[],gpu={sprite(image,destination,source,alpha,rotation){
    commands.push({image,destination,source,alpha,rotation});
  }};
  const yard=new YardGuides({width:1000,height:800});
  const render=time=>{commands.length=0;yard.paint(gpu,time);return commands.at(-1);};
  const rect={x:100,y:50,width:42,height:63};
  yard.over(rect,300,1000);
  const border=render(1249);
  assert.equal(commands.length,4);
  assert.ok(commands.every(c=>c.image===border.image&&c.alpha===.5));
  assert.deepEqual(commands.map(c=>[c.rotation.x,c.rotation.y]),[[-100,-450],[900,50],[100,450],[-900,-50]]);
  yard.over(rect,300,1251);
  const early=render(1260);
  assert.equal(commands.length,5);
  const full=render(1500);
  assert.equal(early.image,full.image);
  assert.ok(early.alpha<1&&early.destination.height<full.destination.height);
  const {x,y,width,height}=full.destination;
  assert.equal(x+width/2,39.5);
  assert.equal(y+height/2,101.25);
  assert.equal(width,Math.ceil(600*Math.SQRT2)+2);
  assert.equal(height,Math.ceil(300*Math.SQRT2)+2);
  yard.out();render(1520);
  assert.equal(commands.length,4);
});
