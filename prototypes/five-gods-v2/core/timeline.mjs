// PROTOTYPE - NOT FOR PRODUCTION
// H0 component for design/combat-execution-rules.md G2. No skill execution is implicit.

export const EVENT_STAGES = Object.freeze(
  Array.from({ length: 9 }, (_, index) => `S${index}`),
);

// These prefixes apply inside S4; later keys are cast/event/target stable orders.
export const S4_ORDER = Object.freeze({ FINAL_SEGMENT: 0, CONTACT: 1, HIT: 2 });

function requireTime(value, label) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite nonnegative number`);
  }
}

function requireId(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${label} must be a nonempty string`);
  }
}

// Reject lossy JSON inputs, including undefined, nonfinite numbers and cycles.
function copyData(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object' || seen.has(value)) {
    throw new TypeError('State, payload and result must contain only acyclic JSON data');
  }
  seen.add(value);
  let copy;
  if (Array.isArray(value)) {
    copy = Array.from({ length: value.length }, (_, index) => copyData(value[index], seen));
  } else {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError('JSON data objects must be plain objects');
    }
    if (Object.getOwnPropertySymbols(value).length) throw new TypeError('JSON data cannot have symbol keys');
    copy = Object.fromEntries(Object.keys(value).map((key) => [key, copyData(value[key], seen)]));
  }
  seen.delete(value);
  return copy;
}

function freezeData(value) {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeData(child);
    Object.freeze(value);
  }
  return value;
}

function normalizeEvent(input, parentId) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Event must be an object');
  requireId(input.id, 'event.id');
  requireTime(input.time, 'event.time');
  if (!Number.isSafeInteger(input.round) || input.round < 0) throw new RangeError('event.round must be a nonnegative safe integer');
  if (!EVENT_STAGES.includes(input.stage)) throw new RangeError('event.stage must be S0 through S8');
  if (!Array.isArray(input.order) || !Array.from(input.order).every(Number.isFinite)) throw new TypeError('event.order must be a finite number array');
  requireId(input.type, 'event.type');
  const event = {
    id: input.id,
    time: input.time,
    round: input.round,
    stage: input.stage,
    order: [...input.order],
    type: input.type,
    payload: copyData(input.payload ?? null),
  };
  if (parentId !== undefined) {
    requireId(parentId, 'event.parentId');
    event.parentId = parentId;
  }
  return freezeData(event);
}

function compareIds(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function requireLocalSegment(parent, child) {
  if (parent.stage === 'S4' && child.order[0] !== parent.order[0]) {
    throw new RangeError('A local S4 child must keep its parent segment prefix');
  }
}

/** Total order for independently scheduled events. Local children have their own queue. */
export function compareEvents(left, right) {
  if (left.time !== right.time) return left.time < right.time ? -1 : 1;
  if (left.round !== right.round) return left.round < right.round ? -1 : 1;
  if (left.stage !== right.stage) return EVENT_STAGES.indexOf(left.stage) - EVENT_STAGES.indexOf(right.stage);
  for (let index = 0; index < Math.min(left.order.length, right.order.length); index += 1) {
    if (left.order[index] !== right.order[index]) return left.order[index] < right.order[index] ? -1 : 1;
  }
  return left.order.length - right.order.length || compareIds(left.id, right.id);
}

/**
 * Pure battle clock. Handlers are synchronous, externally supplied and absent from snapshots.
 * The caller owns finite hop/enemy ledgers and stage-specific legality checks.
 */
export class BattleTimeline {
  #handlers;
  #now;
  #paused = false;
  #resultLocked = false;
  #result = null;
  #pending = [];
  #local = [];
  #knownIds = new Set();
  #consumedIds = new Set();
  #position = null;
  #running = false;
  #activeEvent = null;
  #activeChildren = null;

  constructor({ handlers = {}, state = {}, startTime = 0 } = {}) {
    requireTime(startTime, 'startTime');
    if (!handlers || typeof handlers !== 'object' || Array.isArray(handlers)) throw new TypeError('handlers must be an object');
    for (const handler of Object.values(handlers)) {
      if (typeof handler !== 'function') throw new TypeError('Every handler must be a function');
    }
    this.#handlers = new Map(Object.entries(handlers));
    this.state = copyData(state);
    this.#now = startTime;
  }

  get now() { return this.#now; }
  get paused() { return this.#paused; }
  get resultLocked() { return this.#resultLocked; }
  get result() { return copyData(this.#result); }
  get pendingCount() { return this.#pending.length + this.#local.length; }
  get position() { return this.#position ? copyData(this.#position) : null; }

  schedule(input) {
    const event = normalizeEvent(input);
    if (this.#knownIds.has(event.id)) return false;
    if (this.#resultLocked) return false;
    if (event.time < this.#now || (this.#position && compareEvents(event, this.#position) <= 0)) {
      throw new RangeError('Cannot schedule an independent event behind the execution position');
    }
    this.#knownIds.add(event.id);
    this.#pending.push(event);
    this.#pending.sort(compareEvents);
    return true;
  }

  #emitChild(input) {
    if (!this.#activeEvent) throw new Error('Children may be emitted only during their synchronous parent handler');
    const event = normalizeEvent(input, this.#activeEvent.id);
    if (this.#knownIds.has(event.id)) return false;
    if (this.#resultLocked) return false;
    if (event.time !== this.#activeEvent.time || event.round !== this.#activeEvent.round || event.stage !== this.#activeEvent.stage) {
      throw new RangeError('A local child must keep its parent time, round and stage');
    }
    requireLocalSegment(this.#activeEvent, event);
    this.#knownIds.add(event.id);
    this.#activeChildren.push(event);
    return true;
  }

  pause() { this.#paused = true; }
  resume() { if (!this.#resultLocked) this.#paused = false; }

  lockResult(result) {
    if (this.#resultLocked) return false;
    this.#result = copyData(result);
    this.#resultLocked = true;
    return true;
  }

  /** A paused run discards the old target; resume never advances a wall/offline clock. */
  runUntil(targetTime) {
    requireTime(targetTime, 'targetTime');
    if (targetTime < this.#now) throw new RangeError('Cannot run the battle clock backwards');
    if (this.#running) throw new Error('runUntil cannot be reentered from a handler');
    let processed = 0;
    this.#running = true;
    try {
      while (!this.#paused && !this.#resultLocked) {
        const isLocal = this.#local.length > 0;
        const next = isLocal ? this.#local[0] : this.#pending[0];
        if (!next || next.time > targetTime) {
          this.#now = targetTime;
          break;
        }
        const handler = this.#handlers.get(next.type);
        if (!handler) throw new Error(`Missing handler for event type ${next.type}`);
        if (isLocal) this.#local.shift();
        else {
          this.#pending.shift();
          this.#position = next;
        }
        this.#now = next.time;
        this.#consumedIds.add(next.id);
        this.#activeEvent = next;
        this.#activeChildren = [];
        processed += 1;
        try {
          const returned = handler(next, {
            state: this.state,
            timeline: this,
            emitChild: (child) => {
              if (this.#activeEvent !== next) throw new Error('Children belong only to their original synchronous parent handler');
              return this.#emitChild(child);
            },
          });
          if (returned && typeof returned.then === 'function') throw new TypeError('Timeline handlers must be synchronous');
        } catch (error) {
          // The handler may have committed state already: stop, preserve it and never replay it.
          this.#paused = true;
          throw error;
        } finally {
          this.#local = [...this.#activeChildren.sort(compareEvents), ...this.#local];
          this.#activeEvent = null;
          this.#activeChildren = null;
        }
      }
    } finally {
      this.#running = false;
    }
    return { now: this.#now, paused: this.#paused, resultLocked: this.#resultLocked, processed, pendingCount: this.pendingCount, position: this.position };
  }

  snapshot() {
    if (this.#running) throw new Error('Take snapshots after the current synchronous handler has returned');
    return copyData({
      version: 1,
      now: this.#now,
      paused: this.#paused,
      resultLocked: this.#resultLocked,
      result: this.#result,
      state: this.state,
      position: this.#position,
      pending: this.#pending,
      local: this.#local,
      knownIds: [...this.#knownIds].sort(compareIds),
      consumedIds: [...this.#consumedIds].sort(compareIds),
    });
  }

  static restore(input, { handlers = {} } = {}) {
    const saved = copyData(input);
    if (!saved || saved.version !== 1) throw new TypeError('Unsupported timeline snapshot');
    if (typeof saved.paused !== 'boolean' || typeof saved.resultLocked !== 'boolean') throw new TypeError('Invalid timeline flags');
    const timeline = new BattleTimeline({ handlers, state: saved.state, startTime: saved.now });
    const readIds = (ids) => {
      if (!Array.isArray(ids)) throw new TypeError('Invalid ID ledger');
      ids.forEach((id) => requireId(id, 'ledger ID'));
      if (new Set(ids).size !== ids.length) throw new TypeError('Duplicate ID in snapshot ledger');
      return new Set(ids);
    };
    timeline.#knownIds = readIds(saved.knownIds);
    timeline.#consumedIds = readIds(saved.consumedIds);
    for (const id of timeline.#consumedIds) {
      if (!timeline.#knownIds.has(id)) throw new TypeError('Consumed IDs must be known');
    }
    if (!Array.isArray(saved.pending) || !Array.isArray(saved.local)) throw new TypeError('Invalid event queues');
    timeline.#position = saved.position === null ? null : normalizeEvent(saved.position);
    if (timeline.#consumedIds.size > 0 && !timeline.#position) {
      throw new TypeError('Consumed events require a saved execution position');
    }
    if (timeline.#position && (timeline.#position.time > saved.now || !timeline.#consumedIds.has(timeline.#position.id))) {
      throw new TypeError('Invalid saved execution position');
    }
    const queuedIds = new Set();
    const readQueued = (event, local) => {
      const normalized = normalizeEvent(event, local ? event.parentId : undefined);
      if (queuedIds.has(normalized.id) || timeline.#consumedIds.has(normalized.id) || !timeline.#knownIds.has(normalized.id)) {
        throw new TypeError('Queued events must have distinct unconsumed known IDs');
      }
      if (normalized.time < saved.now) throw new RangeError('Queued event lies in the past');
      const position = timeline.#position;
      if (local) {
        if (!position || normalized.time !== position.time || normalized.round !== position.round || normalized.stage !== position.stage || !timeline.#consumedIds.has(normalized.parentId)) {
          throw new TypeError('Invalid saved local-child position or parent');
        }
        requireLocalSegment(position, normalized);
      } else if (position && compareEvents(normalized, position) <= 0) {
        throw new RangeError('Queued event lies behind the saved execution position');
      }
      queuedIds.add(normalized.id);
      return normalized;
    };
    timeline.#pending = saved.pending.map((event) => readQueued(event, false)).sort(compareEvents);
    timeline.#local = saved.local.map((event) => readQueued(event, true));
    if (queuedIds.size + timeline.#consumedIds.size !== timeline.#knownIds.size) throw new TypeError('Known IDs must be queued or consumed');
    timeline.#paused = saved.paused;
    timeline.#resultLocked = saved.resultLocked;
    timeline.#result = copyData(saved.result);
    return timeline;
  }
}
