import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createCanvas} from '@napi-rs/canvas';

// Use the installed Pixi classes. Only the WebGL driver is replaced.
const bundle=await build({
  stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
    export * from './src/render/pixi-battle-renderer';
    export * from './src/render/sprite-draw-cache';
  `},bundle:true,write:false,platform:'node',format:'esm',
  plugins:[{name:'pixi-node',setup(build){
    build.onResolve({filter:/^pixi\.js(\/|$)/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
export const {PixiBattleRenderer,SpriteDrawCache}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

// Replay the submitted scene graph onto a second canvas. This checks visible
// tiles, depth, source frames and transforms, independently of driver output.
export function compareWorld(field,canvasWorld){
  const {width,height}=field.canvas;
  const output=createCanvas(width,height).getContext('2d');
  let frames=0,sprites=0,placing=false;
  const gpu=new PixiBattleRenderer({
    canvas:{width,height,dataset:{},addEventListener(){},removeEventListener(){}},
    gl:{getExtension:()=>null},destroy(){},
    render({container:root}){
      if(placing){
        for(const layer of root.children){
          const faded=layer.label==='actors'||layer.label==='shadows';
          assert.equal(layer.alpha,faded ? .5 : 1);
          if(faded)assert.ok(layer.children.some(child=>child.visible),'placement buildings must stay on Pixi');
        }
      }else for(const layer of root.children)assert.equal(layer.alpha,1);
      output.resetTransform();
      output.clearRect(0,0,width,height);
      output.translate(root.x,root.y);
      output.scale(root.scale.x,root.scale.y);
      for(const layer of root.children)for(const sprite of layer.children){
        if(!sprite.visible)continue;
        const {source,frame}=sprite.texture;
        sprite.updateLocalTransform();
        const m=sprite.localTransform;
        output.save();
        output.transform(m.a,m.b,m.c,m.d,m.tx,m.ty);
        output.globalAlpha=layer.alpha*sprite.alpha;
        output.imageSmoothingEnabled=source.scaleMode!=='nearest';
        output.drawImage(source.resource,frame.x,frame.y,frame.width,frame.height,0,0,frame.width,frame.height);
        output.restore();
        sprites++;
      }
      const pixels=c=>Buffer.from(c.getImageData(0,0,width,height).data.buffer);
      assert.ok(pixels(output).equals(pixels(field)),'Pixi scene mismatch at sample '+frames+' zoom '+root.scale.x);
      frames++;
    }
  });
  gpu.onFallback=reason=>assert.fail(reason);
  const world={
    layer(name,opacity){gpu.layer(name,opacity);canvasWorld.layer(name,opacity);},
    sprite(...args){gpu.sprite(...args);canvasWorld.sprite(...args);},
    building(...args){gpu.building(...args);canvasWorld.building(...args);},
  };
  return {
    draw(view,fx,tail){
      placing=!!view.placement;
      const m=field.getTransform();
      gpu.begin(m.a,m.e,m.f);
      view.draw(world,fx,true,tail,m.a);
      gpu.end();
    },
    finish(){
      gpu.dispose();
      assert.ok(frames>1&&sprites>0);
      console.log('Pixi scene comparisons',frames,'visible sprites',sprites);
    },
  };
}
