// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import actor from '../../prototypes/five-gods-v2/data/actor_combat.json' with {type: 'json'};
import player from '../../prototypes/five-gods-v2/data/player_combat.json' with {type: 'json'};
import { validateConfig, supplyReport, spawnPlan, summonSpend } from '../../prototypes/five-gods-v2/core/rules.mjs';
import { planRewardReplay, actionContactReplay, defeatReplay, oldWallReplay } from './controlled-replays.mjs';

const config = validateConfig(JSON.parse(await readFile(new URL('../../prototypes/five-gods-v2/data/battle_config.json', import.meta.url), 'utf8')));

test('real g1 JSON independently matches each batch, clock, composition and economic boundary', () => {
  const quantities = [[3,4,4,4],[6,7,7,8],[8,7,8,7,7,8],[11,11,11,11,11,12],[12,12,12,12,12,12,12,11]];
  const times = [[0,7,14,21],[0,8.4,16.8,25.2],[0,7,14,21,28,33.6],
    [0,8.4,16.8,25.2,33.6,42],[0,7,14,21,28,35,42,50.4]];
  const plan = spawnPlan(config, 'audit'), counts = {};
  config.waves.forEach((w,i) => {
    assert.deepEqual(w.batches.map(b => b.enemies.length), quantities[i]);
    assert.deepEqual(w.batches.map(b => b.at_s), times[i]);
  });
  for (const row of plan) counts[row.type] = (counts[row.type] ?? 0) + 1;
  assert.deepEqual(counts, { marcher: 192, tide_film: 42, runner: 6, thrower: 10, bulwark: 1, tempest: 1 });
  assert.equal(new Set(plan.map(row => row.id)).size, 252);
  assert.equal(plan[5].at_s, 7); // Sixth scheduled original cannot exist before this time.
  assert.deepEqual(supplyReport(config).map(r => [r.originals,r.gold,r.funds,r.xp,r.choices,r.budget]),
    [[15,300,345,15,1,9],[28,570,915,43,3,14],[46,1120,2035,89,5,20],[67,1390,3425,156,8,25],[96,2400,5825,252,10,31]]);
  assert.ok(5800 < summonSpend(config, 31));
  assert.ok(summonSpend(config, 29) <= 5225 && 5225 < summonSpend(config, 30));
  assert.equal(summonSpend(config, 30) - 5225, 100);
  assert.deepEqual(Object.values(config.gods).map(g => g.attack_interval_s), [1.8,1.44,1.8,1.8,2.04]);
  assert.deepEqual(config.enemies.tide_film.resistances, { wind: .1, thunder: 0, water: .6, fire: .1, ice: .1 });
});

test('D339 actor, player and wave tables agree on all first-stage encounters and pet clocks', () => {
  const expected = {
    marcher: [96, 20, 3.2, 2.7], tide_film: [128, 20, 2.56, 3.36],
    runner: [72, 25, 5.6, 2.16], thrower: [128, 35, 2.56, 3.84],
    bulwark: [1800, 200, 2.24, 3.84], tempest: [5000, 400, 2, undefined],
  };
  for (const [type, row] of Object.entries(expected)) {
    const enemy = actor.enemies[type], plan = config.enemies[type];
    assert.deepEqual([enemy.hp, plan.reward_gold, enemy.speed, enemy.interval], row, type);
    assert.equal(enemy.hp, plan.health, type);
    assert.equal(enemy.boss, plan.boss, type);
  }
  for (const [god, {body}] of Object.entries(player.gods)) {
    assert.equal(body.interval_s, config.gods[god].attack_interval_s, god);
    assert.equal(body.speed_u_s, config.gods[god].projectile_speed_u_s, god);
  }
  const pet = actor.pet, core = player.gods.water.core;
  assert.deepEqual([pet.interval, pet.lifetime, pet.tail_duration], [2.4, 20.4, 3.6]);
  assert.deepEqual([core.attack_interval_s, core.lifetime_s, core.death_tail_s], [pet.interval, pet.lifetime, pet.tail_duration]);
  assert.equal(config.rules.wave_interval_s, 56);
});

test('252 planned identities settle exactly once across mid-queue JSON restoration', () => {
  const whole = planRewardReplay(config);
  const resumed = planRewardReplay(config, { pause: true, reverse: true, frameEnds: [0, 30, 60, 100, 175, 274.4] });
  assert.deepEqual(resumed.state.ledger, whole.state.ledger);
  assert.deepEqual(resumed.result, { outcome: 'victory', at: 274.4 });
  assert.equal(resumed.state.ledger.coins, 5825);
  assert.equal(resumed.state.ledger.xp, 252);
  assert.equal(resumed.state.ledger.choices, 10);
  assert.equal(resumed.state.ledger.rewards.length, 252);
  assert.equal(resumed.consumedIds.length, 506);
  assert.equal(resumed.state.trace.filter(t => t.action === 'paused').length, 1);
});

test('ready, geometry, lock, queued hit and terminal reward compose identically after pause/partition', () => {
  const whole = actionContactReplay(config);
  const resumed = actionContactReplay(config, { pause: true, reverse: true, frameEnds: [0, .1, 1, 1.8, 2.2, 2.3] });
  assert.deepEqual(resumed.state.ledger, whole.state.ledger);
  assert.deepEqual(resumed.state.slot, whole.state.slot);
  assert.deepEqual(resumed.result, { outcome: 'victory', at: 2.3 });
  assert.equal(resumed.state.trace.find(t => t.id === 'too-early').action, 'not-ready-or-no-target');
  assert.equal(resumed.state.trace.find(t => t.action === 'started').contactT, .5);
  assert.equal(resumed.state.ledger.rewards[0].at, 2.3);
});

test('5.95 wall zero stops same-stage events, local children and the 6.05 future kill', () => {
  const result = defeatReplay({ reverse: true });
  assert.deepEqual(result.result, { outcome: 'defeat', at: 5.95 });
  assert.equal(result.state.ledger.coins, 45);
  assert.equal(result.state.ledger.rewards.length, 0);
  assert.equal(result.state.childAfterLock, false);
  assert.equal(result.local.length, 1);
  assert.equal(result.state.trace.some(t => t.action === 'must-not-run'), false);
  assert.equal(result.consumedIds.includes('player-kill'), false);
});

test('same-time final kill commits reward before a legitimate old wall hit locks defeat', () => {
  const result = defeatReplay({ simultaneous: true, reverse: true });
  assert.deepEqual(result.result, { outcome: 'defeat', at: 5.95 });
  assert.equal(result.state.ledger.coins, 70);
  assert.equal(result.state.ledger.rewards.length, 1);
  assert.equal(result.state.ledger.wallHp, 0);
});

test('old wall projectile is settled before victory and an old pet projectile cannot damage the wall', () => {
  const result = oldWallReplay();
  assert.deepEqual(result.state.trace.filter(t => t.action === 'victory-guard').map(t => t.accepted), [false, true]);
  assert.deepEqual(result.result, { outcome: 'victory', at: 2 });
  assert.equal(result.state.ledger.coins, 70);
  assert.equal(result.state.ledger.wallHp, 2980);
  assert.equal(result.state.ledger.projectiles.find(p => p.id === 'old-pet').settled, false);
});
