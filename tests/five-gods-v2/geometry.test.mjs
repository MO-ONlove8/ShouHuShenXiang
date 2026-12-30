// PROTOTYPE - NOT FOR PRODUCTION
// Question: Do D320/G1 geometry and life-segment locks satisfy controlled boundaries?
// Date: 2026-12-07

import test from 'node:test';
import assert from 'node:assert/strict';
import {isAttackableTarget, resolveLockedTarget, sampleCircle, sortNearWall,
  firstMovingCrossSectionContact, sampleMovingCrossSection, firstPiercingTarget}
  from '../../prototypes/five-gods-v2/core/geometry.mjs';

const p = (x, y) => ({x, y});
const enemy = (originalId, birthOrder, x, y, overrides = {}) => ({
  originalId, lifeSegmentId: 1, birthOrder, position: p(x, y),
  alive: true, attackable: true, inBattlefield: true, ...overrides,
});
const ids = targets => targets.map(target => target.originalId);
const sweep = overrides => ({start: p(0, 0), end: p(10, 0),
  targetStart: p(5, 0), targetEnd: p(5, 0), halfWidth: 0.6, ...overrides});
const pierce = (targets, overrides = {}) => ({origin: p(0, 0), direction: p(1, 0),
  distance: 10, halfWidth: 0.6, targets, ...overrides});

test('circle includes its exact edge and excludes a point just outside', () => {
  // Arrange
  const targets = [enemy('outside', 1, 3.0001, 4), enemy('edge', 2, 3, 4), enemy('center', 3, 0, 0)];
  // Act
  const result = sampleCircle({center: p(0, 0), radius: 5, targets});
  // Assert
  assert.deepEqual(ids(result), ['center', 'edge']);
  assert.equal(targets[0].originalId, 'outside');
});

test('circle freezes event-time membership and sorts equal distances by birth after permutations', () => {
  // Arrange
  const early = enemy('early', 1, 0, -2);
  const late = enemy('late', 8, 0, 2);
  const entry = enemy('later-entry', 3, 9, 0);
  const orders = [[late, early, entry], [entry, early, late], new Set([late, entry, early])];
  // Act
  const samples = orders.map(targets => sampleCircle({center: p(0, 0), radius: 2, targets, limit: 1}));
  early.position = p(9, 0);
  entry.position = p(1, 0);
  const nextSample = sampleCircle({center: p(0, 0), radius: 2, targets: [late, early, entry], limit: 1});
  // Assert
  for (const result of samples) assert.deepEqual(ids(result), ['early']);
  assert.deepEqual(ids(nextSample), ['later-entry']);
});

test('circle clips the battlefield without recentering or compensating area', () => {
  // Arrange
  const bounds = {minX: 0, maxX: 10, minY: 0, maxY: 10};
  const targets = [enemy('outside-world', 1, -1, 0), enemy('world-edge', 2, 0, 0), enemy('too-far', 3, 2, 0)];
  // Act
  const result = sampleCircle({center: p(-1, 0), radius: 2, targets, bounds});
  // Assert
  assert.deepEqual(ids(result), ['world-edge']);
});

test('near-wall order is ground distance then original birth for shuffled containers', () => {
  // Arrange
  const targets = [enemy('tie-late', 9, 100, 2), enemy('far', 0, 0, 3),
    enemy('tie-early', 2, 0, 2), enemy('near', 8, 1000, 1)];
  const wall = {point: p(0, 0), normal: p(0, 4)};
  // Act
  const a = sortNearWall({targets, wall});
  const b = sortNearWall({targets: new Set([...targets].reverse()), wall});
  // Assert
  assert.deepEqual(ids(a), ['near', 'tie-early', 'tie-late', 'far']);
  assert.deepEqual(ids(b), ids(a));
});

test('sampling rejects dead downed departed and unattackable targets but retains immune ones', () => {
  // Arrange
  const targets = [enemy('dead', 1, 0, 0, {alive: false}), enemy('downed', 2, 0, 0, {downed: true}),
    enemy('departed', 3, 0, 0, {inBattlefield: false}), enemy('untargetable', 4, 0, 0, {attackable: false}),
    enemy('immune', 5, 0, 0, {damageImmune: true, attachmentImmune: true, superArmor: true, resistance: 1})];
  // Act
  const result = sampleCircle({center: p(0, 0), radius: 0, targets});
  // Assert
  assert.deepEqual(ids(result), ['immune']);
  assert.equal(isAttackableTarget(null), false);
  assert.equal(isAttackableTarget({...targets[4], attackable: undefined}), false);
});

test('original-ID exclusions preserve hit history across new life segments without mutation', () => {
  // Arrange
  const excluded = new Set(['old-victim']);
  const targets = [enemy('old-victim', 1, 0, 0, {lifeSegmentId: 2}), enemy('new-victim', 2, 1, 0)];
  // Act
  const result = sampleCircle({center: p(0, 0), radius: 5, targets, excludeIds: excluded});
  // Assert
  assert.deepEqual(ids(result), ['new-victim']);
  assert.deepEqual([...excluded], ['old-victim']);
});

test('locked target resolves the original identity even when another enemy crosses its position', () => {
  // Arrange
  const original = enemy('original', 2, 5, 0);
  const other = enemy('crossing', 1, 5, 0);
  const lock = {originalId: 'original', lifeSegmentId: 1};
  // Act
  const result = resolveLockedTarget(lock, [other, original]);
  // Assert
  assert.equal(result, original);
});

test('downed target invalidates a lock and revival does not restore its old life segment', () => {
  // Arrange
  const lock = {originalId: 'original', lifeSegmentId: 1};
  const target = enemy('original', 1, 5, 0);
  // Act
  const initial = resolveLockedTarget(lock, [target]);
  target.downed = true;
  const downed = resolveLockedTarget(lock, [target]);
  target.downed = false;
  target.lifeSegmentId = 2;
  const revived = resolveLockedTarget(lock, [target]);
  const newLock = resolveLockedTarget({originalId: 'original', lifeSegmentId: 2}, [target]);
  // Assert
  assert.equal(initial, target);
  assert.equal(downed, null);
  assert.equal(revived, null);
  assert.equal(newLock, target);
});

test('target loss returns null while damage and attachment immunity and armor keep a lock legal', () => {
  // Arrange
  const lock = {originalId: 'original', lifeSegmentId: 1};
  const immune = enemy('original', 1, 0, 0, {damageImmune: true, attachmentImmune: true, superArmor: true});
  // Act
  const cases = [{alive: false}, {attackable: false}, {inBattlefield: false}, {downed: true}]
    .map(state => resolveLockedTarget(lock, [{...immune, ...state}]));
  // Assert
  assert.equal(resolveLockedTarget(lock, [immune]), immune);
  assert.deepEqual(cases, [null, null, null, null]);
  assert.equal(resolveLockedTarget(lock, []), null);
});

test('continuous cross-section hits an enemy passed between separated frame endpoints', () => {
  // Arrange
  const input = sweep({});
  // Act
  const hit = firstMovingCrossSectionContact(input);
  // Assert
  assert.equal(hit.t, 0.5);
  assert.deepEqual(hit.targetPoint, p(5, 0));
  assert.deepEqual(hit.crossSectionPoint, p(5, 0));
});

test('continuous cross-section includes lateral half-width 0.6 and excludes 0.6001', () => {
  // Arrange
  const edge = sweep({targetStart: p(5, 0.6), targetEnd: p(5, 0.6)});
  const outside = sweep({targetStart: p(5, 0.6001), targetEnd: p(5, 0.6001)});
  // Act
  const edgeHit = firstMovingCrossSectionContact(edge);
  const miss = firstMovingCrossSectionContact(outside);
  // Assert
  assert.equal(edgeHit.t, 0.5);
  assert.equal(edgeHit.lateralOffset, 0.6);
  assert.equal(miss, null);
});

test('continuous sweep solves both skill movement and the enemy linear path', () => {
  // Arrange
  const input = sweep({targetStart: p(8, 2), targetEnd: p(2, -2), halfWidth: 0.1});
  // Act
  const hit = firstMovingCrossSectionContact(input);
  // Assert
  assert.equal(hit.t, 0.5);
  assert.deepEqual(hit.targetPoint, p(5, 0));
});

test('same longitudinal speed allows first lateral entry halfway through an interval', () => {
  // Arrange
  const input = sweep({targetStart: p(0, 1.2), targetEnd: p(10, 0), halfWidth: 0.6});
  // Act
  const hit = firstMovingCrossSectionContact(input);
  // Assert
  assert.equal(hit.t, 0.5);
  assert.deepEqual(hit.targetPoint, p(5, 0.6));
});

test('same-speed lateral pass through the whole width is detected with both endpoints outside', () => {
  // Arrange
  const input = sweep({targetStart: p(0, -2), targetEnd: p(10, 2), halfWidth: 1});
  // Act
  const hit = firstMovingCrossSectionContact(input);
  // Assert
  assert.equal(hit.t, 0.25);
  assert.equal(hit.lateralOffset, -1);
});

test('same-speed longitudinal separation has no contact and adds no forward body length', () => {
  // Arrange
  const input = sweep({targetStart: p(1, 0), targetEnd: p(11, 0), halfWidth: 5});
  // Act
  const hit = firstMovingCrossSectionContact(input);
  // Assert
  assert.equal(hit, null);
});

test('moving sweep includes the starting and ending cross-sections', () => {
  // Arrange
  const atStart = sweep({targetStart: p(0, 0.6), targetEnd: p(0, 0.6)});
  const atEnd = sweep({targetStart: p(10, -0.6), targetEnd: p(10, -0.6)});
  // Act
  const first = firstMovingCrossSectionContact(atStart);
  const last = firstMovingCrossSectionContact(atEnd);
  // Assert
  assert.equal(first.t, 0);
  assert.equal(last.t, 1);
});

test('zero-length cross-section uses the supplied facing and still detects lateral motion', () => {
  // Arrange
  const input = sweep({start: p(2, 3), end: p(2, 3), fallbackDirection: p(1, 0),
    targetStart: p(2, 1), targetEnd: p(2, 5), halfWidth: 1});
  // Act
  const hit = firstMovingCrossSectionContact(input);
  // Assert
  assert.equal(hit.t, 0.25);
  assert.deepEqual(hit.crossSectionPoint, p(2, 3));
  assert.deepEqual(hit.targetPoint, p(2, 2));
});

test('batch sweep orders contacts by time then birth independently of input order', () => {
  // Arrange
  const motion = (id, birth, x) => ({...enemy(id, birth, x, 0), start: p(x, 0), end: p(x, 0)});
  const targets = [motion('tie-late', 9, 5), motion('first', 8, 2), motion('tie-early', 1, 5)];
  const input = {start: p(0, 0), end: p(10, 0), halfWidth: 0.6};
  // Act
  const a = sampleMovingCrossSection({...input, targets});
  const b = sampleMovingCrossSection({...input, targets: new Set([...targets].reverse())});
  // Assert
  assert.deepEqual(a.map(hit => hit.target.originalId), ['first', 'tie-early', 'tie-late']);
  assert.deepEqual(b.map(hit => hit.target.originalId), a.map(hit => hit.target.originalId));
  assert.deepEqual(a.map(hit => hit.t), [0.2, 0.5, 0.5]);
});

test('batch sweep honors per-instance original-ID history after revival', () => {
  // Arrange
  const target = {...enemy('already-hit', 1, 5, 0, {lifeSegmentId: 2}), start: p(5, 0), end: p(5, 0)};
  const excluded = new Set(['already-hit']);
  // Act
  const hits = sampleMovingCrossSection({start: p(0, 0), end: p(10, 0), halfWidth: 0.6,
    targets: [target], excludeIds: excluded});
  // Assert
  assert.deepEqual(hits, []);
  assert.deepEqual([...excluded], ['already-hit']);
});

test('ice continuation includes 0.6 lateral distance and rejects 0.6001', () => {
  // Arrange
  const edge = enemy('edge', 2, 5, 0.6);
  const outside = enemy('outside', 1, 1, 0.6001);
  // Act
  const hit = firstPiercingTarget(pierce([outside, edge]));
  // Assert
  assert.equal(hit.target, edge);
  assert.equal(hit.distance, 5);
  assert.equal(firstPiercingTarget(pierce([outside])), null);
});

test('ice continuation checks zero projection, excludes the original victim and never hits behind', () => {
  // Arrange
  const original = enemy('original', 0, 0, 0);
  const overlappingLate = enemy('overlap-late', 3, 0, 0);
  const overlappingEarly = enemy('overlap-early', 2, 0, 0);
  const behind = enemy('behind', 1, -0.0001, 0);
  const targets = [original, behind, overlappingLate, overlappingEarly];
  // Act
  const hit = firstPiercingTarget(pierce(targets, {distance: 0, excludeIds: new Set(['original'])}));
  const reversed = firstPiercingTarget(pierce([...targets].reverse(), {distance: 0, excludeIds: new Set(['original'])}));
  // Assert
  assert.equal(hit.target, overlappingEarly);
  assert.equal(reversed.target, overlappingEarly);
  assert.equal(hit.distance, 0);
  assert.equal(firstPiercingTarget(pierce([behind])), null);
});

test('ice continuation selects earliest longitudinal distance before birth and includes its end', () => {
  // Arrange
  const farther = enemy('farther', 0, 9, 0);
  const nearest = enemy('nearest', 9, 2, 0.5);
  const endpoint = enemy('endpoint', 1, 10, 0);
  // Act
  const hit = firstPiercingTarget(pierce([farther, nearest, endpoint]));
  const last = firstPiercingTarget(pierce([endpoint]));
  // Assert
  assert.equal(hit.target, nearest);
  assert.equal(last.target, endpoint);
});

test('ice width and zero-direction fallback are caller inputs instead of fixed gameplay values', () => {
  // Arrange
  const target = enemy('along-facing', 1, 0.7, 4);
  const input = pierce([target], {direction: p(0, 0), fallbackDirection: p(0, 1), halfWidth: 0.7});
  // Act
  const wide = firstPiercingTarget(input);
  const narrow = firstPiercingTarget({...input, halfWidth: 0.6});
  // Assert
  assert.equal(wide.target, target);
  assert.equal(wide.distance, 4);
  assert.equal(narrow, null);
});

test('invalid geometry and ambiguous ordering are rejected without producing NaN contacts', () => {
  // Arrange
  const a = enemy('a', 1, 0, 0);
  const b = enemy('b', 1, 1, 0);
  // Act / Assert
  assert.throws(() => sampleCircle({center: p(0, 0), radius: -1, targets: []}), RangeError);
  assert.throws(() => firstMovingCrossSectionContact(sweep({halfWidth: NaN})), TypeError);
  assert.throws(() => firstMovingCrossSectionContact(sweep({start: p(0, 0), end: p(0, 0), fallbackDirection: p(0, 0)})), RangeError);
  assert.throws(() => firstPiercingTarget(pierce([], {distance: -1})), RangeError);
  assert.throws(() => sampleCircle({center: p(0, 0), radius: 5, targets: [a, b]}), RangeError);
  assert.throws(() => resolveLockedTarget({originalId: 'a', lifeSegmentId: 1}, [a, {...a}]), RangeError);
});

test('overflowing lateral velocity is rejected instead of returning a NaN contact', () => {
  // Arrange — each point is finite, but their lateral difference is not.
  const input = sweep({targetStart: p(0, Number.MAX_VALUE), targetEnd: p(0, -Number.MAX_VALUE)});
  // Act / Assert
  assert.throws(() => firstMovingCrossSectionContact(input), TypeError);
});
