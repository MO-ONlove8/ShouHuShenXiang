// PROTOTYPE - NOT FOR PRODUCTION
// H1: requirements D58/59/64/67-70/73/142/146 and combat execution G2.

import {summonCost} from './rules.mjs';
import {ReadinessSlot} from './readiness.mjs';

const GODS = ['wind', 'thunder', 'water', 'fire', 'ice'];
const copy = value => structuredClone(value);

function integer(value, label, min = 0) {
  if (!Number.isSafeInteger(value) || value < min) throw new RangeError(`${label} must be a safe integer >= ${min}`);
  return value;
}

function time(value, label) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${label} must be finite and nonnegative`);
}

function commandId(value) {
  if (typeof value !== 'string' || !value.length) throw new TypeError('commandId must be a nonempty string');
}

function validateInputs(config, runConfig, rng, preference) {
  if (!config?.rules || !config.gods || runConfig?.schema_version !== 1 || !runConfig.summon) {
    throw new TypeError('Roster requires battle config and version-1 run config');
  }
  const rules = config.rules;
  integer(rules.initial_capacity, 'initial_capacity', 1);
  integer(rules.max_capacity, 'max_capacity', rules.initial_capacity);
  integer(rules.max_merge_tier, 'max_merge_tier', 1);
  integer(rules.summon_first_cost, 'summon_first_cost', 1);
  integer(rules.summon_cost_step, 'summon_cost_step');
  integer(rules.summon_cost_band, 'summon_cost_band', 1);
  const summon = runConfig.summon;
  if (!Array.isArray(summon.god_order) || summon.god_order.length !== GODS.length
    || new Set(summon.god_order).size !== GODS.length || !GODS.every(god => summon.god_order.includes(god))) {
    throw new TypeError('god_order must contain each of the five gods once');
  }
  if (!GODS.includes(preference)) throw new TypeError('preference must name one of the five gods');
  for (const god of GODS) {
    const duration = config.gods[god]?.attack_interval_s;
    if (!Number.isFinite(duration) || duration <= 0) throw new RangeError(`Invalid ${god} attack interval`);
  }
  for (const key of ['preferred_weight', 'other_weight']) {
    if (!Number.isFinite(summon[key]) || summon[key] <= 0) throw new RangeError(`Invalid ${key}`);
  }
  if (!Number.isFinite(summon.preferred_weight + (GODS.length - 1) * summon.other_weight)) {
    throw new RangeError('Summon weight sum must be finite');
  }
  const mergeWeight = summon.post_expansion_merge_weight_multiplier === undefined ? 1 : summon.post_expansion_merge_weight_multiplier;
  if (!Number.isFinite(mergeWeight) || mergeWeight < 1
    || !Number.isFinite((summon.preferred_weight + (GODS.length - 1) * summon.other_weight) * mergeWeight)) {
    throw new RangeError('post_expansion_merge_weight_multiplier must be finite >= 1 with finite weighted mass');
  }
  integer(summon.pity_miss_limit, 'pity_miss_limit', 1);
  if (!Number.isFinite(summon.capacity_growth_probability)
    || summon.capacity_growth_probability < 0 || summon.capacity_growth_probability > 1) {
    throw new RangeError('capacity_growth_probability must be in [0,1]');
  }
  if (!rng || typeof rng.next !== 'function') throw new TypeError('rng must supply next()');
}

/**
 * run_config schema: summon.god_order defines stable RNG buckets;
 * preferred_weight/other_weight are relative weights (D68: 30/17.5);
 * pity_miss_limit counts successful nonpreferred summons (D70: 7);
 * capacity_growth_probability is the independent post-summon roll (D142: .2,
 * combat-validation-plan §4.6). Initial capacity/max/tier/cost values and each
 * body's attack interval come from battle_config, never from duplicate copies.
 *
 * Roster owns active units and clocks, never the wallet or RNG state. The caller
 * atomically deducts returned cost using its authoritative ledger. For session
 * transactions, stage this component and its shared RNG before committing.
 * Successful commands are idempotent by commandId. Rejections consume nothing,
 * including no command ID, cooldown progress, pity, expansion or random draw.
 * Ordinary draw order: god, ascending available-slot index, then expansion if
 * capacity<max. Forced-preference summons skip only the god draw. Expansion is
 * checked after placing into the OLD capacity, even on its final empty slot.
 * D332 post_expansion_merge_weight_multiplier (optional, default 1/disabled)
 * activates current-board merge-aware sampling only after a successful rewarded
 * expansion. Preference pity remains first; no pending-partner state is saved.
 * No move/swap/dismiss API exists. This is the no-card/no-daily-item H1 baseline.
 */
export class Roster {
  #config;
  #runConfig;
  #rng;
  #preference;
  #capacity;
  #summonCount = 0;
  #firstSummonGod = null;
  #expansions = [];
  #misses = 0;
  #nextSpawnOrder = 1;
  #lastCommandAt = 0;
  #commands = [];
  #commandIds = new Set();
  #units = new Map();

  constructor({config, runConfig, rng, preference}) {
    validateInputs(config, runConfig, rng, preference);
    this.#config = copy(config);
    this.#runConfig = copy(runConfig);
    this.#rng = rng;
    this.#preference = preference;
    this.#capacity = config.rules.initial_capacity;
  }

  get capacity() { return this.#capacity; }
  // D327: the existing successful receipt history is the one shared ad/share allowance.
  get expansionUsed() { return this.#expansions.length > 0; }
  get summonCount() { return this.#summonCount; }
  get units() { return [...this.#units.values()].sort((a, b) => a.slot - b.slot).map(unit => this.#view(unit)); }

  #view(unit) {
    return {id: unit.id, god: unit.god, tier: unit.tier, slot: unit.slot,
      spawnOrder: unit.spawnOrder, createdAt: unit.createdAt, bodyReadiness: unit.body.snapshot()};
  }

  /** Mutable H0 body clock for the session's S2/advance/S3 handling, or null. */
  bodyReadiness(unitId) {
    for (const unit of this.#units.values()) if (unit.id === unitId) return unit.body;
    return null;
  }

  #checkCommand(id, now) {
    commandId(id);
    time(now, 'now');
    if (this.#commandIds.has(id)) return 'duplicate_command';
    if (now < this.#lastCommandAt || now < (this.#expansions.at(-1)?.at ?? 0)
      || [...this.#units.values()].some(unit => unit.body.now > now)) {
      return 'time_before_current_state';
    }
    if (this.#nextSpawnOrder === Number.MAX_SAFE_INTEGER) throw new RangeError('Unit generation counter exhausted');
    return null;
  }

  #random() {
    const value = this.#rng.next();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError('rng.next() must return [0,1)');
    return value;
  }

  #pickGod(exclude = null, plan = {}) {
    const rules = this.#runConfig.summon;
    const pool = rules.god_order.filter(god => god !== exclude && (!plan.pool || plan.pool.has(god)));
    const weight = god => (god === this.#preference ? rules.preferred_weight : rules.other_weight)
      * (plan.weighted?.has(god) ? rules.post_expansion_merge_weight_multiplier : 1);
    const total = pool.reduce((sum,god) => sum + weight(god),0);
    let value = this.#random() * total;
    for (const god of pool) {
      if (value < weight(god)) return god;
      value -= weight(god);
    }
    return pool.at(-1); // Only a possible final floating-point bucket remainder.
  }

  // Both the ad-assisted draw and the post-placement capacity check need the
  // whole board. Two units at the tier cap are not a legal merge pair.
  #mergeOptions() {
    const tierOne = new Set(), lowest = new Map(), pairs = new Set();
    let hasPair = false;
    for (const unit of this.#units.values()) {
      if (unit.tier === 1) tierOne.add(unit.god);
      if (unit.tier >= this.#config.rules.max_merge_tier) continue;
      const key = `${unit.god}:${unit.tier}`;
      if (pairs.has(key)) hasPair = true;
      pairs.add(key);
      lowest.set(unit.god,Math.min(lowest.get(unit.god) ?? Infinity,unit.tier));
    }
    return {hasPair, tierOne, lowest};
  }

  /** D332: derive the rescue draw from the CURRENT board; never cache a promised partner or reset pity. */
  #mergeDrawPlan(freeSlots) {
    const rules = this.#runConfig.summon;
    if (!this.expansionUsed || (rules.post_expansion_merge_weight_multiplier ?? 1) <= 1) return {reason:'inactive'};
    const {hasPair, tierOne, lowest} = this.#mergeOptions();
    if (!hasPair && freeSlots === 2 && this.#misses >= rules.pity_miss_limit - 1) {
      return {forced:this.#preference,reason:'early-preference'};
    }
    if (!hasPair && freeSlots <= 2 && tierOne.size) return {pool:tierOne,reason:'tier-one-match'};
    if (!hasPair && !tierOne.size && freeSlots >= 2 && lowest.size) {
      const reachable = [...lowest.entries()].filter(([,tier]) => tier <= freeSlots);
      const candidates = reachable.length ? reachable : [...lowest.entries()];
      const tier = Math.min(...candidates.map(([,value]) => value));
      return {pool:new Set(candidates.filter(([,value]) => value === tier).map(([god]) => god)),
        reason:reachable.length ? 'tier-bridge' : 'best-effort'};
    }
    return {weighted:tierOne,reason:tierOne.size ? 'weighted' : 'original'};
  }

  #createUnit(god, tier, slot, now, inherit = null) {
    const spawnOrder = this.#nextSpawnOrder;
    const id = `unit:${spawnOrder}`;
    let body = new ReadinessSlot({id: `${id}:body`, duration: this.#config.gods[god].attack_interval_s, now});
    if (inherit) {
      const saved = inherit.body.snapshot();
      if (saved.duration === body.duration) {
        // Identical duration needs no ratio round-trip: preserve its deadline
        // and same-timestamp consume guard exactly, with only a fresh slot ID.
        body = ReadinessSlot.restore({...saved, id: `${id}:body`}).advanceTo(now);
      } else body.inheritProgress(ReadinessSlot.restore(saved), now);
    }
    return {id, god, tier, slot, spawnOrder, createdAt: now, body};
  }

  #record(id, kind, now) {
    this.#commands.push({commandId: id, kind, at: now});
    this.#commandIds.add(id);
    this.#nextSpawnOrder++;
    this.#lastCommandAt = now;
  }

  summon({coins, now, commandId: id}) {
    const rejected = this.#checkCommand(id, now);
    if (rejected) return {accepted: false, reason: rejected};
    integer(coins, 'coins');
    const free = Array.from({length: this.#capacity}, (_, slot) => slot).filter(slot => !this.#units.has(slot));
    if (!free.length) return {accepted: false, reason: 'full'};
    const cost = summonCost(this.#config, this.#summonCount + 1);
    if (coins < cost) return {accepted: false, reason: 'insufficient_coins'};
    const guaranteed = this.#misses >= this.#runConfig.summon.pity_miss_limit;
    const diverseSecond = this.#summonCount === 1;
    const plan = guaranteed ? {reason:'pity'} : diverseSecond ? {reason:'diversity'} : this.#mergeDrawPlan(free.length);
    const god = guaranteed ? this.#preference : plan.forced ?? this.#pickGod(diverseSecond ? this.#firstSummonGod : null,plan);
    const slot = free[Math.floor(this.#random() * free.length)];
    const capacityBefore = this.#capacity;
    const canGrow = capacityBefore < this.#config.rules.max_capacity;
    const grows = canGrow && this.#random() < this.#runConfig.summon.capacity_growth_probability;
    const unit = this.#createUnit(god, 1, slot, now);
    this.#units.set(slot, unit);
    if (this.#summonCount === 0) this.#firstSummonGod = god;
    this.#summonCount++;
    this.#misses = god === this.#preference ? 0 : this.#misses + 1;
    // D344: keep the original draw. Only rescue a still-full, unmergeable
    // board after placing this summon. Neither route spends an ad receipt.
    const autoOpened = canGrow && !grows && this.#units.size === capacityBefore
      && !this.#mergeOptions().hasPair;
    if (grows || autoOpened) this.#capacity++;
    this.#record(id, 'summon', now);
    return {accepted: true, cost, unit: this.#view(unit), capacityBefore,
      capacityAfter: this.#capacity, autoOpened, guaranteed, diversityProtected: diverseSecond, pityMisses: this.#misses,
      mergeProtection:plan.reason};
  }

  /** Local expansion receipt; separate from summon/merge identity and unit conservation. */
  expand({receiptId, now}) {
    commandId(receiptId);time(now,'expansion time');
    if (this.#expansions.some(item=>item.receiptId===receiptId)) return {accepted:false,reason:'duplicate_receipt'};
    if (this.expansionUsed) return {accepted:false,reason:'expansion-used'};
    if (now < this.#lastCommandAt || now < (this.#expansions.at(-1)?.at ?? 0)
      || [...this.#units.values()].some(unit => unit.body.now > now)) {
      return {accepted:false,reason:'time_before_current_state'};
    }
    if (this.#units.size!==this.#capacity) return {accepted:false,reason:'not-full'};
    if (this.#capacity>=this.#config.rules.max_capacity) return {accepted:false,reason:'capacity-max'};
    const before=this.#capacity;
    const amount=this.#config.rules.rewarded_expansion_slots ?? 2;
    integer(amount,'rewarded_expansion_slots',1);
    this.#capacity=Math.min(this.#config.rules.max_capacity,before+amount);
    this.#expansions.push({receiptId,at:now,before,after:this.#capacity});
    return {accepted:true,capacityBefore:before,capacityAfter:this.#capacity,gain:this.#capacity-before};
  }

  merge({sourceSlot, targetSlot, now, commandId: id}) {
    const rejected = this.#checkCommand(id, now);
    if (rejected) return {accepted: false, reason: rejected};
    if (!Number.isInteger(sourceSlot) || !Number.isInteger(targetSlot)
      || sourceSlot < 0 || targetSlot < 0 || sourceSlot >= this.#capacity || targetSlot >= this.#capacity) {
      return {accepted: false, reason: 'invalid_slot'};
    }
    if (sourceSlot === targetSlot) return {accepted: false, reason: 'same_slot'};
    const source = this.#units.get(sourceSlot), target = this.#units.get(targetSlot);
    if (!source) return {accepted: false, reason: 'empty_source'};
    if (!target) return {accepted: false, reason: 'empty_target'};
    if (source.god !== target.god) return {accepted: false, reason: 'different_gods'};
    if (source.tier !== target.tier) return {accepted: false, reason: 'different_tiers'};
    if (target.tier >= this.#config.rules.max_merge_tier) return {accepted: false, reason: 'max_tier'};
    const unit = this.#createUnit(target.god, target.tier + 1, targetSlot, now, target);
    this.#units.delete(sourceSlot);
    this.#units.set(targetSlot, unit);
    this.#record(id, 'merge', now);
    // Both old identities retire. Cancel only their unstarted actions; emitted
    // projectiles/areas remain owned by the session and must not be removed.
    return {accepted: true, unit: this.#view(unit), sourceId: source.id, targetId: target.id,
      cancelledUnstartedUnitIds: [source.id, target.id]};
  }

  snapshot() {
    return {version: 1, preference: this.#preference, capacity: this.#capacity,
      summonCount: this.#summonCount, pityMisses: this.#misses, nextSpawnOrder: this.#nextSpawnOrder,
      firstSummonGod:this.#firstSummonGod, expansions:copy(this.#expansions),
      lastCommandAt: this.#lastCommandAt, units: this.units, commands: copy(this.#commands)};
  }

  /** Restores roster state only; never duplicates, advances or resets the supplied session RNG. */
  static restore(saved, {config, runConfig, rng}) {
    if (!saved || saved.version !== 1) throw new TypeError('Unsupported roster snapshot');
    const roster = new Roster({config, runConfig, rng, preference: saved.preference});
    integer(saved.capacity, 'saved capacity', config.rules.initial_capacity);
    integer(saved.summonCount, 'saved summonCount');
    integer(saved.pityMisses, 'saved pityMisses');
    integer(saved.nextSpawnOrder, 'saved nextSpawnOrder', 1);
    time(saved.lastCommandAt, 'saved lastCommandAt');
    const expansions=saved.expansions ?? [];
    if (!Array.isArray(expansions) || expansions.length > 1) throw new TypeError('Invalid expansion receipts: one success per run');
    const receipts=new Set();let expanded=0,previousExpansionTime=0,previousExpansionCapacity=config.rules.initial_capacity;
    for(const entry of expansions){
      commandId(entry.receiptId);time(entry.at,'saved expansion time');
      integer(entry.before,'saved expansion before',config.rules.initial_capacity);integer(entry.after,'saved expansion after',1);
      if(receipts.has(entry.receiptId)||entry.at<previousExpansionTime||entry.before<previousExpansionCapacity||entry.after<=entry.before||entry.after>saved.capacity||entry.after>config.rules.max_capacity
        ||entry.after!==Math.min(config.rules.max_capacity,entry.before+(config.rules.rewarded_expansion_slots??2)))throw new TypeError('Invalid expansion receipt');
      receipts.add(entry.receiptId);expanded+=entry.after-entry.before;previousExpansionTime=entry.at;previousExpansionCapacity=entry.after;
    }
    if (saved.capacity > config.rules.max_capacity || saved.capacity < config.rules.initial_capacity + expanded
      || saved.capacity > config.rules.initial_capacity + saved.summonCount + expanded
      || saved.pityMisses > runConfig.summon.pity_miss_limit || saved.pityMisses > saved.summonCount
      || !Array.isArray(saved.units) || !Array.isArray(saved.commands)) throw new RangeError('Invalid roster counters');
    if (saved.units.length > saved.capacity || saved.commands.length + 1 !== saved.nextSpawnOrder) {
      throw new RangeError('Roster generation counters disagree');
    }
    let summons = 0, previousTime = 0;
    for (const command of saved.commands) {
      commandId(command.commandId);
      time(command.at, 'saved command time');
      if (command.at < previousTime || command.at > saved.lastCommandAt || roster.#commandIds.has(command.commandId)) {
        throw new TypeError('Invalid saved command ordering or duplicate ID');
      }
      if (!['summon', 'merge'].includes(command.kind)) throw new TypeError('Invalid saved command kind');
      if (command.kind === 'summon') summons++;
      previousTime = command.at;
      roster.#commandIds.add(command.commandId);
    }
    if (summons !== saved.summonCount || saved.units.length !== 2 * summons - saved.commands.length
      || previousTime !== saved.lastCommandAt) throw new TypeError('Roster command history disagrees with state');
    const identities = new Set();
    let representedSummons = 0n;
    for (const data of saved.units) {
      integer(data.slot, 'saved unit slot');
      integer(data.tier, 'saved unit tier', 1);
      integer(data.spawnOrder, 'saved unit spawnOrder', 1);
      time(data.createdAt, 'saved unit createdAt');
      if (data.slot >= saved.capacity || data.tier > config.rules.max_merge_tier
        || !GODS.includes(data.god) || data.spawnOrder >= saved.nextSpawnOrder
        || data.id !== `unit:${data.spawnOrder}` || identities.has(data.id) || roster.#units.has(data.slot)
        || data.createdAt > saved.lastCommandAt) throw new TypeError('Invalid saved unit');
      const body = ReadinessSlot.restore(data.bodyReadiness);
      if (body.id !== `${data.id}:body` || body.now < data.createdAt) throw new TypeError('Invalid saved unit clock');
      identities.add(data.id);
      representedSummons += 1n << BigInt(data.tier - 1);
      roster.#units.set(data.slot, {id: data.id, god: data.god, tier: data.tier, slot: data.slot,
        spawnOrder: data.spawnOrder, createdAt: data.createdAt, body});
    }
    if (representedSummons !== BigInt(saved.summonCount)) throw new TypeError('Saved unit tiers do not conserve successful summons');
    roster.#capacity = saved.capacity;
    roster.#summonCount = saved.summonCount;
    const first = Object.hasOwn(saved,'firstSummonGod') ? saved.firstSummonGod : saved.units.find(u=>u.spawnOrder===1)?.god ?? null;
    if (saved.summonCount===0 ? first!==null : first!==null&&!GODS.includes(first)) throw new TypeError('Invalid first summon history');
    if(saved.summonCount===1 && (!first || !saved.units.some(u=>u.god===first)))throw new TypeError('Missing first summon history');
    roster.#firstSummonGod=first;roster.#expansions=copy(expansions);
    roster.#misses = saved.pityMisses;
    roster.#nextSpawnOrder = saved.nextSpawnOrder;
    roster.#lastCommandAt = saved.lastCommandAt;
    roster.#commands = copy(saved.commands);
    return roster;
  }
}
