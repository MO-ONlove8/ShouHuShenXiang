// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import {SynergyBook} from '../../prototypes/five-gods-v2/core/synergies.mjs';

const p = (x, y) => ({x, y});
const book = () => new SynergyBook({fireTickCoefficient: 0.35});
const vortex = (extra = {}) => ({id: 'vortex', spawnOrder: 1, sourceId: 'wind:1', bornAt: 0, endAt: 3,
  center: p(5, 0), radius: 1, attackSnapshot: 10, directLimit: 5,
  tickTimes: [0.5, 1, 1.5, 2, 2.5, 3], ...extra});
const dragon = (extra = {}) => ({id: 'dragon', kind: 'fire_dragon', spawnOrder: 2, sourceId: 'fire:1',
  bornAt: 0, endAt: 5, origin: p(0, 0), direction: p(1, 0), speed: 10, halfWidth: 0.6, attackSnapshot: 20, ...extra});
const phoenix = (extra = {}) => ({id: 'phoenix', kind: 'phoenix', spawnOrder: 3, sourceId: 'ice:1',
  bornAt: 0, endAt: 5, origin: p(0, 0), direction: p(1, 0), speed: 10, halfWidth: 1, attackSnapshot: 10, ...extra});
const thunder = (extra = {}) => ({id: 'thunder', spawnOrder: 4, sourceId: 'thunder:1', bornAt: 0, endAt: 1.4,
  attackSnapshot: 10, strikeTimes: [0.4, 0.9, 1.4], ...extra});

test('a true continuous dragon cross-section contact converts only future vortex ticks at .35 max snapshot', () => {
  // Arrange
  const b = book(); b.registerVortex(vortex()); b.registerCarrier(dragon());
  const before = b.snapshot();
  // Act
  const predicted = b.findFireContacts({from: 0, to: 1});
  const afterQuery = b.snapshot();
  const conversions = b.resolveFireContacts({from: 0, to: predicted[0].time});
  // Assert
  assert.deepEqual(afterQuery, before);
  assert.equal(predicted[0].time, 0.4);
  assert.equal(conversions[0].damagePerTick, 7);
  assert.deepEqual(b.get('vortex').tickTimes, before.instances[0].tickTimes);
  assert.deepEqual(b.get('vortex').settledTicks, []);
  assert.equal(b.get('vortex').spreadConsumed, true);
  assert.equal(b.get('dragon').endAt, 5);
  assert.equal(b.get('dragon').success.vortexId, 'vortex');
});

test('zero-attack vortex still exists and a positive dragon can create future fire damage', () => {
  // Arrange
  const b = book(); b.registerVortex(vortex({attackSnapshot: 0})); b.registerCarrier(dragon({attackSnapshot: 10}));
  // Act
  const [result] = b.resolveFireContacts({from: 0, to: 0.5});
  // Assert
  assert.equal(result.windAttack, 0);
  assert.equal(result.damagePerTick, 3.5);
});

test('one dragon consumes only one successful ignition and the dragon continues its path and independent hit history', () => {
  // Arrange
  const b = book(); b.registerCarrier(dragon({hitIds: ['old-victim']}));
  b.registerVortex(vortex()); b.registerVortex(vortex({id: 'later', center: p(10, 0), spawnOrder: 3}));
  // Act
  const result = b.resolveFireContacts({from: 0, to: 2});
  // Assert
  assert.equal(result.length, 1);
  assert.equal(result[0].vortexId, 'vortex');
  assert.equal(b.get('later').fire, null);
  assert.deepEqual(b.get('dragon').hitIds, ['old-victim']);
  assert.equal(b.get('dragon').speed, 10);
  assert.equal(b.get('dragon').endAt, 5);
});

test('an already-fire vortex is skipped without consuming a new dragon which may ignite a later vortex', () => {
  // Arrange
  const b = book(); b.registerVortex(vortex()); b.registerCarrier(dragon());
  b.resolveFireContacts({from: 0, to: 0.4});
  b.registerVortex(vortex({id: 'later', center: p(10, 0), spawnOrder: 3}));
  b.registerCarrier(dragon({id: 'new-dragon', spawnOrder: 4, bornAt: 0.4, attackSnapshot: 100}));
  // Act
  const results = b.resolveFireContacts({from: 0.4, to: 2});
  // Assert
  assert.equal(results.length, 1);
  assert.equal(results[0].vortexId, 'later');
  assert.equal(b.get('vortex').fire.damagePerTick, 7);
  assert.equal(b.get('vortex').fire.time, 0.4);
  assert.equal(b.get('later').fire.damagePerTick, 35);
});

test('same-time contacts pair by material appearance regardless of registration container order', () => {
  // Arrange
  const setup = reverse => {
    const b = book();
    const specs = [vortex({id: 'v2', spawnOrder: 2}), vortex({id: 'v4', spawnOrder: 4}),
      dragon({id: 'd1', spawnOrder: 1}), dragon({id: 'd3', spawnOrder: 3})];
    for (const spec of reverse ? specs.reverse() : specs) spec.kind ? b.registerCarrier(spec) : b.registerVortex(spec);
    return b;
  };
  // Act
  const first = setup(false).resolveFireContacts({from: 0, to: 1});
  const reverse = setup(true).resolveFireContacts({from: 0, to: 1});
  // Assert
  assert.deepEqual(first, reverse);
  assert.deepEqual(first.map(result => [result.dragonId, result.vortexId]), [['d1', 'v2'], ['d3', 'v4']]);
});

test('a first contact exactly at vortex end cannot ignite but the original final tick remains available', () => {
  // Arrange — cross-section arrives at x=5 exactly at t3 with a point-radius vortex.
  const b = book(); b.registerVortex(vortex({radius: 0}));
  b.registerCarrier(dragon({speed: 5 / 3}));
  // Act
  const results = b.resolveFireContacts({from: 0, to: 3});
  const finalTick = b.markVortexTick({vortexId: 'vortex', time: 3});
  // Assert
  assert.deepEqual(results, []);
  assert.equal(b.get('dragon').success, null);
  assert.equal(b.get('vortex').fire, null);
  assert.equal(finalTick, true);
  assert.equal(b.markVortexTick({vortexId: 'vortex', time: 3}), false);
});

test('a carrier end and a vortex with no remaining original tick both reject new ignition without wasting the chance', () => {
  // Arrange
  const endedDragon = book(); endedDragon.registerVortex(vortex({radius: 0, center: p(5, 0)}));
  endedDragon.registerCarrier(dragon({endAt: 0.5}));
  const noTicks = book(); noTicks.registerVortex(vortex({tickTimes: [0.25]}));
  noTicks.registerCarrier(dragon());
  noTicks.markVortexTick({vortexId: 'vortex', time: 0.25});
  // Act
  const a = endedDragon.resolveFireContacts({from: 0, to: 1});
  const b = noTicks.resolveFireContacts({from: 0, to: 1});
  // Assert
  assert.deepEqual(a, []); assert.deepEqual(b, []);
  assert.equal(endedDragon.get('dragon').success, null);
  assert.equal(noTicks.get('dragon').success, null);
});

test('contact at a still-unsettled tick converts that tick without re-running any previous tick', () => {
  // Arrange
  const b = book(); b.registerVortex(vortex({radius: 0, center: p(10, 0)})); b.registerCarrier(dragon());
  b.markVortexTick({vortexId: 'vortex', time: 0.5});
  // Act
  const result = b.resolveFireContacts({from: 0.5, to: 1});
  // Assert
  assert.equal(result[0].time, 1);
  assert.deepEqual(b.get('vortex').settledTicks, [0.5]);
  assert.equal(b.markVortexTick({vortexId: 'vortex', time: 1}), true);
});

test('fire transformation preserves five original target slots and prior fire-spread attempts', () => {
  // Arrange
  const b = book(); b.registerVortex(vortex()); b.registerCarrier(dragon());
  for (let index = 1; index <= 5; index++) b.registerVortexDirectHit({vortexId: 'vortex', targetId: `enemy:${index}`});
  b.consumeVortexSpread({vortexId: 'vortex', fireTargetIds: ['enemy:1', 'spread-only']});
  // Act
  b.resolveFireContacts({from: 0, to: 1});
  const sixth = b.registerVortexDirectHit({vortexId: 'vortex', targetId: 'enemy:6'});
  const oldFire = b.consumeVortexFireAttempt({vortexId: 'vortex', targetId: 'enemy:1'});
  const newFire = b.consumeVortexFireAttempt({vortexId: 'vortex', targetId: 'enemy:2'});
  // Assert
  assert.deepEqual(sixth, {accepted: false, reason: 'direct_limit'});
  assert.equal(b.get('vortex').directIds.length, 5);
  assert.equal(oldFire, false);
  assert.equal(newFire, true);
  assert.equal(b.consumeVortexFireAttempt({vortexId: 'vortex', targetId: 'enemy:2'}), false);
  assert.equal(b.consumeVortexSpread({vortexId: 'vortex'}), false);
  assert.ok(b.get('vortex').fireAttemptIds.includes('spread-only'));
});

test('fire transformation cancels an unused spread but gives no new spread or damage event itself', () => {
  // Arrange
  const b = book(); b.registerVortex(vortex()); b.registerCarrier(dragon());
  // Act
  const [record] = b.resolveFireContacts({from: 0, to: 0.4});
  // Assert
  assert.equal(b.consumeVortexSpread({vortexId: 'vortex', fireTargetIds: ['new']}), false);
  assert.deepEqual(b.get('vortex').fireAttemptIds, []);
  assert.equal(Object.hasOwn(record, 'targets'), false);
  assert.equal(Object.hasOwn(record, 'extraBurst'), false);
});

test('only an actual lightning strike probes a currently present phoenix cross-section', () => {
  // Arrange
  const b = book(); b.registerThunder(thunder()); b.registerCarrier(phoenix());
  // Act
  const warning = b.probeThunder({thunderId: 'thunder', center: p(2, 0), radius: 2, time: 0.2});
  const actual = b.probeThunder({thunderId: 'thunder', center: p(4, 0), radius: 0, time: 0.4});
  // Assert
  assert.deepEqual(warning, []);
  assert.equal(actual.length, 1);
  assert.equal(actual[0].kind, 'thunder_phoenix');
  assert.equal(b.get('thunder').success.phoenixId, 'phoenix');
});

test('ice balls and a phoenix visual trail cannot receive lightning and no-match uses no successful chance', () => {
  // Arrange
  const b = book(); b.registerThunder(thunder());
  b.registerCarrier(phoenix({id: 'ball', kind: 'ice_ball'})); b.registerCarrier(phoenix());
  // Act
  const trail = b.probeThunder({thunderId: 'thunder', center: p(1, 0), radius: 0, time: 0.4});
  const later = b.probeThunder({thunderId: 'thunder', center: p(9, 0), radius: 0, time: 0.9});
  // Assert
  assert.deepEqual(trail, []);
  assert.equal(later[0].phoenixId, 'phoenix');
  assert.equal(b.get('ball').success, null);
});

test('the third actual lightning at group end can enhance a live phoenix but not one at its own end', () => {
  // Arrange
  const b = book(); b.registerThunder(thunder());
  b.registerCarrier(phoenix({id: 'ending', endAt: 1.4, spawnOrder: 1}));
  b.registerCarrier(phoenix({id: 'live', spawnOrder: 2}));
  // Act
  const result = b.probeThunder({thunderId: 'thunder', center: p(14, 0), radius: 0, time: 1.4});
  // Assert
  assert.equal(result[0].phoenixId, 'live');
  assert.equal(b.get('ending').success, null);
});

test('one lightning group enhances only one phoenix and an already-enhanced phoenix is skipped by another group', () => {
  // Arrange
  const b = book(); b.registerThunder(thunder()); b.registerThunder(thunder({id: 'other', spawnOrder: 6}));
  b.registerCarrier(phoenix({id: 'early', spawnOrder: 1})); b.registerCarrier(phoenix({id: 'late', spawnOrder: 2}));
  b.recordCarrierHit({carrierId: 'early', targetId: 'already-iced'});
  // Act
  const first = b.probeThunder({thunderId: 'thunder', center: p(4, 0), radius: 0, time: 0.4});
  const repeat = b.probeThunder({thunderId: 'thunder', center: p(9, 0), radius: 0, time: 0.9});
  const second = b.probeThunder({thunderId: 'other', center: p(4, 0), radius: 0, time: 0.4});
  // Assert
  assert.equal(first[0].phoenixId, 'early');
  assert.deepEqual(first[0].priorHitIds, ['already-iced']);
  assert.deepEqual(repeat, []);
  assert.equal(second[0].phoenixId, 'late');
  assert.deepEqual(b.get('early').hitIds, ['already-iced']);
});

test('a repeated no-match lightning event is idempotent and does not hit a phoenix registered afterward', () => {
  // Arrange
  const b = book(); b.registerThunder(thunder());
  b.probeThunder({thunderId: 'thunder', center: p(4, 0), radius: 1, time: 0.4});
  b.registerCarrier(phoenix());
  // Act
  const replay = b.probeThunder({thunderId: 'thunder', center: p(4, 0), radius: 1, time: 0.4});
  const nextStrike = b.probeThunder({thunderId: 'thunder', center: p(9, 0), radius: 1, time: 0.9});
  // Assert
  assert.deepEqual(replay, []);
  assert.equal(nextStrike.length, 1);
});

test('JSON restore preserves successful chances direct IDs propagation history and probe idempotence', () => {
  // Arrange
  const b = book(); b.registerVortex(vortex()); b.registerCarrier(dragon());
  b.registerThunder(thunder()); b.registerCarrier(phoenix());
  b.registerVortexDirectHit({vortexId: 'vortex', targetId: 'old'});
  b.consumeVortexSpread({vortexId: 'vortex', fireTargetIds: ['old']});
  b.resolveFireContacts({from: 0, to: 0.4});
  b.markVortexTick({vortexId: 'vortex', time: 0.5});
  b.probeThunder({thunderId: 'thunder', center: p(4, 0), radius: 0, time: 0.4});
  const saved = JSON.parse(JSON.stringify(b.snapshot()));
  // Act
  const restored = SynergyBook.restore(saved);
  const fireReplay = restored.resolveFireContacts({from: 0.4, to: 0.9});
  const thunderReplay = restored.probeThunder({thunderId: 'thunder', center: p(9, 0), radius: 0, time: 0.9});
  // Assert
  assert.deepEqual(fireReplay, []); assert.deepEqual(thunderReplay, []);
  assert.equal(restored.consumeVortexFireAttempt({vortexId: 'vortex', targetId: 'old'}), false);
  assert.deepEqual(restored.get('vortex').directIds, ['old']);
  assert.equal(restored.get('vortex').fire.damagePerTick, 7);
  restored.get('vortex').directIds.push('fake');
  assert.deepEqual(restored.get('vortex').directIds, ['old']);
});
