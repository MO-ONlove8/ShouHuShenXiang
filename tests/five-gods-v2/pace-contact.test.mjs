// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../prototypes/five-gods-v2/data/actor_combat.json' with {type: 'json'};
import {ActorSystem} from '../../prototypes/five-gods-v2/core/actors.mjs';

// Reduced H4 traces. In both cases two cooling pets straddle the 4u
// boundary while the target moves away. Neither pet can attack yet.
const cases = [
  {
    scenario: '415, a marcher pursuing a third pet',
    type: 'marcher', start: 157.95115842502244,
    position: {x: 91.49158862751084, y: 75.6412941360966},
    positions: [
      {x: 87.58134143479577, y: 76.48388946712097},
      {x: 87.59067227536491, y: 76.52608315815806},
      {x: 91.37288388410832, y: 74.02943456133352},
    ],
  },
  {
    scenario: '315, a displaced tide film',
    type: 'tide_film', start: 284.76473247033266,
    position: {x: 10.988863774055613, y: 0.801507684039456},
    positions: [
      {x: 14.972257742193996, y: 1.165612743876243},
      {x: 14.9627689297706, y: 1.257663154739482},
    ],
    displacement: {start: 284.41925925826354, end: 284.91925925826354, velocity: {x: -7.999999999999999, y: 0}},
  },
];
for (const {scenario, type, start, position, positions, displacement} of cases) {
  test(`cooling pets do not alternate sub-clock contact frames for ${scenario}`, () => {
    const target = {originalId: 'e', birthOrder: 100, lifeSegmentId: 'e:life1', alive: true, position};
    const setup = new ActorSystem({config});
    setup.spawnEnemy(target, type);
    positions.forEach((_, i) => setup.summonPet({sourceId: 'water' + i, sourceX: 50, level: 1, attack: 10}));
    const snapshot = setup.snapshot();
    snapshot.now = start;
    snapshot.enemies[0].clock = start;
    snapshot.enemies[0].ownerPetId = snapshot.pets.at(-1).id;
    if (displacement) snapshot.enemies[0].displacements = [displacement];
    snapshot.pets.forEach((pet, i) => Object.assign(pet, {position: positions[i], bornAt: start - 6,
      expiresAt: start + 14.4, readyAt: start + 1.5, targetId: 'e', targetLifeSegmentId: 'e:life1'}));
    const actors = ActorSystem.restore(snapshot, {config});
    const targets = [target];
    for (const phase of ['expire', 'boundary', 'pet-start', 'pet', 'claim', 'enemy-settle', 'enemy-start']) {
      actors.collectEvents(actors.now, {targets, phase});
    }
    // The next real boundary is either the enemy stop (>0.03s) or the
    // displacement end (>0.15s). No pet should force a no-op wake before it.
    const next = actors.nextEventTime(start, {targets});
    assert.ok(next > start + 0.01, `spurious contact in ${next - start}s`);
    actors.advanceTo(start + 0.01, {targets});
    assert.equal(actors.getEnemy('e').ownerPetId, snapshot.pets.at(-1).id);
    for (const pet of snapshot.pets) {
      assert.equal(actors.getPet(pet.id).windup, null);
      assert.equal(actors.getPet(pet.id).readyAt, pet.readyAt);
    }
  });
}
