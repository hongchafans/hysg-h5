import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {PixiBattleRenderer,SpriteDrawCache} from './simulation/pixi.mjs';

test('Pixi keeps depth order within layers and reuses texture frames when panning',t=>{
  let root,lost,disposed=0,switched=0;
  const canvas={width:640,height:480,dataset:{},addEventListener(name,f){if(name==='webglcontextlost')lost=f;},
    removeEventListener(name,f){assert.equal(f,lost);lost=undefined;}};
  const renderer=new PixiBattleRenderer({
    canvas,gl:{getExtension:()=>null},
    render({container}){root=container;},destroy(){disposed++;}
  });
  renderer.onFallback=()=>switched++;
  const art=createCanvas(64,32),rect={x:0,y:0,width:16,height:16};
  const draw=x=>{
    renderer.begin(.5,x,8);
    renderer.sprite(art,rect,rect);
    renderer.layer('actors');
    renderer.sprite(art,{...rect,x:8},rect);
    renderer.sprite(art,{...rect,x:10},{...rect,x:16},.75);
    renderer.end();
  };
  draw(0);
  assert.deepEqual(root.children.map(c=>c.label),['ground','shadows','actors','foreground']);
  const actors=root.children[2];
  const [first,second]=actors.children;
  assert.equal(first.position.x,8);
  assert.equal(second.position.x,10);
  assert.equal(second.alpha,.75);
  assert.equal(root.scale.x,.5);
  const texture=first.texture;
  assert.equal(texture,root.children[0].children[0].texture);
  draw(-5);
  assert.equal(root.position.x,-5);
  assert.equal(first,actors.children[0]);
  assert.equal(first.texture,texture);
  assert.equal(renderer.stats.uploads,1);
  renderer.begin(1,0,0);
  renderer.layer('actors');
  renderer.building({sample:()=>({pixels:art,left:-1,top:2})},{},3.25,12.85);
  renderer.end();
  assert.equal(first.position.x,2);
  assert.equal(first.position.y,15);
  assert.equal(second.visible,false);
  assert.equal(first.texture.source.scaleMode,'nearest');
  lost({preventDefault(){}});
  renderer.disable('repeated');
  assert.equal(lost,undefined);
  assert.equal(renderer.stats.textureBytes,0);
  assert.equal(disposed,1);
  assert.equal(switched,1);
});
test('large art uses visible tiles with a one pixel gutter, and disposal does not switch backend',t=>{
  const previous=globalThis.document;
  globalThis.document={createElement:()=>createCanvas(1,1)};
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});
  let root,disposed=0;
  const renderer=new PixiBattleRenderer({
    canvas:{width:640,height:480,dataset:{},addEventListener(){},removeEventListener(){}},
    gl:{getExtension:()=>null},render({container}){root=container;},destroy(){disposed++;}
  });
  renderer.onFallback=()=>assert.fail('teardown must not allocate a new canvas');
  const terrain=createCanvas(3072,256);
  const draw=x=>{
    renderer.begin(1,x,0);
    renderer.sprite(terrain,{x:0,y:0,width:3072,height:256});
    renderer.end();
  };
  draw(0);
  const ground=root.children[0];
  assert.equal(ground.children.length,2);
  assert.equal(ground.children[0].texture.source.width,513);
  const second=ground.children[1].texture;
  assert.equal(second.frame.x,1);
  assert.equal(second.frame.width,512);
  assert.equal(second.source.width,514);
  draw(-512);
  assert.equal(renderer.stats.uploads,3);
  assert.equal(ground.children[0].texture,second);
  assert.equal(ground.children[0].position.x,512);
  const rect={x:2,y:3,width:10,height:10},sprite=createCanvas(10,10);
  renderer.begin(1,0,0);
  renderer.sprite(sprite,rect,undefined,.4,{x:60,y:30,sin:1,cos:0});
  renderer.end();
  const first=ground.children[0];
  assert.deepEqual([first.x,first.y,first.alpha],[57,32,.4]);
  renderer.begin(1,0,0);
  renderer.sprite(sprite,rect);
  renderer.end();
  assert.deepEqual([first.x,first.y,first.alpha,first.rotation,first.skew.x,first.skew.y],[2,3,1,0,0,0]);
  renderer.dispose();
  renderer.dispose();
  assert.equal(disposed,1);
  assert.equal(renderer.stats.textureBytes,0);
});

test('a bad building propagates its error, while a failed GPU submission falls back once',()=>{
  let disposed=0;
  const reasons=[];
  const renderer=new PixiBattleRenderer({
    canvas:{width:640,height:480,dataset:{},addEventListener(){},removeEventListener(){}},
    gl:{getExtension:()=>null},
    render(){throw Error('graphics device unavailable');},
    destroy(){disposed++;}
  });
  renderer.onFallback=reason=>reasons.push(reason);
  renderer.begin(1,0,0);
  const invalid={sample(){throw Error('invalid building recipe');}};
  assert.throws(()=>renderer.building(invalid,{},0,0),/invalid building recipe/);
  assert.equal(renderer.active,true);
  assert.deepEqual(reasons,[]);
  renderer.end();
  renderer.end();
  assert.equal(renderer.active,false);
  assert.deepEqual(reasons,['Error: graphics device unavailable']);
  assert.equal(disposed,1);
});

test('a finished static texture can be shared only without crop, filter or resampling',()=>{
  const cache=new SpriteDrawCache(()=>createCanvas(1,1));
  const image=createCanvas(48,32),rect={x:0,y:0,width:48,height:32};
  const layer={image,source:rect,destination:rect,immutable:true};
  const source={layers:[layer],brightness:1};
  assert.equal(cache.prewarm(source,1),image);
  assert.equal(cache.size,0);
  assert.notEqual(cache.prewarm(source,.5),image);
  assert.notEqual(cache.prewarm({...source,brightness:.5},1),image);
  for(const change of [{immutable:false},{source:{...rect,x:1}},{destination:{...rect,x:.2}}]){
    assert.notEqual(cache.prewarm({layers:[{...layer,...change}],brightness:1},1),image);
  }
});

test('GPU upload and resize failures use the same fallback and release their resources once',()=>{
  for(const phase of ['upload','resize']){
    let disposed=0;
    const reasons=[];
    const fail=()=>{throw Error(phase);};
    const renderer=new PixiBattleRenderer({
      canvas:{width:640,height:480,dataset:{},addEventListener(){},removeEventListener(){}},
      gl:{getExtension:()=>null},texture:{initSource:fail},resize:fail,
      destroy(){disposed++;}
    });
    renderer.onFallback=reason=>reasons.push(reason);
    if(phase==='upload')renderer.prepareSprite(createCanvas(8,8));
    else renderer.resize(800,600);
    renderer.dispose();
    assert.deepEqual(reasons,['Error: '+phase]);
    assert.equal(disposed,1);
    assert.equal(renderer.stats.textureBytes,0);
  }
});
