// PROTOTYPE - NOT FOR PRODUCTION
// Story type: Integration; evidence: this automated test file; gate: BLOCKING for its scoped cases.
// Independent QA paths for D326/D327; controlled fixtures do not establish natural balance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';

const base=new URL('../../prototypes/five-gods-v2/data/',import.meta.url);
const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([key,file])=>
  [key,JSON.parse(await readFile(new URL(`${file}.json`,base),'utf8'))])));

function engineWith(input,fill=0){
  let id=0;const engine=new BattleEngine(input,{identity:()=>`independent-qa-${++id}`,seed:()=>11});
  assert.equal(engine.handle('start',{preference:'wind'}).accepted,true);
  for(let n=0;n<fill;n++)assert.equal(engine.handle('summon').accepted,true);
  return engine;
}
function fullEngine(){
  const input=structuredClone(data);input.config.rules.initial_coins=10000;input.runConfig.summon.capacity_growth_probability=0;
  return engineWith(input,5);
}

test('a canceled old ad callback cannot consume or replace a newly opened shared expansion flow',()=>{
  const engine=fullEngine();
  assert.equal(engine.handle('openExpansion').accepted,true);
  const oldFlow=engine.frame().expansion.id;
  assert.equal(engine.handle('finishExpansion',{flowId:oldFlow,kind:'ad',outcome:'cancel'}).accepted,true);
  assert.equal(engine.handle('openExpansion').accepted,true);
  const newFlow=engine.frame().expansion.id,before=engine.battle.save();

  const late=engine.handle('finishExpansion',{flowId:oldFlow,kind:'ad',outcome:'success'});
  assert.equal(late.reason,'stale-expansion');assert.notEqual(oldFlow,newFlow);
  assert.equal(engine.frame().expansion.id,newFlow);assert.deepEqual(engine.battle.save(),before);
  assert.equal(engine.handle('finishExpansion',{flowId:newFlow,kind:'share',outcome:'success'}).accepted,true);
  assert.equal(engine.frame().roster.capacity,7);assert.equal(engine.frame().roster.expansionUsed,true);
});

test('merging after a successful expansion and summoning back to full cannot restore the used allowance',()=>{
  const engine=fullEngine();assert.equal(engine.handle('openExpansion').accepted,true);
  const flowId=engine.frame().expansion.id;
  assert.equal(engine.handle('finishExpansion',{flowId,kind:'ad',outcome:'success'}).accepted,true);
  for(let n=0;n<2;n++)assert.equal(engine.handle('summon').accepted,true);
  const units=engine.frame().roster.units;
  const source=units.find(u=>units.some(other=>other.id!==u.id&&other.god===u.god&&other.tier===u.tier));
  const target=units.find(u=>u.id!==source.id&&u.god===source.god&&u.tier===source.tier);

  assert.equal(engine.handle('merge',{sourceId:source.id,sourceSlot:source.slot,targetId:target.id,targetSlot:target.slot}).accepted,true);
  assert.equal(engine.frame().roster.units.length,6);assert.equal(engine.frame().roster.expansionUsed,true);
  assert.equal(engine.handle('summon').accepted,true);
  const before=engine.battle.save();assert.equal(engine.frame().roster.units.length,7);
  assert.equal(engine.handle('openExpansion').reason,'expansion-used');assert.deepEqual(engine.battle.save(),before);
});

test('many final deaths at one timestamp synchronize three earned choices with the HUD and survive recovery',()=>{
  const input=structuredClone(data);input.config.rules.original_enemy_count=36;input.config.enemies.marcher.health=1;
  input.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:Array(36).fill('marcher')}]}];
  const engine=engineWith(input),targets=engine.battle.targets.filter(target=>target.alive).slice(0,35);
  for(const [index,target]of targets.entries()){
    assert.equal(engine.battle.session.enqueueResolvedHit({id:`simultaneous-final-${index}`,time:.1,
      originalId:target.originalId,lifeSegmentId:target.lifeSegmentId,rawDamage:1,preCurtainDamage:1,
      attack:{id:`simultaneous-attack-${index}`}}),true);
  }

  assert.equal(engine.advance(.1),true);
  const frame=engine.frame();assert.equal(frame.xp,35);assert.equal(frame.pendingChoices,3);
  assert.equal(frame.xpPrevious,35);assert.equal(frame.xpTarget,52);assert.equal(frame.phase,'battle');
  engine.handle('visibility',{visible:false});engine.handle('visibility',{visible:true});
  assert.equal(engine.handle('resume').accepted,true);
  const restored=engine.frame();assert.equal(restored.xp,35);assert.equal(restored.pendingChoices,3);
  assert.equal(restored.xpPrevious,35);assert.equal(restored.xpTarget,52);
  assert.equal(engine.handle('openChoices').accepted,true);
  assert.equal(engine.frame().pendingChoices,3);assert.equal(engine.frame().choice.id,engine.battle.session.choiceState.entries[0].id);
});
