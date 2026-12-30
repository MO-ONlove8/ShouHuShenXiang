// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import { WaveDirector } from '../../prototypes/five-gods-v2/core/waves.mjs';
import { spawnPlan, validateConfig } from '../../prototypes/five-gods-v2/core/rules.mjs';
import { smallConfig } from './fixtures.mjs';

function setup() {
  const input = smallConfig();
  input.rules.original_enemy_count = 4;
  input.waves.push({ wave: 2, boss: null, batches: [{ at_s: 0, enemies: ['unit'] }, { at_s: 10, enemies: ['unit'] }] });
  const config = validateConfig(input), plan = spawnPlan(config, 'waves');
  return { config, plan, director: new WaveDirector({ config, plan }) };
}

test('temporary empty field never skips future batches and clear opens next wave at its actual start', () => {
  const { director, plan } = setup();
  const first = director.start();
  director.markSpawned(plan[0].id);
  assert.equal(director.consider({ now: 5, round: 0, targets: [] }), null);
  director.markSpawned(plan[1].id);
  const second = director.consider({ now: 6.25, round: 0, targets: [] });
  assert.equal(first.deadline, 50);
  assert.equal(second.reason, 'cleared');
  assert.deepEqual(second.spawns.map(row => row.time), [6.25, 16.25]);
  assert.equal(second.round, 1);
  assert.equal(second.deadline, null);
});

test('alive or downed enemies in any opened wave block early advance, but the 50 second boundary retains them', () => {
  for (const status of ['alive', 'pending_revive']) {
    const { director, plan } = setup(); director.start();
    director.markSpawned(plan[0].id); director.markSpawned(plan[1].id);
    assert.equal(director.consider({ now: 30, round: 0, targets: [{ status }] }), null);
    const next = director.consider({ now: 50, round: 0, targets: [{ status }] });
    assert.equal(next.at, 50); assert.equal(next.reason, 'interval');
  }
});

test('simultaneous clear and deadline cannot open twice, and a stale deadline cannot advance the new wave', () => {
  const { director, plan } = setup(); director.start();
  plan.slice(0,2).forEach(row => director.markSpawned(row.id));
  assert.equal(director.consider({ now: 50, round: 0, targets: [] }).wave, 2);
  assert.equal(director.consider({ now: 50, round: 0, expectedWave: 1, targets: [] }), null);
  assert.equal(director.start({ now: 50 }), null);
  assert.equal(director.consider({ now: 1000, round: 0, targets: [] }), null);
});

test('wave and spawn ledgers round-trip through JSON without duplicate birth slots', () => {
  const { director, plan, config } = setup(); director.start(); director.markSpawned(plan[0].id);
  const restored = WaveDirector.restore(JSON.parse(JSON.stringify(director.snapshot())), { plan, config });
  assert.equal(restored.markSpawned(plan[0].id), false);
  assert.deepEqual(restored.snapshot(), director.snapshot());
  assert.throws(() => restored.markSpawned('unknown'));
  const bad = director.snapshot(); bad.spawnedIds.push(plan[2].id);
  assert.throws(() => WaveDirector.restore(bad, { plan, config }));
});
