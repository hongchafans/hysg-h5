import {readFileSync,readdirSync,statSync} from 'node:fs';
import assert from 'node:assert/strict';
const entries=readdirSync('dist',{recursive:true}).filter(p=>statSync('dist/'+p).isFile()).map(p=>p.replaceAll('\\','/'));
assert.deepEqual(entries.filter(f=>/\.html?$/.test(f)),['index.html']);
assert.ok(entries.includes('assets/city.bin'));
assert.deepEqual(entries.filter(f=>/^assets\/(?:buildings\/|animation-frames\.json|effects\/(?:destruction|damage-haze)\.png)/.test(f)),[]);
const files=entries.filter(f=>f.endsWith('.js'));
assert.ok(files.some(f=>/raid-worker-.*\.js/.test(f)));
for(const file of files){
  assert.doesNotMatch(file,/native-client|flash-bridge|formation-worker/);
  const code=readFileSync('dist/'+file,'utf8');
  assert.doesNotMatch(code,/__bymRuntime|native-client\.js|native-manifest\.json|animation-frames\.json|NativeFlashBridge|flash\.display\.|flash\.geom\.|battle=drill|drill-controls|qa-local-game/);
}
assert.deepEqual(entries.filter(f=>/native-manifest\.json|\.(?:as|swf|flv)$/i.test(f)),[]);
assert.deepEqual(entries.filter(f=>/(?:^|\/)(?:embedded-)?symbols\.json(?:\.gz)?$/.test(f)),[]);
console.log('One HTML entry. Raid worker found. No translated client or Flash runtime.');
