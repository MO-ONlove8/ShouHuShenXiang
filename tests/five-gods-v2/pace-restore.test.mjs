// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import {SynergyBook} from '../../prototypes/five-gods-v2/core/synergies.mjs';

test('loading a saved carrier preserves the exact vector across repeated JSON round trips', () => {
  const book = new SynergyBook({fireTickCoefficient: 0.35});
  book.registerCarrier({id: 'dragon', kind: 'fire_dragon', spawnOrder: 1, sourceId: 'fire:1',
    bornAt: 0, endAt: 5, origin: {x: 0, y: 0}, direction: {x: 1, y: 5}, speed: 10,
    halfWidth: 0.6, attackSnapshot: 20});
  const original = book.snapshot();
  let saved = original;
  for (let n = 0; n < 5; n++) {
    saved = SynergyBook.restore(JSON.parse(JSON.stringify(saved))).snapshot();
    assert.deepEqual(saved, original);
  }
  saved.instances[0].direction = {x: 9, y: 9};
  assert.throws(() => SynergyBook.restore(saved), /direction/);
});
