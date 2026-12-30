// PROTOTYPE - NOT FOR PRODUCTION
// D291/D320: atomic legal-hit, original-enemy reward and result guards.
// Damage before curtain and element/reaction resolution belong to the caller.
import { finite, integer, choiceCount, xpMultiplierHundredths } from './rules.mjs';

function id(value, label) {
  if (typeof value !== 'string' || value.length === 0) throw new TypeError(`Missing ${label}`);
  return value;
}

function point(value) {
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)) throw new TypeError('Invalid position');
  return { x: value.x, y: value.y };
}

const copy = value => structuredClone(value);

export class CombatLedger {
  #state;

  constructor({ plan, initialCoins, wallHp, xpPerEnemy, xpCurveOffset, xpThresholdMultiplier = 1, curtainDamageFactor }) {
    if (!Array.isArray(plan) || !plan.length) throw new TypeError('Empty original-enemy plan');
    finite(curtainDamageFactor, 'curtain damage factor', Number.MIN_VALUE);
    if (curtainDamageFactor > 1) throw new RangeError('Curtain factor exceeds one');
    xpMultiplierHundredths(xpThresholdMultiplier);
    const enemies = plan.map(row => {
      const revival = row.revival === undefined ? null : {
        delay: finite(row.revival.delay, 'revival delay', Number.MIN_VALUE),
        hp: finite(row.revival.hp, 'revival health', Number.MIN_VALUE),
      };
      const maxHp = finite(row.health, 'enemy health', Number.MIN_VALUE);
      if (revival && revival.hp > maxHp) throw new RangeError('Revival exceeds max health');
      return {
        originalId: id(row.id, 'original id'), birthOrder: integer(row.birthOrder, 'birth order', 1),
        maxHp, rewardGold: integer(row.rewardGold, 'reward gold'),
        curtainLayers: integer(row.curtainLayers ?? 0, 'curtain layers'),
        damageImmune: row.damageImmune === true, attachmentImmune: row.attachmentImmune === true,
        revival, revived: false, reviveAt: null, lifeNumber: 0, lifeSegmentId: null,
        status: 'planned', hp: 0, position: point(row.position),
        attackable: true, inBattlefield: true, breakerUsed: false,
      };
    });
    if (new Set(enemies.map(e => e.originalId)).size !== enemies.length ||
        new Set(enemies.map(e => e.birthOrder)).size !== enemies.length) throw new RangeError('Duplicate original identity');
    this.#state = {
      version: 1, enemies, attacks: [], events: [], projectiles: [], rewards: [], hits: [],
      coins: integer(initialCoins, 'initial coins'), wallHp: finite(wallHp, 'wall health', Number.MIN_VALUE),
      xp: 0, choices: 0, xpPerEnemy: integer(xpPerEnemy, 'xp per enemy', 1),
      xpCurveOffset: integer(xpCurveOffset, 'xp curve offset', 1), curtainDamageFactor, result: null,
      xpThresholdMultiplier,
    };
  }

  get result() { return copy(this.#state.result); }
  get totals() {
    const s = this.#state;
    return { coins: s.coins, xp: s.xp, choices: s.choices, kills: s.rewards.length, wallHp: s.wallHp };
  }

  /** H1 wallet authority: successful local commands debit once, failed commands leave no receipt. */
  creditDaily({eventId, amount}) {
    const s = this.#state;
    id(eventId, 'daily income event');
    integer(amount, 'daily income', 1);
    if (s.result || s.events.includes(eventId)) return false;
    s.coins = integer(s.coins + amount, 'daily coin balance');
    s.events.push(eventId);
    return true;
  }

  spendCoins({ eventId, amount }) {
    const s = this.#state;
    if (s.result) return { accepted: false, reason: 'result-locked' };
    id(eventId, 'spend event'); integer(amount, 'coin spend', 1);
    if (s.events.includes(eventId)) return { accepted: false, reason: 'duplicate-event' };
    if (s.coins < amount) return { accepted: false, reason: 'insufficient-coins' };
    s.coins -= amount; s.events.push(eventId);
    return { accepted: true, amount, balance: s.coins };
  }

  #enemy(originalId) {
    const enemy = this.#state.enemies.find(e => e.originalId === originalId);
    if (!enemy) throw new RangeError(`Unknown original enemy: ${originalId}`);
    return enemy;
  }

  target(originalId) {
    const e = this.#enemy(originalId);
    return { ...copy(e), alive: e.status === 'alive', downed: e.status === 'pending_revive' };
  }

  targets({activeOnly = false} = {}) {
    // The full ledger still owns all original identities. Collision and targeting
    // queries only need active records, never the future batches or tombstones.
    const rows = activeOnly ? this.#state.enemies.filter(e => e.status === 'alive' || e.status === 'pending_revive')
      : this.#state.enemies;
    return rows.map(e => ({...e, position: {...e.position}, revival: e.revival && {...e.revival},
      alive: e.status === 'alive', downed: e.status === 'pending_revive'}));
  }

  elementAttemptFor(attackId, originalId) {
    const attack = this.#state.attacks.find(a => a.id === attackId);
    if (!attack) throw new RangeError('Unregistered attack');
    return attack.element !== null && (!attack.elementOncePerOriginal || !attack.elementOriginals.includes(originalId));
  }

  spawn(originalId) {
    if (this.#state.result) return false;
    const e = this.#enemy(originalId);
    if (e.status !== 'planned') return false;
    e.status = 'alive'; e.hp = e.maxHp; e.lifeNumber++;
    e.lifeSegmentId = `${e.originalId}:life${e.lifeNumber}`;
    return true;
  }

  // Motion/phase owners call this at their exact event boundary.
  updateTarget(originalId, changes) {
    if (this.#state.result) return false;
    const e = this.#enemy(originalId);
    if (e.status !== 'alive') return false;
    const position = changes.position === undefined ? e.position : point(changes.position);
    const booleans = ['damageImmune', 'attachmentImmune', 'attackable', 'inBattlefield'];
    for (const key of booleans) {
      if (changes[key] !== undefined && typeof changes[key] !== 'boolean') throw new TypeError(`Invalid ${key}`);
    }
    e.position = copy(position);
    for (const key of booleans) if (changes[key] !== undefined) e[key] = changes[key];
    return true;
  }

  registerAttack({ id: attackId, element = null, damageOncePerOriginal = false, elementOncePerOriginal = true }) {
    if (this.#state.result) return false;
    id(attackId, 'attack id');
    if (element !== null) id(element, 'element');
    if (typeof damageOncePerOriginal !== 'boolean' || typeof elementOncePerOriginal !== 'boolean') throw new TypeError('Invalid attack policy');
    if (this.#state.attacks.some(a => a.id === attackId)) return false;
    this.#state.attacks.push({ id: attackId, element, damageOncePerOriginal, elementOncePerOriginal, hitOriginals: [], elementOriginals: [] });
    return true;
  }

  hit({ eventId, attackId, originalId, lifeSegmentId, at, rawDamage, preCurtainDamage, curtainBreaker = false }) {
    const s = this.#state;
    if (s.result) return { accepted: false, reason: 'result-locked' };
    id(eventId, 'hit event'); finite(at, 'hit time');
    finite(rawDamage, 'raw damage'); finite(preCurtainDamage, 'pre-curtain damage');
    if (rawDamage === 0 && preCurtainDamage !== 0) throw new RangeError('Positive pre-curtain damage from zero raw damage');
    if (typeof curtainBreaker !== 'boolean') throw new TypeError('Invalid curtain breaker');
    if (s.events.includes(eventId)) return { accepted: false, reason: 'duplicate-event' };
    const a = s.attacks.find(attack => attack.id === attackId);
    if (!a) throw new RangeError('Unregistered attack');
    const e = this.#enemy(originalId);
    if (e.status !== 'alive' || !e.attackable || !e.inBattlefield || e.lifeSegmentId !== lifeSegmentId) {
      return { accepted: false, reason: 'invalid-target' };
    }
    if (a.damageOncePerOriginal && a.hitOriginals.includes(originalId)) return { accepted: false, reason: 'original-already-hit' };

    // Compute and validate the complete transaction before mutating the live state.
    const beforeCurtain = e.damageImmune ? 0 : preCurtainDamage;
    const naturalCurtain = beforeCurtain > 0 && e.curtainLayers > 0;
    const damage = finite(beforeCurtain * (naturalCurtain ? s.curtainDamageFactor : 1), 'final damage');
    const hpLoss = Math.min(e.hp, damage);
    const elementAttempted = a.element !== null && (!a.elementOncePerOriginal || !a.elementOriginals.includes(originalId));
    const extraCurtain = curtainBreaker && naturalCurtain && hpLoss > 0 && !e.breakerUsed;
    const downed = hpLoss === e.hp && e.revival !== null && !e.revived;
    const finalDeath = hpLoss === e.hp && !downed;
    const rewardGold = finalDeath ? e.rewardGold : 0;
    const coins = integer(s.coins + rewardGold, 'coin total');
    const xp = integer(s.xp + (finalDeath ? s.xpPerEnemy : 0), 'xp total');
    const choices = choiceCount({ rules: { xp_curve_offset: s.xpCurveOffset, xp_threshold_multiplier:s.xpThresholdMultiplier } }, xp);
    const newChoices = choices - s.choices;
    const reviveAt = downed ? finite(at + e.revival.delay, 'revive time') : null;

    s.events.push(eventId);
    if (!a.hitOriginals.includes(originalId)) a.hitOriginals.push(originalId);
    if (elementAttempted && !a.elementOriginals.includes(originalId)) a.elementOriginals.push(originalId);
    if (naturalCurtain) e.curtainLayers--;
    if (extraCurtain) { e.curtainLayers = Math.max(0, e.curtainLayers - 1); e.breakerUsed = true; }
    e.hp -= hpLoss;
    if (downed) { e.status = 'pending_revive'; e.reviveAt = reviveAt; }
    if (finalDeath) {
      e.status = 'dead';
      s.coins = coins; s.xp = xp; s.choices = choices;
      s.rewards.push({ originalId, at, gold: rewardGold, xp: s.xpPerEnemy });
    }
    const record = {
      eventId, attackId, originalId, lifeSegmentId, at, accepted: true,
      rawDamage, preCurtainDamage: beforeCurtain, hpLoss,
      elementAttempted, elementAllowed: elementAttempted && !e.attachmentImmune,
      postStateEligible: e.status === 'alive', naturalCurtain, extraCurtain,
      downed, finalDeath, rewardGold, newChoices,
    };
    s.hits.push(record);
    return copy(record);
  }

  revive(originalId, at) {
    if (this.#state.result) return false;
    finite(at, 'revive time');
    const e = this.#enemy(originalId);
    if (e.status !== 'pending_revive' || at < e.reviveAt) return false;
    e.status = 'alive'; e.hp = e.revival.hp; e.revived = true; e.reviveAt = null;
    e.lifeNumber++; e.lifeSegmentId = `${e.originalId}:life${e.lifeNumber}`;
    // Discrete old-life immunity/target phase flags are not carried into the new life.
    e.damageImmune = false; e.attachmentImmune = false; e.attackable = true; e.inBattlefield = true;
    return true;
  }

  registerProjectile({ id: projectileId, target, damage, legal = true }) {
    if (this.#state.result) return false;
    id(projectileId, 'projectile id'); finite(damage, 'projectile damage');
    if (!['wall', 'pet'].includes(target) || typeof legal !== 'boolean') throw new TypeError('Invalid projectile');
    if (this.#state.projectiles.some(p => p.id === projectileId)) return false;
    this.#state.projectiles.push({ id: projectileId, target, damage, legal, settled: false });
    return true;
  }

  cancelProjectile(projectileId) {
    if (this.#state.result) return false;
    const p = this.#state.projectiles.find(p => p.id === projectileId);
    if (!p || p.settled || !p.legal) return false;
    p.legal = false;
    return true;
  }

  settleProjectile(projectileId, at) {
    if (this.#state.result) return false;
    const p = this.#state.projectiles.find(p => p.id === projectileId);
    if (!p || p.settled) return false;
    finite(at, 'projectile settlement');
    p.settled = true;
    if (p.legal && p.target === 'wall') this.wallDamage({ eventId: `projectile:${p.id}`, damage: p.damage, at });
    return true;
  }

  wallDamage({ eventId, damage, at }) {
    const s = this.#state;
    if (s.result) return false;
    id(eventId, 'wall event'); finite(damage, 'wall damage'); finite(at, 'wall damage time');
    if (s.events.includes(eventId)) return false;
    s.events.push(eventId);
    s.wallHp = Math.max(0, s.wallHp - damage);
    if (s.wallHp === 0) s.result = { outcome: 'defeat', at };
    return true;
  }

  tryVictory({ at, stage, hasPendingCombatEvents }) {
    const s = this.#state;
    if (s.result) return false;
    finite(at, 'victory time');
    if (stage !== 'S8' || hasPendingCombatEvents !== false || s.wallHp <= 0 ||
        s.enemies.some(e => e.status !== 'dead') ||
        s.projectiles.some(p => !p.settled && p.legal && p.target === 'wall' && p.damage > 0)) return false;
    s.result = { outcome: 'victory', at };
    return true;
  }

  snapshot() { return copy(this.#state); }

  static restore(snapshot) {
    if (!snapshot || snapshot.version !== 1) throw new TypeError('Unsupported ledger snapshot');
    // Snapshots are trusted same-build saves, not arbitrary external save validation.
    const ledger = new CombatLedger({
      plan: snapshot.enemies.map(e => ({ id: e.originalId, birthOrder: e.birthOrder, health: e.maxHp,
        rewardGold: e.rewardGold, position: e.position, ...(e.revival ? { revival: e.revival } : {}) })),
      initialCoins: snapshot.coins, wallHp: snapshot.wallHp || Number.MIN_VALUE,
      xpPerEnemy: snapshot.xpPerEnemy, xpCurveOffset: snapshot.xpCurveOffset, curtainDamageFactor: snapshot.curtainDamageFactor,
      xpThresholdMultiplier:snapshot.xpThresholdMultiplier,
    });
    ledger.#state = copy(snapshot);
    return ledger;
  }
}
