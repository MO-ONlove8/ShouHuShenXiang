// PROTOTYPE - NOT FOR PRODUCTION
// Independent QA regressions with explicit controlled inputs; not natural-play evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BattleRuntime } from '../../prototypes/five-gods-v2/core/combat.mjs';

const base = new URL('../../prototypes/five-gods-v2/data/', import.meta.url);
const data = Object.fromEntries(await Promise.all([
  ['config', 'battle_config'], ['runConfig', 'run_config'], ['cards', 'cards'],
  ['playerConfig', 'player_combat'], ['actorConfig', 'actor_combat'], ['runtimeConfig', 'runtime_config'],
].map(async ([key, name]) => [key, JSON.parse(await readFile(new URL(`${name}.json`, base), 'utf8'))])));

function oneStationaryEnemy(god = 'fire', wallHp = 3000) {
  const input = structuredClone(data);
  input.config.rules.original_enemy_count = 1;
  input.config.enemies.marcher.health = 1_000_000;
  input.config.rules.wall_hp = wallHp;
  input.config.waves = [{ wave: 1, boss: null, batches: [{ at_s: 0, enemies: ['marcher'] }] }];
  input.runConfig.summon.preferred_weight = 1e12;
  input.runtimeConfig.layout.unit_x_by_slot.fill(50);
  const battle = new BattleRuntime({ ...input, seed: 11, preference: god, runId: 'qa-controlled' });
  battle.advanceTo(0);
  assert.equal(battle.command({ op: 'summon', id: 'first' }).unit.god, god);
  return battle;
}

test('a carrier normal endpoint hit survives an unrelated status expiry at its exact boundary', () => {
  // Arrange — explicit skill and status fixtures isolate the end-contact/S0 interaction.
  let battle = oneStationaryEnemy();
  const saved = battle.save();
  saved.choices.acquired = ['fire_core_1'];
  saved.choices.earned = 1;
  battle = BattleRuntime.restore(JSON.parse(JSON.stringify(saved)));
  battle.abilities.onProgression(0);
  const target = battle.targets[0];
  const identity = { originalId: target.originalId, lifeSegmentId: target.lifeSegmentId, at: 0 };
  battle.elements.applyStatus({ ...identity, kind: 'freeze', duration: 3 });
  battle.elements.applyStatus({ ...identity, kind: 'resistance', strength: 0.1, duration: 2.5 });
  battle.invalidateMotion();
  battle.abilities._core(battle.session.units[0], 0);
  battle.schedule({ time: 0, stage: 'S3', data: { kind: 'qa-plan' } });

  // Act — the 40u/s dragon reaches y=100 at exactly 2.5, as resistance expires in S0.
  battle.advanceTo(2.5);

  // Assert — normal end contact remains legal and reads the post-expiry 10% resistance.
  const hits = battle.session.trace.filter(row => row.action === 'hit' && row.accepted && row.attackId === 'ability:1');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].at, 2.5);
  assert.equal(hits[0].hpLoss, 27);
  assert.deepEqual(battle.field.get('ability:1').hitIds, [target.originalId]);
});

test('an outward push with zero legal distance at the battlefield edge does not pause autonomous motion', () => {
  // Arrange — an ordinary marcher starts on the far y=100 edge with no control or attack.
  const battle = oneStationaryEnemy('wind');
  const target = battle.targets[0];

  // Act — the entire attempted +2u push lies outside the battlefield.
  battle.displace(target, { x: 0, y: 2 }, 0.25);
  battle.advanceTo(0.1);

  // Assert — no real push means no forced-motion window; marcher keeps its 4u/s walk.
  assert.deepEqual(battle.actors.getEnemy(target.originalId).displacements, []);
  assert.equal(battle.targets[0].position.y, 99.68);
});

test('a real enemy wall break publishes exactly one result record and then freezes the complete state', () => {
  // Arrange — explicit wall position/HP make one ordinary melee sufficient to end the run.
  const battle = oneStationaryEnemy('wind', 1);
  battle.displace(battle.targets[0], { x: 0, y: -100 }, 0);

  // Act — the actor uses its actual attack windup and wall-damage integration.
  battle.advanceTo(1);

  // Assert — the handler and immediate lock must not publish the same result twice.
  assert.equal(battle.session.result.outcome, 'defeat');
  const results = battle.session.trace.filter(row => row.action === 'result');
  assert.equal(results.length, 1);
  assert.deepEqual(results[0], { action: 'result', ...battle.session.result });
  const saved = battle.save();
  battle.advanceTo(100);
  assert.deepEqual(battle.save(), saved);
});

test('S7 settles an earlier lethal pet hit before another enemy can spend its newly ready attack', () => {
  // Arrange — two ordinary actors, one real pet-hit due exactly as the other actor becomes ready.
  const input = structuredClone(data);
  input.config.rules.original_enemy_count = 2;
  input.config.enemies.marcher.health = 1_000_000;
  input.config.waves = [{ wave: 1, boss: null, batches: [{ at_s: 0, enemies: ['marcher', 'marcher'] }] }];
  const battle = new BattleRuntime({ ...input, seed: 1, preference: 'wind', runId: 'qa-pet-order' });
  battle.advanceTo(0);
  const ids = battle.targets.map(target => target.originalId);
  for (const target of battle.targets) {
    const actor = battle.actors.enemies.get(target.originalId);
    actor.position = { x: 50, y: 2 };
    battle.session.updateCombatTarget(target.originalId, { position: actor.position });
  }
  const pet = battle.actors.summonPet({ sourceId: 'fixture', sourceX: 50, level: 1, attack: 10, now: 0 });
  battle.actors.pets.get(pet.id).hp = 6;
  battle.actors.enemies.get(ids[1]).readyAt = 0.65;
  battle.invalidateMotion();

  // Act — first marcher starts at .05, finishes its .6 windup at .65 and kills the pet.
  battle.advanceTo(0.65);

  // Assert — a newly ready actor cannot start toward that now-invalid pet or spend its CD.
  assert.equal(battle.actors.getPet(pet.id).active, false);
  assert.equal(battle.actors.getEnemy(ids[1]).windup, null);
  assert.equal(battle.actors.getEnemy(ids[1]).readyAt, 0.65);
});

test('an earlier lethal wall hit prevents later same-time enemy starts from mutating actor clocks', () => {
  // Arrange — the first wall hit is lethal exactly when the second marcher becomes ready.
  const input = structuredClone(data);
  input.config.rules.wall_hp = 1;
  input.config.rules.original_enemy_count = 2;
  input.config.enemies.marcher.health = 1_000_000;
  input.config.waves = [{ wave: 1, boss: null, batches: [{ at_s: 0, enemies: ['marcher', 'marcher'] }] }];
  const battle = new BattleRuntime({ ...input, seed: 1, preference: 'wind', runId: 'qa-wall-order' });
  battle.advanceTo(0);
  const ids = battle.targets.map(target => target.originalId);
  for (const target of battle.targets) battle.displace(target, { x: 0, y: -100 }, 0);
  battle.actors.enemies.get(ids[1]).readyAt = 0.65;

  // Act — the first attack starts at .05 and its real .6 windup breaks the wall at .65.
  battle.advanceTo(1);

  // Assert — result locking stops later S7 starts, rather than merely dropping their damage.
  assert.deepEqual(battle.session.result, { outcome: 'defeat', at: 0.65 });
  assert.equal(battle.actors.getEnemy(ids[1]).windup, null);
  assert.equal(battle.actors.getEnemy(ids[1]).readyAt, 0.65);
});
