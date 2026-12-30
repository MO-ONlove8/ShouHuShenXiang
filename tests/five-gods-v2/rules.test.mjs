// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig, summonCost, summonSpend, xpThreshold, choiceCount, attackBase, spawnPlan } from '../../prototypes/five-gods-v2/core/rules.mjs';
import { smallConfig } from './fixtures.mjs';

test('data validation clones/freezes input and rejects malformed totals, identities and timing', () => {
  const input = smallConfig();
  const config = validateConfig(input);
  input.rules.initial_coins = 999;
  assert.equal(config.rules.initial_coins, 45);
  assert.throws(() => { config.waves[0].batches[0].enemies.push('unit'); }, TypeError);
  for (const mutate of [
    c => { c.rules.original_enemy_count++; }, c => { c.gods.wind.attack_interval_s = 0; },
    c => { c.enemies.unit.resistances.wind = 1.1; }, c => { c.waves[0].batches[1].at_s = 0; },
    c => { c.waves[0].batches[0].enemies[0] = 'unknown'; }, c => { c.rules.wall_hp = Infinity; },
  ]) {
    const bad = smallConfig(); mutate(bad);
    assert.throws(() => validateConfig(bad));
  }
});

test('summon costs agree with an independent recurrence across band boundaries', () => {
  const config = validateConfig(smallConfig());
  let cost = 10, spend = 0;
  for (let n = 1; n <= 100; n++) {
    if (n > 1) cost += 5 * Math.ceil(n / 6);
    spend += cost;
    assert.equal(summonCost(config, n), cost);
    assert.equal(summonSpend(config, n), spend);
  }
  assert.deepEqual([29, 30, 31, 32].map(n => summonSpend(config, n)), [4870, 5325, 5810, 6325]);
  assert.equal(summonSpend(config, 0), 0);
  assert.throws(() => summonCost(config, 0));
  assert.throws(() => summonSpend(config, 1.5));
  assert.throws(() => summonCost(config, Number.MAX_SAFE_INTEGER), /unsafe integer/);
  assert.throws(() => summonSpend(config, Number.MAX_SAFE_INTEGER), /unsafe integer/);
});

test('XP crossings and tier attacks use the current curves', () => {
  const config = validateConfig(smallConfig());
  assert.deepEqual([0, 5, 6, 12, 34, 71, 125, 202].map(x => choiceCount(config, x)), [0, 0, 1, 1, 3, 6, 8, 11]);
  assert.deepEqual([1, 2, 3].map(n => xpThreshold(config, n)), [6, 14, 24]);
  assert.deepEqual([1, 2, 3, 4, 5].map(n => attackBase(config, n)), [10, 20, 35.2, 54.208, 71.55456]);
  assert.equal(attackBase(config, 2, 5), 30);
  assert.throws(() => attackBase(config, 6));
});

test('future spawn plan identities are unique and preserve relative times', () => {
  const config = validateConfig(smallConfig());
  const plan = spawnPlan(config, 'run');
  assert.equal(new Set(plan.map(p => p.id)).size, 2);
  assert.deepEqual(plan.map(p => [p.at_s, p.birth_order, p.x, p.wall_distance]), [[0, 1, 50, 100], [6.25, 2, 50, 100]]);
});

test('maximum-safe XP is classified without overflowing the next threshold', () => {
  const config = validateConfig(smallConfig());
  const n = choiceCount(config, Number.MAX_SAFE_INTEGER);
  const rank = BigInt(n), xp = BigInt(Number.MAX_SAFE_INTEGER);
  assert.ok(rank * (rank + 5n) <= xp);
  assert.ok((rank + 1n) * (rank + 6n) > xp);
});
