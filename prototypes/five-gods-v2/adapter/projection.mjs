// PROTOTYPE - NOT FOR PRODUCTION
// Read-only H3 presentation projection. Logical geometry remains owned by H2.
import { summonCost, xpThreshold } from '../core/rules.mjs';
import { cardValues } from './card-values.mjs';

const copy = value => structuredClone(value);

/** Strip accumulated instance history before crossing the worker boundary. */
export class BattleProjection {
  constructor() { this.previousHp = new Map(); this.effects = []; this.traceCursor=0; }

  effect(effect, now) {
    this.effects.push({ ...effect, at: now, duration: .24 });
  }

  frame(battle, { generation, revision, runId, rosterMeta, config, cards }) {
    const session = battle.session, now = session.now, totals = session.totals;
    const targets = battle.targets, byId = new Map(targets.map(t => [t.originalId, t]));
    const trace=session.traceSince(this.traceCursor);
    for(const entry of trace.entries){
      if(entry.action!=='combat')continue;
      if(entry.kind==='overload-explosion'){
        this.effects.push({kind:'overload',position:copy(entry.center),radius:entry.radius,at:entry.at,duration:.3,element:entry.element});
      }else if(entry.kind==='resolved-hit'&&entry.critical&&entry.hpLoss>0){
        // A per-target HP delta may combine several hits. D340 labels only this resolved hit.
        const target=byId.get(entry.targetId);
        if(target)this.effects.push({kind:'critical',position:copy(target.position),boss:target.boss,
          hpLoss:entry.hpLoss,at:entry.at,duration:.55});
      }
    }
    this.traceCursor=trace.nextCursor;
    const enemies = [];
    for (const target of targets) {
      const prior = this.previousHp.get(target.originalId);
      if (prior !== undefined && prior > target.hp) this.effect({kind: target.alive ? 'hit' : 'death', position: copy(target.position)}, now);
      this.previousHp.set(target.originalId, target.hp);
      if (!target.alive && !target.downed) continue;
      const actor = battle.actors.enemies.get(target.originalId);
      const state = battle.elements.stateFor(target.originalId, now);
      enemies.push({originalId: target.originalId, lifeSegmentId: target.lifeSegmentId,
        type: target.type, boss: target.boss, hp: target.hp, maxHp: target.maxHp,
        position: copy(target.position), downed: target.downed,
        attachment: state.attachment?.element ?? null, frozen: state.frozen,
        slow: state.slow?.strength ?? 0, resistanceReduction: state.resistanceReduction,
        phase: actor?.phase ?? null, guarding: actor?.guarding ?? false,
        windup: actor?.windup ? copy(actor.windup) : null});
    }
    const units = session.units.map(unit => {
      const record = battle.abilities.records.get(unit.id);
      return {...unit, innateReadiness: record?.innate.snapshot() ?? null,
        coreReadiness: record?.core?.snapshot() ?? null, buff: copy(record?.buff ?? null)};
    });
    const fields = battle.field.instances, materials = battle.book.instances;
    const materialById = new Map(materials.map(instance => [instance.id, instance]));
    const projectiles = fields.filter(p => p.endedAt === null).map(p => ({
      id: p.id, kind: p.kind, position: p.position, facing: p.facing ?? p.direction,
      direction: p.direction, halfWidth: p.halfWidth, bornAt: p.bornAt, metadata: p.metadata,
      synergy: p.kind === 'phoenix' && materialById.get(p.id)?.success ? 'thunder_phoenix' : null,
    }));
    for (const p of battle.actors.projectiles.values()) {
      let position = copy(p.position);
      if (p.kind === 'wall') {
        const progress = Math.min(1, Math.max(0, (now - p.bornAt) / (p.arrivesAt - p.bornAt || 1)));
        position.y *= 1 - progress;
      }
      projectiles.push({id: p.id, kind: `enemy_${p.kind}`, position, bornAt: p.bornAt});
    }
    const zones = [];
    for (const instance of materials) {
      if (now < instance.bornAt || now > instance.endAt) continue;
      const ability = battle.abilities.instances.get(instance.id);
      if (instance.kind === 'vortex') zones.push({id: instance.id, kind: instance.fire ? 'fire_vortex' : 'vortex', center: instance.center,
        radius: instance.radius, bornAt: instance.bornAt, endAt: instance.endAt});
      if (instance.kind === 'thunder' && ability?.center) zones.push({id: instance.id, kind: 'thunder', center: ability.center,
        radius: ability.radius, bornAt: instance.bornAt, endAt: instance.endAt, strikeTimes: instance.strikeTimes});
    }
    for (const instance of battle.abilities.instances.values()) {
      if (instance.role !== 'innate' || instance.bornAt > now) continue;
      const age = now - instance.bornAt, spec = battle.abilities.config.gods?.[instance.god]?.innate;
      if (instance.god === 'ice' && age < .35 && instance.center) zones.push({id: instance.id, kind: 'frost_warning', center: instance.center,
        radius: spec?.radius_u ?? 6, bornAt: instance.bornAt, endAt: instance.bornAt + .35});
      if (instance.god === 'thunder' && age < .25) {
        const target = byId.get(instance.lock?.originalId);
        if (target?.alive && target.lifeSegmentId === instance.lock.lifeSegmentId) zones.push({id: instance.id, kind: 'focused_warning', center: target.position,
          radius: 1.5, bornAt: instance.bornAt, endAt: instance.bornAt + .25});
      }
      if (instance.god === 'fire' && age <= .25 && instance.origin && instance.direction) zones.push({id: instance.id, kind: 'fire_beam',
        origin: instance.origin, direction: instance.direction, halfWidth: 2.5, bornAt: instance.bornAt, endAt: instance.bornAt + .25});
    }
    const choiceState = session.choiceState, head = choiceState.entries[0];
    const catalogue = new Map(cards.cards.map(card => [card.id, card]));
    const choice = choiceState.opened && head ? {
      id: head.id, generated: head.generated,
      candidates: head.slots.flatMap((id, slotIndex) => id ? [{...catalogue.get(id), slotIndex,
        stats:cardValues(catalogue.get(id), battle.abilities.config, battle.actors.config)}] : []),
      refreshCount:head.refreshCount, refreshReason:head.refreshReason,
      invalidatedIds:[...(head.invalidatedIds??[])],
      selected: [...head.selected], locked: [...head.locked], refreshUsed: head.refreshUsed,
      refreshEntitled: head.refreshEntitled, doubleEntitled: head.doubleEntitled,
    } : null;
    this.effects = this.effects.filter(effect => now - effect.at <= effect.duration);
    // H3's six transient effects include hit numbers. Preserve reaction footprints first.
    const reactions=this.effects.filter(effect=>effect.kind==='overload');
    const critical=this.effects.filter(effect=>effect.kind==='critical');
    const generic=this.effects.filter(effect=>effect.kind!=='overload'&&effect.kind!=='critical');
    this.effects=[...generic,...critical,...reactions].slice(-6);
    const criticalProfiles=session.paused&&!choice ? Object.fromEntries(
      Object.keys(battle.abilities.config.gods).map(god=>[god,battle.criticalProfile(god)])) : null;
    const k = totals.choices + 1, previous = totals.choices > 0 ? xpThreshold(config,totals.choices) : 0;
    return {generation, revision, runId, phase: session.result ? 'result' : choice ? 'choices' : session.paused ? 'paused' : 'battle',
      now, paused: session.paused, pauseReason: session.pauseReason, result: session.result,
      wall: {hp: totals.wallHp, maxHp: config.rules.wall_hp}, coins: totals.coins, xp: totals.xp, kills: totals.kills,
      xpPrevious: previous, xpTarget: xpThreshold(config,k),
      wave: {index: session.waveStarts.length, total: config.waves.length},
      roster: {...rosterMeta, expansionUsed:session.expansionUsed, nextCost: summonCost(config, rosterMeta.summonCount + 1), units},
      progression: session.progression, pendingChoices: session.pendingChoices, choice, criticalProfiles,
      world: {width: config.rules.world_width_u, height: config.rules.spawn_wall_distance_u},
      enemies, pets: battle.actors.activePets(), projectiles, zones, fx: copy(this.effects)};
  }
}
