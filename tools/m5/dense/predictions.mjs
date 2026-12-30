// Read-only census of the two endpoint computations within a single beforeEvent.
// Count pairs, not wall time. Sampling must not reuse or replace either result.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {isDeepStrictEqual as equal} from 'node:util';
import {createHash} from 'node:crypto';
import * as core from '../../../production/technical/m506-dense/overlay/CombatCore.ts';
import cpu from './cpu.cjs';
import fixture from '../m506-profile.cjs';

const read = filename=>JSON.parse(fs.readFileSync(filename,'utf8'));
const hash = bytes=>createHash('sha256').update(bytes).digest('hex');
const digest = obj=>hash(JSON.stringify(obj));
const {root,ev,prepare} = cpu;
const out = path.join(ev,'../m506-tail');
const census = read(path.join(out,'tick-work.json'));
const {summary,frames} = read(path.join(ev,'equivalence.json'));
const input = await fixture.fixture();
assert.equal(census.input,digest(input));
assert.equal(census.input,summary.input);
assert.equal(census.source,hash(fs.readFileSync(path.join(root,'production/technical/m506-dense/overlay/CombatCore.ts'))));
assert.equal(core.rulesVersion,summary.rules);
assert.equal(frames.length,195);
const game = await prepare(core,input);
const {battle} = game, a = battle.actors;
const differences = {}, extraFields = new Set();
const ticks = [], pairs = [];
let current, event, capture;

// Do not use JSON to compare solver values. Preserve Infinity, signed zero,
// undefined, and Map order. Detach immediately so later motion cannot mask a change.
function observe(obj,key,fn){
  const original = obj[key];
  assert.equal(typeof original,'function');
  Object.defineProperty(obj,key,{value:function(...args){
    return fn(this,args,()=>original.apply(this,args));
  }});
}
observe(a,'_motions',(_,args,run)=>{
  current.motionSets++;
  const result = run();
  if(capture)capture.motions=structuredClone([...result]);
  return result;
});
observe(a,'_control',(_,[id],run)=>{
  const control = run();
  if(capture)capture.controls.push([id,control]);
  return control;
});
observe(a,'_clamp',(_,[point],run)=>{
  const value = run();
  if(capture)capture.clamps.push({point,value});
  return value;
});
observe(a,'_endpoints',(actor,[to,ctx],run)=>{
  current.endpointSets++;
  if(!event)return run(); // Unpaired forward planning inside afterEvent.
  const role = actor === a ? 'advance' : 'forecast';
  assert.ok(!event[role]&&!capture);
  if(role==='forecast')assert.ok(!event.advance&&Object.getPrototypeOf(actor)===a);
  assert.equal(ctx.motions,undefined);
  capture = {from:actor.now,to,reader:ctx.controlState,controls:[],clamps:[],
    revision:actor.motionRevision,targets:structuredClone(actor.lastTargets),
    enemies:structuredClone([...actor.enemies]),pets:structuredClone([...actor.pets])};
  const result = run();
  assert.ok(capture.motions);
  const {clamps} = capture;
  const keys = [...actor.enemies.keys(),...actor.pets.keys()];
  assert.deepEqual([...result.keys()],keys);
  // Each actor is clamped once first. Subsequent clamps are the closed-contact
  // corrections. Identify each corrected actor by its final point identity.
  const ids = new Map([...result].map(([id,point])=>[point,id]));
  assert.equal(ids.size,keys.length);
  const corrected = new Set();
  const corrections = clamps.slice(keys.length).map(({point,value})=>{
    assert.ok(ids.has(value));
    const id = ids.get(value);
    corrected.add(id);
    return {id,point,value};
  });
  assert.equal(corrections.length,corrected.size);
  for(const [index,id] of keys.entries()){
    if(!corrected.has(id))assert.equal(result.get(id),clamps[index].value);
  }
  event[role] = {...capture,keys,clamps:structuredClone(clamps),corrections:structuredClone(corrections),
    endpoints:structuredClone([...result])};
  capture = null;
  return result;
});

function compare({forecast:p,advance:q,to}){
  const diff = [];
  for(const key of ['from','to','enemies','pets','controls','motions','keys','clamps','corrections','endpoints','targets','revision']){
    if(!equal(p[key],q[key]))diff.push(key);
  }
  if(!Object.is(p.to,to))diff.push('boundary');
  if(p.reader!==q.reader)diff.push('readerIdentity');
  // The prediction path reads ledger rows. Advance can also include descriptive
  // type, boss and resistance fields. Compare the full rows AND the shared data.
  if(!equal(p.targets,q.targets.map((row,i)=>{
    const target = p.targets[i]??{};
    for(const key of Object.keys(row))if(!Object.hasOwn(target,key))extraFields.add(key);
    return Object.fromEntries(Object.keys(target).filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]]));
  })))diff.push('sharedTargetFields');
  for(const key of diff)differences[key]=(differences[key]??0)+1;
  const endpointsEqual = !diff.some(k=>['from','to','boundary','keys','endpoints','corrections'].includes(k));
  current.pairs++;
  current.equalEndpoints+=Number(endpointsEqual);
  current.equalMotions+=Number(equal(p.motions,q.motions));
  current.corrected+=p.corrections.length;
  current.petPoints+=p.pets.length;
  current.enemyPoints+=p.enemies.length;
  pairs.push({tick:current.time,from:p.from,to,enemyPoints:p.enemies.length,petPoints:p.pets.length,
    corrected:p.corrections.length,diff});
}
observe(battle,'beforeEvent',(_,[to],run)=>{
  assert.ok(!event);
  event={to};
  const result = run();
  if(event.advance)current.moves++;
  if(event.forecast){
    assert.ok(event.advance);
    compare(event);
  }
  event=null;
  return result;
});

for(const [i,expected] of frames.entries()){
  if(i){
    const ref = census.ticks[i-1];
    current = {time:+expected.time.toFixed(2),moves:0,pairs:0,endpointSets:0,motionSets:0,
      equalEndpoints:0,equalMotions:0,corrected:0,enemyPoints:0,petPoints:0};
    game.advance(.05);
    const t=current;
    assert.equal(t.time,ref.time);
    assert.equal(t.moves,ref.movementSteps);
    assert.equal(t.endpointSets,ref.endpointSets);
    assert.equal(t.motionSets,ref.motionSets);
    assert.equal(t.pairs+t.moves+ref.sweeps,t.endpointSets);
    assert.equal(t.pairs+t.moves+ref.plans,t.motionSets);
    t.duplicateEndpointFraction=t.endpointSets?+(t.equalEndpoints/t.endpointSets).toFixed(5):null;
    t.duplicateMotionFraction=t.motionSets?+(t.equalMotions/t.motionSets).toFixed(5):null;
    ticks.push(t);
    current=null;
  }
  assert.equal(digest(game.frame()),expected.view,'frame '+i);
  assert.equal(digest(battle.save()),expected.state,'snapshot '+i);
}
const totals={};
for(const key of ['moves','pairs','motionSets','endpointSets','equalEndpoints','equalMotions','corrected','enemyPoints','petPoints']){
  totals[key]=ticks.reduce((sum,t)=>sum+t[key],0);
}
const data={input:census.input,source:census.source,framesVerified:frames.length,snapshotsVerified:frames.length,
  totals,differences,extraFields:[...extraFields],ticks,pairs};
fs.writeFileSync(path.join(out,'predictions.json'),JSON.stringify(data,null,2)+'\n');
console.log(totals,differences,data.extraFields);
for(const t of ticks.filter(t=>[251.35,253.05,254.90,258.75].includes(t.time)))console.log(JSON.stringify(t));
