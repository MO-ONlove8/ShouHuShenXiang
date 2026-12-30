// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import { CombatLedger } from '../../prototypes/five-gods-v2/core/ledger.mjs';
import { ledgerOptions } from './fixtures.mjs';

function active(options, attack = {}) {
  const ledger = new CombatLedger(ledgerOptions(options));
  ledger.spawn('enemy1');
  ledger.registerAttack({ id: 'attack1', element: 'fire', ...attack });
  return ledger;
}

function hit(ledger, overrides = {}) {
  return ledger.hit({ eventId: 'hit1', attackId: 'attack1', originalId: 'enemy1',
    lifeSegmentId: ledger.target('enemy1').lifeSegmentId, at: 1, rawDamage: 90, preCurtainDamage: 90, ...overrides });
}

test('a repeated feedback cannot double HP loss, rewards or threshold crossings', () => {
  const ledger = active({ xpPerEnemy: 6 });
  const first = hit(ledger, { rawDamage: 300, preCurtainDamage: 300 });
  const saved = ledger.snapshot();
  assert.equal(first.finalDeath, true);
  assert.equal(first.newChoices, 1);
  assert.equal(hit(ledger).reason, 'duplicate-event');
  assert.deepEqual(ledger.snapshot(), saved);
  assert.deepEqual(ledger.totals, { coins: 70, xp: 6, choices: 1, kills: 1, wallHp: 3000 });
});

test('P0 consumes a legal finite element opportunity without HP or curtain loss', () => {
  const ledger = active({ plan: [{ id: 'enemy1', birthOrder: 1, health: 250, rewardGold: 25,
    position: { x: 0, y: 0 }, curtainLayers: 3, attachmentImmune: true }] });
  const zero = hit(ledger, { rawDamage: 0, preCurtainDamage: 0, curtainBreaker: true });
  assert.equal(zero.accepted, true);
  assert.equal(zero.hpLoss, 0);
  assert.equal(zero.elementAttempted, true);
  assert.equal(zero.elementAllowed, false);
  assert.equal(zero.extraCurtain, false);
  assert.equal(ledger.target('enemy1').curtainLayers, 3);
  ledger.updateTarget('enemy1', { attachmentImmune: false });
  const later = hit(ledger, { eventId: 'later', curtainBreaker: true });
  assert.equal(later.hpLoss, 45);
  assert.equal(later.elementAttempted, false);
  assert.equal(later.extraCurtain, true);
  assert.equal(ledger.target('enemy1').curtainLayers, 1);
});

test('three curtain layers halve two positive hits with P11 and never replay the extra removal', () => {
  const ledger = active({ plan: [{ id: 'enemy1', birthOrder: 1, health: 250, rewardGold: 25,
    position: { x: 0, y: 0 }, curtainLayers: 3 }] });
  const records = [1, 2, 3].map(n => hit(ledger, { eventId: `h${n}`, curtainBreaker: true }));
  assert.deepEqual(records.map(r => r.hpLoss), [45, 45, 90]);
  assert.deepEqual(records.map(r => r.extraCurtain), [true, false, false]);
  assert.equal(ledger.target('enemy1').curtainLayers, 0);
  assert.equal(ledger.target('enemy1').hp, 70);
});

test('damage immunity remains a legal contact but never consumes a positive-damage curtain', () => {
  const ledger = active({ plan: [{ id: 'enemy1', birthOrder: 1, health: 250, rewardGold: 25,
    position: { x: 0, y: 0 }, curtainLayers: 3 }] });
  ledger.updateTarget('enemy1', { damageImmune: true });
  const record = hit(ledger);
  assert.equal(record.accepted, true);
  assert.equal(record.elementAttempted, true);
  assert.equal(record.hpLoss, 0);
  assert.equal(record.naturalCurtain, false);
  assert.equal(ledger.target('enemy1').curtainLayers, 3);
});

test('a zero-damage pass still consumes its one-hit original-enemy slot', () => {
  const ledger = active({}, { damageOncePerOriginal: true });
  const zero = hit(ledger, { rawDamage: 0, preCurtainDamage: 0 });
  assert.equal(zero.accepted, true);
  assert.equal(hit(ledger, { eventId: 'later-positive' }).reason, 'original-already-hit');
  assert.equal(ledger.target('enemy1').hp, 250);
});

test('invalid life/phase contacts leave element and hit opportunities unused', () => {
  const ledger = active({}, { damageOncePerOriginal: true });
  const baseline = ledger.snapshot();
  assert.equal(hit(ledger, { lifeSegmentId: 'old-life' }).reason, 'invalid-target');
  assert.deepEqual(ledger.snapshot(), baseline);
  ledger.updateTarget('enemy1', { attackable: false });
  assert.equal(hit(ledger).accepted, false);
  ledger.updateTarget('enemy1', { attackable: true });
  assert.equal(hit(ledger).elementAttempted, true);
  assert.equal(hit(ledger, { eventId: 'again' }).reason, 'original-already-hit');
});

test('revival first down grants no reward, keeps original history, and invalidates the old life', () => {
  const ledger = active({ plan: [{ id: 'enemy1', birthOrder: 1, health: 250, rewardGold: 25,
    position: { x: 0, y: 0 }, revival: { delay: 1.5, hp: 87.5 } }] }, { damageOncePerOriginal: true });
  const oldLife = ledger.target('enemy1').lifeSegmentId;
  assert.equal(hit(ledger, { rawDamage: 300, preCurtainDamage: 300 }).downed, true);
  assert.equal(ledger.totals.kills, 0);
  assert.equal(ledger.totals.coins, 45);
  assert.equal(ledger.tryVictory({ at: 1, stage: 'S8', hasPendingCombatEvents: false }), false);
  assert.equal(ledger.revive('enemy1', 2.499), false);
  assert.equal(ledger.revive('enemy1', 2.5), true);
  assert.equal(ledger.target('enemy1').hp, 87.5);
  assert.notEqual(ledger.target('enemy1').lifeSegmentId, oldLife);
  assert.equal(hit(ledger, { eventId: 'old', lifeSegmentId: oldLife }).reason, 'invalid-target');
  assert.equal(hit(ledger, { eventId: 'same-instance' }).reason, 'original-already-hit');
  ledger.registerAttack({ id: 'fresh', element: 'ice' });
  const final = hit(ledger, { eventId: 'final', attackId: 'fresh', at: 3 });
  assert.equal(final.finalDeath, true);
  assert.equal(final.elementAttempted, true);
  assert.equal(ledger.revive('enemy1', 4), false);
  assert.deepEqual(ledger.totals, { coins: 70, xp: 1, choices: 0, kills: 1, wallHp: 3000 });
});

test('limited element history survives revival even when later damage is allowed', () => {
  const ledger = active({ plan: [{ id: 'enemy1', birthOrder: 1, health: 250, rewardGold: 25,
    position: { x: 0, y: 0 }, revival: { delay: 1.5, hp: 87.5 } }] });
  hit(ledger, { rawDamage: 300, preCurtainDamage: 300 });
  ledger.revive('enemy1', 2.5);
  const final = hit(ledger, { eventId: 'h2', at: 2.5 });
  assert.equal(final.hpLoss, 87.5);
  assert.equal(final.elementAttempted, false);
});

test('terminal rewards precede victory; a legal old wall projectile guards it, a pet projectile does not', () => {
  const ledger = active();
  ledger.registerProjectile({ id: 'old-wall', target: 'wall', damage: 20 });
  ledger.registerProjectile({ id: 'old-pet', target: 'pet', damage: 10000 });
  hit(ledger, { rawDamage: 300, preCurtainDamage: 300 });
  assert.equal(ledger.totals.coins, 70);
  assert.equal(ledger.tryVictory({ at: 1, stage: 'S8', hasPendingCombatEvents: false }), false);
  ledger.settleProjectile('old-wall', 2);
  assert.equal(ledger.totals.wallHp, 2980);
  assert.equal(ledger.tryVictory({ at: 2, stage: 'S8', hasPendingCombatEvents: false }), true);
  const snapshot = ledger.snapshot();
  assert.equal(ledger.settleProjectile('old-pet', 3), false);
  assert.equal(hit(ledger, { eventId: 'late' }).reason, 'result-locked');
  assert.deepEqual(ledger.snapshot(), snapshot);
});

test('planned/pending-revival enemies and undrained non-S8 queues cannot declare victory', () => {
  const ledger = new CombatLedger(ledgerOptions());
  assert.equal(ledger.tryVictory({ at: 0, stage: 'S8', hasPendingCombatEvents: false }), false);
  ledger.spawn('enemy1'); ledger.registerAttack({ id: 'attack1' });
  hit(ledger, { rawDamage: 300, preCurtainDamage: 300 });
  assert.equal(ledger.tryVictory({ at: 1, stage: 'S4', hasPendingCombatEvents: false }), false);
  assert.equal(ledger.tryVictory({ at: 1, stage: 'S8', hasPendingCombatEvents: true }), false);
  assert.equal(ledger.tryVictory({ at: 1, stage: 'S8', hasPendingCombatEvents: false }), true);
});

test('wall zero locks immediate defeat and late events cannot award kills', () => {
  const ledger = active({ wallHp: 20 });
  assert.equal(ledger.wallDamage({ eventId: 'wall', damage: 20, at: 5.95 }), true);
  assert.deepEqual(ledger.result, { outcome: 'defeat', at: 5.95 });
  const snapshot = ledger.snapshot();
  assert.equal(hit(ledger, { eventId: 'future', at: 6.05, rawDamage: 999, preCurtainDamage: 999 }).accepted, false);
  assert.equal(ledger.revive('enemy1', 7), false);
  assert.equal(ledger.spawn('enemy1'), false);
  assert.deepEqual(ledger.snapshot(), snapshot);
  assert.deepEqual(CombatLedger.restore(JSON.parse(JSON.stringify(snapshot))).snapshot(), snapshot);
});

test('JSON restore retains duplicate/hit/reward histories and isolates returned snapshots', () => {
  const ledger = active({}, { damageOncePerOriginal: true });
  hit(ledger);
  const saved = ledger.snapshot();
  const restored = CombatLedger.restore(JSON.parse(JSON.stringify(saved)));
  assert.equal(hit(restored).reason, 'duplicate-event');
  assert.equal(hit(restored, { eventId: 'different' }).reason, 'original-already-hit');
  const target = restored.target('enemy1'); target.hp = 0;
  saved.enemies[0].hp = 0;
  assert.equal(restored.target('enemy1').hp, 160);
});

test('invalid amounts and overflowing reward transactions are rejected without partial commits', () => {
  const ledger = active({ initialCoins: Number.MAX_SAFE_INTEGER });
  const saved = ledger.snapshot();
  assert.throws(() => hit(ledger, { preCurtainDamage: -1 }));
  assert.throws(() => hit(ledger, { rawDamage: 0, preCurtainDamage: 90 }), /zero raw damage/);
  assert.throws(() => hit(ledger, { rawDamage: 300, preCurtainDamage: 300 }), /coin total/);
  assert.deepEqual(ledger.snapshot(), saved);
});
