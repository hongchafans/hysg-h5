import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:[
  "export {levels,calculateBaseLevel} from './src/core/experience'",
  "export {atLevel,troopLevels} from './src/core/level-values'",
  "export {hudSnapshot} from './src/render/sanguo-hud'",
  "export {practiceRules} from './src/battle/practice'",
  "export {weight,soldier} from './src/battle/army'",
].join(';')},bundle:true,loader:{'.css':'empty'},format:'esm',write:false});
const {levels,calculateBaseLevel,hudSnapshot,atLevel,troopLevels,practiceRules,weight,soldier}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

test('all castle level transitions agree with the HUD for numeric and string saves',()=>{
  assert.equal(levels.length,56);
  assert.equal(levels[0],0);
  assert.equal(levels[29],33749097);
  assert.equal(levels.at(-1),212613620467);
  assert.ok(Object.isFrozen(levels));
  for(const [i,threshold] of levels.entries()){
    if(i)assert.ok(threshold>levels[i-1]);
    assert.equal(calculateBaseLevel(threshold-1,0),Math.max(1,i));
    const basevalue=String(Math.floor(threshold/3)),points=String(threshold-Number(basevalue));
    const level=calculateBaseLevel(points,basevalue);
    assert.equal(level,i+1);
    assert.equal(calculateBaseLevel(threshold,1),level);
    const {experience}=hudSnapshot({points,basevalue},level,100);
    assert.equal(experience.points,threshold);
    assert.equal(experience.lower,threshold);
    assert.equal(experience.value,0);
    if(i+1<levels.length)assert.equal(experience.upper,levels[i+1]);
    else assert.equal(experience.max,0);
  }
  assert.equal(calculateBaseLevel(Number.MAX_SAFE_INTEGER,0),levels.length);
});

test('troop grades support old saves and keep storage costs distinct from transport loads',()=>{
  const data=JSON.parse(readFileSync('public/bym-original/catalog.json','utf8'));
  const ranks=troopLevels({academy:{C1:{level:'4'},C2:{level:0}}});
  assert.equal(Object.keys(ranks).length,14);
  assert.deepEqual([ranks.C1,ranks.C2,ranks.C14],[4,1,1]);
  assert.equal(atLevel([1,2],9),2);
  assert.equal(atLevel([],1),0);
  assert.equal(practiceRules(1,ranks,data).costs.C1,9);
  assert.equal(weight('C1',ranks,data),7);
  assert.equal(soldier(1,0,ranks,data).hp,260);
});
