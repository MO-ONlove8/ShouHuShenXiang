// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import {ProjectileField, firstCrossSectionCircleContact, pursuit} from '../../prototypes/five-gods-v2/core/projectiles.mjs';

const p = (x, y) => ({x, y});
const bounds = {minX: 0, maxX: 100, minY: 0, maxY: 100};
const enemy = (id, order, start, end = start, extra = {}) => ({originalId: id, lifeSegmentId: 1,
  birthOrder: order, alive: true, attackable: true, inBattlefield: true, start, end, ...extra});
const tracking = (extra = {}) => ({id: 'shot', kind: 'wind', sourceId: 'unit:1', spawnOrder: 1,
  bornAt: 0, origin: p(0, 0), targetId: 'enemy', lifeSegmentId: 1, speed: 10, facing: p(1, 0), ...extra});
const line = (extra = {}) => ({id: 'line', kind: 'fire_dragon', sourceId: 'unit:2', spawnOrder: 2,
  bornAt: 0, origin: p(0, 0), direction: p(1, 0), speed: 10, halfWidth: 0.6, ...extra});
const field = () => new ProjectileField({bounds});

test('tracking travels at speed before hitting only its locked target and ignores a crossing enemy', () => {
  // Arrange
  const f = field(); f.addTracking(tracking());
  const targets = [enemy('crossing', 0, p(1, 0)), enemy('enemy', 1, p(10, 0))];
  // Act
  const before = f.snapshot();
  const contacts = f.predictContacts({from: 0, to: 2, targets});
  const queryState = f.snapshot();
  f.advanceTo(0.5, {targets});
  // Assert
  assert.deepEqual(queryState, before);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].targetId, 'enemy');
  assert.equal(contacts[0].time, 1);
  assert.deepEqual(f.get('shot').position, p(5, 0));
  assert.deepEqual(f.get('shot').hitIds, []);
});

test('tracking commits a life-specific contact once and lightning can continue from its real impact point', () => {
  // Arrange
  const f = field(); f.addTracking(tracking({kind: 'thunder'}));
  const targets = [enemy('enemy', 1, p(10, 0))];
  const contact = f.predictContacts({from: 0, to: 1, targets})[0];
  f.advanceTo(1, {targets});
  // Act
  const wrong = f.consumeContact({...contact, targetId: 'other'});
  const hit = f.consumeContact({...contact, contact});
  const second = f.consumeContact({...contact, contact});
  const retarget = f.retargetTracking({projectileId: 'shot', targetId: 'next', lifeSegmentId: 2, time: 1});
  const nextTargets = [enemy('next', 2, p(15, 0), p(15, 0), {lifeSegmentId: 2})];
  const next = f.predictContacts({from: 1, to: 2, targets: nextTargets})[0];
  // Assert
  assert.equal(wrong.reason, 'wrong_lock');
  assert.equal(hit.accepted, true);
  assert.equal(second.accepted, false);
  assert.equal(retarget.accepted, true);
  assert.deepEqual(f.get('shot').position, p(10, 0));
  assert.deepEqual(f.get('shot').hitIds, ['enemy']);
  assert.equal(next.time, 1.5);
  assert.equal(f.retargetTracking({projectileId: 'shot', targetId: 'enemy', lifeSegmentId: 3, time: 1}).accepted, false);
});

test('dead downed departed or replaced-life locks terminate permanently across revival', () => {
  // Arrange
  for (const state of [{alive: false}, {downed: true}, {inBattlefield: false}, {attackable: false}, {lifeSegmentId: 2}]) {
    const f = field(); f.addTracking(tracking());
    // Act
    f.advanceTo(0.1, {targets: [enemy('enemy', 1, p(10, 0), p(10, 0), state)]});
    const saved = f.snapshot();
    f.advanceTo(1, {targets: [enemy('enemy', 1, p(10, 0))]});
    // Assert
    assert.equal(f.get('shot').endReason, 'target_invalid');
    assert.deepEqual(f.get('shot').position, saved.instances[0].position);
    assert.deepEqual(f.predictContacts({from: 1, to: 2, targets: [enemy('enemy', 1, p(10, 0))]}), []);
  }
});

test('damage immunity attachment immunity and armor do not cancel a live locked projectile', () => {
  // Arrange
  const f = field(); f.addTracking(tracking());
  const target = enemy('enemy', 1, p(10, 0), p(10, 0), {damageImmune: true, attachmentImmune: true, superArmor: true});
  // Act
  const contacts = f.predictContacts({from: 0, to: 1, targets: [target]});
  f.advanceTo(0.5, {targets: [target]});
  // Assert
  assert.equal(contacts[0].time, 1);
  assert.equal(f.get('shot').endedAt, null);
});

test('diagonal constant-velocity pure pursuit agrees with independent RK4 current-point steering', t => {
  // Arrange — this is an external numerical oracle, not an interception solver.
  const speed = 4, velocity = p(1, 0.75), start = p(0, 10), horizon = 4;
  const f = field(); f.addTracking(tracking({speed}));
  const targetEnd = p(start.x + velocity.x * horizon, start.y + velocity.y * horizon);
  const atTarget = at => p(start.x + velocity.x * at, start.y + velocity.y * at);
  const derivative = (position, at) => {
    const target = atTarget(at), dx = target.x - position.x, dy = target.y - position.y, r = Math.hypot(dx, dy);
    return p(speed * dx / r, speed * dy / r);
  };
  let position = p(0, 0), numericContact = null, numericAtOne = null;
  const step = 0.00002;
  // Act
  for (let i = 0; i < horizon / step; i++) {
    const time = i * step, target = atTarget(time);
    if (Math.hypot(target.x - position.x, target.y - position.y) <= speed * step) { numericContact = time; break; }
    const k1 = derivative(position, time);
    const k2 = derivative(p(position.x + k1.x * step / 2, position.y + k1.y * step / 2), time + step / 2);
    const k3 = derivative(p(position.x + k2.x * step / 2, position.y + k2.y * step / 2), time + step / 2);
    const k4 = derivative(p(position.x + k3.x * step, position.y + k3.y * step), time + step);
    position = p(position.x + step * (k1.x + 2 * k2.x + 2 * k3.x + k4.x) / 6,
      position.y + step * (k1.y + 2 * k2.y + 2 * k3.y + k4.y) / 6);
    if (i === 49999) numericAtOne = {...position};
  }
  const predicted = f.predictContacts({from: 0, to: horizon, targets: [enemy('enemy', 1, start, targetEnd)]})[0];
  f.advanceTo(1, {targets: [enemy('enemy', 1, start, atTarget(1))]});
  // Assert
  assert.ok(numericContact !== null);
  assert.ok(Math.abs(predicted.time - numericContact) < 0.00005, `${predicted.time} vs RK4 ${numericContact}`);
  assert.ok(Math.hypot(f.get('shot').position.x - numericAtOne.x, f.get('shot').position.y - numericAtOne.y) < 1e-8);
  // Constant-direction lead interception reaches sooner; do not conflate it with pursuit.
  const interception = (15 + Math.sqrt(225 + 4 * (16 - 1.5625) * 100)) / (2 * (16 - 1.5625));
  assert.ok(Math.abs((speed * interception) ** 2 - Math.hypot(...Object.values(atTarget(interception))) ** 2) < 1e-8);
  assert.ok(predicted.time > interception + 0.05);
  t.diagnostic(JSON.stringify({purePursuit: predicted.time, rk4: numericContact, leadInterception: interception,
    rk4Step: step, partialPositionError: Math.hypot(f.get('shot').position.x - numericAtOne.x, f.get('shot').position.y - numericAtOne.y)}));
});

test('same-speed collinear target moving toward a tracking projectile still has a finite contact', () => {
  // Arrange
  const f = field(); f.addTracking(tracking({speed: 10}));
  // Act
  const hit = f.predictContacts({from: 0, to: 1, targets: [enemy('enemy', 1, p(10, 0), p(0, 0))]})[0];
  // Assert
  assert.equal(hit.time, 0.5);
  assert.deepEqual(hit.point, p(5, 0));
});

test('cross-section sweeps full interval with 0.6 closed edge and birth-order ties independent of input order', () => {
  // Arrange
  const f = field(); f.addCrossSection(line());
  const targets = [enemy('late', 9, p(5, 0)), enemy('outside', 0, p(1, 0.6001)), enemy('early', 1, p(5, 0.6))];
  // Act
  const before = f.snapshot(), a = f.predictContacts({from: 0, to: 1, targets});
  const b = f.predictContacts({from: 0, to: 1, targets: [...targets].reverse()});
  // Assert
  assert.deepEqual(a.map(hit => [hit.targetId, hit.time]), [['early', 0.5], ['late', 0.5]]);
  assert.deepEqual(b, a);
  assert.deepEqual(f.snapshot(), before);
});

test('cross-section sees lateral movement when relative longitudinal velocity is zero', () => {
  // Arrange
  const f = field(); f.addCrossSection(line());
  // Act
  const contacts = f.predictContacts({from: 0, to: 1, targets: [enemy('sideways', 1, p(0, 1.2), p(10, 0))]});
  // Assert
  assert.equal(contacts[0].time, 0.5);
  assert.deepEqual(contacts[0].point, p(5, 0.6));
});

test('cross-section hits an original enemy once even after leaving reentering and revival', () => {
  // Arrange
  const f = field(); f.addCrossSection(line());
  const targets = [enemy('enemy', 1, p(5, 0))];
  const contact = f.predictContacts({from: 0, to: 1, targets})[0];
  f.advanceTo(contact.time, {targets});
  f.consumeContact({...contact, contact});
  // Act
  const later = f.predictContacts({from: 0.5, to: 2, targets: [enemy('enemy', 1, p(10, 0), p(10, 0), {lifeSegmentId: 2})]});
  // Assert
  assert.deepEqual(later, []);
  assert.deepEqual(f.get('line').hitIds, ['enemy']);
});

test('boundary endpoint contacts still commit even though later contacts and interaction window are closed', () => {
  // Arrange
  const f = field(); f.addCrossSection(line({origin: p(90, 0)}));
  const targets = [enemy('edge', 1, p(100, 0)), enemy('beyond', 2, p(101, 0))];
  const contacts = f.predictContacts({from: 0, to: 2, targets});
  // Act
  f.advanceTo(1, {targets});
  const result = f.consumeContact({...contacts[0], contact: contacts[0]});
  // Assert
  assert.deepEqual(contacts.map(hit => hit.targetId), ['edge']);
  assert.equal(f.get('line').endAt, 1);
  assert.equal(f.get('line').endReason, 'boundary');
  assert.equal(result.accepted, true);
});

test('zero-distance ice first hit uses facing and continuation checks overlapping different IDs but never behind', () => {
  // Arrange
  const f = field(); f.addTracking(tracking({kind: 'ice', origin: p(50, 50), facing: p(0, 1)}));
  const targets = [enemy('enemy', 1, p(50, 50))];
  const contact = f.predictContacts({from: 0, to: 0, targets})[0];
  f.advanceTo(0, {targets}); f.consumeContact({...contact, contact});
  // Act
  const continuation = f.continueIce({projectileId: 'shot', time: 0, speed: 10, halfWidth: 0.6});
  const other = [enemy('enemy', 1, p(50, 50)), enemy('behind', 0, p(50, 49.999)),
    enemy('late', 3, p(50, 50)), enemy('early', 2, p(50, 50))];
  const contacts = f.predictContacts({from: 0, to: 1, targets: other});
  const accepted = f.consumeContact({...contacts[0], contact: contacts[0]});
  // Assert
  assert.equal(continuation.accepted, true);
  assert.deepEqual(continuation.projectile.direction, p(0, 1));
  assert.equal(continuation.projectile.halfWidth, 0.6);
  assert.deepEqual(contacts.map(hit => [hit.targetId, hit.time]), [['early', 0]]);
  assert.equal(accepted.accepted, true);
  assert.equal(f.get('shot').endReason, 'hit_limit');
  assert.deepEqual(f.get('shot').hitIds, ['enemy', 'early']);
});

test('JSON restoration preserves moving position lock terminal state and per-original history', () => {
  // Arrange
  const f = field(); f.addTracking(tracking()); f.addCrossSection(line());
  f.advanceTo(0.2, {targets: [enemy('enemy', 1, p(10, 0))]});
  const saved = JSON.parse(JSON.stringify(f.snapshot()));
  const restored = ProjectileField.restore(saved);
  const targets = [enemy('enemy', 1, p(10, 0))];
  // Act
  const originalHits = f.predictContacts({from: 0.2, to: 1, targets});
  const restoredHits = restored.predictContacts({from: 0.2, to: 1, targets});
  // Assert
  assert.deepEqual(restored.snapshot(), saved);
  assert.deepEqual(restoredHits, originalHits);
  restored.get('line').hitIds.push('fake');
  assert.deepEqual(restored.get('line').hitIds, []);
});

test('cross-section circle intersection uses the current transverse line and catches tangency between frames', () => {
  // Arrange
  const base = {start: p(0, 0), end: p(10, 0), direction: p(1, 0), halfWidth: 1, center: p(5, 2), radius: 1};
  // Act
  const tangent = firstCrossSectionCircleContact(base);
  const outside = firstCrossSectionCircleContact({...base, center: p(5, 2.0001)});
  const noTail = firstCrossSectionCircleContact({...base, start: p(10, 0), end: p(10, 0), center: p(5, 0)});
  // Assert
  assert.equal(tangent, 0.5);
  assert.equal(outside, null);
  assert.equal(noTail, null);
});

test('nearly collinear equal-speed pursuit retains a finite curve rather than subtracting away the lateral offset', () => {
  // Arrange — hypot rounds to 10, so distance+x0 naively loses its positive term.
  const origin = p(50, 50), start = p(40, 50.00000001), end = p(60, 50.00000001);
  // Act
  const result = pursuit(origin, start, end, 10, 2, p(-1, 0));
  // Assert
  assert.equal(result.contactAfter, null);
  assert.ok(Number.isFinite(result.position.x) && Number.isFinite(result.position.y));
  assert.ok(result.position.x <= end.x);
});

test('a tracking contact without a prediction ticket cannot be committed before the projectile arrives', () => {
  // Arrange
  const f = field(); f.addTracking(tracking());
  f.advanceTo(0.1, {targets: [enemy('enemy', 1, p(10, 0))]});
  const before = f.snapshot();
  // Act
  const result = f.consumeContact({projectileId: 'shot', targetId: 'enemy', lifeSegmentId: 1, time: 0.1});
  // Assert
  assert.deepEqual(result, {accepted: false, reason: 'not_arrived'});
  assert.deepEqual(f.snapshot(), before);
});
