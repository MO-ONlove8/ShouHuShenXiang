// PROTOTYPE - NOT FOR PRODUCTION
// Read-only presentation values from the same configuration objects used by the live runtime.

const level = (core, rank) => core?.levels?.find(row => row.level === rank) ?? {};
const valid = values => values && Object.values(values).every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0);

function normalValues(id, player) {
  const god = id.split('_')[0], body = player?.gods?.[god]?.body ?? {};
  const n = player?.normal_cards?.[id] ?? {}, all = player?.normal_cards ?? {};
  if (id.endsWith('_attack')) return {attackMultiplier:n.attack_multiplier};
  switch (id) {
    case 'team_critical': return {criticalBonusBp:player.critical?.team_bonus_bp};
    case 'wind_enlarge': return {scale:n.visual_scale, oldRadius:body.spread_radius_u, radius:n.spread_radius_u, targets:body.spread_targets};
    case 'wind_multi': return {count:n.projectiles, primary:n.primary_coefficient, basePrimary:body.primary_coefficient,
      spread:n.spread_coefficient, targets:body.spread_targets};
    case 'thunder_5': case 'thunder_7': return {oldTargets:id === 'thunder_5' ? body.chain_targets : all.thunder_5?.chain_targets,
      targets:n.chain_targets, primary:body.primary_coefficient, secondary:body.chain_coefficient,
      dualMultiplier:all.thunder_dual?.multitarget_damage_multiplier};
    case 'thunder_dual': return {count:n.chains, multiplier:n.multitarget_damage_multiplier, primary:body.primary_coefficient,
      secondary:body.chain_coefficient, targets:body.chain_targets, targets5:all.thunder_5?.chain_targets, targets7:all.thunder_7?.chain_targets};
    case 'fire_speed': return {frequency:n.frequency_multiplier, interval:body.interval_s};
    case 'fire_dual': return {count:n.projectiles, primary:n.coefficient, basePrimary:body.coefficient, radius:body.radius_u};
    case 'ice_pierce': return {extra:n.additional_targets, multiplier:n.damage_multiplier, primary:body.coefficient,
      dualPiercing:all.ice_dual?.piercing_coefficient};
    case 'ice_dual': return {count:n.projectiles, primary:n.primary_coefficient, basePrimary:body.coefficient, piercing:n.piercing_coefficient};
    default: return null;
  }
}

function coreValues(card, player, actor) {
  const rank = card.level, core = player?.gods?.[card.unit_type]?.core;
  if (![1,2].includes(rank) || !core) return null;
  const current = level(core, rank), previous = level(core, 1), common = {cooldown:core.cooldown_s};
  switch (card.unit_type) {
    case 'wind': return {...common, tick:core.tick_interval_s, coefficient:core.coefficient, targets:core.target_limit,
      radius:current.radius_u, duration:current.duration_s, oldRadius:previous.radius_u, oldDuration:previous.duration_s};
    case 'thunder': return {...common, count:core.tick_times_s?.length, coefficient:current.coefficient,
      radius:current.radius_u, oldCoefficient:previous.coefficient, oldRadius:previous.radius_u};
    case 'water': {
      // ActorSystem is authoritative for pet health, attacks, lifetime and tail behavior.
      const pet = actor?.pet ?? {}, now = pet.levels?.[rank] ?? {}, before = pet.levels?.[1] ?? {};
      return {...common, hp:now.hp, coefficient:now.attack_factor, oldHp:before.hp, oldCoefficient:before.attack_factor,
        interval:pet.interval, lifetime:pet.lifetime, tail:pet.tail_duration, targets:actor?.enemy_pet?.claim_capacity};
    }
    case 'fire': return {...common, coefficient:current.coefficient, width:current.width_u,
      oldCoefficient:previous.coefficient, oldWidth:previous.width_u};
    case 'ice': return {...common, coefficient:current.coefficient, oldCoefficient:previous.coefficient,
      ballWidth:current.ball_width_u, phoenixWidth:current.phoenix_width_u,
      oldBallWidth:previous.ball_width_u, oldPhoenixWidth:previous.phoenix_width_u};
    default: return null;
  }
}

/** Compact numeric data only: no DOM, strings, state mutation, or replacement combat formulas. */
export function cardValues(card, playerConfig, actorConfig) {
  if (!card?.id || !playerConfig) return null;
  const values = card.kind === 'core' ? coreValues(card, playerConfig, actorConfig) : normalValues(card.id, playerConfig);
  if (!valid(values) || ('basePrimary' in values && values.basePrimary === 0)
    || ('frequency' in values && values.frequency === 0)) return null;
  return values;
}
