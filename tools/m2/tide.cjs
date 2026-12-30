// 2026-12-30, live combat revision. Extend the verified T1 sources in memory.
// The generated client and the replay worker share these checked substitutions.
const assert=require('node:assert/strict');

module.exports=function tide(file,source){
    function swap(before,after){
        assert.equal(source.split(before).length,2,file+' missing or ambiguous: '+before);
        source=source.replace(before,()=>after);
    }
    if(file==='core/actors.mjs'){
        // At the pet's claim or pursuit boundary a predicted delta can advance
        // the clock by one ULP but leave both positions bitwise unchanged.
        // Use the existing time epsilon for convergence, not a larger radius.
        swap('this.config.enemy_pet.claim_range);\n        if (delta > 0) add(after(delta));',
             'this.config.enemy_pet.claim_range);\n        if (delta > 0) add(after(this.convergePetContacts ? Math.max(delta, TIME_EPS) : delta));');
        swap('if (delta > 0) add(after(delta));',
             'if (delta > 0) add(after(this.convergePetContacts && motion.target.id !== undefined ? Math.max(delta, TIME_EPS) : delta));');
    }
    if(file==='core/combat.mjs'){
        // A restored historical run keeps its original contact timestamps.
        swap('    this.session.attachCombat(this);',`    this.actors.convergePetContacts = runtimeConfig.engineering.converge_pet_contacts;
    this.session.attachCombat(this);`);
        swap('    battle.elements = ElementState.restore(',`    battle.actors.convergePetContacts = state.runtimeConfig.engineering.converge_pet_contacts;
    battle.elements = ElementState.restore(`);
        // An attack order is global and includes cancelled windups. Spend the
        // pulse on an accepted claw hit, then save the flag on that pet alone.
        swap('if (target) this.hit({attackId: `pet:', 'const claw = target && this.hit({attackId: `pet:');
        swap('sourceAttack: pet?.attackSnapshot ?? 0, criticalSnapshot: pet});',`sourceAttack: pet?.attackSnapshot ?? 0, criticalSnapshot: pet});
          const radius = this.#player.gods.water.core.tide_radius_u;
          if (claw?.accepted && pet && !pet.tideSpent && radius > 0) {
            pet.tideSpent = true;
            const center = copy(pet.position), targetIds = [];
            if (claw.elementAllowed) targetIds.push(event.targetId);
            // The claw already supplied water to the primary target. Applying
            // it twice would leave water after vaporize or cause a second reaction.
            for (const other of this.area(center, radius)) {
              if (other.originalId === event.targetId) continue;
              const result = this.hit({attackId: 'pet-tide:' + pet.id, element: 'water', target: other,
                rawDamage: 0, damageOnce: true, segmentId: 'tide', sourceId: pet.sourceId, sourceAttack: pet.attackSnapshot});
              if (result.accepted && result.elementAllowed) targetIds.push(other.originalId);
            }
            this.log({kind: 'pet-tide', petId: pet.id, center, radius, targetIds});
          }`);
    }
    if(file==='core/abilities.mjs'){
        // The outer band is motion only. Keep damage, elemental spread and
        // fire conversion on the original inner circle and its own five IDs.
        swap('      const tickTimes = [];',`      if (level.pull_radius_u > 0) {
        instance.pullRadius = level.pull_radius_u;
        instance.pullEndsAt = now + level.duration_s;
        instance.pullTargetIds = [];
      }
      const tickTimes = [];`);
        swap('endAt: now + spec.duration_s,','endAt: Math.min(instance.pullEndsAt ?? Infinity, now + spec.duration_s),');
        swap('    this._updatePulls(now);\n  }\n  _updatePulls(now) {',`    if (!instance.pullRadius) this._updatePulls(now);
  }
  _gather(instance, time, limit) {
    if (time >= instance.pullEndsAt) return;
    const used = instance.pullTargetIds;
    if (used.length >= limit) return;
    const before = used.length;
    for (const target of this.runtime.area(instance.center, instance.pullRadius)) {
      if (used.includes(target.originalId)) continue;
      used.push(target.originalId);
      this._beginPull(instance, target, time);
      if (used.length === limit) break;
    }
    if (used.length !== before) this._updatePulls(time);
  }
  _updatePulls(now) {`);
        swap('if (fresh && result.accepted && result.postStateEligible) this._beginPull(instance, target, time);',
             'if (!instance.pullRadius && fresh && result.accepted && result.postStateEligible) this._beginPull(instance, target, time);');
        swap('    if (source && !this.stopped) this._spread(',`    if (instance.pullRadius && !this.stopped) this._gather(instance, time, spec.target_limit);
    if (source && !this.stopped) this._spread(`);
        // Sample the current living group at most once per simulation step,
        // never rebuilding the history of the whole wave for each moving unit.
        swap('    for (const [targetId, windows] of grouped) {\n      const target = this._target({originalId: targetId, lifeSegmentId: windows[0].lifeSegmentId});\n      if (!target || this.pullOwners.has(targetId)) continue;',`    let live;
    const travel = this.config.gods.wind.core.pull.min_travel_s;
    for (const [targetId, windows] of grouped) {
      if (this.pullOwners.has(targetId)) continue;
      const target = travel ? (live ??= this.runtime.activeTargets).find(t => t.originalId === targetId && isAttackableTarget(t))
                            : this._target({originalId: targetId, lifeSegmentId: windows[0].lifeSegmentId});
      if (!target) continue;`);
        // No pull toward the wall. Enemy movement can naturally carry a target
        // across the eye. Stretch small corrections instead of rapid oscillation.
        swap('        const vector = {x: window.center.x',`        if (travel && window.lifeSegmentId !== target.lifeSegmentId) continue;
        const vector = {x: window.center.x`);
        swap('        const scale = amount / length, duration = amount / window.speed;',`        if (travel && amount < 1e-7) continue;
        const scale = amount / length;
        const duration = travel ? Math.min(window.endAt-now, Math.max(travel, amount/window.speed)) : amount/window.speed;`);
    }
    return source;
};
