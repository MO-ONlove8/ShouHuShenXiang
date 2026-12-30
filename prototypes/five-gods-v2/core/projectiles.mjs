// PROTOTYPE - NOT FOR PRODUCTION
// H2 logical motion and contact ownership: D320/G1; damage remains with runtime.

import {isAttackableTarget, sampleMovingCrossSection} from './geometry.mjs';

const clone = value => structuredClone(value);
const magnitude = a => Math.hypot(a.x, a.y);
const subtract = (a, b) => ({x: a.x - b.x, y: a.y - b.y});
const addScaled = (a, b, n) => ({x: a.x + b.x * n, y: a.y + b.y * n});
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;

function finite(value, name, minimum = -Infinity) {
  if (!Number.isFinite(value) || value < minimum) throw new RangeError(`Invalid ${name}`);
  return value;
}
function point(value, name) {
  if (!value) throw new TypeError(`Missing ${name}`);
  finite(value.x, `${name}.x`); finite(value.y, `${name}.y`);
  return {x: value.x, y: value.y};
}
function identity(value, name) {
  if (!(typeof value === 'string' && value.length) && !Number.isSafeInteger(value)) throw new TypeError(`Invalid ${name}`);
}
function facing(direction, fallback) {
  let value = point(direction ?? {x: 0, y: 0}, 'direction');
  if (magnitude(value) === 0) value = point(fallback, 'fallbackDirection');
  const length = magnitude(value);
  if (!Number.isFinite(length) || length === 0) throw new RangeError('Direction needs a nonzero finite fallback');
  return {x: value.x / length, y: value.y / length};
}
function interpolate(a, b, t) {
  if (t === 0) return {...a};
  if (t === 1) return {...b};
  return addScaled(a, subtract(b, a), t);
}
function compareId(a, b) { return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0; }

/** First closed contact between a moving fixed-axis cross-section and a circle.
 * The carrier has no longitudinal body length. Works for lateral motion too.
 * Returns normalized t or null; tangency and zero-length intervals are legal.
 */
export function firstCrossSectionCircleContact({start, end, direction, halfWidth, center, radius}) {
  start = point(start, 'start'); end = point(end, 'end'); center = point(center, 'center');
  const axis = facing(direction);
  finite(halfWidth, 'halfWidth', 0); finite(radius, 'radius', 0);
  const a = subtract(center, start), b = subtract(center, end);
  const x = dot(a, axis), dx = dot(b, axis) - x;
  const y = cross(axis, a), dy = cross(axis, b) - y;
  const cuts = [0, 1];
  if (dy !== 0) for (const edge of [-halfWidth, halfWidth]) {
    const t = (edge - y) / dy;
    if (t > 0 && t < 1) cuts.push(t);
  }
  cuts.sort((left, right) => left - right);
  for (let i = 0; i < cuts.length - 1; i++) {
    const lo = cuts[i], hi = cuts[i + 1];
    const midY = y + dy * ((lo + hi) / 2);
    const edge = midY < -halfWidth ? -halfWidth : midY > halfWidth ? halfWidth : null;
    const side = edge === null ? 0 : y - edge;
    const dside = edge === null ? 0 : dy;
    const valueAt = t => (x + dx * t) ** 2 + (side + dside * t) ** 2;
    if (valueAt(lo) <= radius * radius) return lo;
    const qa = dx * dx + dside * dside;
    if (qa === 0) continue;
    const qb = 2 * (x * dx + side * dside), qc = x * x + side * side - radius * radius;
    const disc = qb * qb - 4 * qa * qc;
    if (disc < 0) continue;
    const root = (-qb - Math.sqrt(disc)) / (2 * qa);
    if (root >= lo && root <= hi) return root === 0 ? 0 : root;
  }
  return null;
}

/**
 * Exact constant-speed pure pursuit of a linearly moving locked point.
 * Direction continuously follows its current point, not an interception lead.
 * A monotone scalar pursuit-curve solve finds partial positions; 80 bisections
 * control floating-point evaluation and do not define a gameplay time step.
 */
export function pursuit(position, targetStart, targetEnd, speed, duration, fallback) {
  position = point(position, 'pursuer position'); targetStart = point(targetStart, 'targetStart');
  targetEnd = point(targetEnd, 'targetEnd'); finite(speed, 'pursuer speed', Number.MIN_VALUE);
  finite(duration, 'pursuit duration', 0);
  const relative = subtract(targetStart, position), distance = magnitude(relative);
  const incoming = distance === 0 ? facing(fallback) : facing(relative);
  if (distance === 0) return {position: {...position}, contactAfter: 0, incoming};
  if (duration === 0) return {position: {...position}, contactAfter: null, incoming};
  const velocity = addScaled({x: 0, y: 0}, subtract(targetEnd, targetStart), 1 / duration);
  const targetSpeed = magnitude(velocity);
  if (targetSpeed === 0) {
    const contactAfter = distance / speed;
    return {position: addScaled(position, incoming, Math.min(speed * duration, distance)),
      contactAfter: contactAfter <= duration ? contactAfter : null, incoming};
  }
  const along = facing(velocity), x0 = dot(relative, along), y0 = cross(along, relative);
  if (y0 === 0) {
    const closingSpeed = x0 >= 0 ? speed - targetSpeed : speed + targetSpeed;
    const arrival = closingSpeed > 0 ? distance / closingSpeed : Infinity;
    return {position: arrival <= duration ? interpolate(targetStart, targetEnd, arrival / duration)
      : addScaled(position, incoming, speed * duration),
    contactAfter: arrival <= duration ? arrival : null, incoming};
  }
  // Rationalize the small half-sum for an almost collinear approach. Direct
  // distance+x0 subtraction can round it to zero even with a nonzero y0.
  const a = x0 >= 0 ? (distance + x0) / 2 : y0 * (y0 / (2 * (distance - x0)));
  const b = x0 <= 0 ? (distance - x0) / 2 : y0 * (y0 / (2 * (distance + x0)));
  const catchAfter = speed > targetSpeed ? a / (speed - targetSpeed) + b / (speed + targetSpeed) : Infinity;
  if (catchAfter <= duration) {
    return {position: interpolate(targetStart, targetEnd, catchAfter / duration),
      contactAfter: catchAfter, incoming: {...along}};
  }
  const ratio = speed / targetSpeed;
  const integral = (power, w) => power === 0 ? w : -Math.expm1(-power * w) / power;
  const elapsed = w => (a * integral(ratio - 1, w) + b * integral(ratio + 1, w)) / targetSpeed;
  let lo = 0, hi = 1;
  // Near arrival, elapsed(Infinity) can round one ULP below duration even
  // though catchAfter is still strictly later. Once the slowest exponential
  // saturates, bracket against the remaining time instead of doubling forever.
  let beforeEnd = w => elapsed(w) < duration;
  while (beforeEnd(hi)) {
    if (ratio > 1 && Math.expm1(-(ratio - 1) * hi) === -1) {
      const remaining = catchAfter - duration;
      beforeEnd = w => a / (speed - targetSpeed) * Math.exp(-(ratio - 1) * w)
        + b / (speed + targetSpeed) * Math.exp(-(ratio + 1) * w) > remaining;
      if (!beforeEnd(hi)) break;
    }
    if (hi > Number.MAX_VALUE / 2) throw new RangeError('Unrepresentable pursuit time');
    hi *= 2;
  }
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (beforeEnd(mid)) lo = mid; else hi = mid;
  }
  const w = (lo + hi) / 2;
  const x = a * Math.exp(-(ratio - 1) * w) - b * Math.exp(-(ratio + 1) * w);
  const y = y0 * Math.exp(-ratio * w);
  const relativeEnd = {x: along.x * x - along.y * y, y: along.y * x + along.x * y};
  const moved = subtract(targetEnd, relativeEnd);
  point(moved, 'pursuit position');
  return {position: moved, contactAfter: null, incoming: facing(relativeEnd, incoming)};
}

function boundaryDistance(origin, direction, bounds) {
  if (origin.x < bounds.minX || origin.x > bounds.maxX || origin.y < bounds.minY || origin.y > bounds.maxY) {
    throw new RangeError('Projectile origin outside battlefield');
  }
  const distances = [];
  if (direction.x > 0) distances.push((bounds.maxX - origin.x) / direction.x);
  if (direction.x < 0) distances.push((bounds.minX - origin.x) / direction.x);
  if (direction.y > 0) distances.push((bounds.maxY - origin.y) / direction.y);
  if (direction.y < 0) distances.push((bounds.minY - origin.y) / direction.y);
  return Math.min(...distances);
}

/** Serializable field. Enemy motion/HP and damage are owned by runtime.
 * All queries use [field.now,to] and target {originalId,lifeSegmentId,birthOrder,
 * alive,attackable,inBattlefield,downed?,start,end}; start/end share that interval.
 * Runtime schedules the earliest contact, crops enemy paths, advances the field,
 * rechecks target legality, then commits that exact fixed contact. No resampling.
 */
export class ProjectileField {
  #now;
  #bounds;
  #items = new Map();
  constructor({bounds, now = 0}) {
    finite(now, 'now', 0);
    for (const key of ['minX', 'maxX', 'minY', 'maxY']) finite(bounds?.[key], `bounds.${key}`);
    if (bounds.minX >= bounds.maxX || bounds.minY >= bounds.maxY) throw new RangeError('Invalid battlefield bounds');
    this.#now = now; this.#bounds = clone(bounds);
  }
  get now() { return this.#now; }
  get hasActive() { return [...this.#items.values()].some(item => item.endedAt === null); }
  hasBoundaryAt(at) { return [...this.#items.values()].some(item => item.endReason === 'boundary' && item.endedAt === at); }
  get instances() { return [...this.#items.values()].map(clone); }
  get(id) { return this.#items.has(id) ? clone(this.#items.get(id)) : null; }
  #base(input) {
    identity(input.id, 'projectile id');
    if (this.#items.has(input.id)) throw new RangeError('Duplicate projectile id');
    if (!Number.isSafeInteger(input.spawnOrder) || input.spawnOrder < 0) throw new RangeError('Invalid spawnOrder');
    finite(input.bornAt, 'bornAt', this.#now); finite(input.speed, 'speed', Number.MIN_VALUE);
    return {id: input.id, kind: input.kind, sourceId: input.sourceId ?? null, spawnOrder: input.spawnOrder,
      bornAt: input.bornAt, position: point(input.origin, 'origin'), speed: input.speed,
      metadata: clone(input.metadata ?? {}), hitIds: [], endedAt: null, endReason: null, lastContact: null};
  }
  addTracking(input) {
    const item = this.#base(input);
    identity(input.targetId, 'targetId'); identity(input.lifeSegmentId, 'lifeSegmentId');
    item.mode = 'tracking'; item.lock = {originalId: input.targetId, lifeSegmentId: input.lifeSegmentId};
    item.facing = facing(input.facing); item.lastIncoming = {...item.facing}; item.endAt = null;
    boundaryDistance(item.position, item.facing, this.#bounds);
    this.#items.set(item.id, item); return this.get(item.id);
  }
  addCrossSection(input) {
    const item = this.#base(input);
    item.mode = 'cross_section'; item.direction = facing(input.direction, input.fallbackDirection);
    finite(input.halfWidth, 'halfWidth', 0);
    if (input.maxHits != null && (!Number.isSafeInteger(input.maxHits) || input.maxHits < 1)) throw new RangeError('Invalid maxHits');
    item.halfWidth = input.halfWidth; item.maxHits = input.maxHits ?? null;
    item.hitIds = [...new Set(input.hitIds ?? [])]; item.initialHitCount = item.hitIds.length;
    item.origin = {...item.position};
    item.endAt = item.bornAt + boundaryDistance(item.origin, item.direction, this.#bounds) / item.speed;
    finite(item.endAt, 'endAt', item.bornAt);
    this.#items.set(item.id, item); return this.get(item.id);
  }
  #linePoint(item, at) {
    return addScaled(item.origin, item.direction, item.speed * (Math.min(at, item.endAt) - item.bornAt));
  }
  #interval(from, to) {
    finite(from, 'from', 0); finite(to, 'to', from);
    if (from !== this.#now) throw new RangeError('Prediction must start at field.now');
  }
  #target(item, targets) {
    return targets.find(target => target.originalId === item.lock.originalId
      && target.lifeSegmentId === item.lock.lifeSegmentId && isAttackableTarget(target));
  }
  predictContacts({from, to, targets}) {
    this.#interval(from, to);
    const records = [...targets];
    const contacts = [];
    for (const item of this.#items.values()) {
      // A normal closed endpoint hit remains legal after S0 expires an unrelated
      // state. Rebuild only the zero-length endpoint against current positions;
      // never replay its prior interval or reopen fusion's [born,end) window.
      const endpoint = item.endReason === 'boundary' && item.endedAt === from;
      if ((item.endedAt !== null && !endpoint) || item.bornAt > to) continue;
      const begin = Math.max(from, item.bornAt), finish = endpoint ? from : Math.min(to, item.endAt ?? to);
      if (finish < begin) continue;
      const fraction = at => to === from ? 0 : (at - from) / (to - from);
      if (item.mode === 'tracking') {
        const target = this.#target(item, records);
        if (!target) continue;
        const start = interpolate(point(target.start, 'target.start'), point(target.end, 'target.end'), fraction(begin));
        const end = interpolate(target.start, target.end, fraction(finish));
        const plan = pursuit(item.position, start, end, item.speed, finish - begin, item.lastIncoming);
        if (plan.contactAfter !== null) contacts.push({projectileId: item.id, targetId: target.originalId,
          lifeSegmentId: target.lifeSegmentId, birthOrder: target.birthOrder, spawnOrder: item.spawnOrder,
          time: begin + plan.contactAfter, t: to === from ? 0 : (begin + plan.contactAfter - from) / (to - from),
          point: plan.position, incoming: plan.incoming});
      } else {
        const hits = sampleMovingCrossSection({start: this.#linePoint(item, begin), end: this.#linePoint(item, finish),
          direction: item.direction, halfWidth: item.halfWidth, excludeIds: new Set(item.hitIds),
          targets: records.map(target => ({...target,
            start: interpolate(target.start, target.end, fraction(begin)), end: interpolate(target.start, target.end, fraction(finish))}))});
        const remaining = item.maxHits === null ? Infinity : item.maxHits - (item.hitIds.length - item.initialHitCount);
        for (const hit of hits.slice(0, remaining)) contacts.push({projectileId: item.id, targetId: hit.target.originalId,
          lifeSegmentId: hit.target.lifeSegmentId, birthOrder: hit.target.birthOrder, spawnOrder: item.spawnOrder,
          time: begin + hit.t * (finish - begin), t: to === from ? 0 : (begin + hit.t * (finish - begin) - from) / (to - from),
          point: hit.targetPoint, crossSectionPoint: hit.crossSectionPoint, incoming: {...item.direction}});
      }
    }
    return contacts.sort((a, b) => a.time - b.time || a.spawnOrder - b.spawnOrder || a.birthOrder - b.birthOrder
      || compareId(a.projectileId, b.projectileId));
  }
  /** With tracking instances, pass paths for [field.now,time]. An explicit empty
   * target list permanently invalidates old locks; omission only extrapolates
   * the last heading and is intended for fields containing straight carriers.
   */
  advanceTo(at, {targets} = {}) {
    finite(at, 'time', this.#now);
    const from = this.#now, records = targets === undefined ? null : [...targets];
    for (const item of this.#items.values()) {
      if (item.endedAt !== null || item.bornAt > at) continue;
      const begin = Math.max(from, item.bornAt), duration = at - begin;
      if (item.mode === 'cross_section') {
        item.position = this.#linePoint(item, at);
        if (at >= item.endAt) { item.endedAt = item.endAt; item.endReason = 'boundary'; }
      } else if (records !== null) {
        const target = this.#target(item, records);
        if (!target) { item.endedAt = begin; item.endReason = 'target_invalid'; continue; }
        const fraction = at === from ? 0 : (begin - from) / (at - from);
        const start = interpolate(point(target.start, 'target.start'), point(target.end, 'target.end'), fraction);
        const plan = pursuit(item.position, start, target.end, item.speed, duration, item.lastIncoming);
        item.position = plan.position; item.lastIncoming = plan.incoming;
        if (plan.contactAfter !== null) item.arrival = {time: begin + plan.contactAfter,
          targetId: target.originalId, lifeSegmentId: target.lifeSegmentId, point: {...plan.position}};
      } else item.position = addScaled(item.position, item.lastIncoming, item.speed * duration);
    }
    this.#now = at; return this;
  }
  /** Call only with a real predicted ticket after runtime rechecks its exact
   * target. This method never selects a replacement or applies damage.
   */
  consumeContact({projectileId, targetId, lifeSegmentId, time: at, contact}) {
    const item = this.#items.get(projectileId);
    if (!item) return {accepted: false, reason: 'unknown_projectile'};
    if (at !== this.#now || at < item.bornAt || (item.endAt !== null && at > item.endAt)) return {accepted: false, reason: 'invalid_time'};
    if (item.endedAt !== null && !(item.endReason === 'boundary' && item.endedAt === at)) return {accepted: false, reason: 'ended'};
    identity(targetId, 'targetId'); identity(lifeSegmentId, 'lifeSegmentId');
    if (item.hitIds.includes(targetId)) return {accepted: false, reason: 'already_hit'};
    if (item.mode === 'tracking' && (item.lock.originalId !== targetId || item.lock.lifeSegmentId !== lifeSegmentId)) {
      return {accepted: false, reason: 'wrong_lock'};
    }
    if (item.mode === 'tracking' && !contact && item.arrival?.time !== at) return {accepted: false, reason: 'not_arrived'};
    if (contact && (contact.projectileId !== projectileId || contact.targetId !== targetId
      || contact.lifeSegmentId !== lifeSegmentId || contact.time !== at)) return {accepted: false, reason: 'wrong_ticket'};
    if (item.mode === 'cross_section' && item.maxHits !== null
      && item.hitIds.length - item.initialHitCount >= item.maxHits) return {accepted: false, reason: 'hit_limit'};
    const hitPoint = point(contact?.point ?? item.arrival?.point ?? item.position, 'contact point');
    if (contact?.incoming) item.lastIncoming = facing(contact.incoming, item.lastIncoming ?? item.direction);
    item.hitIds.push(targetId);
    item.lastContact = {targetId, lifeSegmentId, time: at, point: hitPoint};
    if (item.mode === 'tracking') {
      item.position = hitPoint; item.endedAt = at; item.endReason = 'hit';
    } else if (item.maxHits !== null && item.hitIds.length - item.initialHitCount >= item.maxHits) {
      item.endedAt = at; item.endReason = 'hit_limit';
    }
    return {accepted: true, projectileId, targetId, lifeSegmentId, time: at, point: hitPoint};
  }
  continueIce({projectileId, time: at, speed, halfWidth}) {
    const item = this.#items.get(projectileId);
    if (!item || item.mode !== 'tracking' || item.kind !== 'ice' || item.endReason !== 'hit'
      || at !== this.#now || item.endedAt !== at) return {accepted: false, reason: 'no_ice_first_hit'};
    finite(speed, 'speed', Number.MIN_VALUE); finite(halfWidth, 'halfWidth', 0);
    item.direction = facing(item.lastIncoming, item.facing); item.origin = {...item.lastContact.point};
    item.position = {...item.origin}; item.bornAt = at; item.speed = speed; item.halfWidth = halfWidth;
    item.mode = 'cross_section'; item.kind = 'ice_continuation'; item.maxHits = 1;
    item.initialHitCount = item.hitIds.length;
    item.endAt = at + boundaryDistance(item.origin, item.direction, this.#bounds) / speed;
    item.endedAt = null; item.endReason = null; delete item.arrival;
    return {accepted: true, projectile: this.get(projectileId)};
  }
  retargetTracking({projectileId, targetId, lifeSegmentId, time: at}) {
    const item = this.#items.get(projectileId);
    if (!item || item.mode !== 'tracking' || item.endReason !== 'hit' || at !== this.#now || item.endedAt !== at) {
      return {accepted: false, reason: 'no_previous_hit'};
    }
    identity(targetId, 'targetId'); identity(lifeSegmentId, 'lifeSegmentId');
    if (item.hitIds.includes(targetId)) return {accepted: false, reason: 'already_hit'};
    item.lock = {originalId: targetId, lifeSegmentId}; item.endedAt = null; item.endReason = null; delete item.arrival;
    return {accepted: true, projectile: this.get(projectileId)};
  }
  snapshot() { return {version: 1, now: this.#now, bounds: clone(this.#bounds), instances: this.instances}; }
  static restore(saved) {
    if (!saved || saved.version !== 1 || !Array.isArray(saved.instances)) throw new TypeError('Invalid projectile snapshot');
    const field = new ProjectileField({bounds: saved.bounds, now: saved.now});
    for (const data of saved.instances) {
      identity(data.id, 'saved projectile id'); point(data.position, 'saved position');
      if (field.#items.has(data.id) || !['tracking', 'cross_section'].includes(data.mode)) throw new TypeError('Invalid saved projectile');
      finite(data.bornAt, 'saved bornAt', 0); finite(data.speed, 'saved speed', Number.MIN_VALUE);
      if (data.endedAt !== null) finite(data.endedAt, 'saved endedAt', data.bornAt);
      if (!Array.isArray(data.hitIds) || new Set(data.hitIds).size !== data.hitIds.length) throw new TypeError('Invalid saved hit history');
      if (data.mode === 'tracking') {
        identity(data.lock?.originalId, 'saved target'); identity(data.lock?.lifeSegmentId, 'saved life segment');
        facing(data.facing); facing(data.lastIncoming);
      } else {
        point(data.origin, 'saved origin'); facing(data.direction); finite(data.halfWidth, 'saved halfWidth', 0);
        finite(data.endAt, 'saved endAt', data.bornAt);
      }
      field.#items.set(data.id, clone(data));
    }
    return field;
  }
}
