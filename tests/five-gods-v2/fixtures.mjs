// PROTOTYPE - NOT FOR PRODUCTION
// Small controlled inputs; these are not g1 enemy/buff coverage.
export function smallConfig() {
  const gods = Object.fromEntries(['wind', 'thunder', 'water', 'fire', 'ice'].map(name => [name, {
    attack_interval_s: 1.5, projectile_speed_u_s: 100,
  }]));
  const resistances = Object.fromEntries(Object.keys(gods).map(name => [name, 0.1]));
  return {
    schema_version: 1,
    rules: {
      initial_coins: 45, initial_capacity: 5, max_capacity: 14, max_merge_tier: 5,
      original_enemy_count: 2, summon_first_cost: 10, summon_cost_step: 5, summon_cost_band: 6,
      xp_curve_offset: 5, xp_per_original_enemy: 1, base_attack: 10, wall_hp: 3000,
      world_width_u: 100, spawn_wall_distance_u: 100, wave_interval_s: 50,
      ice_piercing_half_width_u: 0.6, merge_multipliers: [1, 2, 3.52, 5.4208, 7.155456],
    }, gods,
    enemies: { unit: { health: 100, reward_gold: 25, resistances } },
    waves: [{ wave: 1, boss: null, batches: [{ at_s: 0, enemies: ['unit'] }, { at_s: 6.25, enemies: ['unit'] }] }],
  };
}

export function ledgerOptions(overrides = {}) {
  return {
    plan: [{ id: 'enemy1', birthOrder: 1, health: 250, rewardGold: 25, position: { x: 0, y: 10 } }],
    initialCoins: 45, wallHp: 3000, xpPerEnemy: 1, xpCurveOffset: 5, curtainDamageFactor: 0.5,
    ...overrides,
  };
}
