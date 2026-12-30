// PROTOTYPE - NOT FOR PRODUCTION
// Tests cover ready-slot mechanics; complete skills and battle acceptance remain external.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadinessSlot, AUTO_START_LAYERS, compareAutoStarts } from '../../prototypes/five-gods-v2/core/readiness.mjs';

const close = (actual, expected, tolerance = 1e-12) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} expected ${expected}`);

for (const [god, duration] of [['thunder', 1.2], ['wind', 1.5], ['water', 1.5], ['fire', 1.5], ['ice', 1.7]]) {
  test(`${god} first body attack waits its full externally supplied ${duration}s interval`, () => {
    // Arrange
    const slot = new ReadinessSlot({ id: god, duration });
    assert.equal(slot.ready, false);
    assert.equal(slot.progress, 0);
    // Act
    slot.advanceTo(duration - 0.000001);
    assert.equal(slot.ready, false);
    assert.ok(slot.remaining > 0);
    slot.advanceTo(duration);
    // Assert
    assert.equal(slot.ready, true);
    assert.equal(slot.remaining, 0);
  });
}

test('an empty field stores one ready and successful initiation immediately restarts a full cooldown', () => {
  // Arrange — caller intentionally does not consume while there is no legal target.
  const slot = new ReadinessSlot({ id: 'core', duration: 7 });
  slot.advanceTo(100);
  // Act
  const first = slot.consume(100);
  const again = slot.consume(100);
  slot.advanceTo(106.99);
  // Assert
  assert.equal(first, true);
  assert.equal(again, false);
  assert.equal(slot.ready, false);
  close(slot.remaining, 0.01);
  assert.equal(slot.consume(107), true);
  assert.equal(slot.remaining, 7);
});

test('a premature consume fails without starting a new cooldown', () => {
  // Arrange
  const slot = new ReadinessSlot({ id: 'early', duration: 7 });
  // Act
  const accepted = slot.consume(3);
  // Assert
  assert.equal(accepted, false);
  assert.equal(slot.remaining, 4);
  close(slot.progress, 3 / 7);
});

test('frequency increase and removal preserve 60 percent interval completion', () => {
  // Arrange
  const slot = new ReadinessSlot({ id: 'attack', duration: 10 });
  slot.advanceTo(6);
  // Act
  slot.setDuration(5, 6);
  const faster = slot.snapshot();
  slot.setDuration(10, 6);
  // Assert
  close(1 - faster.remaining / faster.duration, 0.6);
  assert.equal(faster.remaining, 2);
  close(slot.progress, 0.6);
  assert.equal(slot.remaining, 4);
  slot.advanceTo(10);
  assert.equal(slot.ready, true);
});

test('a merged slot inherits target fraction and a ready source contributes no extra initiation', () => {
  // Arrange
  const target = new ReadinessSlot({ id: 'target', duration: 10 });
  const source = new ReadinessSlot({ id: 'source', duration: 2 });
  const merged = new ReadinessSlot({ id: 'merged', duration: 20, now: 6 });
  target.advanceTo(6);
  source.advanceTo(6);
  // Act
  merged.inheritProgress(target, 6);
  // Assert
  assert.equal(source.ready, true);
  close(merged.progress, 0.6);
  assert.equal(merged.remaining, 8);
  assert.equal(merged.consume(6), false);
  assert.equal(merged.consume(14), true);
  assert.equal(merged.remaining, 20);
});

test('two water handler fixtures read current R and end at W1 6.3s and W2 7s', () => {
  // Arrange — caller supplies the approved cooldown and reduction factor.
  const first = new ReadinessSlot({ id: 'W1', duration: 7 });
  const second = new ReadinessSlot({ id: 'W2', duration: 7 });
  first.advanceTo(7);
  second.advanceTo(7);
  const actors = [
    { id: 'W2', layer: AUTO_START_LAYERS.WATER_FUNCTION, spawnOrder: 2, own: second, other: first },
    { id: 'W1', layer: AUTO_START_LAYERS.WATER_FUNCTION, spawnOrder: 1, own: first, other: second },
  ];
  const casts = [];
  // Act
  for (const actor of actors.sort(compareAutoStarts)) {
    if (actor.own.ready) {
      actor.other.reduceRemaining(0.9, 7);
      if (actor.own.consume(7)) casts.push(actor.id);
    }
  }
  // Assert
  assert.deepEqual(casts, ['W1', 'W2']);
  close(first.remaining, 6.3);
  assert.equal(second.remaining, 7);
  assert.equal(first.consume(7), false);
  assert.equal(second.consume(7), false);
});

test('two water reductions multiply positive R10 to 8.1 and small R0.001 to 0.00081', () => {
  // Arrange
  const normal = new ReadinessSlot({ id: 'normal', duration: 10 });
  const small = new ReadinessSlot({ id: 'small', duration: 0.001 });
  // Act
  for (const slot of [normal, small]) slot.reduceRemaining(0.9).reduceRemaining(0.9);
  // Assert
  close(normal.remaining, 8.1);
  close(small.remaining, 0.00081, 1e-18);
  assert.equal(small.ready, false);
  small.advanceTo(0.0008099999);
  assert.ok(small.remaining > 0);
  assert.equal(small.ready, false);
});

test('reducing R0 does not bank a discount against the next cooldown', () => {
  // Arrange
  const slot = new ReadinessSlot({ id: 'water', duration: 7 });
  slot.advanceTo(7);
  // Act
  slot.reduceRemaining(0.9).reduceRemaining(0.9);
  const accepted = slot.consume(7);
  // Assert
  assert.equal(accepted, true);
  assert.equal(slot.remaining, 7);
  assert.equal(slot.progress, 0);
});

test('positive tiny remainder stays unready even if informational progress rounds to one', () => {
  // Arrange
  const slot = ReadinessSlot.restore({ version: 1, id: 'tiny', duration: 1, remaining: 1e-30, now: 0, lastConsumedAt: null });
  const merged = new ReadinessSlot({ id: 'merged', duration: 4 });
  // Act
  assert.equal(slot.progress, 1);
  slot.setDuration(2);
  merged.inheritProgress(slot);
  // Assert
  assert.equal(slot.ready, false);
  assert.equal(merged.ready, false);
  assert.equal(slot.remaining, 2e-30);
  assert.equal(merged.remaining, 4e-30);
  assert.equal(merged.consume(0), false);
});

test('underflowing a positive remainder fails instead of declaring ready', () => {
  // Arrange
  const slot = ReadinessSlot.restore({ version: 1, id: 'tiny', duration: 1, remaining: Number.MIN_VALUE, now: 0, lastConsumedAt: null });
  // Act / Assert
  assert.throws(() => slot.reduceRemaining(0.1), /underflow/);
  assert.equal(slot.ready, false);
  assert.equal(slot.remaining, Number.MIN_VALUE);
  assert.throws(() => slot.setDuration(0.1), /represented/);
  assert.equal(slot.duration, 1);
});

test('same slot cannot consume twice at one real time even if externally inherited ready is restored', () => {
  // Arrange
  const slot = new ReadinessSlot({ id: 'slot', duration: 1 });
  slot.consume(1);
  const saved = slot.snapshot();
  saved.remaining = 0;
  saved.anchor = { time: saved.now, remaining: 0 };
  const restored = ReadinessSlot.restore(JSON.parse(JSON.stringify(saved)));
  // Act
  const accepted = restored.consume(1);
  // Assert
  assert.equal(accepted, false);
  assert.equal(restored.ready, true);
  assert.equal(restored.consume(2), true);
});

test('inheriting another ready fraction cannot erase this slots same-time consumption ledger', () => {
  // Arrange
  const slot = new ReadinessSlot({ id: 'slot', duration: 1 });
  const donor = new ReadinessSlot({ id: 'target', duration: 1 });
  slot.consume(1);
  donor.advanceTo(1);
  // Act
  slot.inheritProgress(donor, 1);
  // Assert
  assert.equal(slot.ready, true);
  assert.equal(slot.consume(1), false);
});

test('automatic starts sort by global water-core-damage-body-pet layers then generation then stable id', () => {
  // Arrange
  const actors = [
    { id: 'pet', layer: AUTO_START_LAYERS.PET_START, spawnOrder: 0 },
    { id: 'body', layer: AUTO_START_LAYERS.BODY_ATTACK, spawnOrder: 0 },
    { id: 'damage', layer: AUTO_START_LAYERS.DAMAGE_SKILL, spawnOrder: 0 },
    { id: 'core', layer: AUTO_START_LAYERS.CORE, spawnOrder: 0 },
    { id: 'water-later', layer: AUTO_START_LAYERS.WATER_FUNCTION, spawnOrder: 2 },
    { id: 'water-b', layer: AUTO_START_LAYERS.WATER_FUNCTION, spawnOrder: 1 },
    { id: 'water-a', layer: AUTO_START_LAYERS.WATER_FUNCTION, spawnOrder: 1 },
  ];
  // Act
  const sorted = [...actors].sort(compareAutoStarts);
  const reversed = [...actors].reverse().sort(compareAutoStarts);
  // Assert
  assert.deepEqual(sorted.map(({ id }) => id), ['water-a', 'water-b', 'water-later', 'core', 'damage', 'body', 'pet']);
  assert.deepEqual(sorted, reversed);
});

test('zero negative nonfinite durations and backward clocks are rejected', () => {
  // Arrange
  const slot = new ReadinessSlot({ id: 'slot', duration: 7, now: 2 });
  // Act / Assert
  for (const duration of [0, -1, NaN, Infinity]) {
    assert.throws(() => new ReadinessSlot({ id: 'invalid', duration }), /duration/);
    assert.throws(() => slot.setDuration(duration), /duration/);
  }
  for (const factor of [0, -1, 1.1, NaN, Infinity]) assert.throws(() => slot.reduceRemaining(factor), /factor/);
  assert.throws(() => slot.advanceTo(1), /backwards/);
  assert.throws(() => slot.advanceTo(NaN), /now/);
  assert.throws(() => new ReadinessSlot({ id: '', duration: 1 }), /id/);
  assert.throws(() => compareAutoStarts({ id: 'bad', layer: 5, spawnOrder: 0 }, { id: 'good', layer: 0, spawnOrder: 0 }), /layer/);
});

test('JSON restoration preserves the remaining interval and rejects malformed state', () => {
  // Arrange
  const slot = new ReadinessSlot({ id: 'restore', duration: 10 });
  slot.advanceTo(6);
  slot.reduceRemaining(0.9);
  const saved = JSON.parse(JSON.stringify(slot.snapshot()));
  // Act
  const restored = ReadinessSlot.restore(saved);
  restored.advanceTo(7);
  // Assert
  close(restored.remaining, 2.6);
  assert.equal(restored.ready, false);
  for (const change of [{ remaining: -1 }, { remaining: 11 }, { remaining: NaN }, { lastConsumedAt: 7 }, { version: 2 }]) {
    assert.throws(() => ReadinessSlot.restore({ ...saved, ...change }));
  }
});

for (const duration of [1.5, 1.7, 6, 7, 12]) {
  test(`${duration}s readiness ends identically after one jump or twenty clock advances`, () => {
    // Arrange
    const direct = new ReadinessSlot({ id: 'slot', duration });
    const stepped = new ReadinessSlot({ id: 'slot', duration });
    // Act
    direct.advanceTo(duration);
    for (let index = 1; index <= 20; index += 1) stepped.advanceTo(duration * index / 20);
    // Assert
    assert.equal(stepped.ready, true);
    assert.equal(stepped.remaining, 0);
    assert.deepEqual(stepped.snapshot(), direct.snapshot());
  });
}

test('restoring after each fractional clock advance retains the original readiness anchor', () => {
  // Arrange
  const direct = new ReadinessSlot({ id: 'slot', duration: 1.5 });
  let restoredEachStep = new ReadinessSlot({ id: 'slot', duration: 1.5 });
  // Act
  direct.advanceTo(1.5);
  for (let index = 1; index <= 20; index += 1) {
    restoredEachStep.advanceTo(1.5 * index / 20);
    restoredEachStep = ReadinessSlot.restore(JSON.parse(JSON.stringify(restoredEachStep.snapshot())));
  }
  // Assert
  assert.equal(restoredEachStep.ready, true);
  assert.deepEqual(restoredEachStep.snapshot(), direct.snapshot());
});

test('changing duration reanchors the future expiry without swallowing a positive pre-expiry remainder', () => {
  // Arrange
  const slot = new ReadinessSlot({ id: 'changed', duration: 10 });
  slot.setDuration(1.5, 6);
  const dueAt = slot.now + slot.remaining;
  // Act
  slot.advanceTo(dueAt - Number.EPSILON * 4);
  assert.ok(slot.remaining > 0);
  assert.equal(slot.ready, false);
  slot.advanceTo(dueAt);
  // Assert
  assert.equal(slot.remaining, 0);
  assert.equal(slot.ready, true);
});

test('reduction and inheritance reanchor the cooldown and persist unchanged through fragmented time', () => {
  // Arrange
  const make = () => {
    const target = new ReadinessSlot({ id: 'target', duration: 10 });
    target.advanceTo(6);
    target.reduceRemaining(0.9);
    const merged = new ReadinessSlot({ id: 'merged', duration: 7, now: 6 });
    merged.inheritProgress(target, 6);
    return merged;
  };
  const direct = make();
  let stepped = make();
  const dueAt = direct.now + direct.remaining;
  // Act
  direct.advanceTo(dueAt);
  for (let index = 1; index <= 20; index += 1) {
    stepped.advanceTo(6 + (dueAt - 6) * index / 20);
    stepped = ReadinessSlot.restore(JSON.parse(JSON.stringify(stepped.snapshot())));
  }
  // Assert
  assert.equal(stepped.ready, true);
  assert.deepEqual(stepped.snapshot(), direct.snapshot());
});

test('sub-clock-resolution positive R remains stored instead of expiring at the current timestamp', () => {
  // Arrange
  const slot = ReadinessSlot.restore({ version: 1, id: 'tiny', duration: 7, remaining: 1e-30, now: 10, lastConsumedAt: null });
  // Act
  slot.advanceTo(10).reduceRemaining(0.9).setDuration(14);
  const restored = ReadinessSlot.restore(JSON.parse(JSON.stringify(slot.snapshot())));
  // Assert
  assert.ok(restored.remaining > 0);
  assert.equal(restored.ready, false);
  assert.equal(restored.consume(10), false);
});
