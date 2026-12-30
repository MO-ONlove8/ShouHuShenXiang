// PROTOTYPE - NOT FOR PRODUCTION
// H0 data adapter. Sources: D293, D320 and stage-wave-composition.md.
export const GOD_IDS = Object.freeze(['wind', 'thunder', 'water', 'fire', 'ice']);

export function finite(value, label, min = 0) {
  if (!Number.isFinite(value) || value < min) throw new RangeError(`${label}: invalid finite value`);
  return value;
}

export function integer(value, label, min = 0) {
  if (!Number.isSafeInteger(value) || value < min) throw new RangeError(`${label}: invalid integer`);
  return value;
}

function safeNumber(value, label) {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`${label}: unsafe integer`);
  return Number(value);
}

// D326: config stores a decimal multiplier; integer hundredths avoid floating ceil drift.
// Version-1 fixtures/same-build saves that omit the field retain the historical multiplier 1.
export function xpMultiplierHundredths(value = 1) {
  finite(value, 'xp threshold multiplier', Number.MIN_VALUE);
  const scaled = value * 100, hundredths = Math.round(scaled);
  if (!Number.isSafeInteger(hundredths) || hundredths < 1
    || Math.abs(scaled - hundredths) > Number.EPSILON * Math.max(1, Math.abs(scaled))) {
    throw new RangeError('xp threshold multiplier must have at most two decimal places');
  }
  return BigInt(hundredths);
}

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

export function validateConfig(input) {
  if (!input || input.schema_version !== 1) throw new TypeError('Unsupported battle config');
  const config = structuredClone(input);
  const r = config.rules;
  if (!r || !config.gods || !config.enemies || !Array.isArray(config.waves)) throw new TypeError('Missing config section');
  for (const key of ['initial_coins', 'initial_capacity', 'max_capacity', 'max_merge_tier', 'original_enemy_count',
    'summon_first_cost', 'summon_cost_step', 'summon_cost_band', 'xp_curve_offset', 'xp_per_original_enemy']) {
    integer(r[key], key, key === 'initial_coins' ? 0 : 1);
  }
  xpMultiplierHundredths(r.xp_threshold_multiplier);
  if (r.initial_capacity > r.max_capacity) throw new RangeError('Initial capacity exceeds max');
  for (const key of ['base_attack', 'wall_hp', 'world_width_u', 'spawn_wall_distance_u', 'wave_interval_s', 'ice_piercing_half_width_u']) {
    finite(r[key], key, Number.MIN_VALUE);
  }
  if (!Array.isArray(r.merge_multipliers) || r.merge_multipliers.length !== r.max_merge_tier) throw new RangeError('Merge tiers mismatch');
  r.merge_multipliers.forEach((n, i) => finite(n, `merge multiplier ${i}`, Number.MIN_VALUE));
  if (Object.keys(config.gods).sort().join() !== [...GOD_IDS].sort().join()) throw new RangeError('Expected five gods');
  for (const [name, god] of Object.entries(config.gods)) {
    finite(god.attack_interval_s, `${name} interval`, Number.MIN_VALUE);
    finite(god.projectile_speed_u_s, `${name} speed`, Number.MIN_VALUE);
  }
  for (const [name, enemy] of Object.entries(config.enemies)) {
    finite(enemy.health, `${name} health`, Number.MIN_VALUE);
    integer(enemy.reward_gold, `${name} gold`);
    if (!enemy.resistances || Object.keys(enemy.resistances).sort().join() !== [...GOD_IDS].sort().join()) throw new TypeError(`${name} resistances`);
    Object.values(enemy.resistances).forEach(n => {
      finite(n, `${name} resistance`);
      if (n > 1) throw new RangeError('Resistance exceeds one');
    });
  }
  if (!config.waves.length) throw new RangeError('No waves');
  let total = 0;
  config.waves.forEach((wave, wi) => {
    if (wave.wave !== wi + 1 || !Array.isArray(wave.batches) || !wave.batches.length) throw new RangeError('Invalid wave sequence');
    let previous = -1;
    for (const [bi, batch] of wave.batches.entries()) {
      finite(batch.at_s, 'batch time');
      if ((bi === 0 && batch.at_s !== 0) || batch.at_s <= previous || batch.at_s >= r.wave_interval_s) throw new RangeError('Invalid batch time');
      previous = batch.at_s;
      if (!Array.isArray(batch.enemies) || !batch.enemies.length) throw new RangeError('Empty batch');
      for (const enemy of batch.enemies) {
        if (!Object.hasOwn(config.enemies, enemy) || config.enemies[enemy].boss) throw new RangeError(`Invalid batch enemy ${enemy}`);
        total++;
      }
    }
    if (wave.boss !== null) {
      if (!Object.hasOwn(config.enemies, wave.boss) || !config.enemies[wave.boss].boss) throw new RangeError('Invalid boss');
      total++;
    }
  });
  if (total !== r.original_enemy_count) throw new RangeError('Original enemy count mismatch');
  return freeze(config);
}

export function summonCost(config, ordinal) {
  integer(ordinal, 'summon ordinal', 1);
  const first = BigInt(config.rules.summon_first_cost), step = BigInt(config.rules.summon_cost_step);
  const band = BigInt(config.rules.summon_cost_band), n = BigInt(ordinal);
  // Closed form of sum(ceil(k/band), k=2..ordinal), no ordinal-sized loop.
  const q = n / band, rem = n % band;
  const totalCeil = band * q * (q + 1n) / 2n + (q + 1n) * rem;
  return safeNumber(first + step * (totalCeil - 1n), 'summon cost');
}

export function summonSpend(config, count) {
  integer(count, 'summon count');
  const n = BigInt(count), b = BigInt(config.rules.summon_cost_band);
  const first = BigInt(config.rules.summon_first_cost), step = BigInt(config.rules.summon_cost_step);
  const q = n / b, rem = n % b;
  const sumJ = q * (q + 1n) / 2n, sumJ2 = q * (q + 1n) * (2n * q + 1n) / 6n;
  const sumCeil = b * sumJ + (q + 1n) * rem;
  const sumKCeil = b * b * (sumJ2 - sumJ) + b * (b + 1n) / 2n * sumJ +
    (q + 1n) * (rem * q * b + rem * (rem + 1n) / 2n);
  return safeNumber(n * first + step * ((n + 1n) * sumCeil - sumKCeil - n), 'summon spend');
}

export function xpThreshold(config, rank) {
  integer(rank, 'xp rank', 1);
  const n = BigInt(rank);
  const scaled = n * (n + BigInt(config.rules.xp_curve_offset)) * xpMultiplierHundredths(config.rules.xp_threshold_multiplier);
  return safeNumber((scaled + 99n) / 100n, 'xp threshold');
}

export function choiceCount(config, xp) {
  integer(xp, 'xp');
  const b = BigInt(config.rules.xp_curve_offset), amount = BigInt(xp) * 100n;
  const multiplier = xpMultiplierHundredths(config.rules.xp_threshold_multiplier);
  let low = 0n, high = amount / multiplier + 1n;
  while (high - low > 1n) {
    const mid = (low + high) / 2n;
    if (mid * (mid + b) * multiplier <= amount) low = mid; else high = mid;
  }
  return Number(low);
}

export function attackBase(config, tier, training = 0) {
  integer(tier, 'merge tier', 1);
  finite(training, 'training');
  if (tier > config.rules.max_merge_tier) throw new RangeError('Merge tier exceeds max');
  return finite((config.rules.base_attack + training) * config.rules.merge_multipliers[tier - 1], 'attack');
}

// All future spawn identities exist in the plan, but become alive only when spawned.
export function spawnPlan(config, runId) {
  if (typeof runId !== 'string' || !runId.length) throw new TypeError('Missing run id');
  let birthOrder = 0;
  return config.waves.flatMap(wave => wave.batches.flatMap((batch, bi) => {
    const rows = batch.enemies.map((type, i) => ({
      id: `${runId}:w${wave.wave}:b${bi + 1}:s${i + 1}`, wave: wave.wave, batch: bi + 1,
      type, at_s: batch.at_s, birth_order: ++birthOrder,
      x: config.rules.world_width_u * (i + 1) / (batch.enemies.length + 1),
      wall_distance: config.rules.spawn_wall_distance_u,
    }));
    if (bi === 0 && wave.boss) rows.push({
      id: `${runId}:w${wave.wave}:boss`, wave: wave.wave, batch: 1, type: wave.boss,
      at_s: 0, birth_order: ++birthOrder, x: config.rules.world_width_u / 2,
      wall_distance: config.rules.spawn_wall_distance_u,
    });
    return rows;
  }));
}

export function supplyReport(config) {
  let funds = config.rules.initial_coins, xp = 0;
  return config.waves.map(wave => {
    const ids = wave.batches.flatMap(batch => batch.enemies);
    if (wave.boss) ids.push(wave.boss);
    const gold = ids.reduce((sum, id) => sum + config.enemies[id].reward_gold, 0);
    funds += gold;
    xp += ids.length * config.rules.xp_per_original_enemy;
    let budget = 0;
    while (summonSpend(config, budget + 1) <= funds) budget++;
    return { wave: wave.wave, originals: ids.length, gold, funds, xp, choices: choiceCount(config, xp), budget };
  });
}
