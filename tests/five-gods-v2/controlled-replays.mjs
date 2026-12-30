// PROTOTYPE - NOT FOR PRODUCTION
// Controlled component integration only. No player RNG, AI, full skills or natural game simulation.
import { BattleTimeline, S4_ORDER } from '../../prototypes/five-gods-v2/core/timeline.mjs';
import { ReadinessSlot } from '../../prototypes/five-gods-v2/core/readiness.mjs';
import { CombatLedger } from '../../prototypes/five-gods-v2/core/ledger.mjs';
import { spawnPlan } from '../../prototypes/five-gods-v2/core/rules.mjs';
import { resolveLockedTarget, firstMovingCrossSectionContact } from '../../prototypes/five-gods-v2/core/geometry.mjs';
import { ledgerOptions } from './fixtures.mjs';

export function event(id, time, stage, action, payload = {}, order = []) {
  return { id, time, round: 0, stage, type: 'dispatch', order, payload: { action, ...payload } };
}

const handlers = {
  dispatch(e, ctx) {
    const { state, timeline } = ctx, p = e.payload;
    const ledger = CombatLedger.restore(state.ledger);
    if (p.action === 'spawn') ledger.spawn(p.originalId);
    else if (p.action === 'pause') {
      state.trace.push({ id: e.id, at: e.time, action: 'paused' });
      timeline.pause();
    } else if (p.action === 'start') {
      const slot = ReadinessSlot.restore(state.slot);
      slot.advanceTo(e.time);
      const target = ledger.targets().find(t => t.alive && t.attackable);
      if (target && slot.consume(e.time)) {
        ledger.registerAttack({ id: e.id, element: p.element });
        const contact = firstMovingCrossSectionContact({ start: p.start, end: p.end,
          targetStart: target.position, targetEnd: target.position, halfWidth: p.halfWidth });
        if (contact) {
          const lock = { originalId: target.originalId, lifeSegmentId: target.lifeSegmentId };
          const at = e.time + contact.t * p.flightInterval;
          timeline.schedule(event(`${e.id}:hit`, at, 'S4', 'hit', {
            attackId: e.id, lock, rawDamage: p.rawDamage, preCurtainDamage: p.preCurtainDamage,
          }, [S4_ORDER.HIT, target.birthOrder]));
          timeline.schedule(event(`${e.id}:收束`, at, 'S8', 'victory'));
        }
        state.trace.push({ id: e.id, at: e.time, action: 'started', contactT: contact?.t ?? null });
      } else state.trace.push({ id: e.id, at: e.time, action: 'not-ready-or-no-target' });
      state.slot = slot.snapshot();
    } else if (p.action === 'hit' || p.action === 'terminalHit') {
      const target = p.action === 'terminalHit' ? ledger.target(p.originalId) : resolveLockedTarget(p.lock, ledger.targets());
      if (target) {
        if (p.action === 'terminalHit') ledger.registerAttack({ id: e.id });
        const record = ledger.hit({ eventId: e.id, attackId: p.action === 'terminalHit' ? e.id : p.attackId,
          originalId: target.originalId, lifeSegmentId: target.lifeSegmentId, at: e.time,
          rawDamage: p.action === 'terminalHit' ? target.maxHp : p.rawDamage,
          preCurtainDamage: p.action === 'terminalHit' ? target.maxHp : p.preCurtainDamage });
        state.trace.push({ id: e.id, at: e.time, action: 'hit', hpLoss: record.hpLoss, finalDeath: record.finalDeath });
      }
    } else if (p.action === 'wall') {
      if (p.emitBefore) ctx.emitChild(event(`${e.id}:child-before`, e.time, e.stage, 'forbidden'));
      ledger.settleProjectile(p.projectileId, e.time);
    } else if (p.action === 'victory') {
      state.trace.push({ id: e.id, at: e.time, action: 'victory-guard',
        accepted: ledger.tryVictory({ at: e.time, stage: e.stage, hasPendingCombatEvents: timeline.pendingCount > 0 }) });
    } else if (p.action === 'forbidden') state.trace.push({ id: e.id, action: 'must-not-run' });
    else throw new Error(`Unknown fixture action ${p.action}`);
    state.ledger = ledger.snapshot();
    if (ledger.result) {
      timeline.lockResult(ledger.result);
      if (p.action === 'wall') state.childAfterLock = ctx.emitChild(event(`${e.id}:child-after`, e.time, e.stage, 'forbidden'));
    }
  },
};

function execute(timeline, { frameEnds = [], resume = true, end = 300 } = {}) {
  let current = timeline;
  for (const at of [...frameEnds, end]) {
    current.runUntil(at);
    if (current.paused && resume) {
      current = BattleTimeline.restore(JSON.parse(JSON.stringify(current.snapshot())), { handlers });
      current.resume();
      current.runUntil(at);
    }
  }
  return current;
}

export function planRewardReplay(config, options = {}) {
  const plan = spawnPlan(config, 'g1-controlled-reward');
  const ledger = new CombatLedger({
    plan: plan.map(row => ({ id: row.id, birthOrder: row.birth_order, health: config.enemies[row.type].health,
      rewardGold: config.enemies[row.type].reward_gold, position: { x: row.x, y: row.wall_distance } })),
    initialCoins: config.rules.initial_coins, wallHp: config.rules.wall_hp,
    xpPerEnemy: config.rules.xp_per_original_enemy, xpCurveOffset: config.rules.xp_curve_offset,
    xpThresholdMultiplier: config.rules.xp_threshold_multiplier,
    curtainDamageFactor: 0.5, // Controlled g1 has no curtain; value comes from the separate curtain contract.
  });
  const timeline = new BattleTimeline({ handlers, state: { ledger: ledger.snapshot(), trace: [] } });
  const events = plan.flatMap(row => {
    const at = (row.wave - 1) * config.rules.wave_interval_s + row.at_s;
    return [event(`${row.id}:spawn`, at, 'S1', 'spawn', { originalId: row.id }, [row.birth_order]),
      event(`${row.id}:injected-kill`, at, 'S4', 'terminalHit', { originalId: row.id }, [S4_ORDER.HIT, row.birth_order])];
  });
  events.push(event('supply:final', Math.max(...events.map(e => e.time)), 'S8', 'victory'));
  if (options.pause) events.push(event('supply:pause', 56.25, 'S2', 'pause'));
  for (const e of options.reverse ? events.reverse() : events) timeline.schedule(e);
  return execute(timeline, options).snapshot();
}

export function actionContactReplay(config, options = {}) {
  const ledger = new CombatLedger(ledgerOptions({ plan: [{ id: 'enemy1', birthOrder: 1, health: 90,
    rewardGold: 25, position: { x: 5, y: 0 } }] }));
  const duration = config.gods.wind.attack_interval_s;
  const slot = new ReadinessSlot({ id: 'wind-body', duration });
  const timeline = new BattleTimeline({ handlers, state: { ledger: ledger.snapshot(), slot: slot.snapshot(), trace: [] } });
  const action = { element: 'wind', start: { x: 0, y: 0 }, end: { x: 10, y: 0 },
    halfWidth: config.rules.ice_piercing_half_width_u, flightInterval: 1, rawDamage: 100, preCurtainDamage: 90 };
  const events = [event('spawn', 0, 'S1', 'spawn', { originalId: 'enemy1' }),
    event('too-early', 0, 'S3', 'start', action), event('ready', duration, 'S3', 'start', action)];
  if (options.pause) events.push(event('choice-pause', duration, 'S2', 'pause'));
  for (const e of options.reverse ? events.reverse() : events) timeline.schedule(e);
  return execute(timeline, { ...options, end: 3 }).snapshot();
}

export function defeatReplay({ simultaneous = false, reverse = false } = {}) {
  const ledger = new CombatLedger(ledgerOptions({ wallHp: 20 }));
  ledger.spawn('enemy1');
  ledger.registerProjectile({ id: 'wall-shot', target: 'wall', damage: 20 });
  const timeline = new BattleTimeline({ handlers, state: { ledger: ledger.snapshot(), trace: [], childAfterLock: null } });
  const events = [
    event('wall-hit', 5.95, 'S7', 'wall', { projectileId: 'wall-shot', emitBefore: true }),
    event('player-kill', simultaneous ? 5.95 : 6.05, 'S4', 'terminalHit', { originalId: 'enemy1' }),
    event('later-same-stage', 5.95, 'S7', 'forbidden', {}, [1]),
    event('settle', 6.05, 'S8', 'victory'),
  ];
  for (const e of reverse ? events.reverse() : events) timeline.schedule(e);
  return execute(timeline, { end: 10 }).snapshot();
}

export function oldWallReplay() {
  const ledger = new CombatLedger(ledgerOptions());
  ledger.spawn('enemy1');
  ledger.registerProjectile({ id: 'old-wall', target: 'wall', damage: 20 });
  ledger.registerProjectile({ id: 'old-pet', target: 'pet', damage: 10000 });
  const timeline = new BattleTimeline({ handlers, state: { ledger: ledger.snapshot(), trace: [] } });
  timeline.schedule(event('kill', 1, 'S4', 'terminalHit', { originalId: 'enemy1' }));
  timeline.schedule(event('guard1', 1, 'S8', 'victory'));
  timeline.schedule(event('old-wall:hit', 2, 'S7', 'wall', { projectileId: 'old-wall' }));
  timeline.schedule(event('guard2', 2, 'S8', 'victory'));
  return execute(timeline, { end: 3 }).snapshot();
}

export function controlledEvidence(config) {
  return {
    fixture_id: 'h0-controlled-v1', rng: 'none', natural_playtest: false,
    plan_settlement: planRewardReplay(config, { pause: true }),
    readiness_contact: actionContactReplay(config, { pause: true }),
    early_defeat: defeatReplay(), simultaneous_defeat: defeatReplay({ simultaneous: true }),
    old_wall_guard: oldWallReplay(),
  };
}
