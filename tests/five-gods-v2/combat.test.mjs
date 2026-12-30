// PROTOTYPE - NOT FOR PRODUCTION
// Controlled integration fixtures alter counts/HP/card state explicitly; not natural-run evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';

const base = new URL('../../prototypes/five-gods-v2/data/', import.meta.url);
const data = Object.fromEntries(await Promise.all([
  ['config','battle_config'], ['runConfig','run_config'], ['cards','cards'],
  ['playerConfig','player_combat'], ['actorConfig','actor_combat'], ['runtimeConfig','runtime_config'],
].map(async ([key, name]) => [key, JSON.parse(await readFile(new URL(`${name}.json`,base),'utf8'))])));
function controlled(god = 'wind', extra = {}) {
  const input = structuredClone(data);
  input.config.rules.original_enemy_count = 1;
  input.config.enemies.marcher.health = 1000000;
  input.config.waves = [{wave:1,boss:null,batches:[{at_s:0,enemies:['marcher']}]}];
  input.runConfig.summon.preferred_weight = 1e12;
  input.runtimeConfig.layout.unit_x_by_slot.fill(50);
  Object.assign(input, extra);
  const battle = new BattleRuntime({...input,seed:11,preference:god,runId:'controlled'});
  battle.advanceTo(0);
  assert.equal(battle.command({op:'summon',id:'s1'}).unit.god,god);
  return battle;
}
const hits = battle => battle.session.trace.filter(row=>row.action==='hit'&&row.accepted);
function grantControlled(battle, acquired) {
  const save = battle.save();
  save.choices.acquired = acquired;
  save.choices.earned = acquired.length;
  const restored = BattleRuntime.restore(JSON.parse(JSON.stringify(save)));
  restored.abilities.onProgression(restored.now);
  return restored;
}

for (const god of ['wind','thunder','water','fire','ice']) test(`actual ${god} body waits its full first interval then travels to a moving original target`,()=>{
  const b = controlled(god);
  const interval = data.config.gods[god].attack_interval_s;
  b.advanceTo(interval);
  assert.equal(hits(b).length,0);
  b.advanceTo(interval+1.5);
  assert.ok(hits(b).length>0);
  assert.ok(hits(b)[0].at>interval);
  assert.ok(hits(b)[0].hpLoss>0);
  assert.equal(hits(b)[0].originalId,b.targets[0].originalId);
});

test('large advance, irregular calls and JSON restoration have identical complete run state',()=>{
  const a=controlled('thunder'),b=controlled('thunder');
  a.advanceTo(12);
  for(let i=1;i<=400;i++) b.advanceTo(i*0.03);
  assert.deepEqual(b.save(),a.save());
  const c=controlled('thunder');c.advanceTo(5.037);
  const d=BattleRuntime.restore(JSON.parse(JSON.stringify(c.save())));
  c.advanceTo(12);d.advanceTo(12);
  assert.deepEqual(d.save(),c.save());
});

test('manual and background pause freeze all emitted entities, actor clocks and pending hits',()=>{
  const b=controlled('fire');b.advanceTo(1.8);
  b.session.pause('background');const saved=b.save();
  b.advanceTo(9000);assert.deepEqual(b.save(),saved);
  assert.equal(b.session.resume(),true);b.advanceTo(2.5);
  assert.ok(hits(b).length>0);
});

test('two water function slots reduce earlier restarted R without sharing an automatic-start lock',()=>{
  const b=controlled('water');b.command({op:'summon',id:'s2'});b.command({op:'summon',id:'s3'});b.advanceTo(8.4);
  const clocks=b.abilities.snapshot();
  const water=clocks.records.filter(record=>record.god==='water');
  assert.equal(water.length,2);
  assert.deepEqual(water.map(record=>record.innate.remaining),[8.4*0.9,8.4]);
  assert.deepEqual(water.map(record=>record.innate.lastConsumedAt),[8.4,8.4]);
});

test('learning a water core on an existing source waits the full 26.4s; a later new source summons immediately',()=>{
  let b=grantControlled(controlled('water'),['water_core_1']);
  b.advanceTo(26.35);assert.equal(b.actors.activePets().length,0);
  b.advanceTo(26.4);assert.equal(b.actors.activePets().length,1);
  b.command({op:'summon',id:'different-second'});
  b.command({op:'summon',id:'new-water'});
  assert.equal(b.actors.activePets().length,2);
});

test('a launched projectile keeps its attack snapshot after its two source identities merge',()=>{
  const b=controlled('wind');b.command({op:'summon',id:'s2'});b.command({op:'summon',id:'s3'});b.advanceTo(1.8);
  const old=b.session.units.filter(u=>u.god==='wind');assert.equal(old.length,2);
  assert.equal(b.field.instances.filter(p=>p.endedAt===null&&p.metadata?.god==='wind').length,2);
  const result=b.command({op:'merge',id:'merge',sourceSlot:old[0].slot,targetSlot:old[1].slot});
  assert.equal(result.accepted,true);
  b.advanceTo(2.5);
  const windIds=new Set([...b.abilities.instances.values()].filter(i=>i.god==='wind').map(i=>i.id));
  const windHits=hits(b).filter(h=>windIds.has(h.attackId));assert.equal(windHits.length,2);
  assert.deepEqual(windHits.map(h=>h.rawDamage),[10,10]);
});

test('ledger element attempts, current resistance and post-hit statuses are integrated without HP injection',()=>{
  const b=controlled('water');const target=b.targets[0];
  const one=b.hit({attackId:'controlled:beam',element:'fire',target,rawDamage:10});
  assert.equal(one.elementAttempted,true);assert.equal(one.hpLoss,9);
  const two=b.hit({attackId:'controlled:beam',element:'fire',target,rawDamage:10});
  assert.equal(two.elementAttempted,false);assert.equal(two.hpLoss,9);
  const ice=b.hit({attackId:'controlled:ice',element:'ice',target,rawDamage:10});
  assert.equal(ice.planned.reaction,'melt');assert.equal(ice.hpLoss,18);
  assert.equal(b.elements.stateFor(target.originalId).attachment,null);
});

test('zero-duration displacement synchronizes ledger immediately and does not sweep a teleport as motion',()=>{
  const b=controlled('wind');const t=b.targets[0];
  assert.equal(b.displace(t,{x:2,y:-3},0),true);
  assert.deepEqual(b.targets[0].position,b.actors.getEnemy(t.originalId).position);
  assert.equal(b.targets[0].position.y,97);
});

test('the final emitted wall projectile delays victory exactly until its actual settlement',()=>{
  const b=controlled('wind');const target=b.targets[0];
  b.actors.projectiles.set('controlled:old-wall',{id:'controlled:old-wall',kind:'wall',enemyId:target.originalId,damage:18,arrivesAt:1});
  b.session.registerCombatProjectile({id:'controlled:old-wall',target:'wall',damage:18});
  b.hit({attackId:'controlled:last-kill',element:'wind',target,rawDamage:2000000});
  b.advanceTo(0);assert.equal(b.session.result,null);
  b.advanceTo(1);
  assert.deepEqual(b.session.result,{outcome:'victory',at:1});
  assert.equal(b.session.totals.wallHp,2982);
});

test('a settled battle restarts with fresh clocks, entities, wallet and an independent run identity',()=>{
  const b=controlled('wind');b.hit({attackId:'controlled:kill',element:'wind',target:b.targets[0],rawDamage:2000000});
  b.advanceTo(0);assert.equal(b.session.result?.outcome,'victory');
  const next=b.restart({seed:11,runId:'fresh',preference:'fire'});
  assert.equal(next.session.now,0);assert.equal(next.session.totals.coins,45);
  assert.deepEqual(next.field.instances,[]);assert.equal(next.actors.activePets().length,0);
  assert.equal(next.session.progression.acquired.length,0);
  next.advanceTo(0);assert.equal(next.command({op:'summon',id:'fresh-summon'}).accepted,true);
  assert.equal(next.session.units[0].bodyReadiness.remaining,data.config.gods.fire.attack_interval_s);
});

test('unmanned g1 reaches a natural defeat through actual enemy actions and locks subsequent input',()=>{
  const b=new BattleRuntime({...data,seed:11,preference:'wind',runId:'natural-unmanned'});
  b.advanceTo(400);
  assert.equal(b.session.result?.outcome,'defeat');
  assert.equal(b.session.totals.kills,0);
  assert.ok(b.session.trace.some(t=>t.kind==='actor-event' && t.event.kind==='wall-damage'));
  const saved=b.save();assert.equal(b.command({op:'summon',id:'late'}).accepted,false);
  b.advanceTo(500);assert.deepEqual(b.save(),saved);
});
