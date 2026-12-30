// Compare every dense tick including the complete snapshot. Hash only in the saved report.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as base from '../../../production/technical/m506wx-2026-12-20/before/CombatCore.ts';
import * as trial from '../../../production/technical/m506-dense/overlay/CombatCore.ts';
import cpu from './cpu.cjs';
import fixture from '../m506-profile.cjs';
const {ev,prepare}=cpu;
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const input=await fixture.fixture();
const before=await prepare(base,structuredClone(input)),after=await prepare(trial,structuredClone(input));
assert.equal(base.rulesVersion,trial.rulesVersion);
const frames=[],restored=[];
function measure(actors){
  const meter={calls:0,ordered:0},select=actors._petTarget,ordered=actors._orderedEnemies;
  let selecting=false;
  actors._petTarget=function(...args){
    meter.calls++;selecting=true;
    try{return select.apply(this,args);}finally{selecting=false;}
  };
  actors._orderedEnemies=function(){if(selecting)meter.ordered++;return ordered.call(this);};
  return meter;
}
const original=measure(before.battle.actors),optimized=measure(after.battle.actors);
let peak=0;
for(let i=0;i<=194;i++){
  if(i){before.advance(.05);after.advance(.05);}
  const f=before.frame(),g=after.frame(),s=before.battle.save(),t=after.battle.save();
  assert.deepStrictEqual(g,f,'frame '+i);
  assert.deepStrictEqual(t,s,'snapshot '+i);
  assert.equal(f.wave.index,5);
  peak=Math.max(peak,f.enemies.length);
  frames.push({time:f.now,targets:f.enemies.length,view:sha(f),state:sha(s)});
  if(i===0||i===97){
    // Resume from the same baseline save in both implementations and check future state.
    const a=before.battle.constructor.restore(structuredClone(s)),b=after.battle.constructor.restore(structuredClone(s));
    for(let n=1;n<=32;n++){
      a.advanceTo(a.session.now+.05);b.advanceTo(b.session.now+.05);
      const expected=a.save();assert.deepStrictEqual(b.save(),expected);
      restored.push({from:i,step:n,state:sha(expected)});
    }
  }
}
assert.equal(peak,37);assert.equal(original.calls,optimized.calls);assert.equal(original.calls,original.ordered);
assert.ok(original.calls>0&&optimized.ordered<original.ordered);
const summary={input:sha(input),rules:trial.rulesVersion,peak,original,optimized,frames:frames.length,restoreChecks:restored.length};
fs.writeFileSync(path.join(ev,'equivalence.json'),JSON.stringify({summary,frames,restored},null,2)+'\n');
console.log(summary);
