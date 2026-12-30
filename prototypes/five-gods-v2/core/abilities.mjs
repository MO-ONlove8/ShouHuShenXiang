// PROTOTYPE - NOT FOR PRODUCTION
// H2 five-god emission/skill ownership; D320 supplies event order and source accounting.
// Feedback round 1: design/quick-specs/v2-feedback-round1-2026-12-07.md.
import { ReadinessSlot } from './readiness.mjs';
import { attackBase } from './rules.mjs';
import { criticalProfile } from './critical.mjs';
import { isAttackableTarget } from './geometry.mjs';

const copy = value => structuredClone(value);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const direction = (a, b) => {
  const length = distance(a, b);
  return length === 0 ? {x: 0, y: 1} : {x: (b.x - a.x) / length, y: (b.y - a.y) / length};
};
const byBirth = (a, b) => a.spawnOrder - b.spawnOrder;

export class AbilitySystem {
  constructor({runtime, session, config, battleConfig, initialize = true}) {
    if (!runtime || !session || config?.schema_version !== 1 || !config.gods || !battleConfig?.rules) throw new TypeError('Ability runtime/session/config are required');
    this.runtime = runtime; this.session = session;
    this.config = copy(config); this.battleConfig = copy(battleConfig);
    this.now = runtime.now ?? session.now ?? 0;
    this.sequence = 0; this.records = new Map(); this.instances = new Map();
    this.handled = new Set(); this.pullWindows = []; this.pullOwners = new Map();
    if (initialize) for (const unit of this.units) this._addUnit(unit, this.now, null, false);
  }
  get units() { return [...this.session.units].sort(byBirth); }
  get progression() { return this.session.progression; }
  get stopped() { return Boolean(this.session.result); }
  _cards() { return copy(this.progression.normal); }
  _level(god) { return this.progression.core[god] ?? 0; }
  _spec(unit) { return this.config.gods[unit.god]; }
  _newClock(id, duration, now, ready = false) {
    if (!ready) return new ReadinessSlot({id, duration, now});
    return ReadinessSlot.restore({version: 1, id, duration, now, remaining: 0, lastConsumedAt: null});
  }
  _schedule(data, time, {stage = 'S4', prefix = 2, order = 0, local = false} = {}) {
    return this.runtime.schedule({time, stage, order: [prefix, order, data.index ?? 0], local,
      data: {kind: 'ability', ...copy(data), blockVictory: data.action !== 'buff-end'}});
  }
  _addUnit(unit, now, inherited, newlySpawned) {
    const spec = this._spec(unit), level = this._level(unit.god);
    const record = {id: unit.id, god: unit.god, reachedAt: unit.createdAt ?? now,
      innate: this._newClock(`${unit.id}:innate`, spec.innate.cooldown_s, now),
      core: level > 0 ? this._newClock(`${unit.id}:core`, spec.core.cooldown_s, now, newlySpawned && unit.god === 'water') : null,
      buff: inherited?.buff && inherited.buff.expiresAt > now ? copy(inherited.buff) : null};
    if (inherited) {
      record.innate.inheritProgress(inherited.innate, now);
      if (record.core && inherited.core && unit.god !== 'water') record.core.inheritProgress(inherited.core, now);
    }
    this.records.set(unit.id, record);
    if (record.buff) this._schedule({action: 'buff-end', unitId: unit.id, expiresAt: record.buff.expiresAt}, record.buff.expiresAt, {stage: 'S0'});
    this._bodyDuration(unit, record, now);
  }
  _bodyDuration(unit, record, now) {
    const clock = this.session.bodyReadiness(unit.id);
    if (!clock) return;
    const cards = this.progression.normal;
    const cardFrequency = unit.god === 'fire' && cards.fire_speed ? this.config.normal_cards.fire_speed.frequency_multiplier : 1;
    const buffFrequency = record.buff && record.buff.expiresAt > now ? this.config.gods.water.innate.frequency_multiplier : 1;
    const duration = this._spec(unit).body.interval_s / cardFrequency / buffFrequency;
    if (clock.duration !== duration) clock.setDuration(duration, now);
    else clock.advanceTo(now);
  }
  onRoster(result, oldUnits, now) {
    if (!result?.accepted) return;
    this.advanceClocks(now);
    const liveIds = new Set(this.units.map(unit => unit.id));
    const inherited = result.targetId ? this.records.get(result.targetId) : null;
    for (const unit of this.units) if (!this.records.has(unit.id)) this._addUnit(unit, now, inherited, true);
    for (const id of this.records.keys()) if (!liveIds.has(id)) this.records.delete(id);
  }
  onProgression(now) {
    this.advanceClocks(now);
    for (const unit of this.units) {
      let record = this.records.get(unit.id);
      if (!record) { this._addUnit(unit, now, null, false); record = this.records.get(unit.id); }
      if (!record.core && this._level(unit.god) > 0) record.core = this._newClock(`${unit.id}:core`, this._spec(unit).core.cooldown_s, now);
      this._bodyDuration(unit, record, now);
    }
  }
  advanceClocks(now) {
    if (!Number.isFinite(now) || now < this.now) throw new RangeError('Ability clocks cannot move backwards');
    for (const unit of this.units) {
      const record = this.records.get(unit.id);
      if (!record) continue;
      record.innate.advanceTo(now); record.core?.advanceTo(now);
      const body = this.session.bodyReadiness(unit.id);
      if (record.buff && record.buff.expiresAt <= now) {
        // Frequency changes at the original S0 boundary, including a caller's
        // larger advance. Advancing the entire interval at the old rate would
        // make save/restore or frame partitioning change body readiness.
        const boundary = record.buff.expiresAt;
        record.buff = null;
        this._bodyDuration(unit, record, boundary);
      }
      body?.advanceTo(now);
    }
    this.now = now;
  }
  nextReadyTime(now) {
    let next = Infinity;
    for (const unit of this.units) {
      const record = this.records.get(unit.id);
      if (!record) continue;
      for (const clock of [record.innate, record.core, this.session.bodyReadiness(unit.id)]) {
        if (!clock) continue;
        const preview = ReadinessSlot.restore(clock.snapshot()).advanceTo(now);
        if (preview.remaining > 0 && now + preview.remaining > now) next = Math.min(next, now + preview.remaining);
      }
      if (record.buff?.expiresAt > now) next = Math.min(next, record.buff.expiresAt);
    }
    for (const window of this.pullWindows) if (window.endAt > now) next = Math.min(next, window.endAt);
    return next;
  }
  criticalProfile(god) {
    return criticalProfile(this.config, this.session.trainingCounts ?? {}, god, this.progression, this.battleConfig);
  }
  _attack(unit, now, attackBonus = this.criticalProfile(unit.god).attackBonus) {
    let attack = attackBase(this.battleConfig, unit.tier, attackBonus);
    if (this.progression.normal[`${unit.god}_attack`]) attack *= this.config.normal_cards[`${unit.god}_attack`].attack_multiplier;
    attack *= this.runtime.dailyAttackMultiplier ?? 1;
    const buff = this.records.get(unit.id)?.buff;
    if (buff && buff.expiresAt > now) attack *= this.config.gods.water.innate.attack_multiplier;
    return attack;
  }
  strongestSource(now) {
    // 'units' is ordered by spawn order. A tie preserves the earliest source.
    let source = null;
    for (const unit of this.units) {
      const attack = this._attack(unit,now);
      if (!source || attack > source.attack) source = {id:unit.id, element:unit.god, attack};
    }
    return source;
  }
  _profile(unit, role, now) {
    const sequence = ++this.sequence;
    // D340 / critical-cards-and-daily-shop §1. Launch owns these values, even
    // if the caster is merged or the team takes 会心 while the action travels.
    const {attackBonus, criticalBp, criticalMultiplier} = this.criticalProfile(unit.god);
    const dailyMultiplier = this.runtime.dailyDamageMultiplier?.(now) ?? 1;
    const instance = {id: `ability:${sequence}`, sequence, sourceId: unit.id, god: unit.god,
      role, bornAt: now, attack: this._attack(unit, now, attackBonus), criticalBp, criticalMultiplier,
      ...(dailyMultiplier !== 1 ? {dailyMultiplier} : {}),
      level: this._level(unit.god), cards: this._cards()};
    this.instances.set(instance.id, instance);
    this.runtime.log({kind: 'ability-start', id: instance.id, role, god: unit.god, sourceId: unit.id,
      attackSnapshot: instance.attack, criticalBp, criticalMultiplier, level: instance.level});
    return instance;
  }
  _target(lock) { return this.runtime.targets.find(target => isAttackableTarget(target) && target.originalId === lock.originalId && target.lifeSegmentId === lock.lifeSegmentId) ?? null; }
  // Feedback round 1: each source selects from its own logical origin, never the wall.
  _nearest(unit) {
    const origin = this.runtime.origin(unit);
    return this.runtime.targets.filter(isAttackableTarget)
      .sort((left, right) => distance(origin, left.position) - distance(origin, right.position) || left.birthOrder - right.birthOrder);
  }
  _first(unit) { return unit ? this._nearest(unit)[0] ?? null : this.runtime.targets.find(isAttackableTarget) ?? null; }
  _sampleRandom(pool, count) {
    const remaining = [...pool], picked = [];
    while (remaining.length && picked.length < count) {
      const value = this.session.random();
      if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError('Session random must be in [0,1)');
      picked.push(remaining.splice(Math.floor(value * remaining.length), 1)[0]);
    }
    return picked;
  }
  _boost(unit, now) {
    const record = this.records.get(unit.id), spec = this.config.gods.water.innate;
    record.buff = {expiresAt: now + spec.duration_s};
    record.innate.reduceRemaining(spec.remaining_cooldown_factor, now);
    record.core?.reduceRemaining(spec.remaining_cooldown_factor, now);
    this._bodyDuration(unit, record, now);
    this._schedule({action: 'buff-end', unitId: unit.id, expiresAt: record.buff.expiresAt}, record.buff.expiresAt, {stage: 'S0'});
    this.runtime.log({kind: 'water-boost', targetId: unit.id, expiresAt: record.buff.expiresAt});
  }
  autoStart(now) {
    if (this.stopped) return;
    this.advanceClocks(now);
    const units = this.units;
    for (const unit of units) if (!this.records.has(unit.id)) this._addUnit(unit, now, null, false);
    // One pass in each global layer. Water never rescans an earlier successful slot.
    for (const unit of units.filter(unit => unit.god === 'water')) {
      const record = this.records.get(unit.id), others = units.filter(other => other.id !== unit.id);
      if (record.innate.ready && others.length && record.innate.consume(now)) {
        const instance = this._profile(unit, 'innate', now);
        const receivers = this._sampleRandom(others, this.config.gods.water.innate.targets);
        receivers.forEach(receiver => this._boost(receiver, now));
        instance.receivers = receivers.map(receiver => receiver.id);
      }
    }
    for (const unit of units) {
      const record = this.records.get(unit.id);
      if (record.core?.ready && this._level(unit.god) > 0 && this._canCore(unit, now) && record.core.consume(now)) this._core(unit, now);
    }
    for (const unit of units.filter(unit => unit.god !== 'water')) {
      const record = this.records.get(unit.id);
      if (record.innate.ready && this._first() && record.innate.consume(now)) this._innate(unit, now);
    }
    for (const unit of units) {
      const clock = this.session.bodyReadiness(unit.id);
      if (clock?.ready && this._first() && clock.consume(now)) this._body(unit, now);
    }
    this._updatePulls(now);
  }
  _canCore(unit, now) {
    if (!this._first()) return false;
    if (unit.god !== 'water') return true;
    return ![...this.runtime.actors.pets.values()].some(pet => pet.sourceId === unit.id && pet.active && now < pet.expiresAt);
  }
  _tracking(instance, target, origin, speed, kind) {
    return this.runtime.field.addTracking({id: instance.id, kind, spawnOrder: instance.sequence, sourceId: instance.sourceId,
      bornAt: instance.bornAt, origin, speed, targetId: target.originalId, lifeSegmentId: target.lifeSegmentId,
      facing: direction(origin, target.position), metadata: {role: instance.role, god: instance.god}});
  }
  _body(unit, now) {
    const spec = this._spec(unit).body, target = this._first(unit), origin = this.runtime.origin(unit), cards = this.progression.normal;
    if (unit.god === 'thunder') {
      const heads = cards.thunder_dual ? this._nearest(unit).slice(0, this.config.normal_cards.thunder_dual.chains) : [target];
      const multiplier = heads.length > 1 ? this.config.normal_cards.thunder_dual.multitarget_damage_multiplier : 1;
      for (const head of heads) {
        const instance = this._profile(unit, 'body', now);
        Object.assign(instance, {primary: spec.primary_coefficient * multiplier, secondary: spec.chain_coefficient * multiplier,
          maxTargets: cards.thunder_7 ? this.config.normal_cards.thunder_7.chain_targets : cards.thunder_5 ? this.config.normal_cards.thunder_5.chain_targets : spec.chain_targets});
        this._tracking(instance, head, origin, spec.speed_u_s, 'thunder');
      }
      return;
    }
    const multi = cards[unit.god === 'wind' ? 'wind_multi' : `${unit.god}_dual`];
    const count = multi ? this.config.normal_cards[unit.god === 'wind' ? 'wind_multi' : `${unit.god}_dual`].projectiles : 1;
    for (let index = 0; index < count; index += 1) {
      const instance = this._profile(unit, 'body', now);
      if (unit.god === 'wind') Object.assign(instance, {primary: multi ? this.config.normal_cards.wind_multi.primary_coefficient : spec.primary_coefficient,
        spread: multi ? this.config.normal_cards.wind_multi.spread_coefficient : spec.spread_coefficient,
        spreadRadius: cards.wind_enlarge ? this.config.normal_cards.wind_enlarge.spread_radius_u : spec.spread_radius_u,
        spreadTargets: spec.spread_targets});
      else if (unit.god === 'water') Object.assign(instance, {primary: spec.primary_coefficient, splash: spec.splash_coefficient, radius: spec.splash_radius_u, limit: spec.splash_targets});
      else if (unit.god === 'fire') Object.assign(instance, {primary: multi ? this.config.normal_cards.fire_dual.coefficient : spec.coefficient, radius: spec.radius_u});
      else Object.assign(instance, {primary: multi ? this.config.normal_cards.ice_dual.primary_coefficient : spec.coefficient,
        piercing: cards.ice_pierce === true, piercingCoefficient: multi ? this.config.normal_cards.ice_dual.piercing_coefficient : spec.coefficient * this.config.normal_cards.ice_pierce.damage_multiplier});
      this._tracking(instance, target, origin, spec.speed_u_s, unit.god);
    }
  }
  _innate(unit, now) {
    const instance = this._profile(unit, 'innate', now), spec = this._spec(unit).innate;
    const target = this._first(unit);
    instance.origin = this.runtime.origin(unit); instance.lock = {originalId: target.originalId, lifeSegmentId: target.lifeSegmentId};
    if (unit.god === 'wind') {
      Object.assign(instance, {primary: spec.coefficient, spread: spec.spread_coefficient, spreadRadius: spec.spread_radius_u, spreadTargets: spec.spread_targets});
      this._tracking(instance, target, instance.origin, spec.speed_u_s, 'gust');
    } else if (unit.god === 'thunder') this._schedule({action: 'focused-thunder', id: instance.id}, now + spec.warning_s, {order: instance.sequence});
    else if (unit.god === 'fire') {
      instance.direction = direction(instance.origin, target.position);
      spec.tick_times_s.forEach((offset, index) => this._schedule({action: 'beam-tick', id: instance.id, index}, now + offset, {prefix: index === spec.tick_times_s.length - 1 ? 0 : 2, order: instance.sequence}));
    } else {
      instance.center = copy(target.position);
      this._schedule({action: 'frost-ring', id: instance.id}, now + spec.warning_s, {order: instance.sequence});
    }
  }
  _core(unit, now) {
    const instance = this._profile(unit, 'core', now), spec = this._spec(unit).core, level = spec.levels.find(row => row.level === instance.level);
    const target = this._first(unit), origin = this.runtime.origin(unit);
    if (unit.god === 'water') {
      const pet = this.runtime.actors.summonPet({sourceId: unit.id, sourceX: origin.x, level: instance.level, attack: instance.attack,
        criticalBp: instance.criticalBp, criticalMultiplier: instance.criticalMultiplier, now});
      instance.petId = pet?.id ?? null;
      this.runtime.invalidateMotion();
      return;
    }
    if (unit.god === 'wind') {
      instance.center = copy(target.position); instance.radius = level.radius_u;
      const tickTimes = [];
      for (let index = 1; index * spec.tick_interval_s <= level.duration_s; index += 1) tickTimes.push(now + index * spec.tick_interval_s);
      this.runtime.book.registerVortex({id: instance.id, sourceId: unit.id, spawnOrder: instance.sequence, bornAt: now, endAt: now + level.duration_s,
        attackSnapshot: instance.attack, center: instance.center, radius: level.radius_u, directLimit: spec.target_limit, tickTimes});
      tickTimes.forEach((time, index) => this._schedule({action: 'vortex-tick', id: instance.id, index}, time,
        {prefix: index === tickTimes.length - 1 ? 0 : 2, order: instance.sequence}));
    } else if (unit.god === 'thunder') {
      instance.center = copy(target.position); instance.radius = level.radius_u; instance.coefficient = level.coefficient;
      const times = spec.tick_times_s.map(offset => now + offset);
      this.runtime.book.registerThunder({id: instance.id, sourceId: unit.id, spawnOrder: instance.sequence, bornAt: now,
        endAt: times[times.length - 1], attackSnapshot: instance.attack, strikeTimes: times});
      times.forEach((time, index) => {
        this._schedule({action: 'thunder-probe', id: instance.id, index}, time, {prefix: 1, order: instance.sequence});
        this._schedule({action: 'thunder-ground', id: instance.id, index}, time, {prefix: 2, order: instance.sequence});
      });
    } else {
      const phoenix = unit.god === 'ice' && this._phoenixId() === unit.id;
      const kind = unit.god === 'fire' ? 'fire_dragon' : phoenix ? 'phoenix' : 'ice_ball';
      Object.assign(instance, {coefficient: level.coefficient, kind, direction: direction(origin, target.position)});
      const halfWidth = (unit.god === 'fire' ? level.width_u : phoenix ? level.phoenix_width_u : level.ball_width_u) / 2;
      const carrier = this.runtime.field.addCrossSection({id: instance.id, sourceId: unit.id, kind, spawnOrder: instance.sequence,
        bornAt: now, origin, direction: instance.direction, speed: spec.speed_u_s, halfWidth});
      this.runtime.book.registerCarrier({id: instance.id, sourceId: unit.id, kind, spawnOrder: instance.sequence,
        bornAt: now, endAt: carrier.endAt, attackSnapshot: instance.attack, origin, direction: instance.direction, speed: spec.speed_u_s, halfWidth});
    }
  }
  _phoenixId() {
    const units = this.units.filter(unit => unit.god === 'ice');
    units.sort((left, right) => right.tier - left.tier || (this.records.get(left.id)?.reachedAt ?? left.createdAt) - (this.records.get(right.id)?.reachedAt ?? right.createdAt) || byBirth(left, right));
    return units[0]?.id ?? null;
  }
  _source(target) {
    const attachment = this.runtime.elements.stateFor(target.originalId, this.now).attachment;
    return attachment ? {element: attachment.element, position: copy(target.position), originalId: target.originalId} : null;
  }
  _hit(instance, target, element, coefficient, extra = {}) {
    if (this.stopped) return {accepted: false};
    return this.runtime.hit({attackId: extra.attackId ?? instance.id, element, target, rawDamage: instance.attack * coefficient,
      sourceId: instance.sourceId, sourceAttack: instance.attack, criticalSnapshot: instance, ...extra});
  }
  _spread(instance, source, {vortex = false, push = false} = {}) {
    if (!source) return;
    const targets = this.runtime.area(source.position, instance.spreadRadius, {excludeIds: new Set([source.originalId]), limit: instance.spreadTargets});
    for (const target of targets) {
      const attackId = vortex ? `${instance.id}:${source.element === 'fire' ? 'fire' : `spread:${source.element}`}` : `${instance.id}:spread`;
      const result = this._hit(instance, target, source.element, instance.spread, {attackId, segmentId: 'spread'});
      if (vortex && source.element === 'fire' && result.accepted) this.runtime.book.consumeVortexFireAttempt({vortexId: instance.id, targetId: target.originalId});
      if (push && result.accepted && result.postStateEligible) this._push(target, true);
      if (this.stopped) break;
    }
  }
  _push(target, neighbor = false) {
    const spec = this.config.gods.wind.innate;
    const distance = neighbor ? (target.boss ? spec.neighbor_push_boss_u : spec.neighbor_push_normal_u) : (target.boss ? spec.push_boss_u : spec.push_normal_u);
    this.runtime.displace(target, {x: 0, y: distance}, spec.push_duration_s);
  }
  onProjectileContact(contact) {
    if (this.stopped) return false;
    const instance = this.instances.get(contact.projectileId), projectile = this.runtime.field.get(contact.projectileId);
    const target = this._target({originalId: contact.targetId, lifeSegmentId: contact.lifeSegmentId});
    if (!instance || !projectile || !target) return false;
    const consumed = this.runtime.field.consumeContact({...contact, contact});
    if (!consumed.accepted) return false;
    if (instance.role === 'core') {
      const bookItem = this.runtime.book.get(instance.id);
      if (!this.runtime.book.recordCarrierHit({carrierId: instance.id, targetId: target.originalId})) return false;
      this._hit(instance, target, instance.god, instance.coefficient, {damageOnce: true, phoenixDebuff: instance.kind === 'phoenix' && Boolean(bookItem?.success)});
      return true;
    }
    if (instance.god === 'wind') {
      const source = this._source(target);
      const result = this._hit(instance, target, 'wind', instance.primary);
      if (result.accepted) {
        this._spread(instance, source, {push: instance.role === 'innate'});
        if (instance.role === 'innate' && result.postStateEligible) this._push(target);
      }
    } else if (instance.god === 'water') {
      const neighbors = this.runtime.area(contact.point, instance.radius, {excludeIds: new Set([target.originalId]), limit: instance.limit});
      const result = this._hit(instance, target, 'water', instance.primary);
      if (result.accepted) for (const neighbor of neighbors) this._hit(instance, neighbor, 'water', instance.splash, {segmentId: 'splash'});
    } else if (instance.god === 'fire') {
      for (const neighbor of this.runtime.area(contact.point, instance.radius)) this._hit(instance, neighbor, 'fire', instance.primary, {damageOnce: true});
    } else if (instance.god === 'ice') {
      const continuation = projectile.mode === 'cross_section';
      const result = this._hit(instance, target, 'ice', continuation ? instance.piercingCoefficient : instance.primary,
        {segmentId: continuation ? 'pierce' : 'direct'});
      if (!continuation && instance.piercing && result.accepted) this.runtime.field.continueIce({projectileId: instance.id, time: this.now,
        speed: this.config.gods.ice.body.speed_u_s, halfWidth: this.config.normal_cards.ice_pierce.half_width_u});
    } else {
      const result = this._hit(instance, target, 'thunder', projectile.hitIds.length === 0 ? instance.primary : instance.secondary,
        {segmentId: `chain:${projectile.hitIds.length}`});
      if (result.accepted) {
        const current = this.runtime.field.get(instance.id);
        if (current.hitIds.length < instance.maxTargets) {
          const next = this.runtime.targets.filter(candidate => isAttackableTarget(candidate) && !current.hitIds.includes(candidate.originalId))
            .sort((left, right) => distance(contact.point, left.position) - distance(contact.point, right.position) || left.birthOrder - right.birthOrder)[0];
          if (next) this.runtime.field.retargetTracking({projectileId: instance.id, targetId: next.originalId, lifeSegmentId: next.lifeSegmentId, time: this.now});
        }
      }
    }
    return true;
  }
  _beamTargets(instance) {
    const width = this.config.gods.fire.innate.width_u;
    return this.runtime.nearWall().filter(target => {
      const relative = {x: target.position.x - instance.origin.x, y: target.position.y - instance.origin.y};
      return relative.x * instance.direction.x + relative.y * instance.direction.y >= 0
        && Math.abs(instance.direction.x * relative.y - instance.direction.y * relative.x) <= width / 2;
    });
  }
  _beginPull(instance, target, now) {
    const spec = this.config.gods.wind.core.pull;
    const denied = target.superArmor || target.controlImmune || target.immuneStatuses?.includes('knockback');
    this.pullWindows.push({id: `${instance.id}:${target.originalId}`, instanceId: instance.id, sequence: instance.sequence,
      targetId: target.originalId, lifeSegmentId: target.lifeSegmentId, center: copy(instance.center), endAt: now + spec.duration_s,
      distanceRemaining: target.boss ? spec.boss_distance_u : spec.normal_distance_u, speed: target.boss ? spec.boss_speed_u_s : spec.normal_speed_u_s, denied: Boolean(denied)});
    this._updatePulls(now);
  }
  _updatePulls(now) {
    for (const [id, owner] of this.pullOwners) {
      const actor = this.runtime.actors.enemies.get(id);
      const stillOwned = !owner.motion || !actor || actor.displacements?.some(move => move.start === owner.motion.start
        && move.end === owner.motion.end && move.velocity.x === owner.motion.velocity.x && move.velocity.y === owner.motion.velocity.y);
      // External knockback replaces the old pull. A completed replacement must
      // not leave a ghost reservation until the former pull's planned end.
      if (owner.endAt <= now || !stillOwned) this.pullOwners.delete(id);
    }
    const grouped = new Map();
    for (const window of this.pullWindows) {
      if (window.denied || window.endAt <= now || window.distanceRemaining <= 0) continue;
      if (!grouped.has(window.targetId)) grouped.set(window.targetId, []);
      grouped.get(window.targetId).push(window);
    }
    for (const [targetId, windows] of grouped) {
      const target = this._target({originalId: targetId, lifeSegmentId: windows[0].lifeSegmentId});
      if (!target || this.pullOwners.has(targetId)) continue;
      const actor = this.runtime.actors.enemies.get(targetId);
      if (actor?.displacements?.some(move => move.end > now)) continue;
      for (const window of windows.sort((left, right) => left.sequence - right.sequence)) {
        const vector = {x: window.center.x - target.position.x, y: Math.max(0, window.center.y - target.position.y)};
        const length = Math.hypot(vector.x, vector.y);
        if (length === 0) continue;
        const amount = Math.min(length, window.distanceRemaining, window.speed * (window.endAt - now));
        const scale = amount / length, duration = amount / window.speed;
        if (this.runtime.displace(target, {x: vector.x * scale, y: vector.y * scale}, duration)) {
          window.distanceRemaining -= amount;
          const motion = this.runtime.actors.enemies.get(targetId)?.displacements?.find(move => move.end > now);
          this.pullOwners.set(targetId, {id: window.id, endAt: now + duration, motion: motion ? copy(motion) : null});
          break;
        }
      }
    }
  }
  _vortexTick(instance, time, index) {
    if (!this.runtime.book.markVortexTick({vortexId: instance.id, time})) return;
    const item = this.runtime.book.get(instance.id), spec = this.config.gods.wind.core;
    const direct = [];
    for (const target of this.runtime.nearWall(this.runtime.area(instance.center, instance.radius))) {
      const registered = this.runtime.book.registerVortexDirectHit({vortexId: instance.id, targetId: target.originalId});
      if (registered.accepted) direct.push({target, fresh: registered.fresh});
    }
    let source = null;
    if (!item.fire && !item.spreadConsumed) {
      for (const entry of direct) { source = this._source(entry.target); if (source) break; }
      if (source) this.runtime.book.consumeVortexSpread({vortexId: instance.id});
    }
    for (const {target, fresh} of direct) {
      const damage = item.fire ? item.fire.damagePerTick : instance.attack * spec.coefficient;
      const contributor = item.fire && item.fire.fireAttack >= item.fire.windAttack ? this.runtime.book.get(item.fire.dragonId) : item;
      const sourceAttack = item.fire ? Math.max(item.fire.windAttack, item.fire.fireAttack) : instance.attack;
      // The higher A owns the reaction, but only the original vortex rolls.
      const result = this.runtime.hit({attackId: `${instance.id}:${item.fire ? 'fire' : 'wind'}`, element: item.fire ? 'fire' : 'wind', target,
        criticalSnapshot: instance, segmentId: `vortex:${index}`,
        rawDamage: damage, sourceId: contributor?.sourceId ?? instance.sourceId, sourceAttack});
      if (item.fire && result.accepted) this.runtime.book.consumeVortexFireAttempt({vortexId: instance.id, targetId: target.originalId});
      if (fresh && result.accepted && result.postStateEligible) this._beginPull(instance, target, time);
      if (this.stopped) break;
    }
    if (source && !this.stopped) this._spread({...instance, spreadRadius: spec.spread_radius_u, spreadTargets: spec.spread_targets, spread: spec.spread_coefficient}, source, {vortex: true});
  }
  handleEvent(data, event = {}) {
    if (data?.kind !== 'ability' || this.stopped) return false;
    const time = event.time ?? this.runtime.now;
    this.advanceClocks(time);
    if (data.action === 'buff-end') return true; // advanceClocks checks the current saved end, including later reapplications.
    const instance = this.instances.get(data.id);
    if (!instance) return false;
    const ticket = `${data.action}:${data.id}:${data.index ?? 0}`;
    if (this.handled.has(ticket)) return false;
    this.handled.add(ticket);
    if (data.action === 'focused-thunder') {
      const target = this._target(instance.lock);
      if (target) this._hit(instance, target, 'thunder', this.config.gods.thunder.innate.coefficient);
    } else if (data.action === 'beam-tick') {
      for (const target of this._beamTargets(instance)) this._hit(instance, target, 'fire', this.config.gods.fire.innate.coefficient,
        {segmentId: `beam:${data.index}`});
    } else if (data.action === 'frost-ring') {
      const spec = this.config.gods.ice.innate;
      for (const target of this.runtime.area(instance.center, spec.radius_u)) this._hit(instance, target, 'ice', spec.coefficient,
        {postStatuses: [{kind: 'slow', strength: spec.slow_strength, duration: spec.slow_duration_s, source: instance.id}]});
    } else if (data.action === 'thunder-probe') {
      for (const conversion of this.runtime.book.probeThunder({thunderId: instance.id, center: instance.center, radius: instance.radius, time})) this.runtime.log(conversion);
    } else if (data.action === 'thunder-ground') {
      for (const target of this.runtime.area(instance.center, instance.radius)) this._hit(instance, target, 'thunder', instance.coefficient,
        {segmentId: `ground:${data.index}`});
    } else if (data.action === 'vortex-tick') this._vortexTick(instance, time, data.index);
    else return false;
    return true;
  }
  snapshot() {
    return copy({version: 1, now: this.now, sequence: this.sequence, instances: [...this.instances.values()], handled: [...this.handled],
      records: [...this.records.values()].map(record => ({...record, innate: record.innate.snapshot(), core: record.core?.snapshot() ?? null})),
      pullWindows: this.pullWindows, pullOwners: [...this.pullOwners]});
  }
  static restore(saved, {runtime, session, config, battleConfig}) {
    if (saved?.version !== 1) throw new TypeError('Unsupported ability snapshot');
    // The other owners have already restored body clocks and pending events.
    // Reinitialization must neither rescale them nor republish expiry tickets.
    const abilities = new AbilitySystem({runtime, session, config, battleConfig, initialize: false});
    abilities.now = saved.now; abilities.sequence = saved.sequence;
    abilities.instances = new Map(saved.instances.map(instance => [instance.id, copy(instance)]));
    abilities.handled = new Set(saved.handled);
    abilities.records = new Map(saved.records.map(record => [record.id, {...copy(record), innate: ReadinessSlot.restore(record.innate), core: record.core ? ReadinessSlot.restore(record.core) : null}]));
    abilities.pullWindows = copy(saved.pullWindows); abilities.pullOwners = new Map(copy(saved.pullOwners));
    return abilities;
  }
}
