// PROTOTYPE - NOT FOR PRODUCTION
// Localized card copy; numeric data comes exclusively from each candidate's read-only stats.

const unavailable = '数值暂未载入';
const format = value => {
  if (!Number.isFinite(value)) throw new TypeError('Invalid displayed numeric value');
  return Number(value.toFixed(2)).toLocaleString('zh-CN', {maximumFractionDigits:2});
};

function normalDescription(card, value) {
  const n = key => value(key), f = key => format(n(key)), pct = key => format(n(key)*100);
  const drop = () => format((1-n('primary')/n('basePrimary'))*100);
  if (card.id.endsWith('_attack')) return `攻击力+${format((n('attackMultiplier')-1)*100)}%`;
  switch (card.id) {
    case 'team_critical': return `全队暴击率 +${format(n('criticalBonusBp')/100)} 个百分点`;
    case 'wind_enlarge': return `风刃大小+${format((n('scale')-1)*100)}%，扩散范围扩大`;
    case 'wind_multi': return `风刃数量+${format(n('count')-1)}，风刃伤害-${drop()}%`;
    case 'thunder_5': case 'thunder_7': return `雷链目标+${format(n('targets')-n('oldTargets'))}`;
    case 'thunder_dual': return `多敌时雷链数量+${format(n('count')-1)}，雷链伤害-${format((1-n('multiplier'))*100)}%`;
    case 'fire_speed': return `普攻频率+${format((n('frequency')-1)*100)}%`;
    case 'fire_dual': return `火球数量+${format(n('count')-1)}，火球伤害-${drop()}%`;
    case 'ice_pierce': return `额外穿透${f('extra')}名敌人，穿透伤害为首击${pct('multiplier')}%`;
    case 'ice_dual': return `冰锥数量+${format(n('count')-1)}，冰锥伤害-${drop()}%`;
    default: return unavailable;
  }
}

function coreDescription(card, value) {
  const f = key => format(value(key)), pct = key => format(value(key)*100), upgraded = card.level === 2;
  switch (card.unit_type) {
    case 'wind': return upgraded
      ? `持续${f('oldDuration')}→${f('duration')}秒，范围扩大`
      : `每${f('tick')}秒造成${pct('coefficient')}%攻击力伤害\n持续${f('duration')}秒`;
    case 'thunder': return upgraded
      ? `每击伤害${pct('oldCoefficient')}%→${pct('coefficient')}%攻击力\n范围扩大`
      : `连续${f('count')}击，每击${pct('coefficient')}%攻击力`;
    case 'water': return upgraded
      ? `生命${f('oldHp')}→${f('hp')}，每击伤害${pct('oldCoefficient')}%→${pct('coefficient')}%召唤时攻击力\n归零后最多继续${f('tail')}秒，不超原寿命`
      : `灵宠生命${f('hp')}\n每击${pct('coefficient')}%召唤时攻击力`;
    case 'fire': return upgraded
      ? `沿途伤害${pct('oldCoefficient')}%→${pct('coefficient')}%攻击力\n范围扩大`
      : `沿途每敌${pct('coefficient')}%攻击力`;
    case 'ice': return upgraded
      ? `沿途伤害${pct('oldCoefficient')}%→${pct('coefficient')}%攻击力\n冰球与凤凰范围扩大`
      : `沿途每敌${pct('coefficient')}%攻击力`;
    default: return unavailable;
  }
}

/** Plain text for visible descriptions and ARIA; never invents defaults when values are missing. */
export function cardDescription(card) {
  if (!card?.stats || !card.id) return unavailable;
  const value = key => {
    const result = card.stats[key];
    if (typeof result !== 'number' || !Number.isFinite(result) || result < 0) throw new TypeError('Missing card presentation value');
    return result;
  };
  try { return card.kind === 'core' ? coreDescription(card, value) : normalDescription(card, value); }
  catch { return unavailable; }
}
