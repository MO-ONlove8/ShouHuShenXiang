// PROTOTYPE - NOT FOR PRODUCTION
// H2 integration of D320: timeline stages, continuous contacts and real AI.
// Motion is bounded by a fixed internal lattice, independent of caller/render frames.
import { DailyEffects } from './daily-effects.mjs';
import { criticalProfile } from './critical.mjs';
import { RunSession } from './session.mjs';
import { ElementState } from './elements.mjs';
import { ActorSystem } from './actors.mjs';
import { ProjectileField } from './projectiles.mjs';
import { SynergyBook } from './synergies.mjs';
import { AbilitySystem } from './abilities.mjs';
import { criticalRoll } from './critical.mjs';
import { sortNearWall, sampleCircle, isAttackableTarget } from './geometry.mjs';

const copy = value => structuredClone(value);
const WALL = { point: { x: 0, y: 0 }, normal: { x: 0, y: 1 } };
const phases = [['S0', 'expire'], ['S1', 'boundary'], ['S3', 'auto'], ['S4', 'pet'], ['S6', 'claim'], ['S7', 'enemy']];

export class BattleRuntime {
  #daily; #player; #actorConfig; #runtimeConfig; #battleConfig;
  #now = 0; #sequence = 0; #motionVersion = 0;
  #frames = new Set(); #tickets = new Set(); #enemyTypes = new Map();
  #skipPlan = false; #lastEvent = null;

  constructor({config, runConfig, cards, playerConfig, actorConfig, runtimeConfig, seed, preference, runId, trainingCounts, dailyItems, inventory, dailyState, session = null}) {
    if (runtimeConfig?.schema_version !== 1 || !(runtimeConfig.engineering?.maximum_motion_step_s > 0)) throw new TypeError('Explicit runtime engineering config required');
    this.#battleConfig = copy(config); this.#player = copy(playerConfig);
    this.#actorConfig = copy(actorConfig); this.#runtimeConfig = copy(runtimeConfig);
    this.session = session ?? new RunSession({config, runConfig, cards, seed, preference, runId, trainingCounts});
    this.#now = this.session.now;
    this.#daily = dailyState ? DailyEffects.restore(dailyState,this.#now) : new DailyEffects(dailyItems,inventory);
    playerConfig = this.#daily.playerConfig(this.#player);
    this.actors = new ActorSystem({config: actorConfig});
    this.elements = new ElementState({config: playerConfig});
    this.field = new ProjectileField({bounds: {minX: 0, maxX: config.rules.world_width_u, minY: 0, maxY: config.rules.spawn_wall_distance_u}});
    this.book = new SynergyBook({fireTickCoefficient: playerConfig.fusions.fire_vortex.coefficient});
    this.abilities = new AbilitySystem({runtime: this, session: this.session, config: playerConfig, battleConfig: config, initialize: !session});
    this.session.attachCombat(this);
    if (!session) {
      this.#ensureFrame(0);
      this.#daily.scheduleIncome(this.session);
    }
  }
  get now() { return this.#now; }
  get dailyAttackMultiplier() { return this.#daily.attackMultiplier; }
  dailyDamageMultiplier(now) { return this.#daily.damageMultiplier(now); }
  dailyView() { return this.#daily.view(this.session.now); }
  checkDaily(itemId) {
    return this.#daily.check(itemId,this.session.now,{
      hasGod:this.session.units.length > 0, hasPet:this.actors.activePets().length > 0,
      hasEnemy:this.activeTargets.some(isAttackableTarget),
    });
  }
  // D319/D320 S2. Recheck the live state inside the accepted command.
  useDaily(command) {
    if (!this.session.isActiveDailyCommand(command)) return {accepted:false,reason:'not-executed'};
    const {itemId,id} = command;
    const check = this.checkDaily(itemId);
    if (!check.accepted) return check;
    const item = this.#daily.consume(itemId,this.now);
    if (itemId === 'A08') {
      const source = this.abilities.strongestSource(this.now);
      const targets = this.activeTargets.filter(isAttackableTarget);
      const rawDamage = source.attack * item.coefficient * this.dailyDamageMultiplier(this.now);
      for (const target of targets) {
        this.hit({attackId:'daily:A08:' + id, element:source.element, target, rawDamage,
          sourceId:source.id, sourceAttack:source.attack, damageOnce:true, dailyDamage:true});
      }
      this.log({kind:'daily-cast',itemId,source,rawDamage,targetCount:targets.length});
    } else this.log({kind:'daily-cast',itemId});
    return {accepted:true,itemId};
  }
  criticalProfile(god) { return this.abilities.criticalProfile(god); }
  get runtimeConfig() { return copy(this.#runtimeConfig); }
  get targets() { return this.#describe(this.session.targets); }
  get activeTargets() { return this.#describe(this.session.activeTargets); }
  #describe(records) {
    return records.map(target => {
      const type = this.#enemyTypes.get(target.originalId);
      return {...target, type: type ?? null, boss: this.#actorConfig.enemies[type]?.boss === true,
        ...(this.#battleConfig.enemies[type]?.resistances ? {resistances: {...this.#battleConfig.enemies[type].resistances}} : {})};
    });
  }
  origin(unit) { return {x: this.#runtimeConfig.layout.unit_x_by_slot[unit.slot], y: this.#runtimeConfig.layout.origin_y}; }
  nearWall(targets = this.activeTargets) { return sortNearWall({targets, wall: WALL}); }
  area(center, radius, {excludeIds = new Set(), limit = Infinity} = {}) { return sampleCircle({center, radius, targets: this.activeTargets, excludeIds, limit}); }
  log(record) { this.session.logCombat({at: this.now, ...record}); }
  invalidateMotion() { this.#motionVersion++; }
  schedule({time = this.now, stage = 'S4', order = [2, this.#sequence], data, local = false, round}) {
    const id = `event:${++this.#sequence}`;
    return this.session.scheduleCombat({id, time, stage, order, data, local, round});
  }
  #controls() {
    const cache = new Map();
    return id => {
      if (cache.has(id)) return cache.get(id);
      const value = this.elements.motionAt(id, this.#now);
      cache.set(id, value);
      return value;
    };
  }
  #paths(to) {
    const targets = this.activeTargets;
    const predicted = new Map(this.actors.predictPositions(to, {targets, controlState: this.#controls()}).map(row => [row.id, row.position]));
    return targets.map(target => ({...target, start: copy(target.position), end: copy(predicted.get(target.originalId) ?? target.position)}));
  }
  beforeEvent(time) {
    if (time === this.#now) return;
    if (time < this.#now) throw new RangeError('Combat clock cannot move backwards');
    if (this.field.hasActive) {
      const paths = this.#paths(time);
      this.field.advanceTo(time, {targets: paths});
    } else this.field.advanceTo(time, {targets: []});
    const targets = this.activeTargets;
    this.actors.advanceTo(time, {targets, controlState: this.#controls()});
    for (const target of targets) if (target.alive) this.session.updateCombatTarget(target.originalId, {position: target.position});
    this.#now = time;
    this.abilities.advanceClocks(time);
  }
  onSpawn(target, type, now) {
    this.#enemyTypes.set(target.originalId, type);
    this.actors.spawnEnemy(target, type, now);
    this.invalidateMotion();
    this.#ensureFrame(now);
  }
  onRoster(result, oldUnits, now) { this.abilities.onRoster(result, oldUnits, now); this.#ensureFrame(now); }
  onProgression(now) { this.abilities.onProgression(now); this.#ensureFrame(now); }
  displace(target, vector, duration) {
    const state = this.elements.stateFor(target.originalId, this.now);
    if (target.controlImmune || target.superArmor || target.immuneStatuses?.includes('knockback')) return false;
    // Each legal new request replaces the remaining window. No queued debt or velocity sum.
    const accepted = this.actors.applyDisplacement({id: target.originalId, vector, duration, now: this.now});
    if (!accepted) return false;
    this.session.updateCombatTarget(target.originalId, {position: this.actors.getEnemy(target.originalId).position});
    this.invalidateMotion();
    this.log({kind: 'displacement', targetId: target.originalId, vector, duration, frozen: state.frozen});
    return accepted;
  }
  hit({attackId, element, target, rawDamage, damageOnce = false, postStatuses = [], phoenixDebuff = false,
    sourceId = null, sourceAttack, reactionDamage = false, dailyDamage = false, criticalSnapshot = null, segmentId = 'direct'}) {
    const latest = this.activeTargets.find(t => t.originalId === target.originalId);
    if (!latest || !isAttackableTarget(latest) || latest.lifeSegmentId !== target.lifeSegmentId) return {accepted: false, reason: 'invalid-target'};
    const id = `combat-hit:${++this.#sequence}`;
    const secondary = reactionDamage || dailyDamage;
    // A02 amplifies this action once, including fused zones. Its underlying
    // source attack stays unchanged for reaction/merge ownership.
    if (!secondary) rawDamage *= criticalSnapshot?.dailyMultiplier ?? 1;
    const criticalBp = secondary ? 0 : criticalSnapshot?.criticalBp ?? 0;
    const criticalMultiplier = criticalSnapshot?.criticalMultiplier ?? 1;
    const criticalSourceId = criticalSnapshot?.sourceId ?? null;
    // D340. Spawn IDs are run-namespaced for the ledger. Drop that transient
    // prefix for rolls so a replay with the same seed keeps the same hits.
    const criticalCheck = criticalBp > 0 ? {
      bp: criticalBp, multiplier: criticalMultiplier,
      roll: () => {
        const prefix = this.session.runId.length + 1;
        return criticalRoll(this.session.seed, criticalSourceId, attackId, segmentId,
          latest.originalId.slice(prefix), latest.lifeSegmentId.slice(prefix));
      },
    } : null;
    const result = this.session.combatHit({id, attack: {id: attackId, element: secondary ? null : element, damageOncePerOriginal: damageOnce, elementOncePerOriginal: true},
      originalId: latest.originalId, lifeSegmentId: latest.lifeSegmentId, rawDamage}, ({target: ledgerTarget, elementAttempted}) => {
      const mods = this.actors.enemyModifiers(latest.originalId, this.now);
      return this.elements.planHit({target: {...latest, ...ledgerTarget, boss: latest.boss, ...(latest.resistances ? {resistances: latest.resistances} : {})},
        element, rawDamage, at: this.now, criticalCheck, elementAttempted: !secondary && elementAttempted,
        damageFactor: typeof mods === 'number' ? mods : mods.damageFactor ?? mods.damageMultiplier ?? 1,
        postStatuses, phoenixDebuff, sourceId, sourceAttack});
    });
    if (!result.accepted) return result;
    const committed = this.elements.commit(result.planned, {survived: result.postStateEligible});
    if (result.finalDeath || result.downed) { this.actors.onEnemyDeath(latest.originalId); this.invalidateMotion(); }
    if (result.postStateEligible && result.planned.reaction === 'superconduct') this.actors.onSuperconduct(latest.originalId, this.now);
    for (const effect of committed.effects ?? []) {
      if (!effect.accepted) continue;
      if (effect.kind === 'knockback') this.displace(latest, {x: 0, y: effect.distance}, effect.duration);
      if (['freeze', 'slow'].includes(effect.kind)) this.invalidateMotion();
    }
    this.log({kind: 'resolved-hit', attackId, targetId: latest.originalId, element, rawDamage,
      segmentId, criticalSourceId, criticalBp, criticalMultiplier, critical: result.planned.critical, criticalRoll: result.planned.criticalRoll,
      hpLoss: result.hpLoss, reaction: result.planned.reaction, effects: committed.effects ?? []});
    // Reaction emission belongs to the accepted hit, independent of primary survival.
    if (result.planned.explosion) this.#explode(result.planned.explosion, latest.position);
    return result;
  }
  #explode(explosion, center) {
    const attackId = `overload:${++this.#sequence}`;
    const targets = this.area(center, explosion.radius);
    this.log({kind: 'overload-explosion', attackId, center: copy(center), ...copy(explosion)});
    for (const target of targets) {
      if (this.session.result) break;
      this.hit({attackId, element: explosion.element, target, rawDamage: explosion.rawDamage,
        sourceId: explosion.sourceId, sourceAttack: explosion.sourceAttack, damageOnce: true, reactionDamage: true});
    }
  }
  #ensureFrame(time) {
    const position = this.session.position;
    const sameTime = position?.time === time;
    const round = sameTime ? position.round : 0;
    const key = `${time}:${round}`;
    if (this.#frames.has(key)) return;
    this.#frames.add(key);
    for (const [stage, phase] of phases) {
      if (sameTime && stage <= position.stage) continue;
      this.schedule({time, stage, round, order: stage === 'S4' ? [2, Number.MAX_SAFE_INTEGER] : [0],
        data: {kind: 'frame', phase, blockVictory: ['enemy', 'pet'].includes(phase)}});
    }
  }
  #collect(phase) {
    const beforeRevision = this.actors.motionRevision;
    const events = this.actors.collectEvents(this.now, {targets: this.activeTargets, controlState: this.#controls(), phase,
      petDamageMultiplier:phase === 'pet-start' ? this.dailyDamageMultiplier(this.now) : undefined});
    for (const event of events) {
      this.log({kind: 'actor-event', event});
      if (event.kind === 'wall-projectile') this.session.registerCombatProjectile({id: event.projectileId, target: 'wall', damage: event.damage});
      else if (event.kind === 'wall-damage') {
        if (event.projectile) this.session.settleCombatProjectile(event.projectileId, this.now);
        else if (this.actors.validateEvent(event, {targets: this.activeTargets})) this.session.damageWall({id: `actor:${event.eventOrder}`, damage: event.damage});
      } else if (event.kind === 'pet-hit') {
        if (this.actors.validateEvent(event, {targets: this.activeTargets})) this.actors.damagePet({id: event.petId, damage: event.damage, now: this.now});
      } else if (event.kind === 'pet-attack') {
        if (this.actors.validateEvent(event, {targets: this.activeTargets})) {
          const target = this.activeTargets.find(t => t.originalId === event.targetId && t.lifeSegmentId === event.lifeSegmentId);
          const pet = this.actors.pets.get(event.petId);
          if (target) this.hit({attackId: `pet:${event.petId}:${event.attackOrder}`, element: 'water', target, rawDamage: event.rawDamage,
            sourceId: pet?.sourceId ?? event.petId, sourceAttack: pet?.attackSnapshot ?? 0, criticalSnapshot: pet});
        }
      }
      if (this.session.result) break;
    }
    if (this.actors.motionRevision !== beforeRevision) this.invalidateMotion();
    if (events.length && !this.session.result) this.session.guardCombat();
    return events.length;
  }
  handleEvent(data, event) {
    this.#skipPlan = false; this.#lastEvent = event;
    if (data.kind === 'P05') {
      this.#daily.pay(this.session,data.index);
    } else if (data.kind === 'frame') {
      if (data.phase === 'expire') {
        const expired = this.elements.advanceTo(this.now);
        if (expired.length) { this.invalidateMotion(); this.log({kind: 'status-expiry', events: expired}); }
        this.#collect('expire');
      } else if (data.phase === 'auto') { this.abilities.autoStart(this.now); this.#collect('pet-start'); }
      else if (data.phase === 'enemy') {
        while (!this.session.result && this.#collect('enemy-settle') > 0) { /* each finite receipt commits before the next */ }
        if (!this.session.result) this.#collect('enemy-start');
      } else this.#collect(data.phase);
    } else if (data.kind === 'projectile-contact') {
      if (data.motionVersion !== this.#motionVersion) { this.#skipPlan = true; return; }
      this.abilities.onProjectileContact(data.contact);
    } else if (data.kind === 'fire-contact') {
      for (const conversion of this.book.resolveFireContacts({from: this.now, to: this.now})) this.log(conversion);
    } else this.abilities.handleEvent(data, event);
  }
  afterEvent(event) {
    if (this.#skipPlan && event.payload?.action === 'combat') { this.#skipPlan = false; return; }
    // Intermediate phases at this timestamp still have their later phases queued.
    // Rebuild trajectories after emission and after all enemy/claim decisions.
    const data = event.payload?.data;
    if (event.payload?.action === 'spawn' || event.payload?.action === 'guard' || event.payload?.action === 'deadline') return;
    if (data?.kind === 'frame' && !['auto', 'enemy'].includes(data.phase)) return;
    this.#plan(event);
  }
  #plan(event) {
    const now = this.now, step = this.#runtimeConfig.engineering.maximum_motion_step_s;
    let grid = (Math.floor(now / step) + 1) * step;
    if (!(grid > now)) grid = now + step;
    const actorNext = this.actors.nextEventTime(now, {targets: this.activeTargets, controlState: this.#controls()});
    const expiry = this.elements.nextExpiry;
    let horizon = Math.min(grid, this.abilities.nextReadyTime(now), actorNext > now ? actorNext : Infinity,
      expiry > now ? expiry : Infinity);
    // Do not predict through existing skill/spawn/action boundaries.
    const nextExisting = this.session.nextPendingTime;
    if (nextExisting > now) horizon = Math.min(horizon, nextExisting);
    this.#ensureFrame(horizon);
    const contacts = this.field.hasActive || this.field.hasBoundaryAt(now)
      ? this.field.predictContacts({from: now, to: horizon, targets: this.#paths(horizon)}) : [];
    const fireContacts = this.book.findFireContacts({from: now, to: horizon});
    for (const contact of contacts) {
      const key = `${this.#motionVersion}:${contact.projectileId}:${contact.targetId}:${contact.lifeSegmentId}:${contact.time}`;
      if (this.#tickets.has(key)) continue;
      this.#tickets.add(key);
      const local = contact.time === now && event.stage === 'S4';
      this.schedule({time: contact.time, stage: 'S4', order: [2, this.field.get(contact.projectileId)?.spawnOrder ?? 0, contact.birthOrder ?? 0], local,
        data: {kind: 'projectile-contact', motionVersion: this.#motionVersion, contact, blockVictory: true}});
      if (contact.time > now) this.#ensureFrame(contact.time);
    }
    for (const contact of fireContacts) {
      const key = `fire:${contact.dragonId}:${contact.vortexId}:${contact.time}`;
      if (this.#tickets.has(key)) continue;
      this.#tickets.add(key);
      this.schedule({time: contact.time, stage: 'S4', order: [1, contact.firstOrder, contact.secondOrder],
        local: contact.time === now && event.stage === 'S4' && event.order[0] === 1,
        data: {kind: 'fire-contact', blockVictory: true}});
    }
  }
  advanceTo(time) { return this.session.advanceTo(time); }
  command(command) { return this.session.command(command); }
  choiceAction(action) { return this.session.choiceAction(action); }
  restart(options) {
    const fresh = this.session.restart(options).snapshot();
    return new BattleRuntime({config: fresh.config, runConfig: fresh.runConfig, cards: fresh.cards,
      playerConfig: this.#player, actorConfig: this.#actorConfig, runtimeConfig: this.#runtimeConfig,
      dailyItems: options.dailyItems ?? this.#daily.table, inventory: options.inventory,
      seed: fresh.rng.seed, preference: fresh.roster.preference, runId: fresh.runId, trainingCounts: fresh.trainingCounts});
  }
  snapshot() {
    return {version: 1, daily:this.#daily.snapshot(), playerConfig: copy(this.#player), actorConfig: copy(this.#actorConfig), runtimeConfig: copy(this.#runtimeConfig),
      now: this.now, sequence: this.#sequence, motionVersion: this.#motionVersion, frames: [...this.#frames], tickets: [...this.#tickets],
      enemyTypes: [...this.#enemyTypes], actors: this.actors.snapshot(), elements: this.elements.snapshot(),
      field: this.field.snapshot(), book: this.book.snapshot(), abilities: this.abilities.snapshot()};
  }
  save() { return this.session.snapshot(); }
  static restore(saved) {
    if (!saved?.combat || saved.combat.version !== 1) throw new TypeError('Combat snapshot required');
    const state = saved.combat;
    const session = RunSession.restore(saved);
    // The only mid-run change to a god's rate is the one-off team card.
    // In-flight actions and existing pets can still carry the pre-card rate.
    const allowed = new Map();
    const progression = session.progression;
    function validateCritical(snapshot, god) {
      if (!allowed.has(god)) {
        const args = [state.playerConfig, session.trainingCounts, god];
        const current = criticalProfile(...args, progression, saved.config);
        const initial = criticalProfile(...args, null, saved.config);
        allowed.set(god, {rates:[initial.criticalBp,current.criticalBp], multiplier:current.criticalMultiplier});
      }
      const {rates,multiplier} = allowed.get(god);
      if (!rates.includes(snapshot.criticalBp) || snapshot.criticalMultiplier !== multiplier) {
        throw new TypeError('Invalid critical snapshot for ' + god);
      }
    }
    for (const instance of state.abilities.instances) validateCritical(instance, instance.god);
    for (const pet of state.actors.pets) validateCritical(pet, 'water');
    const battle = new BattleRuntime({config: saved.config, playerConfig: state.playerConfig, actorConfig: state.actorConfig, runtimeConfig: state.runtimeConfig,
      dailyState:state.daily, session});
    const playerConfig = battle.#daily.playerConfig(state.playerConfig);
    battle.#now = state.now; battle.#sequence = state.sequence; battle.#motionVersion = state.motionVersion;
    battle.#frames = new Set(state.frames); battle.#tickets = new Set(state.tickets); battle.#enemyTypes = new Map(state.enemyTypes);
    battle.actors = ActorSystem.restore(state.actors, {config: state.actorConfig});
    battle.elements = ElementState.restore(state.elements, {config: playerConfig});
    battle.field = ProjectileField.restore(state.field); battle.book = SynergyBook.restore(state.book);
    battle.abilities = AbilitySystem.restore(state.abilities, {runtime: battle, session, config: playerConfig, battleConfig: saved.config});
    return battle;
  }
}
