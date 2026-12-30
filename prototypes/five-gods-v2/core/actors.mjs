// PROTOTYPE - NOT FOR PRODUCTION
// H2 question: do actual enemy/pet actions preserve clocks, ownership and original-target boundaries?

import {pursuit} from './projectiles.mjs';

const TIME_EPS = 1e-10; // Arithmetic convergence only; never expands a spatial gameplay boundary.
const copy = value => structuredClone(value);
const idOf = target => target.originalId ?? target.id;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const due = (value, now) => value <= now || Math.abs(value - now) <= TIME_EPS;
const live = target => target && target.alive === true && target.downed !== true
  && target.status !== 'downed' && target.status !== 'dead'
  && target.attackable !== false && target.inBattlefield !== false;
const floatBits = new DataView(new ArrayBuffer(8));
function nextToward(value, destination) {
  if (value === destination) return value;
  if (value === 0) return destination > 0 ? Number.MIN_VALUE : -Number.MIN_VALUE;
  floatBits.setFloat64(0, value);
  const bits = floatBits.getBigUint64(0);
  floatBits.setBigUint64(0, bits + ((destination > value) === (value > 0) ? 1n : -1n));
  return floatBits.getFloat64(0);
}
/** Snap only an analytically reached endpoint to its representable closed disk.
 * Comparing actual coordinates remains exact; no radius tolerance is introduced.
 */
function closedContactPoint(end, center, radius) {
  if (radius === 0) return {...center};
  const d = distance(end, center);
  if (d <= radius) return end;
  const result = {x: center.x + (end.x - center.x) / d * radius,
    y: center.y + (end.y - center.y) / d * radius};
  for (let i = 0; distance(result, center) > radius && i < 16; i++) {
    const axis = Math.abs(result.x - center.x) >= Math.abs(result.y - center.y) ? 'x' : 'y';
    result[axis] = nextToward(result[axis], center[axis]);
  }
  return result;
}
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
  if (!value) throw new TypeError(`${name} must be a point`);
  finite(value.x, `${name}.x`); finite(value.y, `${name}.y`);
  return value;
}
function validId(id) {
  if (!((typeof id === 'string' && id.length) || Number.isSafeInteger(id))) {
    throw new TypeError('actor ID must be a nonempty string or safe integer');
  }
  return id;
}
function values(targets) {
  if (targets instanceof Map) return [...targets.values()];
  if (!targets || typeof targets[Symbol.iterator] !== 'function') throw new TypeError('targets must be iterable or Map');
  return [...targets];
}
function toward(from, to, speed) {
  const d = distance(from, to);
  return d === 0 ? {x: 0, y: 0} : {x: (to.x - from.x) / d * speed, y: (to.y - from.y) / d * speed};
}
/** First entry into a closed circle on one current linear motion segment. */
function contactTime(a, velocity, b, otherVelocity, radius) {
  const x = a.x - b.x, y = a.y - b.y;
  const vx = velocity.x - otherVelocity.x, vy = velocity.y - otherVelocity.y;
  const c = x * x + y * y - radius * radius;
  if (c <= 0) return 0;
  const aa = vx * vx + vy * vy, bb = 2 * (x * vx + y * vy);
  if (aa === 0 || bb >= 0) return Infinity;
  // The wall stop is an exact collinear point. Avoid subtracting two almost
  // identical discriminant terms when its remaining distance approaches zero.
  if (radius === 0 && x * vy - y * vx === 0) return -bb / (2 * aa);
  const discriminant = bb * bb - 4 * aa * c;
  if (discriminant < 0) return Infinity;
  // Rationalized smaller root avoids cancellation just outside a closed disk.
  const t = 2 * c / (-bb + Math.sqrt(discriminant));
  return t >= 0 ? t : Infinity;
}
export class ActorSystem {
  constructor({config}) {
    if (!config?.enemies || !config.pet || !config.enemy_pet || !config.world) throw new TypeError('actor config is required');
    this.config = copy(config);
    for (const [type, spec] of Object.entries(this.config.enemies)) {
      for (const key of ['hp', 'speed']) nonnegative(spec[key], `${type}.${key}`);
      // D339. Tempest's flight cycle owns all attack timing in the v2 actor table.
      // V1 snapshots still supply the original wall attack for their advance phase.
      if (type === 'tempest') {
        for (const key of ['first_remote_distance', 'remote_duration', 'advance_duration', 'remote_damage', 'remote_range', 'projectile_speed']) {
          nonnegative(spec[key], `tempest.${key}`);
        }
        if (!spec.remote_duration || !spec.advance_duration || !spec.projectile_speed
          || !Array.isArray(spec.remote_shots) || !spec.remote_shots.length
          || spec.remote_shots.some((t, i, shots) => !Number.isFinite(t) || t < 0 || t >= spec.remote_duration || (i && t <= shots[i-1]))) {
          throw new RangeError('invalid tempest flight cycle');
        }
        if (this.config.schema_version >= 2 && !spec.ranged) throw new RangeError('tempest must be ranged');
        if (spec.ranged) continue;
      }
      for (const key of ['wall_damage', 'interval', 'windup']) nonnegative(spec[key], `${type}.${key}`);
      if (spec.interval <= 0 || spec.windup > spec.interval) throw new RangeError('enemy interval must include a valid windup');
    }
    this.now = 0;
    this.enemies = new Map(); this.pets = new Map(); this.projectiles = new Map();
    this.petSequence = 0; this.projectileSequence = 0; this.attackSequence = 0; this.eventSequence = 0;
    this.lastTargets = []; this.lastControl = {}; this.observedControls = new Map(); this._motionRevision = 0;
  }

  get motionRevision() { return this._motionRevision; }

  _context({targets, controlState} = {}) {
    if (targets !== undefined) this.lastTargets = values(targets);
    if (controlState !== undefined) this.lastControl = controlState;
    for (const enemy of this.enemies.values()) {
      const observed = this._control(enemy.id), previous = this.observedControls.get(enemy.id);
      if (previous && (previous.freezeUntil !== observed.freezeUntil || previous.slow !== observed.slow)) this._motionRevision++;
      this.observedControls.set(enemy.id, observed);
    }
    return {targets: this.lastTargets, controlState: this.lastControl};
  }
  _control(id, controlState = this.lastControl) {
    const state = typeof controlState === 'function' ? controlState(id)
      : controlState instanceof Map ? controlState.get(id) : controlState?.[id];
    const freezeUntil = state?.freezeUntil ?? 0, slow = state?.slow ?? 0;
    nonnegative(freezeUntil, 'freezeUntil'); nonnegative(slow, 'slow');
    if (slow > 1) throw new RangeError('slow is a reduction fraction from 0 to 1');
    return {freezeUntil, slow};
  }
  _sync(targets) {
    const current = new Map(targets.map(target => [idOf(target), target]));
    for (const enemy of this.enemies.values()) {
      const target = current.get(enemy.id);
      if (!live(target)) this.onEnemyDeath(enemy.id);
      // ActorSystem owns position; callers may read these same ledger records.
      if (target && enemy.alive) target.position = copy(enemy.position);
    }
  }
  _target(id) { return this.lastTargets.find(target => idOf(target) === id); }
  _validEnemy(id, lifeSegmentId) {
    const enemy = this.enemies.get(id), target = this._target(id);
    return Boolean(enemy?.alive && live(target) && (lifeSegmentId === undefined || target.lifeSegmentId === lifeSegmentId));
  }
  _petValid(pet, now = this.now) {
    return Boolean(pet?.active && now < pet.expiresAt);
  }
  _wallDistance(enemy) { return Math.max(0, enemy.position.y - this.config.world.wall_y); }
  _clamp(position) {
    const w = this.config.world;
    return {x: Math.max(w.min_x, Math.min(w.max_x, position.x)), y: Math.max(w.wall_y, Math.min(w.max_y, position.y))};
  }

  spawnEnemy(target, type, now = this.now) {
    this._requireNow(now); validId(idOf(target)); point(target.position, 'enemy.position');
    if (!this.config.enemies[type]) throw new RangeError(`unknown enemy type ${type}`);
    const id = idOf(target);
    if (this.enemies.has(id)) throw new RangeError(`enemy ${id} already exists`);
    const birthOrder = target.birthOrder;
    if (!Number.isSafeInteger(birthOrder) || birthOrder < 0) throw new TypeError('birthOrder must be a nonnegative integer');
    const enemy = {id, type, birthOrder, lifeSegmentId: target.lifeSegmentId, bornAt: now, position: this._clamp(target.position),
      alive: true, clock: 0, freezeSpans: [], readyAt: 0, windup: null, ownerPetId: null, chasing: true, displacements: [],
      phase: type === 'tempest' ? 'first-advance' : null, phaseStart: 0, nextRemoteShot: 0,
      guarding: type === 'bulwark', guardUntil: type === 'bulwark' ? now + this.config.enemies[type].guard_duration : null};
    this.enemies.set(id, enemy);
    this.observedControls.set(id, this._control(id)); this._motionRevision++;
    if (!this.lastTargets.some(item => idOf(item) === id)) this.lastTargets.push(target);
    target.position = copy(enemy.position);
    return copy(enemy);
  }

  summonPet({sourceId, sourceX, level, attack, criticalBp = 0, criticalMultiplier = 1, now = this.now}) {
    this._requireNow(now); validId(sourceId); finite(sourceX, 'sourceX'); nonnegative(attack, 'summon attack');
    const stats = this.config.pet.levels[level];
    if (!stats) throw new RangeError('pet level must be 1 or 2');
    if ([...this.pets.values()].some(pet => pet.sourceId === sourceId && this._petValid(pet, now))) return null;
    const birthOrder = this.petSequence++, id = `pet:${birthOrder}`;
    const pet = {id, birthOrder, sourceId, level: Number(level), attackSnapshot: attack, criticalBp, criticalMultiplier,
      rawDamage: attack * stats.attack_factor,
      hp: stats.hp, maxHp: stats.hp, bornAt: now, expiresAt: now + this.config.pet.lifetime, firstZeroAt: null, active: true,
      position: this._clamp({x: sourceX, y: this.config.world.wall_y + this.config.pet.birth_wall_distance}),
      readyAt: now, windup: null, targetId: null, targetLifeSegmentId: null, displacements: []};
    this.pets.set(id, pet);
    this._motionRevision++;
    return copy(pet);
  }

  _requireNow(now) {
    nonnegative(now, 'now');
    if (!due(now, this.now) || now < this.now - TIME_EPS) throw new RangeError('advanceTo(now) before mutating actors at a new time');
  }
  _orderedEnemies() { return [...this.enemies.values()].sort((a, b) => a.birthOrder - b.birthOrder); }
  _orderedPets() { return [...this.pets.values()].sort((a, b) => a.birthOrder - b.birthOrder); }
  _petTarget(pet, now = this.now) {
    const legal = this._orderedEnemies().filter(enemy => this._validEnemy(enemy.id));
    const nonBoss = legal.filter(enemy => !this.config.enemies[enemy.type].boss);
    const old = legal.find(enemy => enemy.id === pet.targetId && enemy.lifeSegmentId === pet.targetLifeSegmentId);
    const oldIsBoss = old && this.config.enemies[old.type].boss;
    if (old && (!oldIsBoss || nonBoss.length === 0 || pet.windup || !due(pet.readyAt, now))) return old;
    const pool = nonBoss.length ? nonBoss : legal;
    return pool.sort((a, b) => distance(pet.position, a.position) - distance(pet.position, b.position) || a.birthOrder - b.birthOrder)[0] ?? null;
  }
  _forcedMotion(actor, now) {
    const active = actor.displacements.filter(move => now < move.end);
    if (!active.length) return null;
    return {velocity: active.reduce((sum, move) => ({x: sum.x + move.velocity.x, y: sum.y + move.velocity.y}), {x: 0, y: 0}),
      until: Math.min(...active.map(move => move.end)), forced: true};
  }
  _motion(actor, now, controlState, isPet = false) {
    const zero = {velocity: {x: 0, y: 0}, until: Infinity, target: null, radius: null};
    if (isPet ? !this._petValid(actor, now) : !actor.alive) return zero;
    const forced = this._forcedMotion(actor, now);
    if (forced) return {...zero, ...forced};
    const control = isPet ? {freezeUntil: 0, slow: 0} : this._control(actor.id, controlState);
    if (now < control.freezeUntil || actor.windup) return zero;
    if (isPet) {
      const target = this._petTarget(actor, now);
      if (!target || distance(actor.position, target.position) <= this.config.pet.attack_range) return zero;
      return {...zero, velocity: toward(actor.position, target.position, this.config.pet.speed), target, radius: this.config.pet.attack_range};
    }
    const spec = this.config.enemies[actor.type], speed = spec.speed * (1 - control.slow);
    if (actor.type === 'tempest' && actor.phase === 'remote') return zero;
    const pet = this.pets.get(actor.ownerPetId);
    if (this._petValid(pet, now)) {
      const stop = spec.ranged ? this.config.enemy_pet.ranged_stop : this.config.enemy_pet.melee_stop;
      const range = spec.ranged ? this.config.enemy_pet.ranged_range : this.config.enemy_pet.melee_range;
      const d = distance(actor.position, pet.position);
      const chasing = actor.chasing ? d > stop : d > range;
      if (!chasing) return zero;
      return {...zero, velocity: toward(actor.position, pet.position, speed), target: pet, radius: stop};
    }
    const stop = actor.type === 'tempest'
      ? (actor.phase === 'first-advance' ? spec.first_remote_distance : 0)
      : (spec.ranged ? spec.wall_stop : 0);
    if (this._wallDistance(actor) <= stop) return zero;
    return {...zero, velocity: {x: 0, y: -speed}, target: {position: {x: actor.position.x, y: this.config.world.wall_y + stop}}, radius: 0};
  }
  _motions(now, controlState) {
    const map = new Map();
    for (const enemy of this.enemies.values()) map.set(enemy.id, this._motion(enemy, now, controlState));
    for (const pet of this.pets.values()) map.set(pet.id, this._motion(pet, now, controlState, true));
    return map;
  }
  _clockAfter(enemy, to, control) {
    const spans = enemy.freezeSpans.map(span => [...span]);
    const end = Math.min(to, control.freezeUntil);
    if (end > this.now) {
      const last = spans.at(-1);
      if (last && last[1] === this.now) last[1] = end;
      else spans.push([this.now, end]);
    }
    return {clock: to - enemy.bornAt - spans.reduce((sum, [start, finish]) => sum + finish - start, 0), spans};
  }
  _clockTime(enemy, clock, now, controlState) {
    const control = this._control(enemy.id, controlState);
    return Math.max(now, control.freezeUntil) + Math.max(0, clock - enemy.clock);
  }

  // The same simultaneous endpoints drive both prediction and advancement.
  _endpoints(now, context) {
    const dt = now - this.now, motions = this._motions(this.now, context.controlState);
    const updates = new Map(), contacts = [];
    for (const actor of [...this.enemies.values(), ...this.pets.values()]) {
      const motion = motions.get(actor.id), v = motion.velocity;
      let duration = Math.min(dt, motion.until - this.now);
      let contact = null;
      if (motion.target) {
        const targetMotion = motions.get(motion.target.id)?.velocity ?? {x: 0, y: 0};
        const touch = contactTime(actor.position, v, motion.target.position, targetMotion, motion.radius);
        if (touch <= duration) contact = {targetId: motion.target.id, center: motion.target.position, radius: motion.radius};
        duration = Math.min(duration, touch);
      }
      let end = {x: actor.position.x + v.x * duration, y: actor.position.y + v.y * duration};
      if (contact) contacts.push({id: actor.id, ...contact});
      updates.set(actor.id, this._clamp(end));
    }
    // Use the target's actual simultaneous endpoint, including any representable
    // time rounding past the mathematical contact. Target@touch is not target@now.
    for (const contact of contacts) {
      const center = updates.get(contact.targetId) ?? contact.center;
      updates.set(contact.id, this._clamp(closedContactPoint(updates.get(contact.id), center, contact.radius)));
    }
    return updates;
  }

  advanceTo(now, options = {}) {
    nonnegative(now, 'now');
    if (now < this.now) throw new RangeError('actor time cannot move backward');
    const context = this._context(options); this._sync(context.targets);
    const dt = now - this.now, updates = this._endpoints(now, context);
    // Flight uses the same original-target linear segment, independent of shooter state.
    for (const projectile of this.projectiles.values()) {
      if (projectile.kind === 'wall') continue;
      const pet = this.pets.get(projectile.petId);
      if (!this._petValid(pet, this.now)) continue;
      const plan = pursuit(projectile.position, pet.position, updates.get(pet.id), projectile.speed, dt,
        projectile.incoming ?? {x: 0, y: 1});
      projectile.position = plan.position; projectile.incoming = plan.incoming;
      if (plan.contactAfter !== null) { projectile.arrived = true; projectile.arrivedAt = this.now + plan.contactAfter; }
    }
    for (const enemy of this.enemies.values()) {
      if (enemy.alive) {
        const action = this._clockAfter(enemy, now, this._control(enemy.id, context.controlState));
        enemy.clock = action.clock; enemy.freezeSpans = action.spans;
      }
      enemy.position = updates.get(enemy.id);
    }
    for (const pet of this.pets.values()) pet.position = updates.get(pet.id);
    this.now = now;
    this._sync(context.targets);
    return this.positions();
  }
  positions() {
    return [...this.enemies.values()].map(enemy => ({id: enemy.id, position: copy(enemy.position)}));
  }
  getEnemy(id) { const enemy = this.enemies.get(id); return enemy ? copy(enemy) : null; }
  getPet(id) { const pet = this.pets.get(id); return pet ? copy(pet) : null; }
  activePets() { return this._orderedPets().filter(pet => this._petValid(pet)).map(copy); }
  activePetForSource(sourceId) { return this.activePets().find(pet => pet.sourceId === sourceId) ?? null; }
  predictPositions(to, options = {}) {
    nonnegative(to, 'prediction time');
    if (to < this.now) throw new RangeError('actor time cannot move backward');
    // Predict against a detached view. Motion lookup reads pets and enemies
    // but never mutates them. Missing/dead targets are stationary as in _sync.
    const view = Object.create(this);
    view.lastTargets = options.targets === undefined ? this.lastTargets : values(options.targets);
    const liveIds = new Set(view.lastTargets.filter(live).map(idOf));
    view.enemies = new Map();
    for (const [id, enemy] of this.enemies) {
      view.enemies.set(id, enemy.alive && !liveIds.has(id) ? {...enemy, alive: false} : enemy);
    }
    const updates = view._endpoints(to, {controlState: options.controlState ?? this.lastControl});
    return [...this.enemies.keys()].map(id => ({id, position: updates.get(id)}));
  }

  _canStart(enemy, now, controlState) {
    if (!enemy.alive || enemy.windup || !due(enemy.readyAt, enemy.clock)
      || now < this._control(enemy.id, controlState).freezeUntil || this._forcedMotion(enemy, now)) return false;
    const spec = this.config.enemies[enemy.type];
    if (enemy.type === 'tempest' && (spec.ranged || enemy.phase !== 'advance')) return false;
    const pet = this.pets.get(enemy.ownerPetId);
    if (this._petValid(pet, now)) return distance(enemy.position, pet.position) <= (spec.ranged ? this.config.enemy_pet.ranged_range : this.config.enemy_pet.melee_range)
      && (!enemy.chasing || distance(enemy.position, pet.position) <= (spec.ranged ? this.config.enemy_pet.ranged_stop : this.config.enemy_pet.melee_stop));
    return this._wallDistance(enemy) <= (spec.ranged ? spec.wall_range : 0);
  }
  _needsClaim(now) {
    const count = new Map();
    for (const enemy of this.enemies.values()) {
      if (enemy.ownerPetId !== null) {
        if (!enemy.alive || !this._petValid(this.pets.get(enemy.ownerPetId), now)) return true;
        count.set(enemy.ownerPetId, (count.get(enemy.ownerPetId) ?? 0) + 1);
      }
    }
    return this._orderedEnemies().some(enemy => enemy.alive && !this.config.enemies[enemy.type].boss && enemy.ownerPetId === null
      && this._orderedPets().some(pet => this._petValid(pet, now) && (count.get(pet.id) ?? 0) < this.config.enemy_pet.claim_capacity
        && distance(enemy.position, pet.position) <= this.config.enemy_pet.claim_range));
  }
  nextEventTime(now = this.now, options = {}) {
    this._requireNow(now);
    const context = this._context(options); this._sync(context.targets);
    const times = [], motions = this._motions(now, context.controlState);
    const add = time => { if (Number.isFinite(time)) times.push(Math.max(now, time)); };
    const after = delta => delta > 0 ? Math.max(now + delta, now + Number.EPSILON * Math.max(1, Math.abs(now))) : now;
    for (const pet of this.pets.values()) {
      if (!pet.active) continue;
      add(pet.expiresAt);
      if (pet.windup) add(pet.windup.due);
      else {
        const target = this._petTarget(pet, now);
        if (target && distance(pet.position, target.position) <= this.config.pet.attack_range) add(pet.readyAt);
      }
    }
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive) continue;
      const spec = this.config.enemies[enemy.type], control = this._control(enemy.id, context.controlState);
      if (now < control.freezeUntil) add(control.freezeUntil);
      if (enemy.type === 'bulwark') add(enemy.guardUntil);
      if (enemy.type === 'tempest') {
        if (enemy.phase === 'first-advance') { if (this._wallDistance(enemy) <= spec.first_remote_distance) add(now); }
        else {
          add(this._clockTime(enemy, enemy.phaseStart + (enemy.phase === 'remote' ? spec.remote_duration : spec.advance_duration), now, context.controlState));
          if (enemy.phase === 'remote' && enemy.nextRemoteShot < spec.remote_shots.length) {
            add(this._clockTime(enemy, enemy.phaseStart + spec.remote_shots[enemy.nextRemoteShot], now, context.controlState));
          }
        }
      }
      if (spec.ranged && enemy.windup?.targetKind === 'pet') {
        const originalPet = this.pets.get(enemy.windup.targetId);
        if (!this._petValid(originalPet, now) || distance(enemy.position, originalPet.position) > this.config.enemy_pet.ranged_range) add(now);
      }
      if (enemy.windup) add(this._clockTime(enemy, enemy.windup.due, now, context.controlState));
      else if (this._canStart(enemy, now, context.controlState)) add(now);
      else if (!due(enemy.readyAt, enemy.clock)) add(this._clockTime(enemy, enemy.readyAt, now, context.controlState));
    }
    for (const actor of [...this.enemies.values(), ...this.pets.values()]) {
      const motion = motions.get(actor.id);
      add(motion.until);
      if (motion.target) {
        const other = motions.get(motion.target.id)?.velocity ?? {x: 0, y: 0};
        const delta = contactTime(actor.position, motion.velocity, motion.target.position, other, motion.radius);
        // Cooling pets can alternate at the 4u boundary of a moving target
        // forever at clock precision. Such arrivals cannot start an attack.
        // Keep endpoint clamping, claim checks below and the exact ready clock.
        if (delta > 0 && delta <= TIME_EPS && this.pets.has(actor.id)
          && !due(actor.readyAt, now) && (other.x !== 0 || other.y !== 0)) {
          add(actor.readyAt);
          continue;
        }
        if (delta > 0) add(after(delta));
      }
    }
    // A new claim can occur while either participant is passing another target.
    const claimCounts = new Map();
    for (const enemy of this.enemies.values()) if (enemy.alive && this._petValid(this.pets.get(enemy.ownerPetId), now)) {
      claimCounts.set(enemy.ownerPetId, (claimCounts.get(enemy.ownerPetId) ?? 0) + 1);
    }
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive || enemy.ownerPetId !== null || this.config.enemies[enemy.type].boss) continue;
      for (const pet of this.pets.values()) {
        if (!this._petValid(pet, now) || (claimCounts.get(pet.id) ?? 0) >= this.config.enemy_pet.claim_capacity) continue;
        const delta = contactTime(enemy.position, motions.get(enemy.id).velocity, pet.position, motions.get(pet.id).velocity, this.config.enemy_pet.claim_range);
        if (delta > 0) add(after(delta));
      }
    }
    for (const projectile of this.projectiles.values()) {
      if (projectile.kind === 'wall') add(projectile.arrivesAt);
      else {
        add(projectile.expiresAt);
        const pet = this.pets.get(projectile.petId);
        if (!this._petValid(pet, now) || projectile.arrived) add(now);
        else {
          const duration = Math.max(0, projectile.expiresAt - now), velocity = motions.get(pet.id).velocity;
          const targetEnd = {x: pet.position.x + velocity.x * duration, y: pet.position.y + velocity.y * duration};
          const plan = pursuit(projectile.position, pet.position, targetEnd, projectile.speed, duration,
            projectile.incoming ?? {x: 0, y: 1});
          if (plan.contactAfter !== null) add(after(plan.contactAfter));
        }
      }
    }
    if (this._needsClaim(now)) add(now);
    return times.length ? Math.min(...times) : Infinity;
  }

  _event(kind, data, now) { return {kind, time: now, eventOrder: this.eventSequence++, ...data}; }
  _expire(now) {
    const events = [];
    for (const pet of this._orderedPets()) {
      if (pet.active && due(pet.expiresAt, now)) {
        pet.active = false; pet.windup = null;
        this._motionRevision++;
        events.push(this._event('pet-expired', {petId: pet.id}, now));
      }
    }
    for (const projectile of this.projectiles.values()) {
      if (projectile.kind === 'pet' && (due(projectile.expiresAt, now) || !this._petValid(this.pets.get(projectile.petId), now))) {
        this.projectiles.delete(projectile.id);
        events.push(this._event('pet-projectile-expired', {projectileId: projectile.id, petId: projectile.petId}, now));
      }
    }
    return events;
  }
  _boundary(now) {
    const events = [];
    for (const enemy of this._orderedEnemies()) {
      if (!enemy.alive) continue;
      const spec = this.config.enemies[enemy.type];
      if (enemy.type === 'bulwark') {
        while (due(enemy.guardUntil, now)) {
          enemy.guarding = !enemy.guarding;
          enemy.guardUntil += enemy.guarding ? spec.guard_duration : spec.open_duration;
          events.push(this._event('enemy-phase', {enemyId: enemy.id, phase: enemy.guarding ? 'guard' : 'open'}, now));
        }
      }
      if (enemy.type === 'tempest') {
        if (enemy.phase === 'first-advance' && this._wallDistance(enemy) <= spec.first_remote_distance) {
          enemy.phase = 'remote'; enemy.phaseStart = enemy.clock; enemy.nextRemoteShot = 0; enemy.windup = null;
          this._motionRevision++;
          events.push(this._event('enemy-phase', {enemyId: enemy.id, phase: enemy.phase}, now));
        }
        while (enemy.phase !== 'first-advance' && due(enemy.phaseStart + (enemy.phase === 'remote' ? spec.remote_duration : spec.advance_duration), enemy.clock)) {
          enemy.phaseStart += enemy.phase === 'remote' ? spec.remote_duration : spec.advance_duration;
          enemy.phase = enemy.phase === 'remote' ? 'advance' : 'remote';
          enemy.windup = null; enemy.nextRemoteShot = 0;
          this._motionRevision++;
          if (!spec.ranged && enemy.phase === 'advance') enemy.readyAt = enemy.clock;
          events.push(this._event('enemy-phase', {enemyId: enemy.id, phase: enemy.phase}, now));
        }
      }
    }
    return events;
  }
  _claim(now) {
    const events = [], counts = new Map();
    for (const enemy of this._orderedEnemies()) {
      if (enemy.ownerPetId !== null && (!enemy.alive || !this._petValid(this.pets.get(enemy.ownerPetId), now))) {
        const oldPetId = enemy.ownerPetId; enemy.ownerPetId = null; enemy.chasing = true;
        if (enemy.windup?.targetKind === 'pet') enemy.windup = null;
        this._motionRevision++;
        events.push(this._event('pet-release', {enemyId: enemy.id, petId: oldPetId}, now));
      }
      if (enemy.ownerPetId !== null) counts.set(enemy.ownerPetId, (counts.get(enemy.ownerPetId) ?? 0) + 1);
    }
    const enemies = this._orderedEnemies().filter(enemy => enemy.alive && enemy.ownerPetId === null && !this.config.enemies[enemy.type].boss)
      .sort((a, b) => this._wallDistance(a) - this._wallDistance(b) || a.birthOrder - b.birthOrder);
    for (const enemy of enemies) {
      const available = this._orderedPets().filter(pet => this._petValid(pet, now)
        && (counts.get(pet.id) ?? 0) < this.config.enemy_pet.claim_capacity
        && distance(enemy.position, pet.position) <= this.config.enemy_pet.claim_range)
        .sort((a, b) => distance(enemy.position, a.position) - distance(enemy.position, b.position) || a.birthOrder - b.birthOrder);
      const pet = available[0];
      if (!pet) continue;
      enemy.ownerPetId = pet.id; enemy.chasing = true;
      this._motionRevision++;
      counts.set(pet.id, (counts.get(pet.id) ?? 0) + 1);
      events.push(this._event('pet-claim', {enemyId: enemy.id, petId: pet.id}, now));
    }
    return events;
  }
  _petsAttack(now) {
    const events = [];
    for (const pet of this._orderedPets()) {
      if (!this._petValid(pet, now)) continue;
      if (pet.windup && due(pet.windup.due, now)) {
        const windup = pet.windup; pet.windup = null;
        this._motionRevision++;
        const enemy = this.enemies.get(windup.targetId);
        if (this._validEnemy(windup.targetId, windup.lifeSegmentId) && distance(pet.position, enemy.position) <= this.config.pet.attack_range) {
          events.push(this._event('pet-attack', {petId: pet.id, sourceId: pet.id, ownerSourceId: pet.sourceId,
            targetId: enemy.id, lifeSegmentId: windup.lifeSegmentId, rawDamage: pet.rawDamage * (windup.dailyMultiplier ?? 1), element: 'water', attackOrder: windup.attackOrder}, now));
        }
      }
    }
    return events;
  }
  _petsStart(now, dailyMultiplier = 1) {
    for (const pet of this._orderedPets()) {
      if (!this._petValid(pet, now) || pet.windup) continue;
      const target = this._petTarget(pet, now);
      if (pet.targetId !== (target?.id ?? null) || pet.targetLifeSegmentId !== (target?.lifeSegmentId ?? null)) this._motionRevision++;
      pet.targetId = target?.id ?? null; pet.targetLifeSegmentId = target?.lifeSegmentId ?? null;
      if (target && due(pet.readyAt, now) && !this._forcedMotion(pet, now)
        && distance(pet.position, target.position) <= this.config.pet.attack_range) {
        // D319. Snapshot A02 at each pet attack, not at summon or impact.
        pet.windup = {...(dailyMultiplier !== 1 ? {dailyMultiplier} : {}), due: now + this.config.pet.windup, targetId: target.id, lifeSegmentId: target.lifeSegmentId, attackOrder: this.attackSequence++};
        pet.readyAt = now + this.config.pet.interval;
        this._motionRevision++;
      }
    }
    return [];
  }
  _wallProjectile(enemy, now, damage, attackOrder, events) {
    const spec = this.config.enemies[enemy.type], id = `actor-projectile:${this.projectileSequence++}`;
    const projectile = {id, kind: 'wall', enemyId: enemy.id, attackOrder, damage, bornAt: now,
      position: copy(enemy.position), arrivesAt: now + this._wallDistance(enemy) / spec.projectile_speed};
    this.projectiles.set(id, projectile);
    events.push(this._event('wall-projectile', {projectileId: id, enemyId: enemy.id, attackOrder, damage, arrivesAt: projectile.arrivesAt, position: copy(enemy.position)}, now));
  }
  _enemyStarts(now, controlState) {
    for (const enemy of this._orderedEnemies()) {
      if (!enemy.alive) continue;
      const spec = this.config.enemies[enemy.type];
      const pet = this.pets.get(enemy.ownerPetId);
      if (this._petValid(pet, now)) {
        const d = distance(enemy.position, pet.position), stop = spec.ranged ? this.config.enemy_pet.ranged_stop : this.config.enemy_pet.melee_stop;
        const range = spec.ranged ? this.config.enemy_pet.ranged_range : this.config.enemy_pet.melee_range;
        const wasChasing = enemy.chasing;
        if (d <= stop) enemy.chasing = false;
        else if (d > range && (!enemy.windup || spec.ranged)) enemy.chasing = true;
        if (wasChasing !== enemy.chasing) this._motionRevision++;
      }
      if (this._canStart(enemy, now, controlState)) {
        const originalPet = this.pets.get(enemy.ownerPetId), targetKind = this._petValid(originalPet, now) ? 'pet' : 'wall';
        enemy.windup = {due: enemy.clock + spec.windup, targetKind, targetId: targetKind === 'pet' ? originalPet.id : null, attackOrder: this.attackSequence++};
        enemy.readyAt = enemy.clock + spec.interval;
        this._motionRevision++;
      }
    }
    return [];
  }
  _enemySettle(now, controlState) {
    // Inspect without changing later actors. Runtime applies this one action's
    // damage/result before asking for another: even old ranged windups must
    // recheck their original pet after the preceding same-time hit kills it.
    const pending = [];
    for (const enemy of this._orderedEnemies()) {
      if (!enemy.alive) continue;
      const spec = this.config.enemies[enemy.type], frozen = now < this._control(enemy.id, controlState).freezeUntil;
      const action = enemy.windup;
      if (action) {
        const pet = action.targetKind === 'pet' ? this.pets.get(action.targetId) : null;
        const cancel = action.targetKind === 'pet' && (!this._petValid(pet, now)
          || (spec.ranged && distance(enemy.position, pet.position) > this.config.enemy_pet.ranged_range));
        if (cancel || (!frozen && due(action.due, enemy.clock))) pending.push({kind: 'windup', enemy, action, cancel, attackOrder: action.attackOrder});
      }
      if (!frozen && enemy.type === 'tempest' && enemy.phase === 'remote'
        && enemy.nextRemoteShot < spec.remote_shots.length
        && due(enemy.phaseStart + spec.remote_shots[enemy.nextRemoteShot], enemy.clock)) {
        pending.push({kind: 'remote', enemy, attackOrder: this.attackSequence});
      }
    }
    for (const projectile of this.projectiles.values()) {
      if (projectile.kind === 'wall' ? due(projectile.arrivesAt, now)
        : projectile.arrived || due(projectile.expiresAt, now) || !this._petValid(this.pets.get(projectile.petId), now)) {
        pending.push({kind: 'flight', projectile, attackOrder: projectile.attackOrder});
      }
    }
    const next = pending.sort((a, b) => a.attackOrder - b.attackOrder)[0];
    if (!next) return [];
    const events = [];
    if (next.kind === 'flight') {
      const projectile = next.projectile;
      this.projectiles.delete(projectile.id);
      if (projectile.kind === 'wall') {
        events.push(this._event('wall-damage', {enemyId: projectile.enemyId, projectileId: projectile.id, damage: projectile.damage, attackOrder: projectile.attackOrder, projectile: true}, now));
      } else if (now < projectile.expiresAt && this._petValid(this.pets.get(projectile.petId), now)) {
        events.push(this._event('pet-hit', {enemyId: projectile.enemyId, projectileId: projectile.id, petId: projectile.petId, damage: projectile.damage, attackOrder: projectile.attackOrder, projectile: true}, now));
      }
    } else {
      const enemy = next.enemy, spec = this.config.enemies[enemy.type];
      if (next.kind === 'remote') {
        enemy.nextRemoteShot++; this.attackSequence++;
        if (this._wallDistance(enemy) <= spec.remote_range) this._wallProjectile(enemy, now, spec.remote_damage, next.attackOrder, events);
      } else {
        const action = next.action;
        enemy.windup = null; this._motionRevision++;
        if (!next.cancel && action.targetKind === 'wall'
          && this._wallDistance(enemy) <= (spec.ranged ? spec.wall_range : 0)) {
          if (spec.ranged) this._wallProjectile(enemy, now, spec.wall_damage, action.attackOrder, events);
          else events.push(this._event('wall-damage', {enemyId: enemy.id, damage: spec.wall_damage, attackOrder: action.attackOrder, projectile: false}, now));
        } else if (!next.cancel && action.targetKind === 'pet') {
          const originalPet = this.pets.get(action.targetId);
          if (this._petValid(originalPet, now) && distance(enemy.position, originalPet.position) <= (spec.ranged ? this.config.enemy_pet.ranged_range : this.config.enemy_pet.melee_range)) {
            if (spec.ranged) {
              const id = `actor-projectile:${this.projectileSequence++}`;
              this.projectiles.set(id, {id, kind: 'pet', enemyId: enemy.id, petId: originalPet.id, damage: spec.pet_damage,
                position: copy(enemy.position), speed: this.config.enemy_pet.projectile_speed, bornAt: now,
                expiresAt: now + this.config.enemy_pet.projectile_lifetime, attackOrder: action.attackOrder, arrived: false});
              events.push(this._event('pet-projectile', {projectileId: id, enemyId: enemy.id, petId: originalPet.id, damage: spec.pet_damage, attackOrder: action.attackOrder}, now));
            } else events.push(this._event('pet-hit', {enemyId: enemy.id, petId: originalPet.id, damage: spec.pet_damage, attackOrder: action.attackOrder, projectile: false}, now));
          }
        }
      }
    }
    // A miss/cancellation still consumed exactly one old action. Empty means
    // drained, so give the caller an explicit no-damage progress record.
    return events.length ? events : [this._event('enemy-settle-progress', {attackOrder: next.attackOrder, actionKind: next.kind}, now)];
  }
  collectEvents(now = this.now, options = {}) {
    this._requireNow(now);
    const context = this._context(options); this._sync(context.targets);
    switch (options.phase ?? 'enemy') {
      case 'expire': return this._expire(now);
      case 'boundary': return this._boundary(now);
      case 'pet-start': return this._petsStart(now, options.petDamageMultiplier);
      case 'pet': return this._petsAttack(now);
      case 'claim': return this._claim(now);
      case 'enemy':
      case 'enemy-settle': return this._enemySettle(now, context.controlState);
      case 'enemy-start': return this._enemyStarts(now, context.controlState);
      default: throw new RangeError('unknown actor event phase');
    }
  }
  validateEvent(event, options = {}) {
    this._context(options);
    if (event.kind === 'pet-attack') {
      const pet = this.pets.get(event.petId), enemy = this.enemies.get(event.targetId);
      return this._petValid(pet) && this._validEnemy(event.targetId, event.lifeSegmentId)
        && distance(pet.position, enemy.position) <= this.config.pet.attack_range;
    }
    if (event.kind === 'pet-hit') {
      const pet = this.pets.get(event.petId), enemy = this.enemies.get(event.enemyId);
      return this._petValid(pet) && (event.projectile || (enemy?.alive && distance(enemy.position, pet.position) <= this.config.enemy_pet.melee_range));
    }
    if (event.kind === 'wall-damage') return event.projectile || Boolean(this.enemies.get(event.enemyId)?.alive && this._wallDistance(this.enemies.get(event.enemyId)) === 0);
    return false;
  }
  damagePet({id, damage, now = this.now}) {
    this._requireNow(now); nonnegative(damage, 'pet damage');
    const pet = this.pets.get(id);
    if (!this._petValid(pet, now) || pet.hp === 0) return {loss: 0, firstZero: false, active: this._petValid(pet, now)};
    const loss = Math.min(damage, pet.hp); pet.hp -= loss;
    const firstZero = pet.hp === 0 && pet.firstZeroAt === null;
    if (firstZero) {
      this._motionRevision++;
      pet.firstZeroAt = now;
      if (pet.level === 2) pet.expiresAt = Math.min(pet.expiresAt, now + this.config.pet.tail_duration);
      else { pet.active = false; pet.expiresAt = now; pet.windup = null; }
    }
    return {loss, firstZero, active: this._petValid(pet, now), expiresAt: pet.expiresAt};
  }
  onEnemyDeath(id) {
    const enemy = this.enemies.get(id);
    if (enemy?.alive) { enemy.alive = false; enemy.windup = null; this._motionRevision++; }
  }
  enemyModifiers(id, now = this.now) {
    const enemy = this.enemies.get(id);
    if (!enemy || enemy.type !== 'bulwark') return {damageFactor: 1, guarding: false};
    const spec = this.config.enemies.bulwark;
    let guarding = enemy.guarding, until = enemy.guardUntil;
    while (due(until, now)) { guarding = !guarding; until += guarding ? spec.guard_duration : spec.open_duration; }
    return {damageFactor: guarding ? spec.guard_factor : 1, guarding};
  }
  onSuperconduct(id, now = this.now) {
    this._requireNow(now);
    const enemy = this.enemies.get(id);
    if (!enemy?.alive || enemy.type !== 'bulwark' || !this.enemyModifiers(id, now).guarding) return false;
    enemy.guarding = false; enemy.guardUntil = now + this.config.enemies.bulwark.open_duration;
    return true;
  }
  applyDisplacement({id, vector, duration, now = this.now}) {
    this._requireNow(now); point(vector, 'displacement vector'); nonnegative(duration, 'displacement duration');
    const actor = this.enemies.get(id) ?? this.pets.get(id);
    if (!actor || (this.enemies.has(id) ? !actor.alive : !this._petValid(actor, now))) return false;
    if (vector.x === 0 && vector.y === 0) return false;
    // Keep the original direction and speed but spend only the legal initial
    // segment. A blocked request cannot replace an older legal movement window.
    const world = this.config.world;
    const fractions = [1];
    if (vector.x > 0) fractions.push((world.max_x - actor.position.x) / vector.x);
    if (vector.x < 0) fractions.push((world.min_x - actor.position.x) / vector.x);
    if (vector.y > 0) fractions.push((world.max_y - actor.position.y) / vector.y);
    if (vector.y < 0) fractions.push((world.wall_y - actor.position.y) / vector.y);
    const fraction = Math.min(...fractions);
    if (!(fraction > 0)) return false;
    const endpoint = this._clamp({x: actor.position.x + vector.x * fraction, y: actor.position.y + vector.y * fraction});
    if (endpoint.x === actor.position.x && endpoint.y === actor.position.y) return false;
    this._motionRevision++;
    if (duration === 0) {
      actor.displacements = [];
      actor.position = endpoint;
    }
    else actor.displacements = [{start: now, end: now + duration * fraction, velocity: {x: vector.x / duration, y: vector.y / duration}}];
    this._sync(this.lastTargets);
    return true;
  }
  snapshot() {
    return copy({schemaVersion: 1, now: this.now, enemies: [...this.enemies.values()], pets: [...this.pets.values()],
      projectiles: [...this.projectiles.values()], petSequence: this.petSequence, projectileSequence: this.projectileSequence,
      attackSequence: this.attackSequence, eventSequence: this.eventSequence, motionRevision: this.motionRevision,
      observedControls: [...this.observedControls]});
  }
  static restore(snapshot, {config}) {
    if (snapshot?.schemaVersion !== 1) throw new RangeError('unsupported actor snapshot');
    const state = copy(snapshot), system = new ActorSystem({config});
    nonnegative(state.now, 'snapshot time');
    system.now = state.now;
    system.enemies = new Map(state.enemies.map(enemy => [enemy.id, enemy]));
    system.pets = new Map(state.pets.map(pet => [pet.id, pet]));
    system.projectiles = new Map(state.projectiles.map(projectile => [projectile.id, projectile]));
    for (const key of ['petSequence', 'projectileSequence', 'attackSequence', 'eventSequence']) system[key] = state[key];
    system._motionRevision = state.motionRevision ?? 0;
    system.observedControls = new Map(state.observedControls ?? []);
    system.lastControl = new Map(system.observedControls);
    system.lastTargets = state.enemies.map(enemy => ({originalId: enemy.id, lifeSegmentId: enemy.lifeSegmentId,
      birthOrder: enemy.birthOrder, alive: enemy.alive, position: copy(enemy.position), attackable: true, inBattlefield: true}));
    return system;
  }
}
