// PROTOTYPE - NOT FOR PRODUCTION
// H0 component for design/combat-execution-rules.md G2. Values come from caller data.

export const AUTO_START_LAYERS = Object.freeze({
  WATER_FUNCTION: 0,
  CORE: 1,
  DAMAGE_SKILL: 2,
  BODY_ATTACK: 3,
  PET_START: 4,
});

function requireTime(value, label) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${label} must be a finite nonnegative number`);
}

function requireDuration(value) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('duration must be finite and positive');
}

function requireId(value) {
  if (typeof value !== 'string' || value.length === 0) throw new TypeError('id must be a nonempty string');
}

function rescaleRemaining(remaining, oldDuration, newDuration) {
  if (remaining === 0) return 0;
  const scaled = (remaining / oldDuration) * newDuration;
  if (!(scaled > 0) || !Number.isFinite(scaled)) {
    throw new RangeError('Remaining time cannot be represented after this change');
  }
  return scaled;
}

function remainingAt(anchorTime, anchorRemaining, now) {
  if (anchorRemaining === 0 || now === anchorTime) return anchorRemaining;
  const dueAt = anchorTime + anchorRemaining;
  // Use a representable future deadline, without a tolerance. If the positive
  // remainder is smaller than this clock's resolution, adding it may round back
  // to anchorTime; that must not turn an unadvanced slot into ready.
  if (dueAt > anchorTime && now >= dueAt) return 0;
  return Math.max(0, anchorRemaining - (now - anchorTime));
}

/** One stored ready, initially a full interval. Legal targets and skill execution are external. */
export class ReadinessSlot {
  #id;
  #duration;
  #remaining;
  #now;
  #anchorTime;
  #anchorRemaining;
  #lastConsumedAt = null;

  constructor({ id, duration, now = 0 }) {
    requireId(id);
    requireDuration(duration);
    requireTime(now, 'now');
    this.#id = id;
    this.#duration = duration;
    this.#remaining = duration;
    this.#now = now;
    this.#anchorTime = now;
    this.#anchorRemaining = duration;
  }

  get id() { return this.#id; }
  get duration() { return this.#duration; }
  get remaining() { return this.#remaining; }
  get now() { return this.#now; }
  get ready() { return this.#remaining === 0; }
  // Informational only. At extreme magnitudes this may round to 1; ready uses remaining.
  get progress() { return 1 - this.#remaining / this.#duration; }

  advanceTo(now) {
    requireTime(now, 'now');
    if (now < this.#now) throw new RangeError('Readiness time cannot move backwards');
    // Always subtract from the last actual cooldown change, never from a prior
    // frame's rounded remainder. Frame splits therefore cannot accumulate drift.
    this.#remaining = remainingAt(this.#anchorTime, this.#anchorRemaining, now);
    this.#now = now;
    return this;
  }

  #reanchor(remaining) {
    this.#remaining = remaining;
    this.#anchorTime = this.#now;
    this.#anchorRemaining = remaining;
  }

  /** Call only after the caller has rechecked a legal target/action. No hit wait or refund. */
  consume(now = this.#now) {
    this.advanceTo(now);
    if (!this.ready || this.#lastConsumedAt === now) return false;
    this.#reanchor(this.#duration);
    this.#lastConsumedAt = now;
    return true;
  }

  setDuration(duration, now = this.#now) {
    requireDuration(duration);
    this.advanceTo(now);
    const remaining = rescaleRemaining(this.#remaining, this.#duration, duration);
    this.#duration = duration;
    this.#reanchor(remaining);
    return this;
  }

  /** New merged slot takes only the target slot's fraction; the source has no input here. */
  inheritProgress(targetSlot, now = this.#now) {
    if (!(targetSlot instanceof ReadinessSlot)) throw new TypeError('Target must be a ReadinessSlot');
    requireTime(now, 'now');
    if (now < this.#now || now < targetSlot.#now) throw new RangeError('Cannot inherit progress from a future clock');
    this.advanceTo(now);
    targetSlot.advanceTo(now);
    this.#reanchor(rescaleRemaining(targetSlot.#remaining, targetSlot.#duration, this.#duration));
    if (targetSlot.#lastConsumedAt !== null) {
      this.#lastConsumedAt = this.#lastConsumedAt === null
        ? targetSlot.#lastConsumedAt
        : Math.max(this.#lastConsumedAt, targetSlot.#lastConsumedAt);
    }
    return this;
  }

  /** Positive R is multiplied now. A ready slot stores no reduction for the next cycle. */
  reduceRemaining(factor, now = this.#now) {
    if (!Number.isFinite(factor) || factor <= 0 || factor > 1) throw new RangeError('factor must be in (0, 1]');
    this.advanceTo(now);
    if (this.#remaining > 0) {
      const remaining = this.#remaining * factor;
      if (!(remaining > 0)) throw new RangeError('Positive remaining time would underflow');
      this.#reanchor(remaining);
    }
    return this;
  }

  snapshot() {
    return {
      version: 1, id: this.#id, duration: this.#duration, remaining: this.#remaining,
      now: this.#now, lastConsumedAt: this.#lastConsumedAt,
      anchor: { time: this.#anchorTime, remaining: this.#anchorRemaining },
    };
  }

  static restore(saved) {
    if (!saved || saved.version !== 1) throw new TypeError('Unsupported readiness snapshot');
    const slot = new ReadinessSlot({ id: saved.id, duration: saved.duration, now: saved.now });
    if (!Number.isFinite(saved.remaining) || saved.remaining < 0 || saved.remaining > saved.duration) throw new RangeError('Invalid saved remaining time');
    if (saved.lastConsumedAt !== null) {
      requireTime(saved.lastConsumedAt, 'lastConsumedAt');
      if (saved.lastConsumedAt > saved.now) throw new RangeError('lastConsumedAt lies in the future');
    }
    if (Object.hasOwn(saved, 'anchor')) {
      if (!saved.anchor || typeof saved.anchor !== 'object') throw new TypeError('Invalid saved readiness anchor');
      requireTime(saved.anchor.time, 'anchor.time');
      if (saved.anchor.time > saved.now || !Number.isFinite(saved.anchor.remaining) || saved.anchor.remaining < 0 || saved.anchor.remaining > saved.duration) {
        throw new RangeError('Invalid saved readiness anchor');
      }
      if (remainingAt(saved.anchor.time, saved.anchor.remaining, saved.now) !== saved.remaining) {
        throw new TypeError('Saved remaining time disagrees with its anchor');
      }
      slot.#anchorTime = saved.anchor.time;
      slot.#anchorRemaining = saved.anchor.remaining;
    } else {
      // Legacy version-1 inputs still carry a valid remaining amount, but have
      // no earlier anchor to preserve. Current snapshots always include it.
      slot.#anchorTime = saved.now;
      slot.#anchorRemaining = saved.remaining;
    }
    slot.#remaining = saved.remaining;
    slot.#lastConsumedAt = saved.lastConsumedAt;
    return slot;
  }
}

/** Stable S3 order. Does not select a target, invoke a skill, or consume ready. */
export function compareAutoStarts(left, right) {
  for (const action of [left, right]) {
    if (!action || !Object.values(AUTO_START_LAYERS).includes(action.layer)) throw new RangeError('Invalid automatic-start layer');
    if (!Number.isSafeInteger(action.spawnOrder) || action.spawnOrder < 0) throw new RangeError('spawnOrder must be a nonnegative safe integer');
    requireId(action.id);
  }
  return left.layer - right.layer || left.spawnOrder - right.spawnOrder || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
}
