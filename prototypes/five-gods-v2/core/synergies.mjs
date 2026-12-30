// PROTOTYPE - NOT FOR PRODUCTION
// H2: only accepted wind/fire and thunder/phoenix interactions, D320/G1/G3.

import {firstCrossSectionCircleContact} from './projectiles.mjs';

const copy = value => structuredClone(value);
function number(value, name, min = 0) {
  if (!Number.isFinite(value) || value < min) throw new RangeError(`Invalid ${name}`);
}
function id(value) {
  if (!(typeof value === 'string' && value.length) && !Number.isSafeInteger(value)) throw new TypeError('Invalid identity');
}
function point(value) { number(value?.x, 'point.x', -Infinity); number(value?.y, 'point.y', -Infinity); return {x: value.x, y: value.y}; }
function normalized(value, fallback) {
  let direction = point(value ?? {x: 0, y: 0});
  let length = Math.hypot(direction.x, direction.y);
  if (length === 0) { direction = point(fallback); length = Math.hypot(direction.x, direction.y); }
  if (!Number.isFinite(length) || length === 0) throw new RangeError('Invalid carrier direction');
  return {x: direction.x / length, y: direction.y / length};
}
const byId = (a, b) => String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
const pairOrder = (a, b) => a.time - b.time || a.firstOrder - b.firstOrder || a.secondOrder - b.secondOrder
  || byId(a.dragonId ?? a.thunderId, b.dragonId ?? b.thunderId) || byId(a.vortexId ?? a.phoenixId, b.vortexId ?? b.phoenixId);
const positionAt = (carrier, at) => ({x: carrier.origin.x + carrier.direction.x * carrier.speed * (at - carrier.bornAt),
  y: carrier.origin.y + carrier.direction.y * carrier.speed * (at - carrier.bornAt)});
function pair(a, b, time) { return {time, firstOrder: Math.min(a.spawnOrder, b.spawnOrder), secondOrder: Math.max(a.spawnOrder, b.spawnOrder)}; }

/** Stores material identities, geometry, snapshots, consumed chances and original
 * target histories. Runtime owns scheduled damage tickets and target legality.
 * All widths/radii/times/limits/coefficient values are passed by caller data.
 */
export class SynergyBook {
  #fireTickCoefficient;
  #now;
  #items = new Map();
  #conversions = [];
  constructor({fireTickCoefficient, now = 0}) {
    number(fireTickCoefficient, 'fireTickCoefficient'); number(now, 'now');
    this.#fireTickCoefficient = fireTickCoefficient; this.#now = now;
  }
  get now() { return this.#now; }
  get instances() { return [...this.#items.values()].map(copy); }
  get(id) { return this.#items.has(id) ? copy(this.#items.get(id)) : null; }
  #base(data) {
    id(data.id);
    if (this.#items.has(data.id)) throw new RangeError('Duplicate material identity');
    if (!Number.isSafeInteger(data.spawnOrder) || data.spawnOrder < 0) throw new RangeError('Invalid spawnOrder');
    number(data.bornAt, 'bornAt'); number(data.endAt, 'endAt', data.bornAt);
    number(data.attackSnapshot, 'attackSnapshot');
    return {id: data.id, sourceId: data.sourceId ?? null, spawnOrder: data.spawnOrder,
      bornAt: data.bornAt, endAt: data.endAt, attackSnapshot: data.attackSnapshot};
  }
  registerVortex(data) {
    const item = {...this.#base(data), kind: 'vortex', center: point(data.center)};
    number(data.radius, 'radius'); item.radius = data.radius;
    if (!Number.isSafeInteger(data.directLimit) || data.directLimit < 1) throw new RangeError('Invalid directLimit');
    item.directLimit = data.directLimit;
    if (!Array.isArray(data.tickTimes) || data.tickTimes.some((at, index) => !Number.isFinite(at)
      || at <= data.bornAt || at > data.endAt || (index > 0 && at <= data.tickTimes[index - 1]))) throw new RangeError('Invalid tickTimes');
    item.tickTimes = [...data.tickTimes]; item.settledTicks = [];
    item.directIds = [...new Set(data.directIds ?? [])];
    item.fireAttemptIds = [...new Set(data.fireAttemptIds ?? [])];
    if (item.directIds.length > item.directLimit) throw new RangeError('Too many original direct targets');
    item.spreadConsumed = data.spreadConsumed === true;
    item.fire = null;
    this.#items.set(item.id, item); return this.get(item.id);
  }
  registerCarrier(data) {
    if (!['fire_dragon', 'ice_ball', 'phoenix'].includes(data.kind)) throw new TypeError('Unsupported carrier kind');
    const item = {...this.#base(data), kind: data.kind, origin: point(data.origin),
      direction: normalized(data.direction, data.fallbackDirection)};
    number(data.speed, 'speed', Number.MIN_VALUE); number(data.halfWidth, 'halfWidth');
    item.speed = data.speed; item.halfWidth = data.halfWidth;
    item.hitIds = [...new Set(data.hitIds ?? [])]; item.success = null;
    this.#items.set(item.id, item); return this.get(item.id);
  }
  registerThunder(data) {
    const item = {...this.#base(data), kind: 'thunder'};
    if (!Array.isArray(data.strikeTimes) || data.strikeTimes.some((at, index) => !Number.isFinite(at)
      || at < data.bornAt || at > data.endAt || (index > 0 && at <= data.strikeTimes[index - 1]))) throw new RangeError('Invalid strikeTimes');
    item.strikeTimes = [...data.strikeTimes]; item.probedTimes = []; item.success = null;
    this.#items.set(item.id, item); return this.get(item.id);
  }
  /** Register a real direct contact. Dead/departed original IDs are never removed. */
  registerVortexDirectHit({vortexId, targetId}) {
    const item = this.#items.get(vortexId); id(targetId);
    if (item?.kind !== 'vortex') return {accepted: false, reason: 'not_vortex'};
    if (item.directIds.includes(targetId)) return {accepted: true, fresh: false};
    if (item.directIds.length >= item.directLimit) return {accepted: false, reason: 'direct_limit'};
    item.directIds.push(targetId); return {accepted: true, fresh: true};
  }
  /** Records the first real fire-element attempt, even when actual damage is zero
   * or attachment is immune. Runtime checks a real legal contact before calling.
   */
  consumeVortexFireAttempt({vortexId, targetId}) {
    const item = this.#items.get(vortexId); id(targetId);
    if (item?.kind !== 'vortex' || item.fireAttemptIds.includes(targetId)) return false;
    item.fireAttemptIds.push(targetId); return true;
  }
  /** The caller has selected the first legal pre-hit source. No neighbors is
   * still one consumed spread. Fire propagation target IDs join the same ledger.
   */
  consumeVortexSpread({vortexId, fireTargetIds = []}) {
    const item = this.#items.get(vortexId);
    if (item?.kind !== 'vortex' || item.spreadConsumed || item.fire !== null) return false;
    for (const targetId of fireTargetIds) id(targetId);
    item.spreadConsumed = true;
    item.fireAttemptIds = [...new Set([...item.fireAttemptIds, ...fireTargetIds])];
    return true;
  }
  markVortexTick({vortexId, time}) {
    const item = this.#items.get(vortexId);
    if (item?.kind !== 'vortex' || !item.tickTimes.includes(time) || item.settledTicks.includes(time)) return false;
    item.settledTicks.push(time); return true;
  }
  recordCarrierHit({carrierId, targetId}) {
    const item = this.#items.get(carrierId); id(targetId);
    if (!item || !Array.isArray(item.hitIds) || item.hitIds.includes(targetId)) return false;
    item.hitIds.push(targetId); return true;
  }
  #canFire(vortex, at) {
    return vortex.fire === null && at >= vortex.bornAt && at < vortex.endAt
      && vortex.tickTimes.some(time => time >= at && !vortex.settledTicks.includes(time));
  }
  findFireContacts({from, to}) {
    number(from, 'from'); number(to, 'to', from);
    const carriers = [...this.#items.values()].filter(item => item.kind === 'fire_dragon' && item.success === null);
    const vortices = [...this.#items.values()].filter(item => item.kind === 'vortex' && item.fire === null);
    const contacts = [];
    for (const dragon of carriers) for (const vortex of vortices) {
      const begin = Math.max(from, dragon.bornAt, vortex.bornAt);
      const end = Math.min(to, dragon.endAt, vortex.endAt);
      if (end < begin || begin >= dragon.endAt || begin >= vortex.endAt) continue;
      const t = firstCrossSectionCircleContact({start: positionAt(dragon, begin), end: positionAt(dragon, end),
        direction: dragon.direction, halfWidth: dragon.halfWidth, center: vortex.center, radius: vortex.radius});
      if (t === null) continue;
      const at = begin + t * (end - begin);
      if (at >= dragon.endAt || !this.#canFire(vortex, at)) continue;
      contacts.push({dragonId: dragon.id, vortexId: vortex.id, ...pair(dragon, vortex, at)});
    }
    return contacts.sort(pairOrder);
  }
  resolveFireContacts({from, to}) {
    if (from < this.#now) throw new RangeError('Cannot resolve before book.now');
    const contacts = this.findFireContacts({from, to}), result = [];
    for (const candidate of contacts) {
      const dragon = this.#items.get(candidate.dragonId), vortex = this.#items.get(candidate.vortexId);
      if (dragon.success !== null || !this.#canFire(vortex, candidate.time)) continue;
      const conversion = {kind: 'fire_vortex', dragonId: dragon.id, vortexId: vortex.id,
        time: candidate.time, windAttack: vortex.attackSnapshot, fireAttack: dragon.attackSnapshot,
        damagePerTick: this.#fireTickCoefficient * Math.max(vortex.attackSnapshot, dragon.attackSnapshot)};
      vortex.fire = copy(conversion); vortex.spreadConsumed = true;
      dragon.success = {vortexId: vortex.id, time: candidate.time};
      this.#conversions.push(copy(conversion)); result.push(conversion);
    }
    this.#now = to; return result;
  }
  /** Only an actual strikeTime creates a probe. The final scheduled strike is
   * valid at thunder.endAt; receiving phoenix must still be inside [born,end).
   * No-match probes consume no successful chance, but the event is idempotent.
   */
  probeThunder({thunderId, center, radius, time}) {
    const thunder = this.#items.get(thunderId);
    number(time, 'time'); center = point(center); number(radius, 'radius');
    if (thunder?.kind !== 'thunder' || !thunder.strikeTimes.includes(time)
      || thunder.probedTimes.includes(time) || thunder.success !== null) return [];
    thunder.probedTimes.push(time);
    const candidates = [];
    for (const carrier of this.#items.values()) {
      if (carrier.kind !== 'phoenix' || carrier.success !== null || time < carrier.bornAt || time >= carrier.endAt) continue;
      const position = positionAt(carrier, time);
      if (firstCrossSectionCircleContact({start: position, end: position, direction: carrier.direction,
        halfWidth: carrier.halfWidth, center, radius}) === null) continue;
      candidates.push({thunderId, phoenixId: carrier.id, ...pair(thunder, carrier, time)});
    }
    candidates.sort(pairOrder);
    if (!candidates.length) return [];
    const phoenix = this.#items.get(candidates[0].phoenixId);
    const conversion = {kind: 'thunder_phoenix', thunderId, phoenixId: phoenix.id, time,
      priorHitIds: [...phoenix.hitIds]};
    thunder.success = {phoenixId: phoenix.id, time}; phoenix.success = {thunderId, time};
    this.#conversions.push(copy(conversion));
    return [conversion];
  }
  snapshot() { return {version: 1, fireTickCoefficient: this.#fireTickCoefficient, now: this.#now,
    instances: this.instances, conversions: copy(this.#conversions)}; }
  static restore(saved) {
    if (!saved || saved.version !== 1 || !Array.isArray(saved.instances) || !Array.isArray(saved.conversions)) {
      throw new TypeError('Invalid synergy snapshot');
    }
    const book = new SynergyBook({fireTickCoefficient: saved.fireTickCoefficient, now: saved.now});
    for (const item of saved.instances) {
      if (item.kind === 'vortex') book.registerVortex(item);
      else if (item.kind === 'thunder') book.registerThunder(item);
      else {
        // A snapshot already contains a unit vector. Re-normalizing even a nearly
        // unit vector can move contacts by one ULP each time the game resumes.
        const direction = point(item.direction);
        if (Math.abs(Math.hypot(direction.x, direction.y) - 1) > 4 * Number.EPSILON) {
          throw new RangeError('Invalid saved carrier direction');
        }
        book.registerCarrier(item);
        book.#items.get(item.id).direction = direction;
      }
      const registered = book.#items.get(item.id);
      if (item.kind === 'vortex') {
        if (!Array.isArray(item.settledTicks) || item.settledTicks.some(at => !item.tickTimes.includes(at))) throw new TypeError('Invalid settled ticks');
        registered.settledTicks = [...item.settledTicks]; registered.fire = copy(item.fire);
      } else {
        registered.success = copy(item.success);
        if (item.kind === 'thunder') {
          if (!Array.isArray(item.probedTimes) || item.probedTimes.some(at => !item.strikeTimes.includes(at))) throw new TypeError('Invalid probes');
          registered.probedTimes = [...item.probedTimes];
        }
      }
    }
    book.#conversions = copy(saved.conversions); return book;
  }
}
