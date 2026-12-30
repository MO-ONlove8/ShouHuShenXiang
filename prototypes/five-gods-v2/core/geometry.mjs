// PROTOTYPE - NOT FOR PRODUCTION
// Question: Do D320/G1 logical geometry and life-segment locks satisfy controlled boundary cases?
// Date: 2026-12-07

/**
 * Browser-compatible, pure geometry for the V2 component spike.
 *
 * Points/vectors are {x, y} in logical ground units. Target records use
 * {originalId, lifeSegmentId, birthOrder, position, alive, attackable,
 * inBattlefield, downed?}. IDs are nonempty strings or safe integers;
 * birthOrder is an immutable, unique nonnegative safe integer. Samples accept
 * any iterable of targets and return target references in a new ordered array.
 * Eligible records must have distinct originalId/birthOrder; malformed input
 * throws rather than silently choosing by container order.
 *
 * alive/attackable/inBattlefield must explicitly be true; downed:true rejects
 * a target. Damage immunity, attachment immunity, resistance and super armor
 * do not affect this eligibility. Geometry never applies damage or AI actions.
 * No tolerance expands a closed gameplay boundary. All supplied numbers and
 * derived coordinates must be finite. excludeIds is a caller-owned Set of
 * original IDs; samples never change it or manage an instance's hit history.
 */

function finite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be finite`);
  return value;
}

function nonnegative(value, name) {
  finite(value, name);
  if (value < 0) throw new RangeError(`${name} must be nonnegative`);
  return value;
}

function point(value, name) {
  if (!value || typeof value !== 'object') throw new TypeError(`${name} must be a point`);
  finite(value.x, `${name}.x`);
  finite(value.y, `${name}.y`);
  return value;
}

function validId(value) {
  return (typeof value === 'string' && value.length > 0) || Number.isSafeInteger(value);
}

function unitDirection(value, fallback) {
  point(value, 'direction');
  let length = Math.hypot(value.x, value.y);
  if (length === 0) {
    point(fallback, 'fallbackDirection for zero direction');
    value = fallback;
    length = Math.hypot(value.x, value.y);
  }
  if (!Number.isFinite(length) || length === 0) {
    throw new RangeError('direction or its fallback must have finite nonzero length');
  }
  return {x: value.x / length, y: value.y / length};
}

function relative(a, b) {
  return {x: finite(a.x - b.x, 'relative.x'), y: finite(a.y - b.y, 'relative.y')};
}

function dot(a, b) {
  return finite(a.x * b.x + a.y * b.y, 'projection');
}

function lateral(vector, direction) {
  return finite(direction.x * vector.y - direction.y * vector.x, 'lateral projection');
}

function lerp(a, b, t) {
  // Preserve exact endpoint coordinates, including closed t=0/t=1 contacts.
  if (t === 0) return {x: a.x, y: a.y};
  if (t === 1) return {x: b.x, y: b.y};
  return {x: finite(a.x + (b.x - a.x) * t, 'interpolated.x'),
    y: finite(a.y + (b.y - a.y) * t, 'interpolated.y')};
}

function candidates(targets, excludeIds, withPosition = true) {
  if (!targets || typeof targets[Symbol.iterator] !== 'function') {
    throw new TypeError('targets must be iterable');
  }
  if (!(excludeIds instanceof Set)) throw new TypeError('excludeIds must be a Set');
  const result = [];
  const ids = new Set();
  const births = new Set();
  for (const target of targets) {
    if (!isAttackableTarget(target)) continue;
    if (!validId(target.originalId)) throw new TypeError('target.originalId must be an ID');
    if (excludeIds.has(target.originalId)) continue;
    if (!Number.isSafeInteger(target.birthOrder) || target.birthOrder < 0) {
      throw new TypeError('target.birthOrder must be a nonnegative safe integer');
    }
    if (ids.has(target.originalId) || births.has(target.birthOrder)) {
      throw new RangeError('eligible targets must have unique originalId and birthOrder');
    }
    ids.add(target.originalId);
    births.add(target.birthOrder);
    if (withPosition) point(target.position, 'target.position');
    result.push(target);
  }
  return result;
}

function limitValue(limit) {
  if (limit !== Infinity && (!Number.isSafeInteger(limit) || limit < 0)) {
    throw new RangeError('limit must be a nonnegative safe integer or Infinity');
  }
  return limit;
}

/** Returns target legality only; immune targets can still be legal contacts. */
export function isAttackableTarget(target) {
  return target != null && target.alive === true && target.attackable === true
    && target.inBattlefield === true && target.downed !== true;
}

/**
 * Resolves {originalId, lifeSegmentId} to the current legal target or null.
 * The caller must terminate its projectile/chain after null; this function does
 * not retain projectile state, steer a projectile, or permit reacquisition.
 * Revivals must receive a fresh lifeSegmentId.
 */
export function resolveLockedTarget(lock, targets) {
  if (!lock || !validId(lock.originalId) || !validId(lock.lifeSegmentId)) {
    throw new TypeError('lock requires originalId and lifeSegmentId');
  }
  if (!targets || typeof targets[Symbol.iterator] !== 'function') {
    throw new TypeError('targets must be iterable');
  }
  let match = null;
  for (const target of targets) {
    if (target?.originalId !== lock.originalId || target.lifeSegmentId !== lock.lifeSegmentId
      || !isAttackableTarget(target)) continue;
    if (match !== null) throw new RangeError('lock resolved to multiple eligible target records');
    match = target;
  }
  return match;
}

/**
 * Closed circle at event-time positions, nearest center then original birth.
 * Optional closed battlefield bounds {minX,maxX,minY,maxY} clip eligible points
 * without moving center or radius. limit defaults to all eligible targets.
 */
export function sampleCircle({center, radius, targets, excludeIds = new Set(), limit = Infinity, bounds}) {
  point(center, 'center');
  nonnegative(radius, 'radius');
  limitValue(limit);
  if (bounds) {
    for (const name of ['minX', 'maxX', 'minY', 'maxY']) finite(bounds[name], `bounds.${name}`);
    if (bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) throw new RangeError('invalid bounds');
  }
  return candidates(targets, excludeIds).map(target => {
    const delta = relative(target.position, center);
    return {target, distance: Math.hypot(delta.x, delta.y)};
  }).filter(({target, distance}) => distance <= radius && (!bounds ||
    (target.position.x >= bounds.minX && target.position.x <= bounds.maxX
      && target.position.y >= bounds.minY && target.position.y <= bounds.maxY)))
    .sort((a, b) => a.distance - b.distance || a.target.birthOrder - b.target.birthOrder)
    .slice(0, limit).map(({target}) => target);
}

/**
 * Legal targets nearest an infinite wall line, then original birth.
 * wall={point:{x,y}, normal:{x,y}}; normal must have nonzero finite length.
 * inBattlefield is supplied by the world; this does not establish its bounds.
 */
export function sortNearWall({targets, wall, excludeIds = new Set(), limit = Infinity}) {
  point(wall?.point, 'wall.point');
  const normal = unitDirection(wall.normal);
  limitValue(limit);
  return candidates(targets, excludeIds).map(target => ({target,
    distance: Math.abs(dot(relative(target.position, wall.point), normal))}))
    .sort((a, b) => a.distance - b.distance || a.target.birthOrder - b.target.birthOrder)
    .slice(0, limit).map(({target}) => target);
}

/**
 * First contact between a moving cross-section and a linearly moving point.
 * start/end are cross-section centers for the SAME time interval as
 * targetStart/targetEnd. halfWidth is supplied by the caller. Direction is the
 * fixed longitudinal axis; omitted direction uses end-start. A zero direction
 * requires a valid fallbackDirection (the actor's existing logical facing).
 * Returns {t,targetPoint,crossSectionPoint,lateralOffset}, 0<=t<=1, or null.
 * No longitudinal body length is added; relative longitudinal velocity zero
 * is solved as a lateral interval-entry problem when both lie on the plane.
 */
export function firstMovingCrossSectionContact({start, end, targetStart, targetEnd,
  halfWidth, direction, fallbackDirection}) {
  point(start, 'start');
  point(end, 'end');
  point(targetStart, 'targetStart');
  point(targetEnd, 'targetEnd');
  nonnegative(halfWidth, 'halfWidth');
  const axis = unitDirection(direction ?? relative(end, start), fallbackDirection);
  const from = relative(targetStart, start);
  const to = relative(targetEnd, end);
  const longStart = dot(from, axis);
  const longEnd = dot(to, axis);
  const longDelta = finite(longEnd - longStart, 'relative longitudinal velocity');
  const sideStart = lateral(from, axis);
  const sideEnd = lateral(to, axis);
  const sideDelta = finite(sideEnd - sideStart, 'relative lateral velocity');
  let t;
  if (longDelta !== 0) {
    t = -longStart / longDelta;
    if (t < 0 || t > 1) return null;
    const side = finite(sideStart + sideDelta * t, 'contact lateral offset');
    if (Math.abs(side) > halfWidth) return null;
  } else {
    if (longStart !== 0) return null;
    if (Math.abs(sideStart) <= halfWidth) t = 0;
    else {
      if (sideDelta === 0) return null;
      const enteringEdge = sideStart < -halfWidth ? -halfWidth : halfWidth;
      t = (enteringEdge - sideStart) / sideDelta;
      if (t < 0 || t > 1) return null;
    }
  }
  if (t === 0) t = 0; // Canonicalize -0.
  return {t, targetPoint: lerp(targetStart, targetEnd, t),
    crossSectionPoint: lerp(start, end, t), lateralOffset: finite(sideStart + sideDelta * t, 'contact lateral offset')};
}

/**
 * Batch continuous contacts sorted by first t, then original birth. Each legal
 * target supplies start/end positions instead of position for this interval.
 * Returns [{target,t,targetPoint,crossSectionPoint,lateralOffset}, ...].
 * Caller exclusion IDs enforce per-instance hit history, including revivals.
 */
export function sampleMovingCrossSection({start, end, halfWidth, direction, fallbackDirection,
  targets, excludeIds = new Set(), limit = Infinity}) {
  limitValue(limit);
  // Validate sweep configuration even when the candidate set is empty.
  point(start, 'start');
  point(end, 'end');
  nonnegative(halfWidth, 'halfWidth');
  const axis = unitDirection(direction ?? relative(end, start), fallbackDirection);
  const hits = [];
  for (const target of candidates(targets, excludeIds, false)) {
    const contact = firstMovingCrossSectionContact({start, end, halfWidth, direction: axis,
      targetStart: target.start, targetEnd: target.end});
    if (contact !== null) hits.push({target, ...contact});
  }
  return hits.sort((a, b) => a.t - b.t || a.target.birthOrder - b.target.birthOrder).slice(0, limit);
}

/**
 * Static ice continuation probe: first extra distinct original ID in the closed
 * strip from origin through distance along direction. Negative longitudinal
 * projection is rejected. distance=0 still checks the initial cross-section.
 * Supply the first victim's originalId in excludeIds. halfWidth (e.g. 0.6u) is
 * never hardcoded here. Returns {target,distance,point,lateralOffset} or null.
 * This static helper does not replace continuous sweep checks for moving foes.
 */
export function firstPiercingTarget({origin, direction, fallbackDirection, distance, halfWidth,
  targets, excludeIds = new Set()}) {
  point(origin, 'origin');
  nonnegative(distance, 'distance');
  nonnegative(halfWidth, 'halfWidth');
  const axis = unitDirection(direction, fallbackDirection);
  const hits = candidates(targets, excludeIds).map(target => {
    const delta = relative(target.position, origin);
    return {target, distance: dot(delta, axis), point: {...target.position}, lateralOffset: lateral(delta, axis)};
  }).filter(hit => hit.distance >= 0 && hit.distance <= distance && Math.abs(hit.lateralOffset) <= halfWidth);
  hits.sort((a, b) => a.distance - b.distance || a.target.birthOrder - b.target.birthOrder);
  return hits[0] ?? null;
}
