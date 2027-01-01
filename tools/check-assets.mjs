// Read-only audit of project art. Legacy /bym-original URLs use a separate catalog.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(resolve(root, name), 'utf8');
function files(dir) {
  const base = resolve(root, dir);
  return readdirSync(base, {recursive:true, withFileTypes:true})
    .filter(f => f.isFile())
    .map(f => relative(base, resolve(f.parentPath, f.name)).split(sep).join('/')).sort();
}
// Vite copies all of public, including files outside the runtime asset catalog.
const publicFiles = files('public');
const inventory = publicFiles.filter(path=>path.startsWith('assets/')).map(path=>path.slice('assets/'.length));
const unmanagedFonts = publicFiles.filter(path=>!path.startsWith('assets/') && /\.(?:ttf|otf|woff2?|eot|ttc)$/i.test(path));
const present = new Set(inventory);
const refs = new Map();
const city=JSON.parse(read('tools/data/city-art.json'));
const effects=JSON.parse(read('tools/data/effect-art.json'));
const ui=JSON.parse(read('tools/data/ui-art.json'));
const overview=JSON.parse(read('tools/data/ground-art.json'));
const archived=new Set(Object.keys({...city.masters,...effects.masters}).map(url=>url.slice('/assets/'.length)));
function requireFile(key, origin) {
  if(archived.has(key)){
    assert.ok(!present.has(key),'Master in public directory '+key);
    return;
  }
  if (!refs.has(key)) refs.set(key, new Set());
  refs.get(key).add(origin);
}

// Only runtime sources count. A test or a document mentioning a discarded
// filename must not keep the asset in the shipping set.
function verify(key,record){
  requireFile(key,'offline render');
  const bytes=readFileSync(resolve(root,'public/assets',key));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256,key);
  if(record.bytes)assert.equal(bytes.length,record.bytes,key);
  if(record.width){
    assert.equal(bytes.readUInt32BE(16),record.width,key);
    assert.equal(bytes.readUInt32BE(20),record.height,key);
  }
}
verify('city.bin',city);
verify('ground/overview.png',overview);
verify('ground/courtyard.png',{sha256:overview.original});
for(const [url,record] of Object.entries(effects.files))verify(url.slice('/assets/'.length),record);
for(const [path,item] of Object.entries(ui))for(const [d,record] of Object.entries(item.sizes)){
  const prefix=d==='1'?'':'density-'+Math.round(+d*100)+'/';
  verify('ui/'+prefix+path,record);
}
const inputs = ['index.html','tools/data/animation-frames.json',
  ...files('src').filter(f=>/\.(?:[cm]?[jt]s|html|css|json)$/.test(f)).map(f=>'src/'+f),
  ...files('local-server').filter(f=>/\.[cm]?[jt]s$/.test(f)).map(f=>'local-server/'+f)];
const fragments = new Set();
for (const input of inputs) {
  for (const [, key] of read(input).matchAll(/(?:^|[^\w./-])(?:public)?\/assets\/([\w./%-]+)/g)) {
    if (!/\.\w+$/.test(key)) { fragments.add(key); continue; }
    requireFile(key, input);
  }
}

// Keep protocol IDs, level numbers and frame indices. Dates and revision
// tags belong in source control, never in a public asset path.
const invalid=inventory.filter(path=>!/^(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*[a-z0-9]+(?:-[a-z0-9]+)*\.[a-z0-9]+$/.test(path)
  || /(?:^|[-/])(?:v\d+|20\d{6})(?=[-/.])/.test(path));
const missing = [...refs.keys()].filter(k=>!present.has(k));
const review = inventory.filter(k=>!refs.has(k));
const size = keys => keys.reduce((n,k)=>n+statSync(resolve(root,'public/assets',k)).size,0);
const summary = {files:inventory.length, bytes:size(inventory), missing:missing.length,
  review:review.length, reviewBytes:size(review), invalid:invalid.length, unmanagedFonts:unmanagedFonts.length};
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({summary,missing,review,invalid,unmanagedFonts,fragments:[...fragments],
    references:Object.fromEntries([...refs].map(([k,v])=>[k,[...v]]))},null,2));
} else {
  console.log('public/assets 共 %d 个文件，已识别引用缺失 %d 个，待人工核查 %d 个。',summary.files,missing.length,review.length);
  for (const key of missing) console.error('缺少',key,[...refs.get(key)].join(', '));
  for (const key of invalid) console.error('文件名不符合素材命名约定',key);
  for (const path of unmanagedFonts) console.error('字体未纳入 public/assets 引用检查',path);
  if (review.length) console.log('运行 node tools/check-assets.mjs --json 查看明细。未识别的文件需要复核动态路径。');
}
if (missing.length || review.length || invalid.length || unmanagedFonts.length) process.exitCode=1;
