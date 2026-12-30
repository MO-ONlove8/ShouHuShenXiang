// PROTOTYPE - NOT FOR PRODUCTION
// D66/D74–102, D225–230 and D320: event-time reactions and independent status clocks.
// Feedback round 1 supersedes ordinary overload push with max-source-A tiny explosion.

const ELEMENTS = ['wind', 'thunder', 'water', 'fire', 'ice'];
const ATTACHING = ELEMENTS.filter((element) => element !== 'wind');
const STATUS_KINDS = ['slow', 'resistance', 'freeze'];

function copy(value) { return JSON.parse(JSON.stringify(value)); }
function frozen(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(frozen); Object.freeze(value); }
  return value;
}
function id(value, name) { if (typeof value !== 'string' || !value.length) throw new TypeError(`${name} must be a nonempty string`); }
function number(value, name, min = 0, max = Infinity) {
  if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`${name} is outside its finite range`);
  return value;
}
function positive(value, name) { number(value, name); if (value === 0) throw new RangeError(`${name} must be positive`); return value; }
function deadline(at, duration) {
  const end = number(at + positive(duration, 'duration'), 'expiry time');
  if (end <= at) throw new RangeError('Positive duration cannot be represented at this battle time');
  return end;
}
function key(pair) { return [...pair].sort().join('+'); }
function empty(originalId, lifeSegmentId = null) {
  return { originalId, lifeSegmentId, attachment: null, slow: null, resistance: null, freeze: null, freezeProtection: null };
}

function validateEffect(effect) {
  if (!effect || !STATUS_KINDS.includes(effect.kind)) throw new TypeError('Unknown status kind');
  positive(effect.duration, 'status duration');
  if (effect.kind !== 'freeze') number(effect.strength, 'status strength', 0, 1);
}

function validateConfig(config) {
  if (!config || config.schema_version !== 1 || !config.elements) throw new TypeError('Unsupported player combat config');
  const values = copy(config.elements);
  positive(values.attachment_duration_s, 'attachment duration');
  number(values.freeze_protection_s, 'freeze protection duration');
  number(values.base_resistance?.normal, 'normal resistance', 0, 1);
  number(values.base_resistance?.boss, 'boss resistance', 0, 1);
  const pairs = new Map();
  for (const [name, reaction] of Object.entries(values.reactions ?? {})) {
    if (!Array.isArray(reaction.pair) || reaction.pair.length !== 2 || new Set(reaction.pair).size !== 2 || reaction.pair.some((element) => !ATTACHING.includes(element))) throw new TypeError('Invalid reaction pair');
    positive(reaction.damage_multiplier, 'reaction multiplier');
    if (reaction.residual !== null && !reaction.pair.includes(reaction.residual)) throw new TypeError('Invalid reaction residual');
    const pairKey = key(reaction.pair);
    if (pairs.has(pairKey)) throw new TypeError('Duplicate reaction pair');
    if (reaction.status) {
      validateEffect({ kind: reaction.status.kind, strength: reaction.status.strength, duration: reaction.status.duration_s });
      if (reaction.status.kind === 'freeze') positive(reaction.status.boss_duration_s, 'Boss freeze duration');
    }
    if (reaction.knockback) {
      positive(reaction.knockback.normal_distance_u, 'knockback normal distance');
      positive(reaction.knockback.boss_distance_u, 'knockback Boss distance');
      positive(reaction.knockback.duration_s, 'knockback duration');
    }
    if (reaction.explosion) {
      positive(reaction.explosion.radius_u, 'explosion radius');
      positive(reaction.explosion.coefficient, 'explosion coefficient');
    }
    pairs.set(pairKey, { ...reaction, name });
  }
  if (pairs.size !== ATTACHING.length * (ATTACHING.length - 1) / 2) throw new TypeError('Every pair of different non-wind elements needs a reaction');
  const phoenix = config.fusions?.thunder_phoenix;
  number(phoenix?.resistance_reduction, 'phoenix resistance reduction', 0, 1);
  positive(phoenix?.duration_s, 'phoenix resistance duration');
  return { values, pairs, phoenix: copy(phoenix) };
}

function validateTarget(target) {
  if (!target || typeof target !== 'object') throw new TypeError('target is required');
  id(target.originalId, 'originalId'); id(target.lifeSegmentId, 'lifeSegmentId');
  for (const field of ['boss', 'alive', 'attackable', 'inBattlefield', 'damageImmune', 'attachmentImmune', 'controlImmune', 'superArmor', 'statusImmune']) {
    if (target[field] !== undefined && typeof target[field] !== 'boolean') throw new TypeError(`Invalid target.${field}`);
  }
  const immune = target.immuneStatuses ?? [];
  if (!Array.isArray(immune) || immune.some((kind) => ![...STATUS_KINDS, 'knockback'].includes(kind))) throw new TypeError('Invalid immuneStatuses');
  if (target.resistances !== undefined) {
    if (!target.resistances || typeof target.resistances !== 'object') throw new TypeError('Invalid target resistances');
    for (const [element, resistance] of Object.entries(target.resistances)) {
      if (!ELEMENTS.includes(element)) throw new TypeError('Unknown resistance element');
      number(resistance, 'target resistance', 0, 1);
    }
  }
}

/** Tracks only enemy element/status state; HP and instance consumption remain with CombatLedger. */
export class ElementState {
  #config;
  #values;
  #pairs;
  #phoenix;
  #records = new Map();
  #now = 0;
  #revision = 0;

  constructor({ config }) {
    const valid = validateConfig(config);
    this.#config = copy(config);
    this.#values = valid.values;
    this.#pairs = valid.pairs;
    this.#phoenix = valid.phoenix;
  }

  get now() { return this.#now; }
  get nextExpiry() {
    const times = [...this.#records.values()].flatMap((record) => ['attachment', ...STATUS_KINDS, 'freezeProtection'].flatMap((kind) => record[kind] ? [record[kind].expiresAt] : []));
    return times.length ? Math.min(...times) : null;
  }

  #time(at) { number(at, 'battle time'); if (at < this.#now) throw new RangeError('Element battle time cannot move backwards'); }

  #expire(record, at) {
    const events = [];
    const emit = (kind, time, extra = {}) => events.push({ kind, at: time, originalId: record.originalId, lifeSegmentId: record.lifeSegmentId, ...extra });
    for (const kind of ['attachment', 'slow', 'resistance']) {
      if (record[kind] && record[kind].expiresAt <= at) {
        emit(`${kind}_expired`, record[kind].expiresAt, kind === 'attachment' ? { element: record[kind].element } : {});
        record[kind] = null;
      }
    }
    if (record.freeze && record.freeze.expiresAt <= at) {
      const endedAt = record.freeze.expiresAt;
      record.freeze = null;
      emit('freeze_ended', endedAt);
      if (this.#values.freeze_protection_s > 0) {
        record.freezeProtection = { expiresAt: deadline(endedAt, this.#values.freeze_protection_s) };
        emit('freeze_protection_started', endedAt, { expiresAt: record.freezeProtection.expiresAt });
      }
    }
    if (record.freezeProtection && record.freezeProtection.expiresAt <= at) {
      emit('freeze_protection_expired', record.freezeProtection.expiresAt);
      record.freezeProtection = null;
    }
    return events;
  }

  #project(originalId, lifeSegmentId, at) {
    const stored = this.#records.get(originalId);
    const state = stored && (lifeSegmentId === undefined || stored.lifeSegmentId === lifeSegmentId) ? copy(stored) : empty(originalId, lifeSegmentId ?? null);
    this.#expire(state, at);
    return state;
  }

  // Actor motion reads these two scalars for each prediction. Avoid cloning
  // all attachments and resistance data or expiring the stored record.
  motionAt(originalId, at = this.#now) {
    id(originalId, 'originalId'); this.#time(at);
    const state = this.#records.get(originalId);
    return {freezeUntil: state?.freeze?.expiresAt > at ? state.freeze.expiresAt : null,
      slow: state?.slow?.expiresAt > at ? state.slow.strength : 0};
  }

  stateFor(originalId, at = this.#now) {
    id(originalId, 'originalId'); this.#time(at);
    const state = this.#project(originalId, undefined, at);
    return { ...state, frozen: state.freeze !== null, freezeProtected: state.freezeProtection !== null, slowFactor: 1 - (state.slow?.strength ?? 0), resistanceReduction: state.resistance?.strength ?? 0 };
  }

  advanceTo(at) {
    this.#time(at);
    const events = [];
    for (const record of this.#records.values()) events.push(...this.#expire(record, at));
    // Semantic changes, rather than render-step count, invalidate saved plans.
    // Each real expiry contributes once, so partitioned advancement snapshots agree.
    this.#revision += events.length;
    this.#now = at;
    const rank = { attachment_expired: 0, slow_expired: 1, resistance_expired: 2, freeze_ended: 3, freeze_protection_started: 4, freeze_protection_expired: 5 };
    return events.sort((left, right) => left.at - right.at || (left.originalId < right.originalId ? -1 : left.originalId > right.originalId ? 1 : rank[left.kind] - rank[right.kind]));
  }

  #blocked(target, kind) {
    if (target.statusImmune || target.immuneStatuses?.includes(kind)) return 'status_immune';
    if ((kind === 'freeze' || kind === 'knockback') && (target.controlImmune || target.superArmor)) return target.superArmor ? 'super_armor' : 'control_immune';
    return null;
  }

  #apply(record, effect, target, at) {
    const denied = this.#blocked(target, effect.kind);
    if (denied) return { accepted: false, kind: effect.kind, reason: denied };
    if (effect.kind === 'knockback') return { accepted: true, ...effect, at, originalId: target.originalId, lifeSegmentId: target.lifeSegmentId };
    validateEffect(effect);
    if (effect.kind === 'freeze') {
      if (record.freeze) return { accepted: false, kind: effect.kind, reason: 'already_frozen' };
      if (record.freezeProtection) return { accepted: false, kind: effect.kind, reason: 'freeze_protected' };
      record.freeze = { expiresAt: deadline(at, effect.duration), source: effect.source ?? null };
    } else {
      const current = record[effect.kind];
      if (current && effect.strength < current.strength) return { accepted: false, kind: effect.kind, reason: 'weaker_status' };
      const end = deadline(at, effect.duration);
      record[effect.kind] = {
        strength: effect.strength,
        expiresAt: current && current.strength === effect.strength ? Math.max(current.expiresAt, end) : end,
        source: effect.source ?? null,
      };
    }
    return { accepted: true, kind: effect.kind, at, originalId: target.originalId, lifeSegmentId: target.lifeSegmentId, ...copy(record[effect.kind]) };
  }

  /** Pure preview: callbacks must commit immediately after the outer HP transaction. */
  planHit({ target, element, rawDamage, at, elementAttempted = true, damageFactor = 1, phoenixDebuff = false, postStatuses = [], sourceId = null, sourceAttack, criticalCheck = null }) {
    this.#time(at); validateTarget(target);
    if (!ELEMENTS.includes(element)) throw new TypeError('Unknown damage element');
    number(rawDamage, 'raw damage'); number(damageFactor, 'damage factor');
    if (sourceId !== null) id(sourceId, 'sourceId');
    if (sourceAttack !== undefined) number(sourceAttack, 'source attack snapshot');
    const incoming = sourceAttack === undefined ? {} : {sourceId, sourceAttack};
    if (typeof elementAttempted !== 'boolean' || typeof phoenixDebuff !== 'boolean' || !Array.isArray(postStatuses)) throw new TypeError('Invalid hit flags');
    postStatuses.forEach(validateEffect);
    if (target.alive === false || target.attackable === false || target.inBattlefield === false) return { accepted: false, reason: 'invalid_target' };
    const before = this.#project(target.originalId, target.lifeSegmentId, at);
    const elementAllowed = elementAttempted && !target.attachmentImmune && element !== 'wind';
    let reaction = null;
    let explosion = null;
    const effects = [];
    if (elementAllowed) {
      if (before.attachment && before.attachment.element !== element) {
        reaction = this.#pairs.get(key([before.attachment.element, element]));
        const residualSource = reaction.residual === element ? incoming : before.attachment;
        const metadata = residualSource?.sourceAttack === undefined ? {} : {sourceId: residualSource.sourceId, sourceAttack: residualSource.sourceAttack};
        effects.push({ kind: 'attachment', element: reaction.residual, duration: this.#values.attachment_duration_s, ...metadata });
        if (reaction.explosion) {
          const previous = before.attachment;
          const contributor = (previous.sourceAttack ?? 0) > (incoming.sourceAttack ?? 0) ? previous : {...incoming, element};
          explosion = {radius: reaction.explosion.radius_u, sourceId: contributor.sourceId ?? null,
            sourceAttack: contributor.sourceAttack ?? 0, element: contributor.element,
            rawDamage: reaction.explosion.coefficient * (contributor.sourceAttack ?? 0)};
        }
        if (reaction.status) effects.push({ kind: reaction.status.kind, ...(reaction.status.kind === 'freeze' ? {} : { strength: reaction.status.strength }), duration: target.boss && reaction.status.boss_duration_s !== undefined ? reaction.status.boss_duration_s : reaction.status.duration_s, source: reaction.name });
        if (reaction.knockback) effects.push({ kind: 'knockback', distance: target.boss ? reaction.knockback.boss_distance_u : reaction.knockback.normal_distance_u, duration: reaction.knockback.duration_s, source: reaction.name });
      } else effects.push({ kind: 'attachment', element, duration: this.#values.attachment_duration_s, ...incoming });
    }
    effects.push(...copy(postStatuses));
    if (phoenixDebuff) effects.push({ kind: 'resistance', strength: this.#phoenix.resistance_reduction, duration: this.#phoenix.duration_s, source: 'thunder_phoenix' });
    const resistanceBefore = target.resistances?.[element] ?? (target.boss ? this.#values.base_resistance.boss : this.#values.base_resistance.normal);
    const reductionBefore = before.resistance?.strength ?? 0;
    const effectiveResistance = Math.max(0, resistanceBefore - reductionBefore);
    const reactionMultiplier = reaction?.damage_multiplier ?? 1;
    // D340. Only this positive segment scales. Attachment, overload and status
    // effects above still use the unmodified source attack and the same ledger.
    const positive = !target.damageImmune && rawDamage > 0 && reactionMultiplier > 0 && effectiveResistance < 1 && damageFactor > 0;
    const criticalRoll = positive && criticalCheck ? criticalCheck.roll() : null;
    const critical = criticalRoll !== null && criticalRoll < criticalCheck.bp;
    const multiplier = critical ? criticalCheck.multiplier : 1;
    const preCurtainDamage = number(positive ? rawDamage * reactionMultiplier * multiplier * (1 - effectiveResistance) * damageFactor : 0, 'pre-curtain damage');
    return frozen({ accepted: true, kind: 'element_hit', at, target: copy(target), element, rawDamage, damageFactor, elementAttempted, elementAllowed, reaction: reaction?.name ?? null, explosion, reactionMultiplier, critical, criticalRoll, resistanceBefore, reductionBefore, effectiveResistance, preCurtainDamage, effects, expectedRevision: this.#revision });
  }

  commit(plan, { survived }) {
    if (!plan?.accepted || plan.kind !== 'element_hit') return { accepted: false, reason: 'invalid_plan' };
    if (typeof survived !== 'boolean') throw new TypeError('survived must be boolean');
    if (plan.expectedRevision !== this.#revision || plan.at < this.#now) return { accepted: false, reason: 'stale_plan' };
    const expiryEvents = this.advanceTo(plan.at);
    const target = plan.target;
    if (!survived) {
      this.#records.delete(target.originalId);
      this.#revision += 1;
      return { accepted: true, survived, reaction: plan.reaction, effects: [], expiryEvents };
    }
    const record = this.#project(target.originalId, target.lifeSegmentId, plan.at);
    const effects = [];
    for (const effect of plan.effects) {
      if (effect.kind === 'attachment') {
        const metadata = effect.sourceAttack === undefined ? {} : {sourceId: effect.sourceId, sourceAttack: effect.sourceAttack};
        record.attachment = effect.element === null ? null : { element: effect.element, expiresAt: deadline(plan.at, effect.duration), ...metadata };
        effects.push({ accepted: true, kind: 'attachment', element: effect.element, ...(record.attachment ?? {}) });
      } else effects.push(this.#apply(record, effect, target, plan.at));
    }
    this.#records.set(target.originalId, record);
    this.#revision += 1;
    return { accepted: true, survived, reaction: plan.reaction, effects, expiryEvents };
  }

  applyStatus({ originalId, lifeSegmentId, kind, strength, duration, at, source = null, ...targetFlags }) {
    this.#time(at);
    const target = { originalId, lifeSegmentId, ...targetFlags };
    validateTarget(target);
    if (target.alive === false || target.attackable === false || target.inBattlefield === false) return { accepted: false, reason: 'invalid_target', expiryEvents: [] };
    const effect = { kind, ...(kind === 'freeze' ? {} : { strength }), duration, source };
    validateEffect(effect);
    const expiryEvents = this.advanceTo(at);
    const record = this.#project(originalId, lifeSegmentId, at);
    const result = this.#apply(record, effect, target, at);
    if (result.accepted) { this.#records.set(originalId, record); this.#revision += 1; }
    return { ...result, expiryEvents };
  }

  clearTarget({ originalId, lifeSegmentId, at }) {
    id(originalId, 'originalId'); id(lifeSegmentId, 'lifeSegmentId'); this.#time(at);
    const expiryEvents = this.advanceTo(at);
    const record = this.#records.get(originalId);
    if (!record || record.lifeSegmentId !== lifeSegmentId) return { accepted: false, reason: 'life_mismatch', expiryEvents };
    this.#records.delete(originalId); this.#revision += 1;
    return { accepted: true, expiryEvents };
  }

  snapshot() { return copy({ version: 1, config: this.#config, now: this.#now, revision: this.#revision, targets: [...this.#records.values()].sort((left, right) => left.originalId < right.originalId ? -1 : 1) }); }

  static restore(saved, { config } = {}) {
    if (!saved || saved.version !== 1 || !Array.isArray(saved.targets)) throw new TypeError('Unsupported element snapshot');
    const state = new ElementState({ config: config ?? saved.config });
    if (config && JSON.stringify(config) !== JSON.stringify(saved.config)) throw new TypeError('Element config mismatch');
    number(saved.now, 'saved time');
    if (!Number.isSafeInteger(saved.revision) || saved.revision < 0) throw new TypeError('Invalid saved revision');
    for (const input of saved.targets) {
      id(input.originalId, 'saved originalId'); id(input.lifeSegmentId, 'saved lifeSegmentId');
      if (state.#records.has(input.originalId)) throw new TypeError('Duplicate saved originalId');
      for (const kind of ['attachment', ...STATUS_KINDS, 'freezeProtection']) {
        const status = input[kind];
        if (status !== null) {
          if (!status || typeof status !== 'object') throw new TypeError('Invalid saved status');
          number(status.expiresAt, 'saved expiry');
          if (status.expiresAt <= saved.now) throw new TypeError('Snapshot contains an unprocessed expiry');
          if (kind === 'attachment' && !ATTACHING.includes(status.element)) throw new TypeError('Invalid saved attachment');
          if (kind === 'attachment' && status.sourceAttack !== undefined) {
            number(status.sourceAttack, 'saved sourceAttack');
            if (status.sourceId !== null) id(status.sourceId, 'saved sourceId');
          }
          if (kind === 'slow' || kind === 'resistance') number(status.strength, 'saved strength', 0, 1);
        }
      }
      if (input.freeze && input.freezeProtection) throw new TypeError('Freeze and thaw protection cannot overlap');
      state.#records.set(input.originalId, copy(input));
    }
    state.#now = saved.now; state.#revision = saved.revision;
    return state;
  }
}
