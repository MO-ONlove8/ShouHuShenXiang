// PROTOTYPE - NOT FOR PRODUCTION
// H1 controlled summon/merge cases; no complete gameplay or balance conclusion.

import test from 'node:test';
import assert from 'node:assert/strict';
import {Roster} from '../../prototypes/five-gods-v2/core/roster.mjs';
import {SeededRng} from '../../prototypes/five-gods-v2/core/rng.mjs';
import {summonCost} from '../../prototypes/five-gods-v2/core/rules.mjs';

function config(overrides = {}) {
  return {rules: {initial_coins: 45, initial_capacity: 5, max_capacity: 14,
    max_merge_tier: 5, summon_first_cost: 10, summon_cost_step: 5, summon_cost_band: 6, ...overrides},
  gods: Object.fromEntries(['wind', 'thunder', 'water', 'fire', 'ice'].map(god => [god,
    {attack_interval_s: god === 'thunder' ? 1.2 : god === 'ice' ? 1.7 : 1.5}]))};
}

function runConfig(overrides = {}) {
  return {schema_version: 1, summon: {god_order: ['wind', 'thunder', 'water', 'fire', 'ice'],
    preferred_weight: 30, other_weight: 17.5, pity_miss_limit: 7,
    capacity_growth_probability: 0.2, ...overrides}};
}

class ScriptedRng {
  draws = 0;
  constructor(values = [], fallback = 0) { this.values = values; this.fallback = fallback; }
  next() { return this.values[this.draws++] ?? this.fallback; }
}

function setup({rng = new SeededRng({seed: 7}), battle = config(), run = runConfig(), preference = 'wind'} = {}) {
  return {roster: new Roster({config: battle, runConfig: run, rng, preference}), rng, battle, run};
}

function summon(roster, index, overrides = {}) {
  return roster.summon({coins: 1000000, now: 0, commandId: `summon:${index}`, ...overrides});
}

// Normal first/third same-god pair under zero-valued god draws; the protected
// second success remains a different god and stays as an unrelated unit.
function firstThirdPair(roster, targetAt = 0) {
  const source = summon(roster, 1).unit;
  const untouched = summon(roster, 2).unit;
  const target = summon(roster, 3, {now: targetAt}).unit;
  assert.notEqual(source.god, untouched.god);
  assert.equal(source.god, target.god);
  return {source, target, untouched};
}

test('initial 45 coins buy exactly three summons costing 10 15 20 and insufficient attempt has no effects', () => {
  // Arrange
  const {roster, rng} = setup({rng: new ScriptedRng([], 0.99)});
  let coins = 45;
  // Act
  const results = [1, 2, 3].map(index => { const result = summon(roster, index, {coins}); coins -= result.cost; return result; });
  const state = roster.snapshot(), draws = rng.draws;
  const denied = summon(roster, 4, {coins});
  // Assert
  assert.equal(roster.capacity, 5);
  assert.deepEqual(results.map(result => result.cost), [10, 15, 20]);
  assert.equal(coins, 0);
  assert.deepEqual(denied, {accepted: false, reason: 'insufficient_coins'});
  assert.deepEqual(roster.snapshot(), state);
  assert.equal(rng.draws, draws);
  assert.equal(Object.hasOwn(state, 'coins'), false);
  assert.equal(Object.hasOwn(state, 'rng'), false);
});

test('ordinary god buckets implement preferred 30 and each other 17.5 including exact thresholds', () => {
  // Arrange — water preference makes stable bucket edges .175/.35/.65/.825.
  const samples = [0, 0.174999, 0.175, 0.349999, 0.35, 0.649999, 0.65, 0.824999, 0.825, 0.999999];
  // Act
  const gods = samples.map(value => {
    const {roster} = setup({preference: 'water', rng: new ScriptedRng([value, 0, 0.99])});
    return summon(roster, 1).unit.god;
  });
  // Assert
  assert.deepEqual(gods, ['wind', 'wind', 'thunder', 'thunder', 'water', 'water', 'fire', 'fire', 'ice', 'ice']);
});

test('first two successful draws differ and ordinary draws can repeat the preference from the third onward', () => {
  // Arrange
  const {roster} = setup({rng: new ScriptedRng([], 0)});
  // Act
  const results = [1, 2, 3, 4].map(index => summon(roster, index));
  // Assert
  assert.deepEqual(results.map(result => result.unit.god), ['wind', 'thunder', 'wind', 'wind']);
  assert.deepEqual(results.map(result => result.guaranteed), [false, false, false, false]);
  assert.deepEqual(results.map(result => result.diversityProtected), [false, true, false, false]);
  assert.equal(roster.snapshot().pityMisses, 0);
});

test('seven successful misses force the eighth preference and a forbidden attempt cannot consume pity or RNG', () => {
  // Arrange — max-capacity fixture bypasses growth rolls and has eight free slots.
  const {roster, rng} = setup({battle: config({initial_capacity: 14}), rng: new ScriptedRng([], 0.99)});
  for (let index = 1; index <= 7; index++) summon(roster, index);
  const before = roster.snapshot(), draws = rng.draws;
  // Act
  const denied = summon(roster, 8, {coins: 0});
  const afterDenied = roster.snapshot();
  const forced = summon(roster, 8);
  // Assert
  assert.equal(before.pityMisses, 7);
  assert.equal(denied.accepted, false);
  assert.deepEqual(afterDenied, before);
  assert.equal(forced.unit.god, 'wind');
  assert.equal(forced.guaranteed, true);
  assert.equal(forced.cost, 55);
  assert.equal(roster.summonCount, 8);
  assert.equal(roster.snapshot().pityMisses, 0);
  assert.equal(rng.draws, draws + 1); // Forced god and capacity fourteen require only a slot draw.
});

test('an early preferred summon and a new roster reset only their own miss streak', () => {
  // Arrange — each ordinary max-capacity summon uses god then slot.
  const rng = new ScriptedRng([0.99, 0, 0.99, 0, 0.1, 0, 0.99, 0]);
  const {roster} = setup({rng, battle: config({initial_capacity: 14})});
  // Act
  [1, 2, 3].forEach(index => summon(roster, index));
  const afterPreference = roster.snapshot().pityMisses;
  summon(roster, 4);
  const fresh = setup().roster;
  // Assert
  assert.equal(afterPreference, 0);
  assert.equal(roster.snapshot().pityMisses, 1);
  assert.equal(fresh.snapshot().pityMisses, 0);
});

test('slot draw chooses uniformly indexed old free slots and never places into the just-added slot', () => {
  // Arrange
  const {roster} = setup({rng: new ScriptedRng([0, 0.99, 0.1])});
  // Act
  const result = summon(roster, 1);
  // Assert
  assert.equal(result.unit.slot, 4);
  assert.equal(result.capacityBefore, 5);
  assert.equal(result.capacityAfter, 6);
  assert.equal(roster.units.some(unit => unit.slot === 5), false);
});

test('capacity grows on a roll below 0.2 but not at its exact boundary', () => {
  // Arrange
  const inside = setup({rng: new ScriptedRng([0, 0, 0.199999])}).roster;
  const edge = setup({rng: new ScriptedRng([0, 0, 0.2])}).roster;
  // Act
  summon(inside, 1);
  summon(edge, 1);
  // Assert
  assert.equal(inside.capacity, 6);
  assert.equal(edge.capacity, 5);
});

test('filling the last free slot still rolls expansion while a full forbidden attempt has zero side effects', () => {
  // Arrange
  const rng = new ScriptedRng(Array.from({length: 5}, (_, index) => [0, 0, index === 4 ? 0.1 : 0.9]).flat());
  const {roster} = setup({rng});
  // Act
  for (let index = 1; index <= 5; index++) summon(roster, index);
  const full = setup({rng: new ScriptedRng([], 0.99)});
  for (let index = 1; index <= 5; index++) summon(full.roster, index);
  const before = full.roster.snapshot(), draws = full.rng.draws;
  const denied = summon(full.roster, 6);
  // Assert
  assert.equal(roster.units.length, 5);
  assert.equal(roster.capacity, 6);
  assert.equal(rng.draws, 15);
  assert.deepEqual(denied, {accepted: false, reason: 'full'});
  assert.deepEqual(full.roster.snapshot(), before);
  assert.equal(full.rng.draws, draws);
});

test('capacity fourteen still summons into vacancies but skips expansion random and compensation', () => {
  // Arrange
  const {roster, rng} = setup({battle: config({initial_capacity: 14}), rng: new ScriptedRng([], 0)});
  // Act
  const result = summon(roster, 1);
  // Assert
  assert.equal(result.accepted, true);
  assert.equal(result.capacityAfter, 14);
  assert.equal(result.cost, 10);
  assert.equal(rng.draws, 2);
});

test('new summons wait their complete god-specific attack interval and snapshots are copies', () => {
  // Arrange
  const {roster} = setup({preference: 'thunder', rng: new ScriptedRng([0.31, 0, 0.9])});
  // Act
  const result = summon(roster, 1, {now: 4});
  const view = roster.units;
  view[0].tier = 5;
  view[0].bodyReadiness.remaining = 0;
  const body = roster.bodyReadiness(result.unit.id);
  body.advanceTo(5.2);
  // Assert
  assert.equal(result.unit.god, 'thunder');
  assert.equal(result.unit.bodyReadiness.duration, 1.2);
  assert.equal(result.unit.bodyReadiness.remaining, 1.2);
  assert.equal(result.unit.bodyReadiness.now, 4);
  assert.equal(roster.units[0].tier, 1);
  assert.equal(body.ready, true);
  assert.equal(roster.bodyReadiness('missing'), null);
});

test('legal merge keeps target slot and only its progress with a fresh identity and cancellation metadata', () => {
  // Arrange
  const {roster, rng, battle} = setup({rng: new ScriptedRng([], 0)});
  const {source, target, untouched} = firstThirdPair(roster, 0.9);
  const sourceBody = roster.bodyReadiness(source.id), targetBody = roster.bodyReadiness(target.id);
  sourceBody.advanceTo(1.5);
  targetBody.advanceTo(1.5);
  const targetRemaining = targetBody.remaining, draws = rng.draws, capacity = roster.capacity;
  // Act
  const merged = roster.merge({sourceSlot: source.slot, targetSlot: target.slot, now: 1.5, commandId: 'merge:1'});
  // Assert
  assert.equal(merged.accepted, true);
  assert.equal(merged.unit.slot, target.slot);
  assert.equal(merged.unit.tier, 2);
  assert.equal(merged.unit.id, 'unit:4');
  assert.equal(merged.unit.spawnOrder, 4);
  assert.equal(merged.unit.bodyReadiness.remaining, targetRemaining);
  assert.equal(merged.unit.bodyReadiness.remaining > 0, true);
  assert.deepEqual(merged.cancelledUnstartedUnitIds, [source.id, target.id]);
  assert.equal(roster.bodyReadiness(source.id), null);
  assert.equal(roster.bodyReadiness(target.id), null);
  assert.equal(roster.units.length, 2);
  assert.deepEqual(roster.units.find(unit => unit.id === untouched.id), untouched);
  assert.equal(roster.capacity, capacity);
  assert.equal(roster.summonCount, 3);
  assert.equal(summonCost(battle, roster.summonCount + 1), 25);
  assert.equal(rng.draws, draws);
});

test('a ready target transfers one ready and the same-time consume guard survives merge', () => {
  // Arrange
  const {roster} = setup({rng: new ScriptedRng([], 0)});
  const {source: a, target: b} = firstThirdPair(roster);
  roster.bodyReadiness(b.id).advanceTo(1.5);
  // Act
  const result = roster.merge({sourceSlot: a.slot, targetSlot: b.slot, now: 1.5, commandId: 'ready-merge'});
  const body = roster.bodyReadiness(result.unit.id);
  const first = body.consume(1.5), second = body.consume(1.5);
  // Assert
  assert.equal(result.unit.bodyReadiness.remaining, 0);
  assert.equal(first, true);
  assert.equal(second, false);
});

test('merge cannot swap different gods move into empty slots merge itself or dismiss a source', () => {
  // Arrange
  const {roster, rng} = setup({rng: new ScriptedRng([0, 0, 0.9, 0.99, 0, 0.9])});
  const a = summon(roster, 1).unit, b = summon(roster, 2).unit;
  const before = roster.snapshot(), draws = rng.draws;
  // Act
  const results = [
    roster.merge({sourceSlot: a.slot, targetSlot: b.slot, now: 0, commandId: 'swap'}),
    roster.merge({sourceSlot: a.slot, targetSlot: 4, now: 0, commandId: 'move'}),
    roster.merge({sourceSlot: a.slot, targetSlot: a.slot, now: 0, commandId: 'self'}),
    roster.merge({sourceSlot: a.slot, targetSlot: -1, now: 0, commandId: 'dismiss'}),
  ];
  // Assert
  assert.deepEqual(results.map(result => result.reason), ['different_gods', 'empty_target', 'same_slot', 'invalid_slot']);
  assert.deepEqual(roster.snapshot(), before);
  assert.equal(rng.draws, draws);
  assert.equal(roster.move, undefined);
  assert.equal(roster.swap, undefined);
  assert.equal(roster.dismiss, undefined);
});

test('same god different tiers cannot merge and do not alter costs pity or RNG', () => {
  // Arrange
  const {roster, rng} = setup({rng: new ScriptedRng([], 0)});
  const {source: a, target: b} = firstThirdPair(roster);
  const mergedResult = roster.merge({sourceSlot: a.slot, targetSlot: b.slot, now: 0, commandId: 'merge-first'});
  assert.equal(mergedResult.accepted, true);
  const merged = mergedResult.unit;
  const c = summon(roster, 4).unit;
  const before = roster.snapshot(), draws = rng.draws;
  // Act
  const result = roster.merge({sourceSlot: c.slot, targetSlot: merged.slot, now: 0, commandId: 'bad-tier'});
  // Assert
  assert.deepEqual(result, {accepted: false, reason: 'different_tiers'});
  assert.deepEqual(roster.snapshot(), before);
  assert.equal(rng.draws, draws);
});

test('tiers one through four merge up to five and two tier-five units cannot merge', () => {
  // Arrange — first two gods differ; after that every ordinary draw is wind.
  // 33 total summons yield 32 wind ingredients plus the protected thunder.
  const {roster} = setup({rng: new ScriptedRng([], 0)});
  let merges = 0;
  // Act
  for (let index = 1; index <= 33; index++) {
    assert.equal(summon(roster, index).accepted, true);
    for (;;) {
      const units = roster.units;
      const first = units.find(unit => unit.tier < 5 && units.some(other => other.id !== unit.id && other.god === unit.god && other.tier === unit.tier));
      if (!first) break;
      const second = units.find(unit => unit.id !== first.id && unit.god === first.god && unit.tier === first.tier);
      assert.equal(roster.merge({sourceSlot: first.slot, targetSlot: second.slot, now: 0, commandId: `merge:${++merges}`}).accepted, true);
    }
  }
  const [a, b] = roster.units.filter(unit => unit.god === 'wind'), before = roster.snapshot();
  const result = roster.merge({sourceSlot: a.slot, targetSlot: b.slot, now: 0, commandId: 'tier-six'});
  // Assert
  assert.deepEqual(roster.units.filter(unit => unit.god === 'wind').map(unit => unit.tier), [5, 5]);
  assert.deepEqual(roster.units.filter(unit => unit.god === 'thunder').map(unit => unit.tier), [1]);
  assert.deepEqual(result, {accepted: false, reason: 'max_tier'});
  assert.deepEqual(roster.snapshot(), before);
  assert.equal(roster.summonCount, 33);
  assert.equal(roster.units.reduce((sum, unit) => sum + 2 ** (unit.tier - 1), 0), 33);
});

test('successful command replay is rejected without a second debit request random draw or unit', () => {
  // Arrange
  const {roster, rng} = setup({rng: new ScriptedRng([], 0)});
  summon(roster, 1);
  const before = roster.snapshot(), draws = rng.draws;
  // Act
  const duplicate = summon(roster, 1, {now: 1});
  // Assert
  assert.deepEqual(duplicate, {accepted: false, reason: 'duplicate_command'});
  assert.deepEqual(roster.snapshot(), before);
  assert.equal(rng.draws, draws);
  assert.equal(Object.hasOwn(duplicate, 'cost'), false);
});

test('session-owned RNG plus roster JSON restores exact future choices clocks and command idempotence', () => {
  // Arrange
  const {roster, rng, battle, run} = setup();
  summon(roster, 1);
  summon(roster, 2);
  const first = roster.units[0];
  roster.bodyReadiness(first.id).advanceTo(0.4);
  const rngSaved = JSON.parse(JSON.stringify(rng.snapshot()));
  const rosterSaved = JSON.parse(JSON.stringify(roster.snapshot()));
  const restoredRng = SeededRng.restore(rngSaved);
  const restored = Roster.restore(rosterSaved, {config: battle, runConfig: run, rng: restoredRng});
  // Act
  const restoreOnlyRngState = restoredRng.snapshot();
  const expected = summon(roster, 3, {now: 1});
  const actual = summon(restored, 3, {now: 1});
  const replay = summon(restored, 2, {now: 1});
  // Assert
  assert.deepEqual(restoreOnlyRngState, rngSaved);
  assert.deepEqual(actual, expected);
  assert.deepEqual(restored.snapshot(), roster.snapshot());
  assert.deepEqual(restoredRng.snapshot(), rng.snapshot());
  assert.deepEqual(replay, {accepted: false, reason: 'duplicate_command'});
});

test('time-travel commands are rejected without advancing current unit clocks or RNG', () => {
  // Arrange
  const {roster, rng} = setup({rng: new ScriptedRng([], 0)});
  const unit = summon(roster, 1).unit;
  roster.bodyReadiness(unit.id).advanceTo(3);
  const before = roster.snapshot(), draws = rng.draws;
  // Act
  const result = summon(roster, 2, {now: 2});
  // Assert
  assert.deepEqual(result, {accepted: false, reason: 'time_before_current_state'});
  assert.deepEqual(roster.snapshot(), before);
  assert.equal(rng.draws, draws);
});

test('corrupt snapshots and invalid random output fail explicitly without duplicating wallet or RNG state', () => {
  // Arrange
  const {roster, rng, battle, run} = setup();
  summon(roster, 1);
  const saved = roster.snapshot();
  const restore = value => Roster.restore(value, {config: battle, runConfig: run, rng});
  const badRandom = setup({rng: new ScriptedRng([], 1)}).roster;
  const beforeBad = badRandom.snapshot();
  // Act / Assert
  assert.throws(() => restore({...saved, capacity: 15}), RangeError);
  assert.throws(() => restore({...saved, pityMisses: 8}), RangeError);
  assert.throws(() => restore({...saved, summonCount: 2}), TypeError);
  assert.throws(() => restore({...saved, units: [{...saved.units[0], tier: 5}]}), TypeError);
  assert.throws(() => summon(badRandom, 1), RangeError);
  assert.deepEqual(badRandom.snapshot(), beforeBad);
});

test('growing from thirteen reaches fourteen and subsequent summons skip the growth draw', () => {
  // Arrange — controlled boundary capacity, not a normal new-run starting capacity.
  const {roster, rng} = setup({battle: config({initial_capacity: 13}), rng: new ScriptedRng([], 0)});
  // Act
  const first = summon(roster, 1), second = summon(roster, 2);
  // Assert
  assert.deepEqual([first.capacityBefore, first.capacityAfter, second.capacityAfter], [13, 14, 14]);
  assert.equal(rng.draws, 5); // 3 before max, 2 at max, never deferred growth.
});

test('a legal merge preserves nonpreferred misses and unrelated slots without any random roll', () => {
  // Arrange
  const {roster, rng} = setup({preference: 'ice', rng: new ScriptedRng([], 0)});
  const {source: a, target: b, untouched} = firstThirdPair(roster);
  const misses = roster.snapshot().pityMisses, draws = rng.draws;
  // Act
  const merged = roster.merge({sourceSlot: a.slot, targetSlot: b.slot, now: 0, commandId: 'preserve-misses'});
  // Assert
  assert.equal(merged.accepted, true);
  assert.equal(roster.snapshot().pityMisses, misses);
  assert.equal(misses, 3);
  assert.equal(rng.draws, draws);
  assert.deepEqual(roster.units.find(unit => unit.id === untouched.id), untouched);
  assert.equal(roster.units.some(unit => unit.slot === a.slot), false);
});

test('merge preserves target completion proportion when its current full interval differs', () => {
  // Arrange — controlled clock-change fixture, no card or buff implementation implied.
  const {roster} = setup({rng: new ScriptedRng([], 0)});
  const {source: a, target: b} = firstThirdPair(roster);
  roster.bodyReadiness(b.id).setDuration(3, 0).advanceTo(1.5);
  // Act
  const merged = roster.merge({sourceSlot: a.slot, targetSlot: b.slot, now: 1.5, commandId: 'different-interval'});
  // Assert
  assert.equal(merged.unit.bodyReadiness.duration, 1.5);
  assert.equal(merged.unit.bodyReadiness.remaining, 0.75);
});

test('JSON restore after a merge retains fresh identity target timing and both retired IDs', () => {
  // Arrange
  const rng = new SeededRng({seed: 1});
  const battle = config(), run = runConfig();
  const mixedRoster = setup({rng: new ScriptedRng([], 0)}).roster;
  const {source: a, target: b} = firstThirdPair(mixedRoster);
  const merged = mixedRoster.merge({sourceSlot: a.slot, targetSlot: b.slot, now: 0.75, commandId: 'restore-merge'});
  assert.equal(merged.accepted, true);
  const state = JSON.parse(JSON.stringify(mixedRoster.snapshot()));
  // Act
  const restored = Roster.restore(state, {config: battle, runConfig: run, rng});
  const duplicate = restored.merge({sourceSlot: a.slot, targetSlot: b.slot, now: 0.75, commandId: 'restore-merge'});
  // Assert
  assert.deepEqual(restored.snapshot(), state);
  assert.equal(restored.bodyReadiness(a.id), null);
  assert.equal(restored.bodyReadiness(b.id), null);
  assert.equal(restored.bodyReadiness(merged.unit.id).remaining, 0.75);
  assert.deepEqual(duplicate, {accepted: false, reason: 'duplicate_command'});
});

test('identical seeds reproduce a mixed summon merge and rejected-command trace exactly', () => {
  // Arrange
  const left = setup({rng: new SeededRng({seed: 92017})});
  const right = setup({rng: new SeededRng({seed: 92017})});
  const trace = ({roster}) => {
    const result = [];
    for (let step = 0; step < 40; step++) {
      result.push(summon(roster, step, {now: step}));
      const units = roster.units;
      const a = units.find(unit => unit.tier < 5 && units.some(other => other.id !== unit.id && other.god === unit.god && other.tier === unit.tier));
      if (a) {
        const b = units.find(unit => unit.id !== a.id && unit.god === a.god && unit.tier === a.tier);
        result.push(roster.merge({sourceSlot: a.slot, targetSlot: b.slot, now: step, commandId: `trace-merge:${step}`}));
      }
    }
    return result;
  };
  // Act
  const a = trace(left), b = trace(right);
  // Assert
  assert.deepEqual(a, b);
  assert.deepEqual(left.roster.snapshot(), right.roster.snapshot());
  assert.deepEqual(left.rng.snapshot(), right.rng.snapshot());
  assert.ok(a.some(result => result.sourceId));
});

test('rewarded expansion preserves summon merge conservation and its receipt stays idempotent after JSON restore', () => {
  // Arrange — full five-slot fixture uses ordinary successful summons and no natural growth.
  const {roster, rng, battle, run} = setup({run: runConfig({capacity_growth_probability: 0}), rng: new ScriptedRng([], 0)});
  for (let n = 1; n <= 5; n++) summon(roster, n);
  const before = roster.snapshot(), draws = rng.draws;
  // Act
  const result = roster.expand({receiptId:'expansion-receipt', now:2});
  const expanded = JSON.parse(JSON.stringify(roster.snapshot()));
  const restored = Roster.restore(expanded, {config:battle, runConfig:run, rng});
  const replay = restored.expand({receiptId:'expansion-receipt', now:2});
  // Assert
  assert.deepEqual(result, {accepted:true, capacityBefore:5, capacityAfter:7, gain:2});
  assert.deepEqual(expanded.units, before.units);
  assert.deepEqual(expanded.commands, before.commands);
  assert.equal(expanded.summonCount, before.summonCount);
  assert.equal(expanded.nextSpawnOrder, before.nextSpawnOrder);
  assert.equal(expanded.firstSummonGod, before.firstSummonGod);
  assert.equal(expanded.units.reduce((sum, unit) => sum + 2 ** (unit.tier - 1), 0), 5);
  assert.equal(rng.draws, draws);
  assert.equal(replay.reason, 'duplicate_receipt');
  assert.deepEqual(restored.snapshot(), expanded);
});

test('rewarded expansion rejects a timestamp before current unit clocks without changing any roster or RNG state', () => {
  // Arrange — the public component has already advanced beyond the callback timestamp.
  const {roster, rng} = setup({run: runConfig({capacity_growth_probability: 0}), rng: new ScriptedRng([], 0)});
  for (let n = 1; n <= 5; n++) summon(roster, n, {now:2});
  roster.bodyReadiness(roster.units[0].id).advanceTo(5);
  const before = roster.snapshot(), draws = rng.draws;
  // Act
  const result = roster.expand({receiptId:'late-old-time', now:4});
  // Assert
  assert.deepEqual(result, {accepted:false, reason:'time_before_current_state'});
  assert.deepEqual(roster.snapshot(), before);
  assert.equal(rng.draws, draws);
});

test('restoring rewarded capacity rejects a receipt whose awarded capacity is greater than the saved current capacity', () => {
  // Arrange — all receipt deltas are individually valid, but the historical award cannot exceed today's capacity.
  const {roster, rng, battle, run} = setup({run: runConfig({capacity_growth_probability: 0}), rng: new ScriptedRng([], 0)});
  for (let n = 1; n <= 5; n++) summon(roster, n);
  assert.equal(roster.expand({receiptId:'valid-award', now:2}).accepted, true);
  const saved = roster.snapshot();
  const contradictory = {...saved, expansions:[{...saved.expansions[0], before:9, after:11}]};
  // Act / Assert
  assert.throws(() => Roster.restore(contradictory, {config:battle, runConfig:run, rng}));
});

test('summon and merge cannot use a capacity award from a later timestamp', () => {
  // Arrange — five ordinary successes, then a later independent expansion.
  const {roster,rng}=setup({run:runConfig({capacity_growth_probability:0}),rng:new ScriptedRng([],0)});
  for(let n=1;n<=5;n++)summon(roster,n);
  assert.equal(roster.expand({receiptId:'future-award',now:2}).accepted,true);
  const before=roster.snapshot(),draws=rng.draws,wind=before.units.filter(u=>u.god==='wind');
  // Act / Assert — neither command may observe future capacity.
  assert.equal(summon(roster,6,{now:1}).reason,'time_before_current_state');
  assert.equal(roster.merge({sourceSlot:wind[0].slot,targetSlot:wind[1].slot,now:1,commandId:'old-merge'}).reason,'time_before_current_state');
  assert.deepEqual(roster.snapshot(),before);assert.equal(rng.draws,draws);
});
