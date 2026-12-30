// Node-only workload census. Join counts to the *previous* six uninstrumented
// M506-dense browser windows, never treat time spent here as a performance sample.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as core from '../../../production/technical/m506-dense/overlay/CombatCore.ts';
import cpu from './cpu.cjs';
import fixture from '../m506-profile.cjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = obj => hash(JSON.stringify(obj));
const {root,ev,prepare} = cpu;
const build = path.join(root,'production/technical/m506-dense');
const manifest = read(path.join(build,'local-build.json'));
const {summary,frames} = read(path.join(ev,'equivalence.json'));
assert.equal(hash(fs.readFileSync(path.join(build,'overlay/CombatCore.ts'))),manifest.sourceAfter);
assert.equal(hash(fs.readFileSync(path.join(root,'production/local/m506-dense/wechatgame/assets/main/index.js'))),manifest.sha256);
assert.equal(summary.rules,core.rulesVersion);
assert.equal(frames.length,195);
const input = await fixture.fixture();
assert.equal(digest(input),summary.input);
const game = await prepare(core,input);

// Instance-only wrappers preserve the receiver, including detached motion views.
// Only count calls made by the 50 ms advance. Check frame and snapshot after it.
let sample;
const names = [];
function count(obj,key,label,inspect){
  names.push(label);
  const original = obj[key];
  assert.equal(typeof original,'function',key);
  Object.defineProperty(obj,key,{configurable:true,value:function(...args){
    if(sample){
      sample[label]++;
      if(inspect)inspect(...args);
    }
    return original.apply(this,args);
  }});
}
const battle = game.battle;
count(battle,'afterEvent','events',event=>{
  const {action,data} = event.payload;
  const type = action === 'combat' ? data.action ?? data.kind : action;
  sample.kinds[type] = (sample.kinds[type] ?? 0) + 1;
});
count(battle,'schedule','queuedCombat');
count(battle,'hit','hits');
count(battle,'invalidateMotion','motionChanges');
count(battle.field,'predictContacts','sweeps');
count(battle.abilities,'onProjectileContact','contacts');
for(const [key,label] of Object.entries({
  nextEventTime:'plans',collectEvents:'collections',advanceTo:'movementSteps',
  _endpoints:'endpointSets',_motions:'motionSets',_motion:'motionCalls',
  _petTarget:'petSelections',_orderedEnemies:'enemyLists',_sync:'syncs'
}))count(battle.actors,key,label);

const ticks = [];
for(const [i,expected] of frames.entries()){
  if(i){
    sample = Object.fromEntries(names.map(name=>[name,0]));
    sample.kinds = {};
    game.advance(.05);
    ticks.push({time:+expected.time.toFixed(2),enemies:expected.targets,...sample,advanceMs:[],gapMs:[]});
    sample = null;
  }
  assert.equal(digest(game.frame()),expected.view,'frame '+i);
  assert.equal(digest(battle.save()),expected.state,'snapshot '+i);
}
assert.equal(ticks.reduce((sum,t)=>sum+t.petSelections,0),summary.optimized.calls);

const sources = [];
for(const order of ['forward','reverse']){
  const location = path.join(ev,order,'m506-dense');
  const profile = read(path.join(location,'profile.json'));
  assert.equal(profile.scene,manifest.sha256);
  assert.equal(profile.runs.length,3);
  for(const [i,run] of profile.runs.entries()){
    const rows = read(path.join(location,'run-'+(i+1)+'.json'));
    sources.push({order,run:i+1,sha256:digest(rows)});
    assert.equal(rows.length,run.n);
    let previous = +run.start.now.toFixed(2), index = 0;
    for(const [gap,,enemies,units,time,advance] of rows){
      if(time === previous)continue;
      const t = ticks[index++];
      assert.equal(t.time,time);
      assert.equal(t.enemies,enemies);
      assert.equal(units,11);
      t.advanceMs.push(advance);
      t.gapMs.push(gap);
      previous = time;
    }
    assert.equal(index,ticks.length);
  }
}

function median(xs){
  const sorted = xs.toSorted((a,b)=>a-b);
  return +((sorted[Math.floor((xs.length-1)/2)] + sorted[Math.floor(xs.length/2)]) / 2).toFixed(3);
}
for(const t of ticks){
  t.long = t.gapMs.filter(ms=>ms>=25).length;
  t.gapMedianMs = median(t.gapMs);
  t.advanceMedianMs = median(t.advanceMs);
}
function pearson(x,y){
  const mean = k=>ticks.reduce((s,t)=>s+t[k],0)/ticks.length;
  const a = mean(x), b = mean(y);
  let xy=0,xx=0,yy=0;
  for(const row of ticks){
    const dx=row[x]-a,dy=row[y]-b;
    xy+=dx*dy;xx+=dx*dx;yy+=dy*dy;
  }
  return xx&&yy ? +(xy/Math.sqrt(xx*yy)).toFixed(3) : null;
}
const metrics = ['enemies',...names].map(metric=>{
  const values = ticks.map(t=>t[metric]);
  return {metric,median:median(values),max:Math.max(...values),
    rAdvance:pearson(metric,'advanceMedianMs'),rGap:pearson(metric,'gapMedianMs')};
});
const evidence = {input:summary.input,source:manifest.sourceAfter,scene:manifest.sha256,
  framesVerified:frames.length,snapshotsVerified:frames.length,sources,metrics,ticks};
const out = path.join(ev,'../m506-tail');
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'tick-work.json'),JSON.stringify(evidence,null,2)+'\n');
console.table(metrics);
for(const t of ticks.filter(t=>t.long===6||t.time===253.05))console.log(JSON.stringify(t));
