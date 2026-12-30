// PROTOTYPE - NOT FOR PRODUCTION
// Explicit controlled feedback fixtures; not natural-play or balance evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {ElementState} from '../../prototypes/five-gods-v2/core/elements.mjs';

const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([key,name])=>
  [key,JSON.parse(await readFile(new URL(`../../prototypes/five-gods-v2/data/${name}.json`,import.meta.url),'utf8'))])));
function fixture({god='fire',hp=1000000,originX=5,positions=[{x:95,y:5},{x:5,y:20},{x:40,y:80}]}={}){
  const input=structuredClone(data);input.config.rules.original_enemy_count=positions.length;
  input.config.enemies.marcher.health=hp;input.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:positions.map(()=> 'marcher')}]}];
  input.runConfig.summon.preferred_weight=1e12;input.runtimeConfig.layout.unit_x_by_slot.fill(originX);
  const b=new BattleRuntime({...input,seed:11,preference:god,runId:'feedback-controlled'});b.advanceTo(0);
  assert.equal(b.command({op:'summon',id:'source'}).unit.god,god);
  b.targets.forEach((target,index)=>b.displace(target,{x:positions[index].x-target.position.x,y:positions[index].y-target.position.y},0));
  return b;
}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} expected ${expected}`);

for(const god of ['wind','thunder','water','fire','ice'])test(`feedback ${god} body targets nearest its own origin rather than the wall`,()=>{
  const b=fixture({god}),expected=b.targets[1].originalId;
  b.abilities._body(b.session.units[0],0);
  assert.equal(b.field.instances[0].lock.originalId,expected);
});

test('feedback ice innate locks the nearest position without consuming random selection',()=>{
  const b=fixture({god:'ice'}),before=b.save().rng;
  b.abilities._innate(b.session.units[0],0);
  assert.deepEqual([...b.abilities.instances.values()][0].center,b.targets[1].position);
  assert.deepEqual(b.save().rng,before);
});

test('feedback core areas and straight carriers aim from their own source at the nearest enemy',()=>{
  for(const god of ['wind','thunder','fire','ice']){
    let b=fixture({god});const saved=b.save();saved.choices.acquired=[`${god}_core_1`];saved.choices.earned=1;
    b=BattleRuntime.restore(saved);b.abilities.onProgression(0);b.abilities._core(b.session.units[0],0);
    const instance=[...b.abilities.instances.values()][0];
    if(instance.center)assert.deepEqual(instance.center,b.targets[1].position);
    else assert.deepEqual(instance.direction,{x:0,y:1});
  }
});

test('feedback equal source distances resolve by birth and dual thunder takes the nearest distinct heads',()=>{
  const b=fixture({god:'thunder',positions:[{x:0,y:10},{x:10,y:10},{x:90,y:1}]}),saved=b.save();
  saved.choices.acquired=['thunder_dual'];saved.choices.earned=1;
  const restored=BattleRuntime.restore(saved);restored.abilities.onProgression(0);
  restored.abilities._body(restored.session.units[0],0);
  assert.deepEqual(restored.field.instances.map(p=>p.lock.originalId),restored.targets.slice(0,2).map(t=>t.originalId));
});

test('feedback water pet measures its own distance while preserving ordinary target eligibility',()=>{
  const b=fixture({god:'water',positions:[{x:95,y:5},{x:5,y:25}]}),source=b.session.units[0];
  const pet=b.actors.summonPet({sourceId:source.id,sourceX:5,level:1,attack:10,now:0});
  assert.equal(b.actors._petTarget(pet).id,b.targets[1].originalId);
});

test('feedback actual reduced-coefficient fireball stores its source A rather than eight raw damage',()=>{
  const b=fixture({god:'fire'}),source=b.session.units[0];b.abilities._body(source,0);b.advanceTo(.3);
  const attachment=b.elements.stateFor(b.targets[1].originalId).attachment;
  assert.equal(attachment.sourceId,source.id);assert.equal(attachment.sourceAttack,10);
});

test('feedback overload retains contributor attack snapshots through refresh residual and restoration',()=>{
  let state=new ElementState({config:data.playerConfig});
  const target={originalId:'one',lifeSegmentId:'one:1'};
  const hit=(element,A,sourceId,at)=>{const p=state.planHit({target,element,rawDamage:1,sourceAttack:A,sourceId,at});state.commit(p,{survived:true});return p;};
  hit('thunder',100,'high',0);hit('thunder',80,'refreshed',.1);hit('water',10,'water',.2);
  state=ElementState.restore(JSON.parse(JSON.stringify(state.snapshot())));
  const plan=hit('fire',20,'low',.3);
  assert.equal(plan.explosion.rawDamage,60);assert.equal(plan.explosion.sourceId,'refreshed');assert.equal(plan.explosion.element,'thunder');
  assert.equal(plan.explosion.radius,2);assert.equal(plan.effects.some(e=>e.kind==='knockback'),false);
});

test('feedback overload adds one closed tiny explosion using max source A rather than the skill raw damage',()=>{
  const b=fixture({positions:[{x:50,y:30},{x:52,y:30},{x:52.01,y:30}]}),target=b.targets[0],before=b.targets;
  b.hit({attackId:'seed',element:'thunder',target,rawDamage:0,sourceId:'thunder-source',sourceAttack:40});
  b.hit({attackId:'trigger',element:'fire',target,rawDamage:1000,sourceId:'fire-source',sourceAttack:100});
  const after=b.targets;
  close(before[0].hp-after[0].hp,900+67.5);close(before[1].hp-after[1].hp,67.5);close(before[2].hp-after[2].hp,0);
  assert.deepEqual(after.map(t=>t.position),before.map(t=>t.position));
  const blasts=b.session.trace.filter(row=>row.kind==='overload-explosion');
  assert.equal(blasts.length,1);assert.equal(blasts[0].rawDamage,75);assert.equal(blasts[0].sourceId,'fire-source');
  assert.equal(b.elements.stateFor(target.originalId).attachment,null);
  assert.equal(b.elements.stateFor(after[1].originalId).attachment,null);
});

test('feedback overload resolves a fixed nearest-center list and breaks equal distances by birth',()=>{
  const b=fixture({positions:[{x:50,y:30},{x:51.9,y:30},{x:50.5,y:30},{x:49.5,y:30}]}),target=b.targets[0];
  b.hit({attackId:'seed',element:'thunder',target,rawDamage:0,sourceId:'t',sourceAttack:20});
  b.hit({attackId:'trigger',element:'fire',target,rawDamage:0,sourceId:'f',sourceAttack:100});
  const blast=b.session.trace.find(row=>row.kind==='overload-explosion');
  const hits=b.session.trace.filter(row=>row.kind==='resolved-hit'&&row.attackId===blast.attackId);
  assert.deepEqual(hits.map(row=>row.targetId),[0,2,3,1].map(index=>b.targets[index].originalId));
});

test('feedback lethal trigger still explodes and each neighbor reward settles only once without recursion',()=>{
  const b=fixture({hp:1,positions:[{x:50,y:30},{x:51,y:30},{x:70,y:80}]}),target=b.targets[0];
  b.hit({attackId:'seed',element:'fire',target,rawDamage:0,sourceId:'fire-source',sourceAttack:20});
  b.hit({attackId:'trigger',element:'thunder',target,rawDamage:10,sourceId:'thunder-source',sourceAttack:20});
  assert.equal(b.session.totals.kills,2);
  const blast=b.session.trace.find(row=>row.kind==='overload-explosion');assert.ok(blast);assert.equal(blast.sourceId,'thunder-source');
  assert.equal(b.session.trace.filter(row=>row.kind==='overload-explosion').length,1);
});

test('feedback immune primary still creates a legal blast but immune neighbors and spent attempts cannot multiply it',()=>{
  const b=fixture({positions:[{x:50,y:30},{x:51,y:30},{x:52,y:30}]});
  for(const target of [b.targets[0],b.targets[2]])b.session.updateCombatTarget(target.originalId,{damageImmune:true});
  const target=b.targets[0],before=b.targets;
  b.hit({attackId:'seed',element:'thunder',target,rawDamage:0,sourceId:'t',sourceAttack:20});
  b.hit({attackId:'same-multi',element:'fire',target,rawDamage:0,sourceId:'f',sourceAttack:100});
  b.hit({attackId:'same-multi',element:'fire',target,rawDamage:0,sourceId:'f',sourceAttack:100});
  close(before[0].hp-b.targets[0].hp,0);close(before[1].hp-b.targets[1].hp,67.5);close(before[2].hp-b.targets[2].hp,0);
  assert.equal(b.session.trace.filter(row=>row.kind==='overload-explosion').length,1);
});
