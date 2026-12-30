// PROTOTYPE - NOT FOR PRODUCTION
// Actual resolver/status/ledger components; no natural combat, enemy AI, rendering or SDK claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../prototypes/five-gods-v2/data/player_combat.json' with { type: 'json' };
import { ElementState } from '../../prototypes/five-gods-v2/core/elements.mjs';
import { CombatLedger } from '../../prototypes/five-gods-v2/core/ledger.mjs';
import { ledgerOptions } from './fixtures.mjs';

const target = (changes = {}) => ({ originalId: 'enemy1', lifeSegmentId: 'enemy1:life1', boss: false, ...changes });
const state = () => new ElementState({ config });
const wire = (value) => JSON.parse(JSON.stringify(value));
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} expected ${expected}`);
function strike(component, element, at, options = {}) {
  const plan = component.planHit({ target: target(), element, rawDamage: 100, at, ...options });
  const committed = component.commit(plan, { survived: true });
  assert.equal(committed.accepted, true);
  return { plan, committed };
}
function status(component, kind, strength, duration, at, extra = {}) {
  return component.applyStatus({ originalId: 'enemy1', lifeSegmentId: 'enemy1:life1', kind, strength, duration, at, ...extra });
}

test('real player catalogue carries all five three-layer kits twelve card parameters and the current two fusions', () => {
  // Arrange
  const types = ['wind', 'thunder', 'water', 'fire', 'ice'];
  // Act / Assert
  assert.deepEqual(Object.keys(config.gods), types);
  assert.equal(Object.keys(config.normal_cards).length, 12);
  types.forEach((type) => {
    assert.ok(config.gods[type].body.interval_s > 0);
    assert.ok(config.gods[type].innate.cooldown_s > 0);
    assert.deepEqual(config.gods[type].core.levels.map((level) => level.level), [1, 2]);
  });
  assert.deepEqual(types.map(type => {
    const {body, innate, core} = config.gods[type];
    return [body.interval_s, innate.cooldown_s, core.cooldown_s];
  }), [[1.8, 8.4, 14.4], [1.44, 7.2, 12], [1.8, 8.4, 26.4], [1.8, 7.2, 14.4], [2.04, 8.4, 18]]);
  assert.equal(config.gods.thunder.innate.coefficient, 1.8);
  assert.deepEqual(config.gods.thunder.core.tick_times_s, [0.4, 0.9, 1.4]);
  assert.equal(config.gods.water.core.lifetime_s, 20.4);
  assert.equal(config.gods.wind.core.pull.duration_s, 0.5);
  assert.equal(config.normal_cards.ice_pierce.half_width_u, 0.6);
  assert.deepEqual(Object.keys(config.fusions), ['fire_vortex', 'thunder_phoenix']);
});

for (const element of ['wind', 'thunder', 'water', 'fire', 'ice']) {
  test(`${element} resolves real pre-curtain damage and only non-wind creates one timed attachment`, () => {
    // Arrange
    const component = state();
    // Act
    const { plan } = strike(component, element, 0);
    const current = component.stateFor('enemy1');
    // Assert
    assert.equal(plan.preCurtainDamage, 90);
    assert.equal(plan.reaction, null);
    if (element === 'wind') assert.equal(current.attachment, null);
    else assert.deepEqual(current.attachment, { element, expiresAt: 3 });
  });
}

const reactions = [
  ['water', 'fire', 'vaporize', 1.5, null],
  ['fire', 'ice', 'melt', 2, null],
  ['thunder', 'water', 'electrocharged', 1, 'thunder'],
  ['thunder', 'ice', 'superconduct', 1, null],
  ['water', 'ice', 'freeze', 1, 'ice'],
  ['thunder', 'fire', 'overload', 1, null],
];
for (const [first, second, reaction, multiplier, residual] of reactions) {
  for (const reversed of [false, true]) {
    const [seed, incoming] = reversed ? [second, first] : [first, second];
    test(`${seed} then ${incoming} applies ${reaction} once with its exact residual and actual status`, () => {
      // Arrange
      const component = state();
      strike(component, seed, 0);
      // Act
      const { plan, committed } = strike(component, incoming, 0.25);
      const current = component.stateFor('enemy1');
      // Assert
      assert.equal(plan.reaction, reaction);
      close(plan.preCurtainDamage, 100 * multiplier * 0.9);
      if (residual) assert.deepEqual(current.attachment, { element: residual, expiresAt: 3.25 });
      else assert.equal(current.attachment, null);
      if (reaction === 'electrocharged') { assert.equal(current.slow.strength, 0.3); assert.equal(current.slow.expiresAt, 2.25); }
      if (reaction === 'superconduct') { assert.equal(current.resistance.strength, 0.15); assert.equal(current.resistance.expiresAt, 3.25); }
      if (reaction === 'freeze') { assert.equal(current.frozen, true); assert.equal(current.freeze.expiresAt, 1.45); }
      if (reaction === 'overload') {
        assert.equal(committed.effects.some((effect) => effect.kind === 'knockback'), false);
        assert.equal(plan.explosion.radius, 2);
        // This legacy component fixture supplies no contributor A; never infer A from rawDamage.
        assert.equal(plan.explosion.rawDamage, 0);
      }
    });
  }
}

test('same-element hits refresh only their attachment and wind does not consume or refresh that source', () => {
  // Arrange
  const component = state();
  strike(component, 'water', 0);
  // Act
  strike(component, 'water', 1);
  const refreshed = component.stateFor('enemy1');
  strike(component, 'wind', 2);
  const afterWind = component.stateFor('enemy1');
  // Assert
  assert.deepEqual(refreshed.attachment, { element: 'water', expiresAt: 4 });
  assert.deepEqual(afterWind.attachment, refreshed.attachment);
  assert.equal(component.stateFor('enemy1', 4).attachment, null);
});

test('an attachment expires before a hit at its exact end so that hit attaches rather than reacting', () => {
  // Arrange
  const component = state();
  strike(component, 'water', 0);
  // Act
  const { plan, committed } = strike(component, 'fire', 3);
  // Assert
  assert.equal(plan.reaction, null);
  assert.equal(plan.preCurtainDamage, 90);
  assert.equal(component.stateFor('enemy1').attachment.element, 'fire');
  assert.ok(committed.expiryEvents.some((event) => event.kind === 'attachment_expired' && event.at === 3));
});

test('explicit propagated non-wind hits use receiver resistance and fresh receiver timers independently of a wind source', () => {
  // Arrange
  const component = state();
  strike(component, 'water', 0, { target: target({ originalId: 'source', lifeSegmentId: 'source:life1' }) });
  strike(component, 'fire', 1);
  // Act
  const { plan } = strike(component, 'water', 2.5, { rawDamage: 35 });
  // Assert
  assert.equal(plan.reaction, 'vaporize');
  close(plan.preCurtainDamage, 47.25);
  assert.equal(component.stateFor('source').attachment.expiresAt, 3);
  assert.equal(component.stateFor('enemy1').attachment, null);
  assert.equal(component.snapshot().targets.length, 2);
});

test('attachment immunity and a spent element attempt suppress new reactions while leaving damage and the old attachment intact', () => {
  // Arrange
  const component = state();
  strike(component, 'water', 0);
  // Act
  const immune = strike(component, 'fire', 0.5, { target: target({ attachmentImmune: true }) });
  const spent = strike(component, 'fire', 1, { elementAttempted: false });
  // Assert
  for (const result of [immune, spent]) { assert.equal(result.plan.reaction, null); assert.equal(result.plan.preCurtainDamage, 90); }
  assert.deepEqual(component.stateFor('enemy1').attachment, { element: 'water', expiresAt: 3 });
});

test('zero raw damage and damage immunity preserve legal reaction state attempts without creating damage', () => {
  // Arrange
  const component = state();
  strike(component, 'water', 0);
  // Act
  const zero = strike(component, 'thunder', 0.5, { rawDamage: 0 });
  const immune = strike(component, 'water', 1, { target: target({ damageImmune: true }) });
  // Assert
  assert.equal(zero.plan.preCurtainDamage, 0);
  assert.equal(zero.plan.reaction, 'electrocharged');
  assert.equal(immune.plan.preCurtainDamage, 0);
  assert.equal(immune.plan.reaction, 'electrocharged');
  assert.equal(component.stateFor('enemy1').slow.expiresAt, 3);
  assert.equal(component.stateFor('enemy1').attachment.element, 'thunder');
});

test('superconduct damage uses the old resistance and old bulwark factor before its later reduction and opened window', () => {
  // Arrange
  const component = state();
  const boss = target({ boss: true });
  strike(component, 'ice', 0, { target: boss });
  // Act
  const triggering = strike(component, 'thunder', 0.5, { target: boss, damageFactor: 0.5 });
  const nextProtected = strike(component, 'wind', 0.75, { target: boss, damageFactor: 0.5 });
  const nextOpened = strike(component, 'wind', 1, { target: boss, damageFactor: 1 });
  // Assert
  assert.equal(triggering.plan.preCurtainDamage, 40);
  assert.equal(triggering.committed.reaction, 'superconduct');
  close(nextProtected.plan.preCurtainDamage, 47.5);
  close(nextOpened.plan.preCurtainDamage, 95);
});

test('phoenix debuff starts after its own ice damage and creates no extra thunder attachment or superconduct', () => {
  // Arrange
  const component = state();
  // Act
  const hit = strike(component, 'ice', 0, { target: target({ boss: true }), phoenixDebuff: true });
  const following = strike(component, 'wind', 1, { target: target({ boss: true }) });
  // Assert
  assert.equal(hit.plan.preCurtainDamage, 80);
  assert.equal(hit.plan.reaction, null);
  assert.equal(component.stateFor('enemy1').attachment.element, 'ice');
  assert.equal(component.stateFor('enemy1').resistance.strength, 0.1);
  assert.equal(following.plan.preCurtainDamage, 90);
});

test('strong superconduct replaces phoenix with its own full duration and later weak phoenix cannot refresh or return', () => {
  // Arrange
  const component = state();
  strike(component, 'ice', 0, { phoenixDebuff: true });
  // Act
  strike(component, 'thunder', 1);
  const before = component.stateFor('enemy1').resistance;
  const weak = strike(component, 'ice', 2, { phoenixDebuff: true });
  component.advanceTo(4);
  // Assert
  assert.equal(before.strength, 0.15);
  assert.equal(before.expiresAt, 4);
  assert.ok(weak.committed.effects.some((effect) => effect.kind === 'resistance' && effect.reason === 'weaker_status'));
  assert.equal(component.stateFor('enemy1').resistance, null);
});

test('same-strength status applications keep max remaining time across sources without adding durations', () => {
  // Arrange
  const component = state();
  status(component, 'slow', 0.3, 5, 0, { source: 'first' });
  // Act
  status(component, 'slow', 0.3, 1, 1, { source: 'second' });
  const kept = component.stateFor('enemy1').slow.expiresAt;
  status(component, 'slow', 0.3, 3, 4, { source: 'third' });
  // Assert
  assert.equal(kept, 5);
  assert.equal(component.stateFor('enemy1').slow.expiresAt, 7);
  assert.equal(component.stateFor('enemy1').slow.strength, 0.3);
});

test('a stronger shorter slow discards old weak duration and later weak applications are never kept as backups', () => {
  // Arrange
  const component = state();
  status(component, 'slow', 0.2, 10, 0);
  // Act
  status(component, 'slow', 0.3, 1, 1);
  const ignored = status(component, 'slow', 0.2, 20, 1.5);
  component.advanceTo(2);
  // Assert
  assert.equal(ignored.reason, 'weaker_status');
  assert.equal(component.stateFor('enemy1').slow, null);
  assert.equal(component.stateFor('enemy1').slowFactor, 1);
});

test('repeat freeze never renews its deadline but refreshes the residual ice and natural thaw protects only for the real next half second', () => {
  // Arrange
  const component = state();
  strike(component, 'water', 0);
  strike(component, 'ice', 0);
  // Act
  const repeated = strike(component, 'water', 0.5);
  const originalEnd = component.stateFor('enemy1').freeze.expiresAt;
  const protectedHit = strike(component, 'water', 1.2);
  const protection = component.stateFor('enemy1').freezeProtection;
  const thawed = strike(component, 'water', 1.7);
  // Assert
  assert.equal(originalEnd, 1.2);
  assert.ok(repeated.committed.effects.some((effect) => effect.reason === 'already_frozen'));
  assert.equal(protection.expiresAt, 1.7);
  assert.ok(protectedHit.committed.effects.some((effect) => effect.reason === 'freeze_protected'));
  assert.equal(thawed.committed.effects.find((effect) => effect.kind === 'freeze').accepted, true);
  close(component.stateFor('enemy1').freeze.expiresAt, 2.9);
  close(component.stateFor('enemy1').attachment.expiresAt, 4.7);
});

test('Boss freeze lasts exactly 0.72 seconds and overload now requests an explosion without knockback', () => {
  // Arrange
  const component = state();
  const boss = target({ boss: true });
  strike(component, 'water', 0, { target: boss });
  // Act
  strike(component, 'ice', 0, { target: boss });
  const freezeEnd = component.stateFor('enemy1').freeze.expiresAt;
  strike(component, 'fire', 0.1, { target: boss });
  strike(component, 'thunder', 0.2, { target: boss });
  const pushed = strike(component, 'fire', 0.3, { target: boss });
  // Assert
  assert.equal(freezeEnd, 0.72);
  assert.equal(pushed.committed.effects.some((effect) => effect.kind === 'knockback'), false);
  assert.equal(pushed.plan.explosion.radius, 2);
  assert.equal(component.stateFor('enemy1').freeze.expiresAt, 0.72);
});

test('freeze slow resistance and attachment advance independently and crossing many boundaries never delays thaw protection', () => {
  // Arrange
  const direct = state();
  status(direct, 'slow', 0.3, 2, 0);
  status(direct, 'resistance', 0.15, 3, 0);
  strike(direct, 'water', 0);
  strike(direct, 'ice', 0);
  const resumed = ElementState.restore(wire(direct.snapshot()));
  // Act
  const allEvents = direct.advanceTo(5);
  const partitionEvents = [0.5, 1.2, 1.7, 2, 3, 5].flatMap((at) => resumed.advanceTo(at));
  // Assert
  assert.deepEqual(allEvents, partitionEvents);
  assert.deepEqual(allEvents.map((event) => [event.kind, event.at]), [
    ['freeze_ended', 1.2], ['freeze_protection_started', 1.2], ['freeze_protection_expired', 1.7],
    ['slow_expired', 2], ['attachment_expired', 3], ['resistance_expired', 3],
  ]);
  assert.equal(direct.stateFor('enemy1').frozen, false);
  assert.equal(direct.stateFor('enemy1').freezeProtected, false);
  assert.equal(direct.stateFor('enemy1').slowFactor, 1);
  assert.deepEqual(resumed.snapshot(), direct.snapshot());
});

test('super armor refuses new freeze while normal damage residual overload explosion slow and resistance remain legal', () => {
  // Arrange
  const component = state();
  const armored = target({ superArmor: true });
  strike(component, 'water', 0, { target: armored });
  // Act
  const rejectedFreeze = strike(component, 'ice', 0.1, { target: armored });
  const reduction = strike(component, 'thunder', 0.2, { target: armored });
  strike(component, 'fire', 0.3, { target: armored });
  const rejectedPush = strike(component, 'thunder', 0.4, { target: armored });
  const slow = status(component, 'slow', 0.3, 2, 0.4, { superArmor: true });
  // Assert
  assert.equal(rejectedFreeze.plan.preCurtainDamage, 90);
  assert.ok(rejectedFreeze.committed.effects.some((effect) => effect.reason === 'super_armor'));
  assert.equal(reduction.plan.reaction, 'superconduct');
  assert.equal(component.stateFor('enemy1').resistance.strength, 0.15);
  assert.equal(rejectedPush.plan.reaction, 'overload');
  assert.equal(rejectedPush.plan.explosion.radius, 2);
  assert.equal(rejectedPush.committed.effects.some((effect) => effect.kind === 'knockback'), false);
  assert.equal(slow.accepted, true);
  assert.equal(component.stateFor('enemy1').freeze, null);
});

test('specific status immunity does not cancel another legal status or residual element', () => {
  // Arrange
  const component = state();
  const immune = target({ immuneStatuses: ['slow'] });
  strike(component, 'water', 0, { target: immune });
  // Act
  const result = strike(component, 'thunder', 1, { target: immune });
  const allowed = status(component, 'resistance', 0.15, 3, 1, { immuneStatuses: ['slow'] });
  // Assert
  assert.equal(result.plan.reaction, 'electrocharged');
  assert.equal(result.committed.effects.find((effect) => effect.kind === 'slow').reason, 'status_immune');
  assert.equal(component.stateFor('enemy1').attachment.element, 'thunder');
  assert.equal(allowed.accepted, true);
});

test('dead or downed targets receive no post-hit statuses and a new life segment does not inherit old clocks', () => {
  // Arrange
  const component = state();
  strike(component, 'ice', 0, { phoenixDebuff: true });
  status(component, 'freeze', undefined, 1.2, 0);
  const doomed = component.planHit({ target: target(), element: 'thunder', rawDamage: 100, at: 0.5 });
  // Act
  const committed = component.commit(doomed, { survived: false });
  const afterDeath = component.stateFor('enemy1');
  const revived = target({ lifeSegmentId: 'enemy1:life2' });
  strike(component, 'water', 1, { target: revived });
  // Assert
  assert.deepEqual(committed.effects, []);
  assert.equal(afterDeath.attachment, null);
  assert.equal(afterDeath.freeze, null);
  assert.equal(component.stateFor('enemy1').lifeSegmentId, 'enemy1:life2');
  assert.equal(component.stateFor('enemy1').resistance, null);
  assert.equal(component.stateFor('enemy1').freezeProtection, null);
});

test('new life segment planning ignores old life attachment before its first committed hit', () => {
  // Arrange
  const component = state();
  strike(component, 'fire', 0);
  // Act
  const hit = strike(component, 'water', 1, { target: target({ lifeSegmentId: 'enemy1:life2' }) });
  // Assert
  assert.equal(hit.plan.reaction, null);
  assert.equal(hit.plan.preCurtainDamage, 90);
  assert.equal(component.stateFor('enemy1').attachment.element, 'water');
});

test('preview and projected future reads never mutate state and stale or repeated commits cannot replay statuses', () => {
  // Arrange
  const component = state();
  strike(component, 'water', 0);
  const before = component.snapshot();
  // Act
  const plan = component.planHit({ target: target(), element: 'ice', rawDamage: 0, at: 1 });
  component.stateFor('enemy1', 5);
  assert.deepEqual(component.snapshot(), before);
  status(component, 'slow', 0.2, 1, 0);
  const stale = component.commit(plan, { survived: true });
  const fresh = component.planHit({ target: target(), element: 'ice', rawDamage: 0, at: 1 });
  component.commit(fresh, { survived: true });
  const repeated = component.commit(fresh, { survived: true });
  // Assert
  assert.equal(stale.reason, 'stale_plan');
  assert.equal(repeated.reason, 'stale_plan');
  assert.equal(component.stateFor('enemy1').freeze.expiresAt, 2.2);
});

test('actual ledger consumes zero-damage element opportunity and immune-first multi-hit never retries its reaction', () => {
  // Arrange
  const component = state();
  const ledger = new CombatLedger(ledgerOptions({ plan: [{ id: 'enemy1', birthOrder: 1, health: 1000, rewardGold: 25, position: { x: 10, y: 10 } }] }));
  ledger.spawn('enemy1');
  ledger.registerAttack({ id: 'beam', element: 'fire', elementOncePerOriginal: true });
  strike(component, 'water', 0);
  ledger.updateTarget('enemy1', { attachmentImmune: true });
  const resolve = (eventId, at, rawDamage) => {
    const current = ledger.target('enemy1');
    const plan = component.planHit({ target: current, element: 'fire', rawDamage, at, elementAttempted: !ledger.snapshot().attacks[0].elementOriginals.includes('enemy1') });
    const hit = ledger.hit({ eventId, attackId: 'beam', originalId: 'enemy1', lifeSegmentId: current.lifeSegmentId, at, rawDamage, preCurtainDamage: plan.preCurtainDamage });
    component.commit(plan, { survived: hit.postStateEligible });
    return { plan, hit };
  };
  // Act
  const zero = resolve('beam:0', 0.5, 0);
  ledger.updateTarget('enemy1', { attachmentImmune: false });
  const later = resolve('beam:1', 1, 100);
  // Assert
  assert.equal(zero.hit.elementAttempted, true);
  assert.equal(zero.hit.hpLoss, 0);
  assert.equal(later.hit.elementAttempted, false);
  assert.equal(later.plan.reaction, null);
  assert.equal(later.hit.hpLoss, 90);
  assert.equal(ledger.target('enemy1').hp, 910);
  assert.equal(component.stateFor('enemy1').attachment.element, 'water');
});

test('current tide-film resistances are used per element and resistance reduction stops at zero without an old seventy-five-percent cap', () => {
  // Arrange
  const component = state();
  const film = target({ resistances: { wind: 0.1, thunder: 0, water: 0.6, fire: 0.1, ice: 0.1 } });
  // Act
  const water = component.planHit({ target: film, element: 'water', rawDamage: 100, at: 0 });
  const thunder = component.planHit({ target: film, element: 'thunder', rawDamage: 100, at: 0 });
  status(component, 'resistance', 0.15, 3, 0);
  const reduced = component.planHit({ target: film, element: 'water', rawDamage: 100, at: 0 });
  const lowerBound = component.planHit({ target: film, element: 'thunder', rawDamage: 100, at: 0 });
  const highResistance = component.planHit({ target: target({ resistances: { fire: 0.95 } }), element: 'fire', rawDamage: 100, at: 0 });
  // Assert
  assert.equal(water.preCurtainDamage, 40);
  assert.equal(thunder.preCurtainDamage, 100);
  close(reduced.preCurtainDamage, 55);
  assert.equal(lowerBound.preCurtainDamage, 100);
  close(highResistance.preCurtainDamage, 20);
});

test('JSON snapshot restores the same pending natural expiries and rejects config mismatch or corrupt lifecycles', () => {
  // Arrange
  const component = state();
  strike(component, 'water', 0);
  strike(component, 'ice', 0.25, { phoenixDebuff: true });
  component.advanceTo(0.5);
  const saved = wire(component.snapshot());
  const restored = ElementState.restore(saved, { config });
  // Act
  const directEvents = component.advanceTo(4);
  const restoredEvents = restored.advanceTo(4);
  // Assert
  assert.deepEqual(restoredEvents, directEvents);
  assert.deepEqual(restored.snapshot(), component.snapshot());
  const invalid = wire(saved); invalid.targets[0].freeze.expiresAt = 0.5;
  assert.throws(() => ElementState.restore(invalid), /unprocessed expiry/);
  assert.throws(() => ElementState.restore(saved, { config: { ...config, schema_version: 2 } }), /config/);
});

test('invalid time damage status target and missing reaction configuration fail explicitly', () => {
  // Arrange
  const component = state();
  component.advanceTo(1);
  // Act / Assert
  assert.throws(() => component.advanceTo(0), /backwards/);
  assert.throws(() => component.planHit({ target: target(), element: 'fire', rawDamage: -1, at: 1 }), /raw damage/);
  assert.throws(() => component.planHit({ target: target(), element: 'fire', rawDamage: NaN, at: 1 }), /raw damage/);
  assert.throws(() => component.planHit({ target: target(), element: 'unknown', rawDamage: 1, at: 1 }), /element/);
  assert.throws(() => status(component, 'slow', 0.2, 0, 1), /duration/);
  assert.throws(() => status(component, 'resistance', 1.1, 2, 1), /strength/);
  assert.equal(component.planHit({ target: target({ alive: false }), element: 'fire', rawDamage: 100, at: 1 }).reason, 'invalid_target');
  const broken = wire(config); delete broken.elements.reactions.freeze;
  assert.throws(() => new ElementState({ config: broken }), /Every pair/);
});

test('standalone post-status applications refuse dead or unattackable targets without retaining useless state', () => {
  // Arrange
  const component = state();
  const before = component.snapshot();
  // Act
  const dead = status(component, 'slow', 0.3, 2, 0, { alive: false });
  const invalid = status(component, 'resistance', 0.15, 3, 0, { attackable: false });
  // Assert
  assert.equal(dead.accepted, false);
  assert.equal(invalid.accepted, false);
  assert.deepEqual(component.snapshot(), before);
});
