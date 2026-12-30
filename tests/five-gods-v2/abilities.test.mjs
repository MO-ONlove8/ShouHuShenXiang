// PROTOTYPE - NOT FOR PRODUCTION
// Controlled ability integration with real projectile, element, ledger and synergy components.
import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../prototypes/five-gods-v2/data/player_combat.json' with {type: 'json'};
import actorConfig from '../../prototypes/five-gods-v2/data/actor_combat.json' with {type: 'json'};
import {AbilitySystem} from '../../prototypes/five-gods-v2/core/abilities.mjs';
import {ReadinessSlot} from '../../prototypes/five-gods-v2/core/readiness.mjs';
import {ProjectileField} from '../../prototypes/five-gods-v2/core/projectiles.mjs';
import {SynergyBook} from '../../prototypes/five-gods-v2/core/synergies.mjs';
import {ElementState} from '../../prototypes/five-gods-v2/core/elements.mjs';
import {CombatLedger} from '../../prototypes/five-gods-v2/core/ledger.mjs';
import {ActorSystem} from '../../prototypes/five-gods-v2/core/actors.mjs';
import {sampleCircle, sortNearWall} from '../../prototypes/five-gods-v2/core/geometry.mjs';
import {smallConfig, ledgerOptions} from './fixtures.mjs';

const copy = value => structuredClone(value);
const wire = value => JSON.parse(JSON.stringify(value));
const p = (x, y) => ({x, y});
const unit = (god, spawnOrder = 0, extra = {}) => ({id: `${god}:${spawnOrder}`, god, tier: 1, slot: spawnOrder, spawnOrder, createdAt: 0, ...extra});
const enemy = (id = 'e1', x = 50, y = 20, extra = {}) => ({id, birthOrder: Number(id.slice(1)), health: 1000, rewardGold: 0, position: p(x, y), ...extra});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} expected ${expected}`);
const eventOrder = (a, b) => a.time - b.time || a.stage.localeCompare(b.stage) || a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2];

function harness({units = [unit('wind')], enemies = [enemy()], cards = {}, core = {}, rng = [0]} = {}) {
  const clocks = new Map(units.map(u => [u.id, new ReadinessSlot({id: `${u.id}:body`, duration: config.gods[u.god].body.interval_s})]));
  let ledger = new CombatLedger(ledgerOptions({plan: enemies.length ? enemies : [enemy('e999')]}));
  enemies.forEach(e => ledger.spawn(e.id));
  let randomIndex = 0, hitSequence = 0, eventSequence = 0;
  const h = {queue: [], logs: [], hits: [], moves: [], clocks, ledger, flags: new Map(enemies.map(e => [e.id, e.flags ?? {}]))};
  h.session = {units: copy(units), progression: {normal: copy(cards), core: {wind: 0, thunder: 0, water: 0, fire: 0, ice: 0, ...core}},
    result: null, bodyReadiness: id => clocks.get(id) ?? null, random: () => rng[randomIndex++ % rng.length]};
  h.runtime = {now: 0, field: new ProjectileField({bounds: {minX: 0, maxX: 100, minY: 0, maxY: 100}}),
    book: new SynergyBook({fireTickCoefficient: config.fusions.fire_vortex.coefficient}), elements: new ElementState({config}),
    actors: new ActorSystem({config: actorConfig}),
    get targets() { return ledger.targets().map(t => ({...t, ...h.flags.get(t.originalId)})); },
    origin: u => p(u.x ?? 50, 0),
    nearWall: targets => sortNearWall({targets: targets ?? h.runtime.targets, wall: {point: p(0, 0), normal: p(0, 1)}}),
    area: (center, radius, options = {}) => sampleCircle({center, radius, targets: h.runtime.targets, ...options}),
    schedule: event => { const result = {id: `timer:${++eventSequence}`, ...copy(event)}; h.queue.push(result); return result; },
    invalidateMotion() {}, log: record => h.logs.push(copy(record)),
    displace(target, vector, duration) {
      if (target.superArmor || target.controlImmune || target.immuneStatuses?.includes('knockback')) return false;
      h.moves.push({targetId: target.originalId, vector, duration, at: this.now}); return true;
    },
    hit({attackId, element, target, rawDamage, damageOnce = false, postStatuses = [], phoenixDebuff = false}) {
      const current = this.targets.find(t => t.originalId === target.originalId);
      if (!current || current.lifeSegmentId !== target.lifeSegmentId) return {accepted: false};
      ledger.registerAttack({id: attackId, element, damageOncePerOriginal: damageOnce, elementOncePerOriginal: true});
      const plan = this.elements.planHit({target: current, element, rawDamage, at: this.now,
        elementAttempted: ledger.elementAttemptFor(attackId, current.originalId), postStatuses, phoenixDebuff});
      if (!plan.accepted) return {accepted: false};
      const hit = ledger.hit({eventId: `hit:${++hitSequence}`, attackId, originalId: current.originalId,
        lifeSegmentId: current.lifeSegmentId, at: this.now, rawDamage, preCurtainDamage: plan.preCurtainDamage});
      if (hit.accepted) {
        this.elements.commit(plan, {survived: hit.postStateEligible});
        h.hits.push({...hit, element, phoenixDebuff, reaction: plan.reaction});
        if (h.onHit) h.onHit(hit);
      }
      return hit;
    }};
  h.abilities = new AbilitySystem({runtime: h.runtime, session: h.session, config, battleConfig: smallConfig()});
  h.paths = () => h.runtime.targets.map(t => ({...t, start: t.position, end: t.position}));
  h.at = now => {
    h.runtime.field.advanceTo(now, {targets: h.paths()}); h.runtime.now = now;
    h.runtime.elements.advanceTo(now); h.abilities.advanceClocks(now);
  };
  h.ready = (id, role) => {
    const record = h.abilities.records.get(id), old = role === 'body' ? clocks.get(id) : record[role];
    const clock = ReadinessSlot.restore({...old.snapshot(), now: h.runtime.now, remaining: 0, lastConsumedAt: null, anchor: {time: h.runtime.now, remaining: 0}});
    if (role === 'body') clocks.set(id, clock); else record[role] = clock;
  };
  h.start = (id = units[0].id, role = 'body') => { h.ready(id, role); h.abilities.autoStart(h.runtime.now); };
  h.timers = to => {
    let timer;
    while ((timer = h.queue.sort(eventOrder)[0]) && timer.time <= to) {
      h.queue.shift(); h.at(timer.time); h.abilities.handleEvent(timer.data, timer);
    }
    h.at(to);
  };
  h.contact = (to = h.runtime.now + 10) => {
    const contact = h.runtime.field.predictContacts({from: h.runtime.now, to, targets: h.paths()})[0];
    if (!contact) return null;
    h.at(contact.time); assert.equal(h.abilities.onProjectileContact(contact), true); return contact;
  };
  h.contacts = (to = h.runtime.now + 10) => { let count = 0; while (h.contact(to)) { if (++count > 100) throw new Error('Unbounded contacts'); } return count; };
  h.seed = (id, element) => h.runtime.hit({attackId: `seed:${id}:${element}:${h.runtime.now}`, element,
    target: h.runtime.targets.find(t => t.originalId === id), rawDamage: 0});
  h.addUnit = u => { h.session.units.push(u); clocks.set(u.id, new ReadinessSlot({id: `${u.id}:body`, duration: config.gods[u.god].body.interval_s, now: h.runtime.now})); };
  h.save = () => wire({now: h.runtime.now, units: h.session.units, progression: h.session.progression,
    result: h.session.result, clocks: [...clocks].map(([id, c]) => [id, c.snapshot()]), ledger: ledger.snapshot(),
    field: h.runtime.field.snapshot(), book: h.runtime.book.snapshot(), elements: h.runtime.elements.snapshot(),
    actors: h.runtime.actors.snapshot(), abilities: h.abilities.snapshot(), queue: h.queue, logs: h.logs, hits: h.hits, moves: h.moves,
    counters: [randomIndex, hitSequence, eventSequence]});
  h.load = saved => {
    h.runtime.now = saved.now; h.session.units = copy(saved.units); h.session.progression = copy(saved.progression); h.session.result = saved.result;
    clocks.clear(); saved.clocks.forEach(([id, c]) => clocks.set(id, ReadinessSlot.restore(c)));
    ledger = CombatLedger.restore(saved.ledger); h.ledger = ledger;
    h.runtime.field = ProjectileField.restore(saved.field); h.runtime.book = SynergyBook.restore(saved.book);
    h.runtime.elements = ElementState.restore(saved.elements); h.runtime.actors = ActorSystem.restore(saved.actors, {config: actorConfig});
    h.queue = copy(saved.queue); h.logs = copy(saved.logs); h.hits = copy(saved.hits); h.moves = copy(saved.moves);
    [randomIndex, hitSequence, eventSequence] = saved.counters;
    h.abilities = AbilitySystem.restore(saved.abilities, {runtime: h.runtime, session: h.session, config, battleConfig: smallConfig()});
  };
  return h;
}

test('all three layers first wait their full independent intervals and empty battlefield stores one ready', () => {
  // Arrange
  const h = harness({enemies: [], core: {wind: 1}});
  // Act
  h.at(100); h.abilities.autoStart(100); h.abilities.autoStart(100);
  // Assert
  assert.equal(h.abilities.instances.size, 0);
  assert.equal(h.abilities.nextReadyTime(100), Infinity);
  assert.equal(h.abilities.records.get('wind:0').innate.ready, true);
  assert.equal(h.abilities.records.get('wind:0').core.ready, true);
  assert.equal(h.clocks.get('wind:0').ready, true);
  const fresh = harness({core: {wind: 1}});
  assert.equal(fresh.abilities.nextReadyTime(0), 1.8);
  fresh.at(1.8 - Number.EPSILON); fresh.abilities.autoStart(fresh.runtime.now);
  assert.equal(fresh.abilities.instances.size, 0);
  fresh.at(1.8); fresh.abilities.autoStart(1.8);
  assert.deepEqual([...fresh.abilities.instances.values()].map(i => i.role), ['body']);
});

test('global S3 emits water function then all cores then damage skills then bodies before damage', () => {
  // Arrange
  const units = [unit('fire', 0), unit('water', 1), unit('wind', 2)];
  const h = harness({units, core: {fire: 1, water: 1, wind: 1}});
  for (const u of units) for (const role of ['innate', 'core', 'body']) h.ready(u.id, role);
  // Act
  h.abilities.autoStart(0);
  // Assert
  assert.deepEqual([...h.abilities.instances.values()].map(i => `${i.god}/${i.role}`),
    ['water/innate', 'fire/core', 'water/core', 'wind/core', 'fire/innate', 'wind/innate', 'fire/body', 'water/body', 'wind/body']);
  assert.equal(h.hits.length, 0);
  assert.equal(h.runtime.actors.pets.size, 1);
  assert.ok(h.queue.some(e => e.data.action === 'beam-tick' && e.time === 0));
  h.abilities.autoStart(0);
  assert.equal(h.abilities.instances.size, 9);
});

test('two water function clocks end at 7.56 and 8.4 without rescanning or storing future reduction', () => {
  // Arrange
  const h = harness({units: [unit('water', 0), unit('water', 1)], enemies: []});
  h.ready('water:0', 'innate'); h.ready('water:1', 'innate');
  // Act
  h.abilities.autoStart(0);
  // Assert
  close(h.abilities.records.get('water:0').innate.remaining, 7.56);
  close(h.abilities.records.get('water:1').innate.remaining, 8.4);
  assert.equal(h.abilities.instances.size, 2);
  h.abilities.autoStart(0); assert.equal(h.abilities.instances.size, 2);
});

test('water selects distinct other units and refreshes attack without stacking while reducing exact current skill R', () => {
  // Arrange
  const h = harness({units: [unit('water', 0), unit('water', 1), unit('fire', 2)], cards: {fire_attack: true, fire_speed: true}, core: {fire: 1}, rng: [0.99, 0]});
  const fire = h.session.units[2], record = h.abilities.records.get(fire.id);
  record.core.reduceRemaining(10 / 14.4, 0);
  // Act
  h.ready('water:0', 'innate'); h.ready('water:1', 'innate'); h.abilities.autoStart(0);
  // Assert
  close(record.core.remaining, 8.1);
  close(h.abilities._attack(fire, 0), 14.04);
  close(h.clocks.get(fire.id).duration, 1.8 / 1.15 / 1.1);
  const boosts = [...h.abilities.instances.values()].filter(i => i.god === 'water');
  boosts.forEach(i => { assert.equal(new Set(i.receivers).size, 2); assert.ok(!i.receivers.includes(i.sourceId)); });
  assert.equal(record.buff.expiresAt, 2.4);
});

test('restore does not mutate saved buffed body clock or enqueue a second buff expiry', () => {
  // Arrange
  const h = harness({units: [unit('water', 0), unit('fire', 1)], cards: {fire_speed: true}});
  h.ready('water:0', 'innate'); h.abilities.autoStart(0); h.at(0.123);
  const saved = wire(h.abilities.snapshot()), beforeClock = copy(h.clocks.get('fire:1').snapshot()), beforeQueue = copy(h.queue);
  // Act
  const restored = AbilitySystem.restore(saved, {runtime: h.runtime, session: h.session, config, battleConfig: smallConfig()});
  // Assert
  assert.deepEqual(h.clocks.get('fire:1').snapshot(), beforeClock);
  assert.deepEqual(h.queue, beforeQueue);
  assert.deepEqual(restored.snapshot(), saved);
});

test('jumping across boost expiry preserves the same body progress as splitting at the exact S0 boundary', () => {
  // Arrange
  const a = harness({units: [unit('water', 0), unit('fire', 1)]});
  const b = harness({units: [unit('water', 0), unit('fire', 1)]});
  for (const h of [a, b]) { h.ready('water:0', 'innate'); h.abilities.autoStart(0); h.clocks.get('fire:1').setDuration(10, 0); }
  // Act
  a.at(3); b.at(2.4); b.at(3);
  // Assert
  assert.deepEqual(a.clocks.get('fire:1').snapshot(), b.clocks.get('fire:1').snapshot());
});

for (const [god, damage, element] of [['wind', 10, 'wind'], ['thunder', 10, 'thunder'], ['water', 10, 'water'], ['fire', 8, 'fire'], ['ice', 10, 'ice']]) {
  test(`${god} body creates a real traveling projectile and pays its configured impact damage`, () => {
    // Arrange
    const h = harness({units: [unit(god)]});
    // Act
    h.start();
    assert.equal(h.hits.length, 0);
    const contact = h.contact();
    // Assert
    close(contact.time, 20 / config.gods[god].body.speed_u_s);
    assert.equal(h.hits.length, 1);
    close(h.hits[0].rawDamage, damage); close(h.hits[0].hpLoss, damage * 0.9);
    assert.equal(h.hits[0].element, element);
    assert.equal(h.clocks.get(`${god}:0`).remaining < h.clocks.get(`${god}:0`).duration, true);
  });
}

test('wind cards enlarge only body propagation and both blades retain independent 0.75 and 0.2625 attack snapshots', () => {
  // Arrange
  const h = harness({cards: {wind_multi: true, wind_enlarge: true, wind_attack: true},
    enemies: [enemy('e1', 50, 20), enemy('e2', 57, 20), enemy('e3', 58, 20), enemy('e4', 58.01, 20)]});
  h.seed('e1', 'fire'); h.hits.length = 0;
  // Act
  h.start(); h.contacts();
  // Assert
  assert.equal(h.runtime.field.instances.length, 2);
  assert.deepEqual(h.hits.map(hit => [hit.originalId, hit.element]), [
    ['e1', 'wind'], ['e2', 'fire'], ['e3', 'fire'], ['e1', 'wind'], ['e2', 'fire'], ['e3', 'fire']]);
  h.hits.filter(hit => hit.element === 'wind').forEach(hit => close(hit.rawDamage, 9.75));
  h.hits.filter(hit => hit.element === 'fire').forEach(hit => close(hit.rawDamage, 3.4125));
  assert.equal(h.runtime.elements.stateFor('e1').attachment.expiresAt, 3);
});

test('wind reads its source before a lethal primary and does not cascade propagation', () => {
  // Arrange
  const h = harness({enemies: [enemy('e1', 50, 20, {health: 1}), enemy('e2', 54, 20), enemy('e3', 59, 20)]});
  h.seed('e1', 'ice'); h.hits.length = 0;
  // Act
  h.start(); h.contact();
  // Assert
  assert.deepEqual(h.hits.map(hit => hit.originalId), ['e1', 'e2']);
  assert.equal(h.hits[0].finalDeath, true);
  close(h.hits[1].rawDamage, 3.5);
  assert.equal(h.runtime.elements.stateFor('e3').attachment, null);
});

for (const [cards, targets] of [[{}, 3], [{thunder_5: true}, 5], [{thunder_5: true, thunder_7: true}, 7]]) {
  test(`thunder chain travels through exactly ${targets} original enemies and continues after its first kill`, () => {
    // Arrange
    const h = harness({units: [unit('thunder')], cards,
      enemies: Array.from({length: 8}, (_, i) => enemy(`e${i + 1}`, 50, 20 + i, i === 0 ? {health: 1} : {}))});
    // Act
    h.start(); h.contacts();
    // Assert
    assert.equal(h.hits.length, targets);
    assert.equal(h.hits[0].finalDeath, true);
    close(h.hits[0].rawDamage, 10);
    h.hits.slice(1).forEach(hit => close(hit.rawDamage, 3.5));
    assert.equal(new Set(h.hits.map(hit => hit.originalId)).size, targets);
    assert.ok(h.hits.slice(1).every((hit, i) => hit.at > h.hits[i].at));
  });
}

test('dual thunder uses distinct heads and independent histories while single enemy uses one full chain', () => {
  // Arrange
  const dual = harness({units: [unit('thunder')], cards: {thunder_dual: true}, enemies: [enemy('e1', 50, 20), enemy('e2', 50, 21)]});
  const solo = harness({units: [unit('thunder')], cards: {thunder_dual: true}});
  // Act
  dual.start(); solo.start();
  assert.deepEqual(dual.runtime.field.instances.map(i => i.lock.originalId), ['e1', 'e2']);
  dual.contacts(); solo.contacts();
  // Assert
  assert.equal(dual.hits.length, 4);
  const perChain = Map.groupBy(dual.hits, hit => hit.attackId);
  [...perChain.values()].forEach(hits => { close(hits[0].rawDamage, 7.5); close(hits[1].rawDamage, 2.625); });
  assert.equal(solo.runtime.field.instances.length, 1);
  assert.equal(solo.hits.length, 1); close(solo.hits[0].rawDamage, 10);
});

test('an invalid locked target ends the remaining chain without choosing a replacement', () => {
  // Arrange
  const h = harness({units: [unit('thunder')], enemies: [enemy('e1', 50, 20), enemy('e2', 50, 21), enemy('e3', 50, 22)]});
  h.start(); h.contact();
  h.ledger.updateTarget('e2', {attackable: false});
  // Act
  h.at(1);
  // Assert
  assert.equal(h.contact(2), null);
  assert.equal(h.hits.length, 1);
  assert.equal(h.runtime.field.instances[0].endReason, 'target_invalid');
});

test('water splash samples nearest two neighbors at impact and never pays splash to its primary', () => {
  // Arrange
  const h = harness({units: [unit('water')], enemies: [enemy('e1', 50, 20), enemy('e2', 54, 20), enemy('e3', 56, 20), enemy('e4', 56.1, 20)]});
  // Act
  h.start(); h.contact();
  // Assert
  assert.deepEqual(h.hits.map(hit => [hit.originalId, hit.rawDamage]), [['e1', 10], ['e2', 2], ['e3', 2]]);
});

test('fire dual and attack cards pay explosion-only 0.6 damage to each in-range enemy per fireball', () => {
  // Arrange
  const h = harness({units: [unit('fire')], cards: {fire_dual: true, fire_attack: true},
    enemies: [enemy('e1', 50, 20), enemy('e2', 55, 20), enemy('e3', 55.01, 20)]});
  // Act
  h.start(); h.contacts();
  // Assert
  assert.equal(h.hits.length, 4);
  assert.deepEqual(h.hits.map(hit => hit.originalId), ['e1', 'e2', 'e1', 'e2']);
  h.hits.forEach(hit => close(hit.rawDamage, 7.8));
});

test('ice dual attack and piercing cards create exactly one extra real target per cone at 0.5625A', () => {
  // Arrange
  const h = harness({units: [unit('ice')], cards: {ice_dual: true, ice_attack: true, ice_pierce: true},
    enemies: [enemy('e1', 50, 20), enemy('e2', 50.5, 22), enemy('e3', 50, 24)]});
  // Act
  h.start(); h.contacts();
  // Assert
  assert.equal(h.hits.length, 4);
  const perCone = Map.groupBy(h.hits, hit => hit.attackId);
  [...perCone.values()].forEach(hits => {
    assert.deepEqual(hits.map(hit => hit.originalId), ['e1', 'e2']);
    close(hits[0].rawDamage, 9.75); close(hits[1].rawDamage, 7.3125);
    assert.equal(hits[0].elementAttempted, true); assert.equal(hits[1].elementAttempted, true);
  });
});

test('gust ignores body enlargement and pushes surviving primary and propagated neighbor by their own boss limits', () => {
  // Arrange
  const h = harness({cards: {wind_enlarge: true}, enemies: [enemy('e1', 50, 20, {flags: {boss: true}}), enemy('e2', 55, 20), enemy('e3', 57, 20)]});
  h.seed('e1', 'water'); h.hits.length = 0;
  // Act
  h.start('wind:0', 'innate'); h.contact();
  // Assert
  assert.deepEqual(h.hits.map(hit => [hit.originalId, hit.rawDamage]), [['e1', 9], ['e2', 3.5]]);
  assert.deepEqual(h.moves.map(move => [move.targetId, move.vector, move.duration]), [['e2', p(0, 1), 0.25], ['e1', p(0, 1), 0.25]]);
});

test('focused thunder follows its original life at 0.25 and an invalid lock lands nowhere', () => {
  // Arrange
  const h = harness({units: [unit('thunder')]});
  h.start('thunder:0', 'innate');
  h.ledger.updateTarget('e1', {position: p(90, 80)});
  // Act
  h.timers(0.25);
  // Assert
  assert.equal(h.hits.length, 1); close(h.hits[0].rawDamage, 18); assert.equal(h.hits[0].at, 0.25);
  const invalid = harness({units: [unit('thunder')], enemies: [enemy(), enemy('e2', 55, 20)]});
  invalid.start('thunder:0', 'innate'); invalid.ledger.updateTarget('e1', {attackable: false}); invalid.timers(0.25);
  assert.equal(invalid.hits.length, 0);
});

test('fire beam fixes its direction but samples fresh enemies each segment and finishes after source removal', () => {
  // Arrange
  const h = harness({units: [unit('fire')], enemies: [enemy(), enemy('e2', 60, 20)]});
  h.start('fire:0', 'innate'); h.timers(0);
  assert.equal(h.hits.length, 1);
  h.session.units = []; h.abilities.onRoster({accepted: true}, [], 0);
  h.ledger.updateTarget('e1', {position: p(80, 20)}); h.ledger.updateTarget('e2', {position: p(52.5, 25)});
  // Act
  h.timers(0.25);
  // Assert
  assert.deepEqual(h.hits.map(hit => [hit.originalId, hit.at, hit.rawDamage]), [['e1', 0, 10], ['e2', 0.25, 10]]);
  assert.equal(h.abilities.records.size, 0);
  assert.equal(h.abilities.handleEvent({kind: 'ability', action: 'beam-tick', id: 'ability:1', index: 1}, {time: 0.25}), false);
});

test('frost ring fixes its nearest-source original position and applies timed slow to its actual surviving occupants', () => {
  // Arrange
  const h = harness({units: [unit('ice')], enemies: [enemy(), enemy('e2', 80, 60)], rng: [0.99]});
  h.start('ice:0', 'innate');
  h.ledger.updateTarget('e2', {position: p(50, 20)}); h.ledger.updateTarget('e1', {position: p(86, 60)});
  // Act
  h.timers(0.35);
  // Assert
  assert.deepEqual(h.hits.map(hit => [hit.originalId, hit.rawDamage]), [['e2', 13]]);
  const slow = h.runtime.elements.stateFor('e2').slow;
  assert.equal(slow.strength, 0.2); assert.equal(slow.expiresAt, 1.85);
});

for (const level of [1, 2]) {
  test(`level ${level} vortex starts at 0.5 and retains its exact final planned tick`, () => {
    // Arrange
    const h = harness({core: {wind: level}});
    // Act
    h.start('wind:0', 'core');
    const duration = level === 1 ? 3 : 4;
    assert.equal(h.hits.length, 0);
    assert.equal(h.queue.length, duration * 2);
    assert.equal(h.queue.at(-1).order[0], 0);
    h.timers(duration);
    // Assert
    assert.equal(h.hits.length, duration * 2);
    assert.deepEqual(h.hits.map(hit => hit.at), Array.from({length: duration * 2}, (_, i) => (i + 1) / 2));
    h.hits.forEach(hit => close(hit.rawDamage, 2.5));
    assert.equal(h.runtime.book.get('ability:1').radius, level === 1 ? 8 : 10);
    assert.equal(h.abilities.records.get('wind:0').core.remaining, 14.4 - duration);
  });

  test(`level ${level} thunder schedules every CONTACT probe before its HIT ground including the third strike`, () => {
    // Arrange
    const h = harness({units: [unit('thunder')], core: {thunder: level}});
    // Act
    h.start('thunder:0', 'core');
    const order = h.queue.toSorted(eventOrder);
    h.timers(1.4);
    // Assert
    assert.deepEqual(order.map(e => [e.time, e.data.action, e.order[0]]), [
      [0.4, 'thunder-probe', 1], [0.4, 'thunder-ground', 2],
      [0.9, 'thunder-probe', 1], [0.9, 'thunder-ground', 2],
      [1.4, 'thunder-probe', 1], [1.4, 'thunder-ground', 2]]);
    assert.deepEqual(h.hits.map(hit => hit.at), [0.4, 0.9, 1.4]);
    h.hits.forEach(hit => close(hit.rawDamage, level === 1 ? 6 : 8));
    assert.equal(h.runtime.elements.stateFor('e1').attachment.expiresAt, 3.4);
    assert.deepEqual(h.runtime.book.get('ability:1').probedTimes, [0.4, 0.9, 1.4]);
  });

  for (const god of ['fire', 'ice']) {
    test(`level ${level} ${god} core crosses enemies once at its actual width speed and damage`, () => {
      // Arrange
      const h = harness({units: [unit(god)], core: {[god]: level}, enemies: [enemy(), enemy('e2', 54, 25), enemy('e3', 70, 30)]});
      // Act
      h.start(`${god}:0`, 'core');
      const projectile = h.runtime.field.instances[0]; h.contacts();
      // Assert
      assert.equal(projectile.kind, god === 'fire' ? 'fire_dragon' : 'phoenix');
      assert.equal(projectile.speed, god === 'fire' ? 40 : 25);
      assert.equal(projectile.halfWidth, god === 'fire' ? (level === 1 ? 5 : 7) : (level === 1 ? 6 : 8));
      assert.deepEqual(h.hits.map(hit => hit.originalId), ['e1', 'e2']);
      const damage = god === 'fire' ? (level === 1 ? 30 : 40) : (level === 1 ? 25 : 35);
      h.hits.forEach(hit => close(hit.rawDamage, damage));
      assert.deepEqual(h.runtime.book.get('ability:1').hitIds, ['e1', 'e2']);
    });
  }

  test(`level ${level} water core delegates one pet with its summon-time attack and fixed HP`, () => {
    // Arrange
    const h = harness({units: [unit('water', 0, {tier: 3})], core: {water: level}});
    // Act
    h.start('water:0', 'core');
    const pet = [...h.runtime.actors.pets.values()][0];
    // Assert
    assert.equal(pet.maxHp, level === 1 ? 60 : 75);
    close(pet.attackSnapshot, 35.2); close(pet.rawDamage, 35.2 * (level === 1 ? 0.6 : 0.75));
    assert.deepEqual(pet.position, p(50, 2)); assert.equal(pet.expiresAt, 20.4);
    h.ready('water:0', 'core'); h.abilities.autoStart(0);
    assert.equal(h.runtime.actors.pets.size, 1); assert.equal(h.abilities.records.get('water:0').core.ready, true);
  });
}

test('learning water core waits full 26.4 but an already learned newly spawned water immediately summons with a new owner', () => {
  // Arrange
  const learned = harness({units: [unit('water')], enemies: []});
  learned.session.progression.core.water = 1;
  // Act
  learned.abilities.onProgression(0); learned.abilities.autoStart(0);
  // Assert
  assert.equal(learned.abilities.records.get('water:0').core.remaining, 26.4);
  assert.equal(learned.runtime.actors.pets.size, 0);
  const spawned = harness({units: [], core: {water: 1}});
  const water = unit('water'); spawned.addUnit(water);
  spawned.abilities.onRoster({accepted: true, unit: water}, [], 0); spawned.abilities.autoStart(0);
  assert.equal(spawned.runtime.actors.pets.size, 1);
  assert.equal(spawned.abilities.records.get(water.id).core.remaining, 26.4);
  const old = [...spawned.runtime.actors.pets.values()][0];
  spawned.session.units = []; spawned.abilities.onRoster({accepted: true}, [water], 0);
  const merged = unit('water', 2, {tier: 2}); spawned.addUnit(merged);
  spawned.abilities.onRoster({accepted: true, unit: merged, targetId: water.id}, [water], 0); spawned.abilities.autoStart(0);
  assert.equal(spawned.runtime.actors.pets.size, 2);
  assert.equal(old.active, true);
  assert.notEqual([...spawned.runtime.actors.pets.values()][1].sourceId, old.sourceId);
});

test('vortex keeps its original five direct identities after death and only the first attached source propagates once', () => {
  // Arrange
  const h = harness({core: {wind: 1}, enemies: Array.from({length: 6}, (_, i) => enemy(`e${i + 1}`, 50, 20 + i))});
  h.seed('e1', 'water'); h.hits.length = 0;
  // Act
  h.start('wind:0', 'core'); h.timers(0.5);
  const spread = h.hits.filter(hit => hit.element === 'water');
  h.runtime.hit({attackId: 'kill', element: 'wind', target: h.runtime.targets[0], rawDamage: 2000});
  h.timers(1);
  // Assert
  assert.equal(spread.length, 2); spread.forEach(hit => close(hit.rawDamage, 3.5));
  assert.equal(h.hits.filter(hit => hit.element === 'water').length, 2);
  assert.deepEqual(h.runtime.book.get('ability:1').directIds, ['e1', 'e2', 'e3', 'e4', 'e5']);
  assert.equal(h.hits.some(hit => hit.attackId === 'ability:1:wind' && hit.originalId === 'e6'), false);
});

test('source with no neighbor consumes vortex propagation so late arrival receives no makeup spread', () => {
  // Arrange
  const h = harness({core: {wind: 1}, enemies: [enemy(), enemy('e2', 90, 80)]});
  h.seed('e1', 'fire'); h.hits.length = 0;
  // Act
  h.start('wind:0', 'core'); h.timers(0.5);
  h.ledger.updateTarget('e2', {position: p(54, 20)}); h.timers(1);
  // Assert
  assert.equal(h.runtime.book.get('ability:1').spreadConsumed, true);
  assert.equal(h.hits.some(hit => hit.element === 'fire'), false);
});

test('real fire dragon contact converts future vortex ticks to 0.35 max A with no double wind payment', () => {
  // Arrange
  const h = harness({units: [unit('wind', 0), unit('fire', 1, {tier: 2})], core: {wind: 1, fire: 1}});
  h.ready('wind:0', 'core'); h.ready('fire:1', 'core'); h.abilities.autoStart(0);
  // Act
  const contact = h.runtime.book.findFireContacts({from: 0, to: 0.5})[0];
  assert.equal(contact.time, 0.3); h.at(0.3);
  assert.equal(h.runtime.book.resolveFireContacts({from: 0.3, to: 0.3}).length, 1);
  h.timers(3);
  // Assert
  assert.equal(h.hits.length, 6);
  h.hits.forEach(hit => { assert.equal(hit.element, 'fire'); close(hit.rawDamage, 7); });
  assert.equal(h.runtime.book.get('ability:1').spreadConsumed, true);
  assert.equal(h.runtime.book.get('ability:2').success.vortexId, 'ability:1');
});

test('vortex fire spread history survives conversion and prevents new attachment but still deals later damage', () => {
  // Arrange
  const h = harness({units: [unit('wind', 0), unit('fire', 1, {tier: 2})], core: {wind: 1, fire: 1}, enemies: [enemy(), enemy('e2', 54, 20)]});
  h.seed('e1', 'fire'); h.hits.length = 0;
  h.start('wind:0', 'core'); h.timers(0.5);
  const before = h.runtime.elements.stateFor('e2').attachment.expiresAt;
  // Act
  h.start('fire:1', 'core');
  const conversionAt = h.runtime.book.findFireContacts({from: 0.5, to: 1})[0].time;
  h.at(conversionAt); h.runtime.book.resolveFireContacts({from: conversionAt, to: conversionAt}); h.timers(1);
  // Assert
  const hits = h.hits.filter(hit => hit.element === 'fire' && hit.originalId === 'e2');
  assert.deepEqual(hits.map(hit => hit.elementAttempted), [true, false]);
  close(hits[0].rawDamage, 3.5); close(hits[1].rawDamage, 7);
  assert.equal(h.runtime.elements.stateFor('e2').attachment.expiresAt, before);
  assert.equal(h.runtime.book.get('ability:1').fireAttemptIds.includes('e2'), true);
});

test('phoenix selection uses current highest tier then earliest reached time and emitted forms stay fixed', () => {
  // Arrange
  const h = harness({units: [unit('ice', 2, {tier: 2, createdAt: 1}), unit('ice', 0, {tier: 2}), unit('ice', 1)], core: {ice: 1}});
  h.session.units.forEach(u => h.ready(u.id, 'core'));
  // Act
  h.abilities.autoStart(0);
  const before = [...h.abilities.instances.values()].map(i => ({sourceId: i.sourceId, kind: i.kind}));
  h.session.units = [unit('ice', 3, {tier: 3})]; h.addUnit(unit('wind', 4));
  h.abilities.onRoster({accepted: true}, [], 0);
  // Assert
  assert.deepEqual(before, [{sourceId: 'ice:0', kind: 'phoenix'}, {sourceId: 'ice:1', kind: 'ice_ball'}, {sourceId: 'ice:2', kind: 'ice_ball'}]);
  assert.deepEqual([...h.abilities.instances.values()].map(i => ({sourceId: i.sourceId, kind: i.kind})), before);
});

test('actual thunder probe strengthens only future phoenix contacts and never replays a prior target', () => {
  // Arrange — first enemy is struck at .2; the next lies after the .4 probe.
  const h = harness({units: [unit('ice', 0), unit('thunder', 1)], core: {ice: 1, thunder: 1},
    enemies: [enemy('e1', 50, 5), enemy('e2', 50, 20)]});
  h.ready('ice:0', 'core'); h.ready('thunder:1', 'core'); h.abilities.autoStart(0);
  // Act
  h.contact(0.4); assert.equal(h.hits[0].phoenixDebuff, false);
  h.timers(0.4); h.contact(1);
  // Assert
  const phoenix = h.hits.filter(hit => hit.attackId === 'ability:1');
  assert.deepEqual(phoenix.map(hit => [hit.originalId, hit.phoenixDebuff]), [['e1', false], ['e2', true]]);
  assert.equal(h.runtime.elements.stateFor('e1').resistance.source, 'superconduct');
  assert.equal(h.runtime.elements.stateFor('e1').resistance.strength, 0.15);
  assert.equal(h.runtime.elements.stateFor('e2').resistance.strength, 0.1);
  close(h.runtime.elements.stateFor('e2').resistance.expiresAt, 3.8);
  assert.equal(h.runtime.book.get('ability:2').success.phoenixId, 'ability:1');
});

test('refreshing water boost preserves progress and the obsolete expiry cannot clear the newer buff', () => {
  // Arrange
  const h = harness({units: [unit('water', 0), unit('fire', 1)]});
  h.start('water:0', 'innate'); h.at(1);
  const progress = h.clocks.get('fire:1').progress;
  // Act
  h.start('water:0', 'innate'); h.timers(2.4);
  // Assert
  assert.equal(h.abilities.records.get('fire:1').buff.expiresAt, 3.4);
  close(h.abilities._attack(h.session.units[1], 2.4), 10.8);
  assert.ok(h.clocks.get('fire:1').progress >= progress);
  h.timers(3.4);
  assert.equal(h.abilities.records.get('fire:1').buff, null);
  assert.equal(h.clocks.get('fire:1').duration, 1.8);
});

test('tiny positive skill R receives two exact reductions without becoming ready', () => {
  // Arrange
  const h = harness({units: [unit('water', 0), unit('water', 1), unit('fire', 2)], core: {fire: 1}, rng: [0.99, 0]});
  const record = h.abilities.records.get('fire:2');
  record.core = ReadinessSlot.restore({version: 1, id: 'fire:2:core', duration: 12, remaining: 0.001, now: 0, lastConsumedAt: null});
  // Act
  h.ready('water:0', 'innate'); h.ready('water:1', 'innate'); h.abilities.autoStart(0);
  // Assert
  close(record.core.remaining, 0.00081); assert.equal(record.core.ready, false);
  close(h.abilities.nextReadyTime(0), 0.00081);
});

test('upgrading a core changes future casts only and does not restart its independent cooldown', () => {
  // Arrange
  const h = harness({units: [unit('fire')], core: {fire: 1}});
  h.start('fire:0', 'core'); h.at(1);
  const before = h.abilities.records.get('fire:0').core.snapshot();
  // Act
  h.session.progression.core.fire = 2; h.session.progression.normal.fire_attack = true; h.abilities.onProgression(1);
  // Assert
  assert.deepEqual(h.abilities.records.get('fire:0').core.snapshot(), before);
  const old = h.abilities.instances.get('ability:1');
  assert.equal(old.level, 1); assert.equal(old.coefficient, 3); assert.equal(old.attack, 10);
  h.start('fire:0', 'core');
  const next = h.abilities.instances.get('ability:2');
  assert.equal(next.level, 2); assert.equal(next.coefficient, 4); assert.equal(next.attack, 13);
});

test('merge inherits only target skill fractions and target buff remainder while its old emitted projectile survives', () => {
  // Arrange
  const source = unit('fire', 0), target = unit('fire', 1);
  const h = harness({units: [source, target], core: {fire: 1}});
  h.start(source.id, 'core'); h.at(0.125);
  const targetRecord = h.abilities.records.get(target.id);
  targetRecord.innate.reduceRemaining(0.5, h.runtime.now); targetRecord.core.reduceRemaining(0.25, h.runtime.now);
  targetRecord.buff = {expiresAt: 1.75};
  const innateFraction = targetRecord.innate.remaining / targetRecord.innate.duration;
  const coreFraction = targetRecord.core.remaining / targetRecord.core.duration;
  const oldInstance = copy(h.abilities.instances.get('ability:1'));
  const merged = unit('fire', 2, {tier: 2, slot: target.slot, createdAt: h.runtime.now});
  h.session.units = [merged]; h.clocks.set(merged.id, new ReadinessSlot({id: `${merged.id}:body`, duration: 1.8, now: h.runtime.now}));
  // Act
  h.abilities.onRoster({accepted: true, sourceId: source.id, targetId: target.id, unit: merged}, [source, target], h.runtime.now);
  h.contacts(1);
  // Assert
  const record = h.abilities.records.get(merged.id);
  assert.equal(h.abilities.records.size, 1);
  close(record.innate.remaining / record.innate.duration, innateFraction - (h.runtime.now - 0.125) / 7.2);
  close(record.core.remaining / record.core.duration, coreFraction - (h.runtime.now - 0.125) / 14.4);
  assert.equal(record.buff.expiresAt, 1.75);
  assert.deepEqual(h.abilities.instances.get('ability:1'), oldInstance);
  assert.equal(h.hits[0].rawDamage, 30);
  assert.equal(h.hits[0].attackId, 'ability:1');
});

test('vortex pull rejects super armor on its first tick permanently for that cast', () => {
  // Arrange
  const h = harness({core: {wind: 1}, enemies: [enemy(), enemy('e2', 54, 22, {flags: {superArmor: true}})]});
  // Act
  h.start('wind:0', 'core'); h.timers(0.5);
  h.flags.set('e2', {superArmor: false}); h.timers(1.5);
  // Assert
  assert.equal(h.moves.some(move => move.targetId === 'e2'), false);
  const windows = h.abilities.pullWindows.filter(w => w.targetId === 'e2');
  assert.equal(windows.length, 1); assert.equal(windows[0].denied, true); assert.equal(windows[0].endAt, 1);
});

test('vortex pull yields to an active displacement and its original window expires without debt or inward motion', () => {
  // Arrange
  const h = harness({core: {wind: 1}, enemies: [enemy(), enemy('e2', 54, 22)]});
  h.runtime.actors.enemies.set('e2', {displacements: [{start: 0.4, end: 1.2, velocity: p(0, 4)}]});
  // Act
  h.start('wind:0', 'core'); h.timers(0.5); h.at(0.75); h.abilities.autoStart(0.75);
  h.runtime.actors.enemies.get('e2').displacements = []; h.timers(1.5); h.abilities.autoStart(1.5);
  // Assert
  assert.equal(h.moves.some(move => move.targetId === 'e2'), false);
  assert.equal(h.abilities.pullWindows.filter(w => w.targetId === 'e2').length, 1);
});

test('two vortex windows choose one earliest legal nonzero pull with capped horizontal and away-from-wall movement', () => {
  // Arrange
  const h = harness({units: [unit('wind', 0), unit('wind', 1)], core: {wind: 1}, enemies: [enemy(), enemy('e2', 54, 22)]});
  h.ready('wind:0', 'core'); h.ready('wind:1', 'core'); h.abilities.autoStart(0);
  // Act
  h.timers(0.5); h.abilities.autoStart(0.5);
  // Assert
  const moves = h.moves.filter(move => move.targetId === 'e2');
  assert.equal(moves.length, 1); assert.deepEqual(moves[0].vector, p(-4, 0)); assert.equal(moves[0].duration, 0.5);
  assert.equal(h.abilities.pullOwners.get('e2').id, 'ability:1:e2');
  assert.equal(h.abilities.pullWindows.filter(w => w.targetId === 'e2').length, 2);
});

test('a replaced pull releases its ownership after the intervening knockback ends so the next legal vortex can use its remaining window', () => {
  // Arrange
  const h = harness({units: [unit('wind', 0), unit('wind', 1)], core: {wind: 1}, enemies: [enemy(), enemy('e2', 54, 22)]});
  const actor = {displacements: []}; h.runtime.actors.enemies.set('e2', actor);
  const originalDisplace = h.runtime.displace.bind(h.runtime);
  h.runtime.displace = (target, vector, duration) => {
    const accepted = originalDisplace(target, vector, duration);
    if (accepted && target.originalId === 'e2') actor.displacements = [{start: h.runtime.now, end: h.runtime.now + duration,
      velocity: p(vector.x / duration, vector.y / duration)}];
    return accepted;
  };
  h.ready('wind:0', 'core'); h.ready('wind:1', 'core'); h.abilities.autoStart(0); h.timers(0.5);
  // Act
  h.at(0.6); actor.displacements = [{start: 0.6, end: 0.7, velocity: p(0, 10)}]; h.abilities.autoStart(0.6);
  assert.equal(h.moves.filter(move => move.targetId === 'e2').length, 1);
  h.at(0.7); h.abilities.autoStart(0.7);
  // Assert
  const moves = h.moves.filter(move => move.targetId === 'e2');
  assert.equal(moves.length, 2); close(moves[1].at, 0.7); close(moves[1].duration, 0.3);
  close(moves[1].vector.x, -2.4); assert.equal(moves[1].vector.y, 0);
  assert.equal(h.abilities.pullOwners.get('e2').id, 'ability:2:e2');
});

test('same-build JSON restore preserves all remaining ticks projectile histories boost clocks and queued receipts', () => {
  // Arrange
  const options = {units: [unit('water', 0), unit('wind', 1), unit('fire', 2), unit('ice', 3)],
    core: {wind: 1, fire: 1, ice: 1}, enemies: [enemy(), enemy('e2', 54, 23)], cards: {fire_speed: true}};
  const direct = harness(options);
  for (const u of options.units) { direct.ready(u.id, 'innate'); if (u.god !== 'water') direct.ready(u.id, 'core'); }
  direct.abilities.autoStart(0); direct.timers(0.5);
  const saved = direct.save(), restored = harness(options); restored.load(saved);
  // Act
  direct.timers(3); restored.timers(3);
  // Assert
  assert.deepEqual(restored.save(), direct.save());
  assert.equal(restored.hits.filter(hit => hit.attackId === 'ability:1').length, 0);
  assert.deepEqual(restored.abilities.snapshot().handled, direct.abilities.snapshot().handled);
});

test('result locking inside a multi-target event immediately prevents its remaining damage and all new starts', () => {
  // Arrange
  const h = harness({units: [unit('fire')], enemies: [enemy(), enemy('e2', 54, 20)]});
  h.onHit = () => { h.session.result = {outcome: 'defeat', at: h.runtime.now}; };
  h.start();
  // Act
  h.contact(); const count = h.abilities.instances.size;
  h.ready('fire:0', 'innate'); h.abilities.autoStart(h.runtime.now);
  // Assert
  assert.equal(h.hits.length, 1); assert.equal(h.abilities.instances.size, count);
});
