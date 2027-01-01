import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {build} from 'esbuild';

const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
  export {Stage} from './src/scene/stage';
  export {ordinaryYardBounds} from './src/core/city-rules';
  export {plot,freePlot} from './src/core/site';
  export {SANGUO_BACKGROUND} from './src/render/sanguo-background';
`},bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'pixi-node',setup(build){
  build.onResolve({filter:/^pixi\.js(\/|$)/},({path})=>({path:import.meta.resolve(path),external:true}));
}}]});
globalThis.fetch=async url=>new Response(readFileSync('public'+url));
const {Stage,ordinaryYardBounds,plot,freePlot,SANGUO_BACKGROUND:ground}=await import('data:text/javascript;base64,'+
  Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const png=url=>loadImage('public'+url.split('?')[0]);
const full=await png(ground.url),half=await png(ground.overview);

function setup(){
  let resize;
  globalThis.ResizeObserver=class {
    constructor(callback){resize=callback;}
    observe(){}
  };
  globalThis.document={createElement:()=>createCanvas(1,1),addEventListener(){}};
  globalThis.requestAnimationFrame=()=>1;
  const field={append(){},prepend(){},setPointerCapture(){},hasPointerCapture:()=>true,
    clientWidth:1142,clientHeight:930};
  const stage=new Stage(field);
  stage.art.images.set(ground.url,full);
  stage.art.images.set(ground.overview,half);
  stage.fallback();
  stage.city([],{},new Map(),0);
  function drag(dx,dy){
    const start={isPrimary:true,button:0,pointerId:1,clientX:200,clientY:200};
    const end={...start,clientX:start.clientX+dx,clientY:start.clientY+dy};
    field.onpointerdown(start);field.onpointermove(end);field.onpointerup(end);
  }
  function size(w,h){field.clientWidth=w;field.clientHeight=h;resize();}
  function edges(){
    const {clientWidth:w,clientHeight:h}=field;
    const {x,y}=stage.screen({x:0,y:0}),z=stage.zoom;
    const gaps=[x-1818*z,y-1113*z,w-x-1818*z,h-y-1113*z];
    assert.ok(Math.max(...gaps)<1e-6,`${w}x${h} at ${z}, gaps left/top/right/bottom ${gaps}`);
    const p=stage.screen(stage.point(113,207));
    assert.ok(Math.abs(p.x-113)<1e-6&&Math.abs(p.y-207)<1e-6);
    return gaps;
  }
  function checkCorners(){
    stage.paint();
    for(const x of [0,field.clientWidth-1])for(const y of [0,field.clientHeight-1]){
      assert.equal(stage.cpu.getImageData(x,y,1,1).data[3],255,`corner ${x},${y}`);
    }
  }
  return {stage,field,drag,size,edges,checkCorners};
}

test('dragging the courtyard to the lower left cannot reveal the page background',()=>{
  const {stage,drag,edges,checkCorners}=setup();
  assert.deepEqual(stage.screen({x:0,y:0}),{x:571,y:425});
  drag(1500,-900);
  checkCorners();
  assert.deepEqual(edges(),[0,-1296,-2494,0]);
  drag(-9,11);
  assert.deepEqual(edges(),[-9,-1285,-2485,-11]);
});

test('The fully expanded yard clears the HUD and edge walls are selectable at both zooms',()=>{
  const {stage,field,drag,size,edges}=setup();
  const bounds=ordinaryYardBounds({ENL:{q:5}});
  stage.city([],{},new Map(),0,bounds);
  for(const [w,h] of [[1000,660],[869,865],[1280,720]]){
    size(w,h);
    for(const far of [false,true]){
      stage.zoomedOut=far;
      for(const [sx,sy] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        const corner={x:sx*bounds.width/2,y:sy*bounds.height/2};
        const before=stage.screen(corner);
        if(sx===sy)drag(w/2-before.x,-sy*5000);
        else drag(-sx*5000,h/2-before.y);
        edges();
        const p=stage.screen(corner);
        const gap=sx===sy?(sy>0?h-p.y:p.y):(sx>0?w-p.x:p.x);
        assert.equal(gap,408*stage.zoom);
        assert.ok(p.y>180&&p.y<h-180);
        // Real quarter-cell placement at the last legal wall position.
        const wall=plot(17,sx>0?766.5:-787.5,sy>0?598.5:-619.5);
        assert.ok(freePlot({},wall,undefined,bounds));
        const centre=stage.screen({x:wall.x+wall.width/2,y:wall.y+wall.height/2});
        assert.ok(centre.y>180&&centre.y<h-180&&centre.x>0&&centre.x<w);
        let selected;
        stage.onSelect=(_,pos)=>{selected=plot(17,pos.x-wall.width/2,pos.y-wall.height/2);};
        const event={isPrimary:true,button:0,pointerId:1,clientX:Math.round(centre.x),clientY:Math.round(centre.y)};
        field.onpointerdown(event);field.onpointerup(event);
        assert.deepEqual(selected,wall);
      }
    }
  }
});

test('pan, zoom, resize and recenter keep all edges covered, including oversized windows',()=>{
  const {stage,drag,size,edges,checkCorners}=setup();
  for(const [w,h] of [[869,865],[375,812],[1281,721],[1818,1113],[1920,1080],[820,1220],[3840,1440]]){
    size(w,h);edges();
    for(const far of [false,true,false]){
      stage.zoomedOut=far;
      assert.equal(stage.zoom,Math.max(far ? .5 : 1,w/3636,h/2226));
      edges();
      stage.center();edges();
      for(const dx of [5000,-5000])for(const dy of [-5000,5000]){
        drag(dx,dy);
        const gaps=edges();
        assert.ok(Math.abs(gaps[dx>0?0:2])<1e-6);
        assert.ok(Math.abs(gaps[dy>0?1:3])<1e-6);
      }
      if(far)checkCorners();
    }
  }
});

test('animated focus and a zoom change during travel stay inside the map',()=>{
  const {stage,size,edges}=setup();
  stage.focus({x:1300,y:300,width:20,height:20},1000);
  const t=stage.pan.start;
  stage.loop(t+200);edges();
  stage.zoomedOut=true;size(1366,768);
  stage.loop(t+650);edges();
  stage.loop(t+1001);edges();
  assert.equal(stage.pan,undefined);
});
