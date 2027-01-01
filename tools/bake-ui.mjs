// Prepare each density directly from the unmodified art, never from another tier.
import sharp from 'sharp';
import {resolve,dirname} from 'node:path';
import {mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=resolve(process.env.HYSG_ART_ROOT??'../hysg-h5-art-originals','assets/ui');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const records={};
const sizes={
  'profile/avatar-mask.png':[73,78],'profile/experience-mask.png':[110,20],
  'workers/worker-base.png':[45.9,45.9],'workers/worker-person.svg':[45.9,45.9],
  'workers/worker-empty.svg':[45.9,45.9]
};
const files=readdirSync(resolve(root,'hud'),{recursive:true,withFileTypes:true})
  .filter(d=>d.isFile()).map(d=>d.parentPath+'/'+d.name).sort();
for(const file of files){
  const key=file.slice(resolve(root,'hud').length+1).replaceAll('\\','/');
  if(!key.endsWith('.png')&&!Object.hasOwn(sizes,key))continue;
  const original=readFileSync(file);
  const {width,height}=await sharp(original).metadata();
  const divisor=key==='bottom/bottom-frame.png'?4:8;
  const [w,h]=sizes[key]??[width/divisor,height/divisor];
  const path='hud/'+key.replace('.svg','.png');
  const item=records[path]={original:key,sha256:sha(original),sizes:{}};
  for(const density of [1,1.25,1.5,1.75,2,2.5,3,4]){
    const x=Math.ceil(w*density),y=Math.ceil(h*density);
    assert.ok(x<=width&&y<=height,key);
    const output='public/assets/ui/'+(density===1?'':'density-'+density*100+'/')+path;
    mkdirSync(dirname(output),{recursive:true});
    const bytes=await sharp(original).resize(x,y,{fit:'fill',kernel:sharp.kernel.lanczos3}).png({compressionLevel:9}).toBuffer();
    writeFileSync(output,bytes);
    item.sizes[density]={width:x,height:y,bytes:bytes.length,sha256:sha(bytes)};
  }
}
// The construction bar is painted into a 2x status canvas. Preserve its
// original fractional height separately from the integer pixel bounds.
for(const name of ['repair-bar','upgrade-bar']){
  const path='building-work/'+name+'.png';
  const bytes=readFileSync(resolve(root,path)),{width,height}=await sharp(bytes).metadata();
  const h=Math.ceil(120*height/width);
  const result=await sharp(bytes).resize(120,h,{fit:'fill',kernel:sharp.kernel.lanczos3}).png().toBuffer();
  writeFileSync('public/assets/ui/'+path,result);
  records[path]={original:path,sha256:sha(bytes),sizes:{1:{width:120,height:h,bytes:result.length,sha256:sha(result)}}};
}
// The office window can be as wide as 760 CSS pixels. Stop at the
// master's resolution on high-density displays.
{
  const path='governor/frame.png';
  const original=readFileSync(resolve(root,path));
  const item=records[path]={original:path,sha256:sha(original),sizes:{}};
  for(const d of [1,1.25,1.5,1.75,2]){
    const width=Math.min(1350,760*d),height=Math.ceil(width*1165/1350);
    const bytes=width===1350?original:await sharp(original).resize(width,height,{fit:'fill'}).png().toBuffer();
    const output='public/assets/ui/'+(d===1?'':'density-'+d*100+'/')+path;
    mkdirSync(dirname(output),{recursive:true});
    writeFileSync(output,bytes);
    item.sizes[d]={width,height,bytes:bytes.length,sha256:sha(bytes)};
  }
}
// The approved ground pair has hand-preserved edges at half scale.
// Keep both public PNGs intact. check-assets verifies ground-art.json.
writeFileSync('tools/data/ui-art.json',JSON.stringify(records,null,2)+'\n');
console.log('UI assets',Object.keys(records).length,'base density bytes',Object.values(records).reduce((sum,item)=>sum+item.sizes[1].bytes,0));
