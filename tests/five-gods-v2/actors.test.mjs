// PROTOTYPE - NOT FOR PRODUCTION
// Controlled AI boundaries, not a natural five-wave playtest or performance certification.
import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../prototypes/five-gods-v2/data/actor_combat.json' with {type: 'json'};
import {ActorSystem} from '../../prototypes/five-gods-v2/core/actors.mjs';

const close = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) <= tolerance, `${a} expected ${b}`);
function setup(entries = []) {
  const system = new ActorSystem({config});
  const targets = entries.map(([id, type, x, y], birthOrder) => ({originalId: id, type, birthOrder, lifeSegmentId: `${id}:life`, position: {x, y}, alive: true, attackable: true, inBattlefield: true}));
  for (const target of targets) system.spawnEnemy(target, target.type, 0);
  return {system, targets};
}
function phases(system, targets, controlState = {}, applyPetDamage = false) {
  const events = [];
  const consume = batch => {
    for (const event of batch) {
      events.push(event);
      if (applyPetDamage && event.kind === 'pet-hit' && system.validateEvent(event, {targets})) system.damagePet({id: event.petId, damage: event.damage});
    }
  };
  for (const phase of ['expire', 'boundary', 'pet-start', 'pet', 'claim']) {
    for (const event of system.collectEvents(system.now, {targets, controlState, phase})) {
      events.push(event);
      if (applyPetDamage && event.kind === 'pet-hit' && system.validateEvent(event, {targets})) system.damagePet({id: event.petId, damage: event.damage});
    }
  }
  for (let remaining = 10000; remaining > 0; remaining--) {
    const batch = system.collectEvents(system.now, {targets, controlState, phase: 'enemy-settle'});
    if (!batch.length) break;
    consume(batch);
    if (remaining === 1) throw new Error('enemy settlement did not drain');
  }
  consume(system.collectEvents(system.now, {targets, controlState, phase: 'enemy-start'}));
  return events;
}
function run(system, targets, until, controlState = {}, {step = 0.05, applyPetDamage = false} = {}) {
  const events = phases(system, targets, controlState, applyPetDamage);
  for (let safety = 0; system.now < until; safety++) {
    if (safety > 20000) throw new Error('actor scheduler did not converge');
    const next = Math.min(until, system.now + step, system.nextEventTime(system.now, {targets, controlState}));
    if (next <= system.now) throw new Error(`unconsumed actor event at ${system.now}`);
    system.advanceTo(next, {targets, controlState});
    events.push(...phases(system, targets, controlState, applyPetDamage));
  }
  return events;
}
const kind = (events, wanted) => events.filter(event => event.kind === wanted);

test('each actual melee enemy first waits its full windup and includes windup in the next cycle', () => {
  // Arrange / Act: begin at a legal wall contact with no pet.
  for (const type of ['marcher', 'tide_film', 'runner', 'bulwark']) {
    const {system, targets} = setup([['e', type, 50, 0]]), spec = config.enemies[type];
    const events = run(system, targets, spec.interval + spec.windup);
    // Assert: only two real wall hits, at w and T+w.
    const hits = kind(events, 'wall-damage');
    assert.equal(hits.length, 2, type);
    close(hits[0].time, spec.windup); close(hits[1].time, spec.interval + spec.windup);
    assert.deepEqual(hits.map(hit => hit.damage), [spec.wall_damage, spec.wall_damage]);
  }
});

test('D339 first unimpeded marcher reaches the wall at 31.25s and only deals damage after 0.6s', () => {
  const {system, targets} = setup([['e', 'marcher', 50, 100]]);
  run(system, targets, 31.24);
  close(targets[0].position.y, 0.032);
  assert.equal(system.getEnemy('e').windup, null);
  run(system, targets, 31.26);
  close(targets[0].position.y, 0);
  close(system.getEnemy('e').windup.due, 31.85);
  const hits = kind(run(system, targets, 31.86), 'wall-damage');
  assert.equal(hits.length, 1);
  close(hits[0].time, 31.85);
});

test('freeze pauses movement windup and recovery but slow changes only movement', () => {
  // Arrange: two identical wall attackers, one slowed and one frozen.
  const slow = setup([['e', 'marcher', 50, 0]]), frozen = setup([['e', 'marcher', 50, 0]]);
  phases(frozen.system, frozen.targets);
  run(frozen.system, frozen.targets, 0.2);
  // Act: freeze after 0.2 active seconds until t=1.2.
  const first = run(frozen.system, frozen.targets, 1.6, {e: {freezeUntil: 1.2}});
  const second = run(frozen.system, frozen.targets, 4.3, {e: {freezeUntil: 1.2}});
  const slowed = run(slow.system, slow.targets, 3.3, {e: {slow: 0.9}});
  // Assert: exactly one second is added to both frozen attack clocks; slow adds none.
  close(kind(first, 'wall-damage')[0].time, 1.6);
  close(kind(second, 'wall-damage')[0].time, 4.3);
  assert.deepEqual(kind(slowed, 'wall-damage').map(hit => hit.time).map(time => Number(time.toFixed(6))), [0.6, 3.3]);
  const moving = setup([['e', 'runner', 50, 100]]);
  run(moving.system, moving.targets, 1, {e: {slow: 0.5}});
  close(moving.targets[0].position.y, 97.2);
});

test('a pushed melee misses at the scheduled damage point without refunding its consumed cooldown', () => {
  // Arrange / Act: start at t=0, move off the wall before t=.6.
  const {system, targets} = setup([['e', 'marcher', 50, 0]]);
  run(system, targets, 0.3);
  system.applyDisplacement({id: 'e', vector: {x: 0, y: 8}, duration: 0});
  const misses = run(system, targets, 0.6);
  // Assert: no remote melee damage, and the next cycle remains anchored at 2.7.
  assert.equal(kind(misses, 'wall-damage').length, 0);
  close(system.getEnemy('e').readyAt, 2.7);
  assert.ok(targets[0].position.y > 0);
});

test('a new pet claim preserves an already started wall strike', () => {
  // Arrange: enemy starts wall windup first; newly born pet can claim it.
  const {system, targets} = setup([['e', 'marcher', 50, 0]]);
  run(system, targets, 0.2);
  const pet = system.summonPet({sourceId: 'water', sourceX: 50, level: 1, attack: 10});
  // Act / Assert: S6 claim does not retarget the pending wall hit.
  const events = run(system, targets, 0.6);
  assert.equal(system.getEnemy('e').ownerPetId, pet.id);
  assert.equal(kind(events, 'wall-damage').length, 1);
  assert.equal(kind(events, 'pet-hit').length, 0);
});

test('thrower stops at 35u, uses the full windup, and its wall projectile survives shooter death', () => {
  // Arrange / Act: 2.56u of initial approach takes one second.
  const {system, targets} = setup([['e', 'thrower', 50, 37.56]]);
  const launched = run(system, targets, 2);
  // Assert: a real launch at t=2; then death cannot revoke that launch.
  close(targets[0].position.y, 35);
  assert.equal(kind(launched, 'wall-projectile').length, 1);
  close(kind(launched, 'wall-projectile')[0].time, 2);
  targets[0].alive = false; system.onEnemyDeath('e');
  const later = run(system, targets, 2 + 35 / 80);
  assert.equal(kind(later, 'wall-damage').length, 1);
  assert.equal(kind(later, 'wall-damage')[0].damage, 18);
});

test('bulwark guard is an external 6/4 clock and superconduct opens only after the triggering hit', () => {
  // Arrange / Act: frozen movement does not freeze guard/open windows.
  const {system, targets} = setup([['e', 'bulwark', 50, 100]]);
  run(system, targets, 2, {e: {freezeUntil: 20}});
  const before = system.enemyModifiers('e');
  const opened = system.onSuperconduct('e');
  // Assert: caller reads old .5 first, callback opens a fresh four seconds, repeats do not extend.
  assert.equal(before.damageFactor, 0.5); assert.equal(opened, true);
  assert.equal(system.enemyModifiers('e').damageFactor, 1);
  run(system, targets, 3, {e: {freezeUntil: 20}});
  assert.equal(system.onSuperconduct('e'), false);
  run(system, targets, 6, {e: {freezeUntil: 20}});
  assert.equal(system.enemyModifiers('e').damageFactor, 0.5);
  close(targets[0].position.y, 100);
  const natural = setup([['e', 'bulwark', 50, 100]]);
  run(natural.system, natural.targets, 6, {e: {freezeUntil: 20}});
  assert.equal(natural.system.enemyModifiers('e').damageFactor, 1);
});

test('tempest flies to 50u then alternates volleys and glides without melee even at the wall', () => {
  // D339: first approach 5u at 2u/s, then 4s hovering and 6s gliding.
  const {system, targets} = setup([['e', 'tempest', 50, 55]]);
  const events = run(system, targets, 6.5);
  assert.deepEqual(kind(events, 'wall-projectile').map(hit => Number(hit.time.toFixed(6))), [4, 4.5, 5]);
  assert.deepEqual(kind(events, 'wall-projectile').map(hit => hit.damage), [25, 25, 25]);
  assert.equal(system.getEnemy('e').phase, 'advance');
  system.applyDisplacement({id: 'e', vector: {x: 0, y: -100}, duration: 0});
  const atWall = run(system, targets, 16.5);
  assert.deepEqual(kind(atWall, 'wall-projectile').map(hit => Number(hit.time.toFixed(6))), [14, 14.5, 15]);
  assert.deepEqual(kind(atWall, 'wall-damage').map(hit => [hit.projectile, hit.damage]), [[true,25],[true,25],[true,25]]);
  assert.equal(system.getEnemy('e').windup, null);
});

test('tempest freeze resumes remote progress once and out-of-range shots are individually canceled', () => {
  // Arrange: remote begins at t=0, then a .5s freeze during its initial windup.
  const {system, targets} = setup([['e', 'tempest', 50, 50]]);
  run(system, targets, 1);
  const frozen = run(system, targets, 2, {e: {freezeUntil: 1.5}});
  assert.equal(kind(frozen, 'wall-projectile').length, 1);
  close(kind(frozen, 'wall-projectile')[0].time, 2);
  // Act: push beyond60 for the second shot, then back before the third.
  system.applyDisplacement({id: 'e', vector: {x: 0, y: 20}, duration: 0});
  const canceled = run(system, targets, 2.5, {e: {freezeUntil: 1.5}});
  system.applyDisplacement({id: 'e', vector: {x: 0, y: -20}, duration: 0});
  const resumed = run(system, targets, 3, {e: {freezeUntil: 1.5}});
  // Assert: no replay/backlog and exactly one final third shot.
  assert.equal(kind(canceled, 'wall-projectile').length, 0);
  assert.equal(kind(resumed, 'wall-projectile').length, 1);
  close(kind(resumed, 'wall-projectile')[0].time, 3);
});

test('pet summon snapshots level HP and damage and keeps a separate slot per source', () => {
  // Arrange / Act: two old source pets and a new merged source all coexist.
  const {system} = setup();
  const a = system.summonPet({sourceId: 'a', sourceX: -10, level: 1, attack: 10});
  const b = system.summonPet({sourceId: 'b', sourceX: 50, level: 2, attack: 20});
  const c = system.summonPet({sourceId: 'merged', sourceX: 50, level: 2, attack: 30});
  // Assert: no global cap, no inheritance, birth x only clamps to a legal edge.
  assert.equal(system.summonPet({sourceId: 'a', sourceX: 70, level: 2, attack: 100}), null);
  assert.equal(system.activePets().length, 3);
  assert.equal(a.position.x, 0); assert.equal(a.position.y, 2);
  assert.deepEqual([a.hp, b.hp, c.hp], [60, 75, 75]);
  assert.deepEqual([a.rawDamage, b.rawDamage, c.rawDamage], [6, 15, 22.5]);
  const snapshot = system.getPet(a.id); snapshot.hp = 0;
  assert.equal(system.activePetForSource('a').hp, 60);
});

test('stable claim order uses near-wall enemy birth and nearest pet birth ties with four slots', () => {
  // Arrange: inverted input order, six ordinary enemies plus an unclaimable Boss.
  const {system, targets} = setup([['late', 'marcher', 50, 3], ['first', 'runner', 50, 1], ['two', 'marcher', 50, 2], ['three', 'marcher', 50, 2], ['four', 'marcher', 50, 2], ['five', 'marcher', 50, 2], ['boss', 'bulwark', 50, 2]]);
  const a = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  const b = system.summonPet({sourceId: 'b', sourceX: 50, level: 1, attack: 10});
  // Act / Assert: near-wall then immutable birth fills A, then B.
  const events = system.collectEvents(0, {targets: new Map([...targets].reverse().map(target => [target.originalId, target])), phase: 'claim'});
  assert.deepEqual(events.map(event => event.enemyId), ['first', 'two', 'three', 'four', 'five', 'late']);
  assert.deepEqual(events.map(event => event.petId), [a.id, a.id, a.id, a.id, b.id, b.id]);
  assert.equal(system.getEnemy('boss').ownerPetId, null);
});

test('ownership persists outside 4u and during level two zero-HP tail, then releases only at final exit', () => {
  // Arrange / Act: claim before moving the pet far away and bringing it to first zero.
  const {system, targets} = setup([['e', 'marcher', 50, 2]]);
  const pet = system.summonPet({sourceId: 'water', sourceX: 50, level: 2, attack: 10});
  phases(system, targets);
  system.applyDisplacement({id: pet.id, vector: {x: 40, y: 40}, duration: 0});
  system.damagePet({id: pet.id, damage: 100});
  system.collectEvents(0, {targets, phase: 'claim'});
  // Assert: distance/zero do not release; 3.6-second final expiry does.
  assert.equal(system.getEnemy('e').ownerPetId, pet.id);
  run(system, targets, 3.59);
  assert.equal(system.getEnemy('e').ownerPetId, pet.id);
  run(system, targets, 3.6);
  assert.equal(system.getEnemy('e').ownerPetId, null);
  assert.equal(system.getPet(pet.id).active, false);
});

test('pet chases the nearest non-Boss and its real attack waits .25s inside the 2.4-second cycle', () => {
  // Arrange: enemy6u from birth, so mutual approach first reaches4u before attacking.
  const {system, targets} = setup([['e', 'marcher', 50, 8], ['boss', 'bulwark', 50, 2]]);
  const pet = system.summonPet({sourceId: 'water', sourceX: 50, level: 1, attack: 10});
  // Act / Assert: it attacks the ordinary enemy with snapshot water damage.
  const events = run(system, targets, 2.9);
  const attacks = kind(events, 'pet-attack');
  assert.ok(attacks.length >= 2);
  assert.equal(attacks[0].targetId, 'e'); assert.equal(attacks[0].rawDamage, 6);
  close(attacks[1].time - attacks[0].time, 2.4);
  assert.ok(attacks[0].time > 0.25);
  assert.equal(system.getPet(pet.id).targetId, 'e');
});

test('pet attacks can assist another pet ownership without stealing or gaining a fifth claim', () => {
  // Arrange: first pet claims four; second pet can target the same nearest enemy.
  const {system, targets} = setup(Array.from({length: 5}, (_, i) => [`e${i}`, 'marcher', 50, 2]));
  const a = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  const b = system.summonPet({sourceId: 'b', sourceX: 50, level: 1, attack: 10});
  // Act / Assert: both independently attack e0; e0 stays A and e4 belongs B.
  const events = run(system, targets, 0.25);
  assert.equal(kind(events, 'pet-attack').filter(event => event.targetId === 'e0').length, 2);
  assert.equal(system.getEnemy('e0').ownerPetId, a.id);
  assert.equal(system.getEnemy('e4').ownerPetId, b.id);
});

test('pet first zero is applied per hit and level two tail never refreshes or exceeds hard lifetime', () => {
  // Arrange / Act: one level1 dies immediately; level2 first-zero at19 expires20.4.
  const {system, targets} = setup();
  const a = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  assert.deepEqual(system.damagePet({id: a.id, damage: 100}).loss, 60);
  assert.equal(system.validateEvent({kind: 'pet-hit', petId: a.id, projectile: true}), false);
  const b = system.summonPet({sourceId: 'b', sourceX: 50, level: 2, attack: 10});
  run(system, targets, 19);
  const first = system.damagePet({id: b.id, damage: 100});
  const after = system.damagePet({id: b.id, damage: 100});
  // Assert: no healing/refresh and expiry beats a same-time attack.
  assert.equal(first.firstZero, true); assert.equal(first.expiresAt, 20.4);
  assert.equal(after.loss, 0); assert.equal(after.firstZero, false);
  run(system, targets, 20.4);
  assert.equal(system.activePetForSource('b'), null);
});

test('enemy pet attacks use independent pet damage and a shared cooldown after the original pet dies', () => {
  // Arrange: enemy and pet overlap, launch a pet attack at t0.
  const {system, targets} = setup([['e', 'marcher', 50, 2]]);
  const pet = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  const events = run(system, targets, 0.6);
  assert.equal(kind(events, 'pet-hit')[0].damage, 6);
  system.damagePet({id: pet.id, damage: 100});
  // Act / Assert: wall reacquisition cannot grant a free replacement hit.
  const future = run(system, targets, 3.3);
  assert.equal(kind(future, 'wall-damage').length, 1);
  close(kind(future, 'wall-damage')[0].time, 3.3);
});

test('pet expiry cancels a pending pet windup without converting it into wall damage', () => {
  // Arrange: enemy starts one original-pet windup, then pet dies before contact.
  const {system, targets} = setup([['e', 'marcher', 50, 2]]);
  const pet = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  run(system, targets, 0.2);
  system.damagePet({id: pet.id, damage: 100});
  // Act / Assert: original consumed cycle is retained, no t=.6 wall damage.
  const events = run(system, targets, 0.6);
  assert.equal(kind(events, 'pet-hit').length, 0); assert.equal(kind(events, 'wall-damage').length, 0);
  close(system.getEnemy('e').readyAt, 2.7);
});

test('a ranged pet shot tracks only the old pet and survives firing enemy death', () => {
  // Arrange: stationary pet target avoids conflating path accuracy and ownership.
  const {system, targets} = setup([['e', 'thrower', 50, 6]]);
  const pet = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  const launched = run(system, targets, 1);
  assert.equal(kind(launched, 'pet-projectile').length, 1);
  // Act: shooter dies, old shot must still hit original pet.
  targets[0].alive = false; system.onEnemyDeath('e');
  const events = run(system, targets, 1.05);
  // Assert: independent7 damage, no wall fallback.
  assert.equal(kind(events, 'pet-hit').length, 1);
  assert.equal(kind(events, 'pet-hit')[0].petId, pet.id);
  assert.equal(kind(events, 'pet-hit')[0].damage, 7);
  assert.equal(kind(events, 'wall-damage').length, 0);
});

test('a ranged pet shot is destroyed when the original pet leaves and never transfers to a replacement', () => {
  // Arrange: fire once at the old pet, then kill it and summon another source.
  const {system, targets} = setup([['e', 'thrower', 50, 6]]);
  const old = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  run(system, targets, 1);
  system.damagePet({id: old.id, damage: 100});
  const replacement = system.summonPet({sourceId: 'b', sourceX: 50, level: 1, attack: 10});
  // Act / Assert: expiry stage deletes the old flight before claim/new attacks.
  const events = run(system, targets, 1.1);
  assert.equal(kind(events, 'pet-projectile-expired').length, 1);
  assert.equal(kind(events, 'pet-hit').length, 0);
  assert.equal(system.getPet(replacement.id).hp, 60);
});

test('a pet projectile arriving at its exact two-second deadline expires before damage', () => {
  // Arrange: preserve a real emitted shot, with a controlled distant original target.
  const {system, targets} = setup([['e', 'thrower', 50, 6]]);
  const pet = system.summonPet({sourceId: 'a', sourceX: 50, level: 2, attack: 10});
  run(system, targets, 1);
  const snapshot = system.snapshot();
  snapshot.projectiles[0].position = {x: -110, y: 2};
  snapshot.pets[0].position = {x: 50, y: 2};
  snapshot.pets[0].windup = null; snapshot.enemies[0].alive = false;
  const restored = ActorSystem.restore(snapshot, {config}); targets[0].alive = false;
  // Act: 160u/80 reaches original pet at t3, exactly the deadline.
  const events = run(restored, targets, 3, {}, {step: 2});
  // Assert: S0 deletes it; no S7 hit or tail mutation.
  assert.equal(kind(events, 'pet-projectile-expired').length, 1);
  assert.equal(kind(events, 'pet-hit').length, 0);
  assert.equal(restored.getPet(pet.id).hp, 75);
});

test('S4 pet collection never consumes an S7 enemy attack and killed enemies cannot release pending damage', () => {
  // Arrange: ready enemy attack at t=.6 and no pet damage changes.
  const {system, targets} = setup([['e', 'marcher', 50, 0]]);
  phases(system, targets);
  system.advanceTo(0.6, {targets});
  // Act: collect pet phase, then mark enemy dead before its S7.
  assert.deepEqual(system.collectEvents(0.6, {targets, phase: 'pet'}), []);
  assert.ok(system.getEnemy('e').windup);
  targets[0].alive = false; system.onEnemyDeath('e');
  // Assert: pending melee is gone, unlike already emitted shots.
  assert.equal(kind(system.collectEvents(0.6, {targets, phase: 'enemy'}), 'wall-damage').length, 0);
});

test('same-time enemy hits are stable and each rechecks level one validity after the preceding hit', () => {
  // Arrange: four assigned enemies and a pet with only6HP left.
  const {system, targets} = setup(Array.from({length: 4}, (_, i) => [`e${i}`, 'marcher', 50, 2]));
  const pet = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  system.damagePet({id: pet.id, damage: 54});
  // Act: root-like sequential application validates each returned event.
  const events = run(system, targets, 0.6, {}, {applyPetDamage: true});
  // Assert: the first hit debits HP, then three later old actions cancel in order.
  const hits = kind(events, 'pet-hit');
  assert.deepEqual(hits.map(hit => hit.enemyId), ['e0']);
  const settled = events.filter(event => ['pet-hit', 'enemy-settle-progress'].includes(event.kind));
  assert.equal(settled.length, 4);
  assert.deepEqual(settled.map(hit => hit.attackOrder), [...settled.map(hit => hit.attackOrder)].sort((a, b) => a - b));
  assert.equal(system.getPet(pet.id).hp, 0); assert.equal(system.getPet(pet.id).active, false);
});

test('a new displacement replaces the old remaining budget while freeze preserves external motion', () => {
  // Arrange: first push20u/2s, then after .5s replace with4u/1s.
  const {system, targets} = setup([['e', 'marcher', 50, 50]]);
  system.applyDisplacement({id: 'e', vector: {x: 20, y: 0}, duration: 2});
  run(system, targets, 0.5, {e: {freezeUntil: 5}});
  close(targets[0].position.x, 55);
  // Act / Assert: only the new4u budget remains; no queued tail from old push.
  system.applyDisplacement({id: 'e', vector: {x: 4, y: 0}, duration: 1});
  run(system, targets, 2, {e: {freezeUntil: 5}});
  close(targets[0].position.x, 59); close(targets[0].position.y, 50);
});

test('prediction leaves input targets and actor state unchanged and JSON restore continues equivalently', () => {
  // Arrange: real pending windups, pet ownership and independent projectile state.
  const {system, targets} = setup([['e', 'thrower', 50, 35], ['m', 'marcher', 20, 40]]);
  system.summonPet({sourceId: 'a', sourceX: 20, level: 2, attack: 10});
  run(system, targets, 1);
  const before = system.snapshot(), beforeTargets = structuredClone(targets);
  // Act / Assert: prediction uses clone and rehydrated runtime stays equivalent.
  system.predictPositions(1.01, {targets});
  assert.deepEqual(system.snapshot(), before); assert.deepEqual(targets, beforeTargets);
  const restored = ActorSystem.restore(JSON.parse(JSON.stringify(before)), {config});
  const restoredTargets = structuredClone(targets);
  const expected = run(system, targets, 4);
  const actual = run(restored, restoredTargets, 4);
  assert.deepEqual(actual, expected); assert.deepEqual(restored.snapshot(), system.snapshot());
});

test('crossing the ranged pet 8u boundary cancels a pending launch now and preserves the old cooldown', () => {
  // Arrange: original pet shot is still in its one-second windup.
  const {system, targets} = setup([['e', 'thrower', 50, 6]]);
  const pet = system.summonPet({sourceId: 'water', sourceX: 50, level: 1, attack: 10});
  run(system, targets, 0.2);
  system.applyDisplacement({id: pet.id, vector: {x: 20, y: 0}, duration: 0});
  // Act / Assert: an immediate S7 ticket is required, not one at old windup t1.
  assert.equal(system.nextEventTime(system.now, {targets}), 0.2);
  const events = system.collectEvents(0.2, {targets, phase: 'enemy'});
  assert.equal(kind(events, 'pet-projectile').length, 0);
  assert.equal(system.getEnemy('e').windup, null);
  close(system.getEnemy('e').readyAt, 3.84);
});

test('an instantaneous new displacement also replaces an earlier timed remaining budget', () => {
  // Arrange: old external push is in progress while autonomous motion is frozen.
  const {system, targets} = setup([['e', 'marcher', 50, 50]]);
  system.applyDisplacement({id: 'e', vector: {x: 20, y: 0}, duration: 2});
  run(system, targets, 0.5, {e: {freezeUntil: 5}});
  // Act: replace the remaining15u with an instantaneous4u.
  system.applyDisplacement({id: 'e', vector: {x: 4, y: 0}, duration: 0});
  run(system, targets, 2, {e: {freezeUntil: 5}});
  // Assert: there is no hidden old movement after the immediate4u.
  close(targets[0].position.x, 59);
});

test('a lateral moving original pet is pursued continuously rather than hit at a leading interception time', () => {
  // Arrange: emit a real shot4u above its original pet, then move that pet sideways20u/s.
  const {system, targets} = setup([['e', 'thrower', 50, 6]]);
  const pet = system.summonPet({sourceId: 'a', sourceX: 50, level: 1, attack: 10});
  run(system, targets, 1);
  system.applyDisplacement({id: pet.id, vector: {x: 20, y: 0}, duration: 1});
  const interception = 4 / Math.sqrt(80 ** 2 - 20 ** 2);
  const pursuit = 80 * 4 / (80 ** 2 - 20 ** 2);
  // Act / Assert: no hit at the earlier lead solution; hit at exact pure-pursuit time.
  const early = run(system, targets, 1 + interception + 0.0001, {}, {step: 0.1});
  assert.equal(kind(early, 'pet-hit').length, 0);
  // Allow the next representable clock coordinate at the analytical endpoint;
  // run() rejects an unconsumed now ticket, so this also guards convergence.
  const actual = run(system, targets, 1 + pursuit + 1e-10, {}, {step: 0.1});
  assert.equal(kind(actual, 'pet-hit').length, 1);
  close(kind(actual, 'pet-hit')[0].time, 1 + pursuit);
});

test('motion revisions track semantic changes and controls and survive JSON restoration without read noise', () => {
  // Arrange / Act: pure reads stay quiet; first enemy windup and control change increment.
  const {system, targets} = setup([['e', 'marcher', 50, 0]]);
  const initial = system.motionRevision;
  assert.equal(Number.isSafeInteger(initial), true);
  system.getEnemy('e'); system.nextEventTime(0, {targets});
  assert.equal(system.motionRevision, initial);
  system.collectEvents(0, {targets, phase: 'enemy-start'});
  assert.ok(system.motionRevision > initial);
  const started = system.motionRevision;
  system.nextEventTime(0, {targets, controlState: {e: {freezeUntil: 1, slow: 0.5}}});
  assert.ok(system.motionRevision > started);
  const controlled = system.motionRevision;
  system.nextEventTime(0, {targets, controlState: {e: {freezeUntil: 1, slow: 0.5}}});
  assert.equal(system.motionRevision, controlled);
  // Assert: restoring stores the observed controls and revision rather than inventing a change.
  const restored = ActorSystem.restore(JSON.parse(JSON.stringify(system.snapshot())), {config});
  assert.equal(restored.motionRevision, controlled);
  restored.nextEventTime(0, {targets, controlState: {e: {freezeUntil: 1, slow: 0.5}}});
  assert.equal(restored.motionRevision, controlled);
});

test('S4 resolves existing pet attacks only while S3 pet-start owns every new windup', () => {
  // Arrange: a pet and an ordinary enemy already share a legal position.
  const {system, targets} = setup([['e', 'marcher', 50, 2]]);
  const pet = system.summonPet({sourceId: 'water', sourceX: 50, level: 1, attack: 10});
  // Act / Assert: S4 cannot secretly create a new attack.
  assert.deepEqual(system.collectEvents(0, {targets, phase: 'pet'}), []);
  assert.equal(system.getPet(pet.id).windup, null);
  system.collectEvents(0, {targets, phase: 'pet-start'});
  close(system.getPet(pet.id).windup.due, 0.25);
  system.advanceTo(0.25, {targets});
  const events = system.collectEvents(0.25, {targets, phase: 'pet'});
  assert.equal(kind(events, 'pet-attack').length, 1);
  assert.equal(system.getPet(pet.id).windup, null);
});

test('a moving enemy and pet contact at an ULP boundary consumes once and advances past the integration stall', () => {
  // Arrange: reduced from seed11 actual H2 actor snapshot at t21.958847162856166.
  // The analytic entry is inside the next representable timestamp while the
  // displaced enemy continues moving through that timestamp.
  const {system, targets} = setup([['e', 'marcher', 50, 40.658027530122006]]);
  const pet = system.summonPet({sourceId: 'water', sourceX: 50, level: 2, attack: 10.8});
  const snapshot = system.snapshot(), start = 21.958847162856166;
  snapshot.now = start; snapshot.enemies[0].clock = start;
  snapshot.enemies[0].displacements = [{start: 21.950000000000003, end: 21.966091221590915, velocity: {x: 0, y: 8}}];
  snapshot.pets[0].position = {x: 50.422286118219695, y: 36.680380683761825};
  snapshot.pets[0].bornAt = 19.7683; snapshot.pets[0].expiresAt = 36.768299999999996;
  snapshot.pets[0].readyAt = 19.7683; snapshot.pets[0].targetId = 'e'; snapshot.pets[0].targetLifeSegmentId = 'e:life';
  const restored = ActorSystem.restore(snapshot, {config});
  // Act: every current phase is consumed before taking the following boundary.
  for (let i = 0; i < 32 && restored.now < start + 0.01; i++) {
    phases(restored, targets);
    const next = Math.min(start + 0.02, restored.nextEventTime(restored.now, {targets}));
    assert.ok(next > restored.now, 'no repeated unconsumed now ticket');
    restored.advanceTo(next, {targets});
  }
  // Assert: no thousands of ULP steps at the same mathematical4u contact.
  assert.ok(restored.now >= start + 0.01, `only reached ${restored.now}`);
  assert.equal(restored.getEnemy('e').ownerPetId, pet.id);
  run(restored, targets, 30);
  close(restored.now, 30);
});

test('an outward request at the field edge is refused and cannot stun autonomous movement', () => {
  // Arrange: marcher is exactly at the upper legal edge with no freeze or attack.
  const {system, targets} = setup([['e', 'marcher', 50, 100]]);
  const before = system.snapshot();
  // Act / Assert: neither timed nor immediate motion with zero legal distance is accepted.
  assert.equal(system.applyDisplacement({id: 'e', vector: {x: 0, y: 2}, duration: 0.25}), false);
  assert.equal(system.applyDisplacement({id: 'e', vector: {x: 0, y: 2}, duration: 0}), false);
  assert.deepEqual(system.snapshot(), before);
  run(system, targets, 0.1);
  close(targets[0].position.y, 99.68);
});

test('a partially clipped displacement reaches the edge early and releases the unused window', () => {
  // Arrange: only1u of the requested2u fits, so half of .25s is usable.
  const {system, targets} = setup([['e', 'marcher', 50, 99]]);
  // Act / Assert: preserve velocity8u/s, clip end to t=.125 rather than stretching1u over .25s.
  assert.equal(system.applyDisplacement({id: 'e', vector: {x: 0, y: 2}, duration: 0.25}), true);
  close(system.getEnemy('e').displacements[0].end, 0.125);
  close(system.nextEventTime(0, {targets}), 0.125);
  run(system, targets, 0.125);
  close(targets[0].position.y, 100);
  run(system, targets, 0.25);
  close(targets[0].position.y, 99.6);
});

test('a new outward request with no legal path preserves an existing valid displacement', () => {
  // Arrange: old horizontal move is legal along the upper field edge.
  const {system, targets} = setup([['e', 'marcher', 50, 100]]);
  system.applyDisplacement({id: 'e', vector: {x: 10, y: 0}, duration: 1});
  const before = system.snapshot();
  // Act: a newly requested diagonal exits immediately and has no legal initial segment.
  assert.equal(system.applyDisplacement({id: 'e', vector: {x: 2, y: 2}, duration: 0.25}), false);
  // Assert: no replacement or revision for the invalid request; old move continues.
  assert.deepEqual(system.snapshot(), before);
  run(system, targets, 0.1);
  close(targets[0].position.x, 51); close(targets[0].position.y, 100);
});

test('a pet killed by an earlier same-time hit cannot consume a later enemy new-start cooldown', () => {
  // Arrange: enemy1 starts at.05; enemy2 first becomes ready at the same.65 damage time.
  const {system, targets} = setup([['one', 'marcher', 50, 2], ['two', 'marcher', 50, 2]]);
  const pet = system.summonPet({sourceId: 'water', sourceX: 50, level: 1, attack: 10});
  system.damagePet({id: pet.id, damage: 54});
  const state = system.snapshot(); state.enemies[0].readyAt = 0.05; state.enemies[1].readyAt = 0.65;
  const restored = ActorSystem.restore(state, {config});
  // Act: apply actual S7 pet damage as each settled event is returned.
  const events = run(restored, targets, 0.65, {}, {applyPetDamage: true});
  assert.equal(kind(events, 'pet-hit').length, 1);
  // Assert: there is no free lost-target windup or newly consumed2.7s cycle.
  assert.equal(restored.getPet(pet.id).active, false);
  assert.equal(restored.getEnemy('two').windup, null);
  close(restored.getEnemy('two').readyAt, 0.65);
});

test('an earlier pet kill is applied before a later old ranged windup can emit its projectile', () => {
  // Arrange: two attacks already started and are due together; melee has older order.
  const {system, targets} = setup([['one', 'marcher', 50, 2], ['two', 'thrower', 50, 6]]);
  const pet = system.summonPet({sourceId: 'water', sourceX: 50, level: 1, attack: 10});
  system.damagePet({id: pet.id, damage: 54});
  const snapshot = system.snapshot(); snapshot.now = 1;
  snapshot.enemies[0].clock = 1; snapshot.enemies[1].clock = 1;
  for (let i = 0; i < 2; i++) {
    snapshot.enemies[i].ownerPetId = pet.id;
    snapshot.enemies[i].windup = {due: 1, targetKind: 'pet', targetId: pet.id, attackOrder: i};
    snapshot.enemies[i].readyAt = 3;
  }
  snapshot.attackSequence = 2;
  const restored = ActorSystem.restore(snapshot, {config});
  // Act: process returned old attacks one at a time before asking for the next.
  const events = phases(restored, targets, {}, true);
  // Assert: no already-created flight towards a pet killed by the preceding event.
  assert.equal(kind(events, 'pet-hit').length, 1);
  assert.equal(kind(events, 'pet-projectile').length, 0);
  assert.equal(restored.snapshot().projectiles.length, 0);
  close(restored.getEnemy('two').readyAt, 3);
});

test('the first settled wall damage leaves later old attack state untouched until requested', () => {
  // Arrange: two existing wall attacks mature together, first can break the wall.
  const {system, targets} = setup([['one', 'marcher', 50, 0], ['two', 'marcher', 50, 0]]);
  phases(system, targets);
  system.advanceTo(0.6, {targets});
  const later = system.getEnemy('two');
  // Act: ask for one settlement only, like a runtime about to lock defeat.
  const first = system.collectEvents(0.6, {targets, phase: 'enemy'});
  // Assert: later attack/CD were never preconsumed ahead of the result lock.
  assert.equal(first.filter(event => event.kind === 'wall-damage').length, 1);
  assert.deepEqual(system.getEnemy('two'), later);
});
