// M3-B3. design/daily-buff-execution-rules.md §§1–4.
// Bundled beside BattleRuntime by tools/m3/daily.cjs. The simulation supplies
// the RNG, the clock and combat events. No wall time or renderer dependencies.
export function canHasten(record) {
  return !!record && (record.innate.remaining > 0 || (record.core?.remaining ?? 0) > 0);
}

export function hasDailyTarget(itemId, target) {
  return target.alive && target.attackable !== false && target.inBattlefield !== false &&
    (itemId !== 'A06' || (!target.statusImmune && !target.immuneStatuses?.includes('slow')));
}

export function applyDailyCast(runtime, item, targetId) {
  if (item.id === 'A04') {
    const record = runtime.abilities.records.get(targetId);
    record.blessings = (record.blessings ?? 0) + 1;
  } else if (item.id === 'A05') {
    const record = runtime.abilities.records.get(targetId);
    record.innate.reduceRemaining(item.remaining_factor, runtime.now);
    record.core?.reduceRemaining(item.remaining_factor, runtime.now);
  } else if (item.id === 'A06') {
    for (const target of runtime.activeTargets) {
      if (!hasDailyTarget(item.id, target)) continue;
      runtime.elements.applyStatus({...target, kind:'slow', at:runtime.now, source:item.id,
        strength:target.boss ? item.boss_slow : item.slow, duration:item.duration_s});
    }
    runtime.invalidateMotion();
  } else if (item.id === 'A07') {
    for (const target of runtime.activeTargets) {
      if (!hasDailyTarget(item.id, target)) continue;
      const enemy = runtime.actors.enemies.get(target.originalId);
      if (enemy?.alive) enemy.weakened = {life:target.lifeSegmentId,
        expiresAt:runtime.now + item.duration_s, factor:item.damage_multiplier};
    }
  }
}

// P10 is an environment overlay. The single discrete slow slot stays untouched.
export class DailyGround {
  constructor(spec, rng, saved) {
    this.spec = spec;
    this.rng = rng;
    this.zone = saved?.zone ?? null;
    this.ready = saved?.ready ?? false;
  }
  snapshot() { return {zone:this.zone, ready:this.ready, rng:this.rng.snapshot()}; }
  schedule(runtime) {
    runtime.schedule({time:runtime.now + this.spec.interval_s, stage:'S2', order:[0,2], data:{kind:'P10'}});
  }
  attempt(runtime) {
    if (!this.ready) return;
    const candidates = runtime.activeTargets.filter(target => hasDailyTarget('P10', target));
    if (!candidates.length) return;
    const target = candidates[Math.floor(this.rng.next() * candidates.length)];
    this.zone = {center:{...target.position}, radius:this.spec.radius_u,
      bornAt:runtime.now, expiresAt:runtime.now + this.spec.duration_s};
    this.ready = false;
    runtime.invalidateMotion();
    runtime.schedule({time:this.zone.expiresAt, stage:'S0', order:[0], data:{kind:'P10-end'}});
    this.schedule(runtime);
  }
  slow(position, now) {
    const zone = this.zone;
    if (!zone || !position || now >= zone.expiresAt) return 0;
    const dx = zone.center.x - position.x, dy = zone.center.y - position.y;
    return dx*dx + dy*dy <= zone.radius*zone.radius ? this.spec.slow : 0;
  }
}
