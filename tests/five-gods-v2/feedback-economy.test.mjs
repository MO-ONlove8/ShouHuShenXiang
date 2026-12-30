// PROTOTYPE - NOT FOR PRODUCTION
// User feedback round 1; controlled boundary fixtures, not balance evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Roster} from '../../prototypes/five-gods-v2/core/roster.mjs';
import {ChoiceQueue} from '../../prototypes/five-gods-v2/core/choices.mjs';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';
const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([k,n])=>[k,JSON.parse(await readFile(new URL(`../../prototypes/five-gods-v2/data/${n}.json`,import.meta.url),'utf8'))])));
const clone=x=>structuredClone(x);

test('first two successful summons are different without rerolls; failed attempts and restore preserve protection',()=>{
  const input=clone(data);input.config.rules.initial_capacity=14;
  let calls=0;const rng={next(){calls++;return 0;}};
  let roster=new Roster({config:input.config,runConfig:input.runConfig,rng,preference:'wind'});
  const first=roster.summon({coins:1000,now:0,commandId:'first'});
  const snapshot=roster.snapshot(),before=calls;
  assert.equal(roster.summon({coins:0,now:0,commandId:'poor'}).accepted,false);
  assert.equal(calls,before);assert.deepEqual(roster.snapshot(),snapshot);
  roster=Roster.restore(snapshot,{config:input.config,runConfig:input.runConfig,rng});
  const second=roster.summon({coins:1000,now:0,commandId:'second'});
  assert.notEqual(second.unit.god,first.unit.god);assert.equal(calls-before,2);
  assert.equal(roster.summon({coins:1000,now:0,commandId:'third'}).unit.god,'wind');
});

test('zero locks can rotate repeatedly and a short legal pool retains remaining valid original candidates',()=>{
  const queue=new ChoiceQueue({cards:data.cards,rng:{next:()=>0},weights:data.runConfig.choice_weights});
  // Thunder offers three god-specific cards plus the team card, leaving one replacement.
  queue.syncEarned(1);const opened=queue.open({unitTypes:['thunder']}).choice;
  assert.equal(opened.candidates.length,3);
  assert.ok(queue.grantEntitlement({receiptId:'upgrade',choiceId:opened.id,kind:'upgrade'}).accepted);
  const result=queue.refresh();assert.ok(result.accepted);
  assert.equal(result.choice.candidates.length,3);
  const old=new Set(opened.candidates.map(c=>c.id));
  assert.equal(result.choice.candidates.filter(c=>old.has(c.id)).length,2);
  const next=queue.refresh();assert.ok(next.accepted);
  assert.deepEqual(next.choice.candidates,opened.candidates);
  assert.equal(next.choice.refresh_count,2);
});

function fullEngine(capacity=5){
  const input=clone(data);input.config.rules.initial_capacity=capacity;input.config.rules.initial_coins=10000;
  input.runConfig.summon.capacity_growth_probability=0;
  let id=0;const engine=new BattleEngine(input,{identity:()=>`feedback-${++id}`,seed:()=>11});
  engine.handle('start',{preference:'wind'});
  for(let n=0;n<capacity;n++)assert.ok(engine.handle('summon').accepted);
  return engine;
}
test('local expansion pauses and pays only once on a matching successful callback; cancel and failure pay nothing',()=>{
  const engine=fullEngine(),before=engine.frame();
  assert.ok(engine.handle('openExpansion').accepted);
  const opened=engine.frame();assert.equal(opened.phase,'expansion');assert.equal(opened.expansion.gain,2);
  assert.equal(engine.advance(10),false);
  assert.equal(engine.handle('finishExpansion',{flowId:'old',kind:'ad',outcome:'success'}).accepted,false);
  assert.ok(engine.handle('finishExpansion',{flowId:opened.expansion.id,kind:'ad',outcome:'cancel'}).accepted);
  assert.equal(engine.frame().roster.capacity,5);
  engine.handle('openExpansion');let flow=engine.frame().expansion;
  assert.ok(engine.handle('finishExpansion',{flowId:flow.id,kind:'share',outcome:'failed'}).accepted);
  assert.equal(engine.frame().roster.capacity,5);
  engine.handle('openExpansion');flow=engine.frame().expansion;
  engine.handle('visibility',{visible:false});engine.handle('visibility',{visible:true});
  assert.equal(engine.frame().phase,'expansion');assert.equal(engine.frame().now,before.now);
  assert.ok(engine.handle('finishExpansion',{flowId:flow.id,kind:'share',outcome:'success'}).accepted);
  const after=engine.frame();assert.equal(after.phase,'battle');assert.equal(after.roster.capacity,7);
  assert.equal(after.coins,before.coins);assert.deepEqual(after.roster.units,before.roster.units);
  assert.equal(engine.handle('finishExpansion',{flowId:flow.id,kind:'share',outcome:'success'}).accepted,false);
  assert.equal(engine.handle('openExpansion').accepted,false);
});

test('local expansion clamps 13 to 14 and is unavailable at 14 or before the roster is full',()=>{
  const engine=fullEngine(13);engine.handle('openExpansion');const flow=engine.frame().expansion;
  assert.equal(flow.gain,1);
  assert.ok(engine.handle('finishExpansion',{flowId:flow.id,kind:'ad',outcome:'success'}).accepted);
  assert.equal(engine.frame().roster.capacity,14);assert.equal(engine.handle('openExpansion').accepted,false);
  const max=fullEngine(14);assert.equal(max.handle('openExpansion').accepted,false);
});
