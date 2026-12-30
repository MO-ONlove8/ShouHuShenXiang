// PROTOTYPE - NOT FOR PRODUCTION
// H1 deterministic random-stream evidence, independent of filesystem/network state.

import test from 'node:test';
import assert from 'node:assert/strict';
import {SeededRng} from '../../prototypes/five-gods-v2/core/rng.mjs';

test('seed one follows the Mulberry32 reference sequence', () => {
  // Arrange
  const rng = new SeededRng({seed: 1});
  // Act
  const samples = [rng.next(), rng.next(), rng.next()];
  // Assert
  assert.deepEqual(samples, [0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  assert.equal(rng.snapshot().draws, 3);
});

test('the same seed yields identical streams and zero seed does not stick', () => {
  // Arrange
  const left = new SeededRng({seed: 0}), right = new SeededRng({seed: 0});
  // Act
  const a = Array.from({length: 1024}, () => left.next());
  const b = Array.from({length: 1024}, () => right.next());
  // Assert
  assert.deepEqual(a, b);
  assert.ok(a.every(value => value >= 0 && value < 1));
  assert.ok(new Set(a).size > 1000);
});

test('JSON snapshot restore continues at the next draw without restarting the seed', () => {
  // Arrange
  const source = new SeededRng({seed: 0xFFFFFFFF});
  for (let i = 0; i < 37; i++) source.next();
  const saved = JSON.parse(JSON.stringify(source.snapshot()));
  const restored = SeededRng.restore(saved);
  // Act
  const expected = Array.from({length: 100}, () => source.next());
  const actual = Array.from({length: 100}, () => restored.next());
  // Assert
  assert.deepEqual(actual, expected);
  assert.deepEqual(restored.snapshot(), source.snapshot());
});

test('snapshot returns independent data and rejects inconsistent saved state', () => {
  // Arrange
  const rng = new SeededRng({seed: 123});
  rng.next();
  const saved = rng.snapshot();
  // Act
  saved.state = (saved.state + 1) >>> 0;
  // Assert
  assert.notEqual(rng.snapshot().state, saved.state);
  assert.throws(() => SeededRng.restore(saved), TypeError);
  assert.throws(() => SeededRng.restore({...rng.snapshot(), algorithm: 'unknown'}), TypeError);
  assert.throws(() => SeededRng.restore({...rng.snapshot(), draws: -1}), RangeError);
});

test('construction rejects missing fractional negative or overflowing seeds', () => {
  // Arrange
  const invalid = [undefined, null, -1, 0.5, NaN, Infinity, 0x100000000, '1'];
  // Act / Assert
  for (const seed of invalid) assert.throws(() => new SeededRng({seed}), RangeError);
});
