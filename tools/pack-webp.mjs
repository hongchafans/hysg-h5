// Run after a clean Vite build. Nginx can negotiate a lossless sibling
// for supported clients, while fallback PNGs keep their existing URLs.
import sharp from 'sharp';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const root='dist/assets';
const files=readdirSync(root,{recursive:true});
assert.ok(files.includes('city.bin'),'Run npm run build first');
assert.ok(!files.some(p=>p.endsWith('.png.webp')),'Rebuild dist before generating WebP siblings');
const todo=files.filter(p=>p.endsWith('.png'));
let original=0,output=0,count=0;
async function encode(){
  for(let file;file=todo.shift();){
    const path=join(root,file),png=readFileSync(path);
    const webp=await sharp(png).webp({lossless:true,effort:5}).toBuffer();
    if(webp.length+64>=png.length)continue;
    const raw=buffer=>sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const [a,b]=await Promise.all([raw(png),raw(webp)]);
    assert.deepEqual([a.info.width,a.info.height,a.info.channels],[b.info.width,b.info.height,4],file);
    // Encoders can discard colour under fully transparent pixels.
    const x=a.data,y=b.data;
    for(let i=0;i<x.length;i+=4){
      if(x[i+3]!==y[i+3]||x[i+3]&&(x[i]!==y[i]||x[i+1]!==y[i+1]||x[i+2]!==y[i+2]))
        throw Error('WebP pixel mismatch '+file);
    }
    writeFileSync(path+'.webp',webp);
    original+=png.length;output+=webp.length;count++;
  }
}
await Promise.all([encode(),encode(),encode()]);
console.log('Lossless WebP:',count,'images,',original,'->',output,'bytes');
