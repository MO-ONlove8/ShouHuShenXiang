// PROTOTYPE - NOT FOR PRODUCTION
// Controlled combat fixtures for design/gdd/critical-cards-and-daily-shop.md C02, C03, C10.
// High HP and fixed summons isolate hit ownership. They are not balance evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {criticalRoll} from '../../prototypes/five-gods-v2/core/critical.mjs';

const data = Object.fromEntries(await Promise.all(Object.entries({
  config:'battle_config', runConfig:'run_config', cards:'cards',
  playerConfig:'player_combat', actorConfig:'actor_combat', runtimeConfig:'runtime_config',
}).map(async ([key, file]) => [key, JSON.parse(await readFile(new URL(
  '../../prototypes/five-gods-v2/data/' + file + '.json', import.meta.url), 'utf8'))])));

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' vs ' + expected);
const replay = battle => BattleRuntime.restore(JSON.parse(JSON.stringify(battle.save())));
const hits = battle => battle.session.trace.filter(row => row.kind === 'resolved-hit');
const summon = (battle, id) => battle.command({op:'summon', id}).unit;
const allTrained = Object.fromEntries(Object.keys(data.config.gods).map(god => [god, 100]));

// Grant selected cards at a controlled instant, while keeping all in-flight entities.
function grant(battle, ...cards) {
  const saved = battle.save();
  saved.choices.acquired.push(...cards);
  saved.choices.earned += cards.length;
  const next = BattleRuntime.restore(saved);
  next.abilities.onProgression(next.now);
  return next;
}
function fixture(god, {seed = 11, runId = 'test', trainingCounts = {}, points = [[50, 50]], hp = 1e6} = {}) {
  const input = structuredClone(data);
  input.config.rules.original_enemy_count = points.length;
  input.config.waves = [{wave:1, boss:null, batches:[{at_s:0, enemies:points.map(() => 'marcher')}]}];
  input.config.enemies.marcher.health = hp;
  input.runConfig.summon.preferred_weight = 1e12;
  input.runtimeConfig.layout.unit_x_by_slot.fill(50);
  const b = new BattleRuntime({...input, seed, runId, trainingCounts, preference:god});
  b.advanceTo(0);
  assert.equal(summon(b, 'first').god, god);
  b.targets.forEach((target, i) => b.displace(target, {
    x:points[i][0] - target.position.x, y:points[i][1] - target.position.y,
  }, 0));
  return b;
}
function checkRolls(battle) {
  const prefix = battle.session.runId.length + 1;
  const keys = new Set();
  for (const hit of hits(battle).filter(row => row.criticalRoll !== null)) {
    const original = hit.targetId.slice(prefix);
    const key = [hit.criticalSourceId, hit.attackId, hit.segmentId, original, original + ':life1'];
    assert.equal(keys.has(JSON.stringify(key)), false, 'duplicate critical segment ' + key);
    keys.add(JSON.stringify(key));
    assert.equal(hit.criticalRoll, criticalRoll(battle.session.seed, ...key));
    assert.equal(hit.critical, hit.criticalRoll < hit.criticalBp);
  }
  assert.ok(keys.size > 0);
}

// Fixed seeds for the v1 roll key of unit:1, ability:1 on w1:b1:s1:life1.
for (const [seed, roll, expected] of [[5925, 1499, 277.2], [15720, 1500, 158.4]]) {
  test('real fireball with melt, 10% resistance and roll ' + roll + ' deals ' + expected, () => {
    const b = grant(fixture('fire', {seed, trainingCounts:allTrained}), 'team_critical');
    b.advanceTo(1.8);
    b.hit({attackId:'ice-seed', element:'ice', target:b.targets[0], rawDamage:0});
    b.advanceTo(2.2);
    const [zero, hit] = hits(b);
    assert.equal(zero.criticalRoll, null);
    assert.equal(hit.rawDamage, 88);
    assert.equal(hit.reaction, 'melt');
    assert.equal(hit.criticalBp, 1500);
    assert.equal(hit.criticalRoll, roll);
    assert.equal(hit.criticalMultiplier, 1.75);
    close(hit.hpLoss, expected);
    checkRolls(b);
  });
}

test('in-flight fireball stays at 3%, next shot uses 10% across resume and a new run namespace', () => {
  function launch(runId) {
    const old = fixture('fire', {runId});
    old.advanceTo(1.8);
    return grant(old, 'team_critical');
  }
  const b = launch('run:foreground'), c = replay(b), d = launch('other');
  b.advanceTo(4.1);
  c.advanceTo(2.2); c.advanceTo(4.1);
  d.advanceTo(4.1);
  assert.deepEqual(hits(b).map(hit => hit.criticalBp), [300, 1000]);
  assert.deepEqual(hits(c), hits(b));
  assert.deepEqual(hits(d).map(hit => hit.criticalRoll), hits(b).map(hit => hit.criticalRoll));
  checkRolls(b);
});

test('old water pet keeps 3% for repeated attacks, later water summon and pet inherit 10%', () => {
  let b = grant(fixture('water', {points:[[50, 13]]}), 'water_core_1');
  b.abilities._core(b.session.units[0], 0);
  assert.equal(b.actors.activePets()[0].criticalBp, 300);
  b = grant(b, 'team_critical');
  summon(b, 'other');
  assert.equal(summon(b, 'newWater').god, 'water');
  b.advanceTo(1.25);
  assert.deepEqual(b.actors.activePets().map(p => p.criticalBp), [300, 1000]);
  const c = replay(b);
  b.advanceTo(4.5); c.advanceTo(4.5);
  assert.deepEqual(hits(c), hits(b));
  for (const pet of b.actors.activePets()) {
    const attacks = hits(b).filter(row => row.attackId.startsWith('pet:' + pet.id + ':'));
    assert.ok(attacks.length >= 2);
    assert.ok(attacks.every(row => row.criticalBp === pet.criticalBp));
    assert.equal(new Set(attacks.map(row => row.criticalRoll)).size, attacks.length);
  }
  checkRolls(b);
});

test('training scales before tier and card, team chance survives merge without stacking', () => {
  const b = grant(fixture('fire', {trainingCounts:{fire:2}}), 'team_critical', 'fire_attack');
  summon(b, 'other');
  const second = summon(b, 'newFire');
  const first = b.session.units.find(u => u.spawnOrder === 1);
  assert.equal(b.command({op:'merge', id:'merge', sourceSlot:first.slot, targetSlot:second.slot}).accepted, true);
  const merged = b.session.units.find(unit => unit.tier === 2);
  b.abilities._body(merged, b.now);
  const instance = [...b.abilities.instances.values()][0];
  assert.equal(instance.criticalBp, 1010);
  close(instance.attack, (10 + 2) * 2 * data.playerConfig.normal_cards.fire_attack.attack_multiplier);
  assert.equal(b.criticalProfile('wind').criticalBp, 1000);
});

test('overload uses unmultiplied attack and never rolls for its secondary explosion', () => {
  const b = grant(fixture('fire', {seed:5925, trainingCounts:allTrained}), 'team_critical');
  b.advanceTo(1.8);
  b.hit({attackId:'seed', target:b.targets[0], element:'thunder', rawDamage:0, sourceId:'thunder', sourceAttack:10});
  b.advanceTo(2.2);
  const [zero, direct, blast] = hits(b);
  assert.equal(zero.criticalRoll, null);
  assert.equal(direct.critical, true);
  close(direct.hpLoss, 88 * 1.75 * 0.9);
  assert.equal(blast.criticalRoll, null);
  assert.equal(blast.critical, false);
  close(blast.rawDamage, 110 * 0.75);
  close(blast.hpLoss, 110 * 0.75 * 0.9);
  assert.equal(hits(b).length, 3);
});

test('immune hits and zero damage never roll; one lethal crit still pays exactly once', () => {
  const b = grant(fixture('fire', {seed:5925, trainingCounts:allTrained, hp:100}), 'team_critical');
  const target = b.targets[0];
  const check = {sourceId:'unit:1', ...b.criticalProfile('fire')};
  b.session.updateCombatTarget(target.originalId, {damageImmune:true});
  b.hit({attackId:'immune', element:'fire', target, rawDamage:10, criticalSnapshot:check});
  b.session.updateCombatTarget(target.originalId, {damageImmune:false});
  b.hit({attackId:'zero', element:'fire', target, rawDamage:0, criticalSnapshot:check});
  const before = b.session.totals;
  b.advanceTo(2.2);
  assert.deepEqual(hits(b).map(hit => hit.criticalRoll), [null, null, 1499]);
  const after = b.session.totals;
  assert.equal(after.kills, 1);
  assert.equal(after.xp - before.xp, 1);
  assert.equal(after.coins - before.coins, data.config.enemies.marcher.reward_gold);
  assert.equal(b.hit({attackId:'ability:1', target, element:'fire', rawDamage:88, criticalSnapshot:check}).accepted, false);
  assert.deepEqual(b.session.totals, after);
});

test('each beam tick and each target has its own roll without consuming any summon or choice draws', () => {
  const b = fixture('fire', {points:[[50, 45], [50, 50]]});
  const before = b.save();
  b.advanceTo(7.6);
  const beam = hits(b).filter(r => r.segmentId.startsWith('beam:'));
  assert.deepEqual(beam.map(hit => hit.segmentId), ['beam:0', 'beam:0', 'beam:1', 'beam:1']);
  assert.equal(new Set(beam.map(hit => hit.criticalRoll)).size, 4);
  assert.deepEqual(b.save().rng, before.rng);
  assert.deepEqual(b.save().choiceRng, before.choiceRng);
  checkRolls(b);
});

for (const [god, card, segment] of [
  ['water', null, 'splash'], ['wind', null, 'spread'], ['ice', 'ice_pierce', 'pierce'], ['thunder', null, 'chain:1'],
]) {
  test(god + ' secondary segment ' + segment + ' rolls independently of primary', () => {
    let b = fixture(god, {points:[[50, 50], [50, 54]]});
    if (card) b = grant(b, card);
    if (god === 'wind') b.hit({attackId:'seed', target:b.targets[0], element:'water', rawDamage:0});
    b.advanceTo(2.6);
    const rolled = hits(b).filter(r => r.criticalRoll !== null);
    assert.equal(rolled.length, 2);
    assert.equal(rolled[1].segmentId, segment);
    assert.notEqual(rolled[0].criticalRoll, rolled[1].criticalRoll);
    checkRolls(b);
  });
}

test('fire vortex compares unmodified A and uses old wind chance across ticks, conversion and resume', () => {
  let b = fixture('wind', {seed:2, trainingCounts:{fire:2}, points:[[50, 15]]});
  assert.equal(summon(b, 'second').god, 'fire');
  b = grant(b, 'wind_core_1', 'fire_core_1');
  b.abilities._core(b.session.units.find(u => u.god === 'wind'), 0);
  b = grant(b, 'team_critical');
  b.abilities._core(b.session.units.find(u => u.god === 'fire'), 0);
  b.advanceTo(0.52);
  const c = replay(b);
  b.advanceTo(1.1); c.advanceTo(1.1);
  const vortex = hits(b).filter(hit => hit.segmentId.startsWith('vortex:'));
  assert.deepEqual(vortex.map(h => h.segmentId), ['vortex:0', 'vortex:1']);
  assert.ok(vortex.every(h => h.element === 'fire' && h.criticalBp === 300 && h.criticalSourceId === 'unit:1'));
  close(vortex[0].rawDamage, 12 * data.playerConfig.fusions.fire_vortex.coefficient);
  assert.equal(hits(b).find(h => h.attackId === 'ability:2').criticalBp, 1010);
  assert.deepEqual(hits(c), hits(b));
  checkRolls(b);
});

test('thunder phoenix keeps the original ice chance, ground strikes have separate thunder roll keys', () => {
  let b = fixture('ice', {seed:14, trainingCounts:{thunder:2}, points:[[50, 15]]});
  assert.equal(summon(b, 'second').god, 'thunder');
  b = grant(b, 'ice_core_1', 'thunder_core_1');
  b.abilities._core(b.session.units.find(u => u.god === 'ice'), 0);
  b = grant(b, 'team_critical');
  b.abilities._core(b.session.units.find(u => u.god === 'thunder'), 0);
  b.advanceTo(1.42);
  assert.equal(b.session.trace.filter(r => r.kind === 'thunder_phoenix').length, 1);
  const phoenix = hits(b).filter(r => r.attackId === 'ability:1');
  assert.equal(phoenix.length, 1);
  assert.equal(phoenix[0].criticalBp, 300);
  // The same hit triggers 15% superconduct first. The phoenix still attempts
  // its weaker 10% exactly once and must not overwrite the stronger effect.
  assert.equal(phoenix[0].reaction, 'superconduct');
  assert.deepEqual(phoenix[0].effects.filter(e => e.kind === 'resistance').map(e => e.source ?? e.reason),
    ['superconduct', 'weaker_status']);
  const ground = hits(b).filter(r => r.attackId === 'ability:2');
  assert.deepEqual(ground.map(r => r.segmentId), ['ground:0', 'ground:1', 'ground:2']);
  assert.ok(ground.every(r => r.criticalBp === 1010));
  checkRolls(b);
});

test('vortex fire spread and later fire tick share the attachment ledger but never the critical key', () => {
  let b = fixture('wind', {seed:2, points:[[50, 15], [51, 15]]});
  assert.equal(summon(b, 'second').god, 'fire');
  b = grant(b, 'wind_core_1', 'fire_core_1');
  b.hit({attackId:'seed', element:'fire', rawDamage:0, target:b.targets[0]});
  b.abilities._core(b.session.units.find(u => u.god === 'wind'), 0);
  b.advanceTo(0.52);
  b.abilities._core(b.session.units.find(u => u.god === 'fire'), b.now);
  b.advanceTo(1.1);
  const id = b.targets[1].originalId;
  const same = hits(b).filter(hit => hit.attackId === 'ability:1:fire' && hit.targetId === id);
  assert.deepEqual(same.map(hit => hit.segmentId), ['spread', 'vortex:1']);
  const ledger = b.session.trace.filter(hit => hit.action === 'hit' && hit.attackId === 'ability:1:fire' && hit.originalId === id);
  assert.deepEqual(ledger.map(hit => hit.elementAttempted), [true, false]);
  const oldHits = hits(b);
  assert.equal(b.abilities.handleEvent({kind:'ability', action:'vortex-tick', id:'ability:1', index:1}), false);
  assert.deepEqual(hits(b), oldHits);
  checkRolls(b);
});
