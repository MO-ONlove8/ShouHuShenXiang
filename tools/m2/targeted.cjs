// D316/317/322/345. M2 build-only extensions to T1's frozen modules.
// Each replacement is scoped to one module and must match exactly once.
const assert=require('node:assert/strict');
module.exports=function targeted(file,source){
    const replace=(from,to)=>{
        assert.equal(source.split(from).length,2,file+' missing or ambiguous '+from);
        source=source.replace(from,()=>to);
    };
    if(file==='adapter/market.mjs'){
        // A client restart cannot verify a pending SDK transaction. Restore the free counter.
        replace('constructor(items,seed,now,saved=null) {','constructor(items,seed,now,saved=null,external=false) { this.external=external;');
        replace("if(head?.attempt?.status==='pending')", "if(head?.attempt && (this.external || head.attempt.status==='pending'))");
        replace("if(head?.attempt?.status==='unknown')","if(!this.external && head?.attempt?.status==='unknown')");
        replace("this.verify=outcome==='unknown'?", "this.verify=!this.external && outcome==='unknown'?");
    }
    if(file==='adapter/engine.mjs'){
        replace('savedMarket=null}', 'savedMarket=null,externalAds=false}');
        replace('shopSeed,clock(),savedMarket)', 'shopSeed,clock(),savedMarket,externalAds)');
        // Only the offline exercise can turn a simulated verification delay into a grant.
        replace('#beginCard({choiceId})','#beginCard({choiceId,external=false})');
        replace('this.cardAd={choiceId,runId:this.runId,', 'this.cardAd={choiceId,external:external===true,runId:this.runId,');
        replace("a.status='unknown';a.due??=", "a.status='unknown';if(!a.external)a.due??=");
        replace("a.status==='unknown' && now>=a.due", "!a.external && a.status==='unknown' && now>=a.due");
        replace("op:'useDaily',itemId:payload.itemId,", "op:'useDaily',itemId:payload.itemId,targetId:payload.targetId??null,targetLifeSegmentId:payload.targetLifeSegmentId??null,");
    }
    if(file==='adapter/projection.mjs'){
        replace("kind: 'fire_beam',", "kind: 'fire_beam', fireView: instance.fireView,");
        replace("import { cardValues }","import {isAttackableTarget} from '../core/geometry.mjs';\nimport { cardValues }");
        replace("enemies.push({originalId:", "enemies.push({attackable:isAttackableTarget(target),originalId:");
    }
    if(file==='core/projectiles.mjs'){
        // The first hit is final. A continuation must start inside the closed battlefield.
        replace('continueIce({projectileId, time: at, speed, halfWidth})',
            'continueIce({projectileId, time: at, speed, halfWidth, iceLaunch, pierceLimit = 1})');
        const line='item.direction = facing(item.lastIncoming, item.facing); item.origin = {...item.lastContact.point};';
        replace(line,`const {x,y}=item.lastContact.point,b=this.#bounds;
    if(x<b.minX || x>b.maxX || y<b.minY || y>b.maxY)return {accepted:false,reason:'outside_battlefield'};
    if (!Number.isSafeInteger(pierceLimit) || pierceLimit < 1) throw new RangeError('Invalid ice pierce limit');
    // At a moving interception pure pursuit can end tangent to the victim's
    // march toward the wall. Extend the ray through the impact from the
    // original firing position instead. Keep the old fallback for T1 replays.
    item.direction = facing(iceLaunch ? subtract(item.lastContact.point, iceLaunch) : item.lastIncoming, item.facing);
    if (iceLaunch) item.facing = item.direction;
    item.origin = {...item.lastContact.point};`);
        replace("item.kind = 'ice_continuation'; item.maxHits = 1;",
            "item.kind = 'ice_continuation'; item.maxHits = pierceLimit;");
    }
    if(file==='core/daily-effects.mjs'){
        replace("!item.implemented || !['A02','A08']", "!item.implemented || !['A01','A02','A03','A08']");
        replace("!daily.#equipped.get(id)?.implemented || !['A02','A08']", "!daily.#equipped.get(id)?.implemented || !['A01','A02','A03','A08']");
        replace("if (!hasGod &&", "if (id!=='A03' && !hasGod &&");
        replace("  damageMultiplier(now)", `  focusSeconds(now) {
    return this.#remaining('A03', now, this.#equipped.get('A03')?.duration_s ?? 0);
  }
  damageMultiplier(now)`);
    }
    if(file==='core/roster.mjs'){
        // A01 creates the same tier mass as merging a peer, without adding a summon.
        replace('  #units = new Map();',`  #units = new Map();
  #promotedMass = 0;
  promote(id) {
    for (const unit of this.#units.values()) {
      if (unit.id!==id || unit.tier>=this.#config.rules.max_merge_tier) continue;
      this.#promotedMass += 2 ** (unit.tier-1);
      unit.tier++;
      return true;
    }
    return false;
  }`);
        replace('summonCount: this.#summonCount, pityMisses:', '...(this.#promotedMass ? {promotedMass:this.#promotedMass} : {}), summonCount: this.#summonCount, pityMisses:');
        replace('if (representedSummons !== BigInt(saved.summonCount))',`roster.#promotedMass=saved.promotedMass ?? 0;
    integer(roster.#promotedMass,'promotedMass');
    if (representedSummons !== BigInt(saved.summonCount)+BigInt(roster.#promotedMass))`);
    }
    if(file==='core/session.mjs'){
        replace('  updateCombatTarget(id, changes) { return this.#ledger.updateTarget(id, changes); }',`  promote(command) {
    return this.isActiveDailyCommand(command) && command.itemId==='A01' && this.#roster.promote(command.targetId);
  }
  updateCombatTarget(id, changes) {
    const result=this.#ledger.updateTarget(id,changes);
    if (changes.attackable===false || changes.inBattlefield===false) this.#combat?.clearFocus(id);
    return result;
  }`);
        replace('this.#combat.checkDaily(command.itemId)', 'this.#combat.checkDaily(command.itemId,command)');
    }
    if(file==='core/combat.mjs'){
        replace('  dailyView() { return this.#daily.view(this.session.now); }',`  #focus = null;
  clearFocus(id) { if (this.#focus?.targetId===id) this.#focus=null; }
  get focus() {
    if (!this.#focus || this.#daily.focusSeconds(this.now)<=0) return null;
    return this.#focus;
  }
  dailyView() {
    const daily=this.#daily.view(this.session.now);
    const item=daily.active.find(a=>a.id==='A03');
    if (item) {
      const focus=this.focus;
      item.targetId=focus?.targetId ?? null;
      item.targetLifeSegmentId=focus?.targetLifeSegmentId ?? null;
      if (!focus) item.activeRemaining=0;
    }
    return daily;
  }`);
        replace('checkDaily(itemId) {',`checkDaily(itemId,command={}) {
    if(itemId==='A01' && !this.session.units.some(u=>u.id===command.targetId && u.tier<this.#battleConfig.rules.max_merge_tier))
      return {accepted:false,reason:'daily-no-target'};
    if(itemId==='A03' && !this.activeTargets.some(t=>isAttackableTarget(t) && t.originalId===command.targetId && t.lifeSegmentId===command.targetLifeSegmentId))
      return {accepted:false,reason:'daily-no-target'};`);
        replace('const check = this.checkDaily(itemId);','const check = this.checkDaily(itemId,command);');
        replace('    const item = this.#daily.consume(itemId,this.now);',`    if (itemId==='A01') {
      if (!this.session.promote(command)) return {accepted:false,reason:'daily-no-target'};
      this.abilities.records.get(command.targetId).reachedAt=this.now;
    }
    if (itemId==='A03') this.#focus={targetId:command.targetId,targetLifeSegmentId:command.targetLifeSegmentId};
    const item = this.#daily.consume(itemId,this.now);`);
        replace('this.actors.onEnemyDeath(latest.originalId);','this.clearFocus(latest.originalId); this.actors.onEnemyDeath(latest.originalId);');
        replace('  afterEvent(event) {',`  afterEvent(event) {
    if (this.#focus && event.payload?.action==='hit' && !this.activeTargets.some(t=>isAttackableTarget(t) && t.originalId===this.#focus.targetId && t.lifeSegmentId===this.#focus.targetLifeSegmentId)) this.#focus=null;`);
        replace('daily:this.#daily.snapshot(),','daily:this.#daily.snapshot(), ...(this.focus?{focus:copy(this.focus)}:{}),');
        replace('const playerConfig = battle.#daily.playerConfig',`if(state.focus && battle.#daily.focusSeconds(battle.now)>0 &&
       session.activeTargets.some(t=>isAttackableTarget(t)&&t.originalId===state.focus.targetId&&t.lifeSegmentId===state.focus.targetLifeSegmentId))
        battle.#focus=copy(state.focus);
    const playerConfig = battle.#daily.playerConfig`);
    }
    if(file==='core/abilities.mjs'){
        // design/quick-specs/split-attack-2026-12-30.md. Only a confirmed
        // first unlock can create the short opening timer. onRoster still
        // owns summons and merges; existing clocks survive upgrades unchanged.
        replace('  onProgression(now) {\n    this.advanceClocks(now);',`  onProgression(now) {
    this.advanceClocks(now);
    const windup = this.config.learned_core_windup_s;
    const first = new Map();
    if (windup > 0) {
      // units is already sorted by spawn order. Preserve the first tie.
      for (const unit of this.units) {
        if (this._level(unit.god) !== 1 || this.records.get(unit.id)?.core) continue;
        const chosen = first.get(unit.god);
        if (!chosen || unit.tier > chosen.tier) first.set(unit.god, unit);
      }
    }`);
        const unlock='if (!record.core && this._level(unit.god) > 0) record.core = this._newClock(`${unit.id}:core`, this._spec(unit).core.cooldown_s, now);';
        replace(unlock,`if (!record.core && this._level(unit.god) > 0) {
        const duration = this._spec(unit).core.cooldown_s, id = unit.id + ':core';
        record.core = first.get(unit.god)?.id === unit.id
          ? ReadinessSlot.restore({version:1,id,duration,now,remaining:Math.min(windup,duration),lastConsumedAt:null})
          : this._newClock(id,duration,now);
      }`);
        // Freeze the visual aim before the first hit can remove the target.
        // Non-enumerable so snapshots and deterministic replay data stay unchanged.
        const fire="instance.direction = direction(instance.origin, target.position);";
        replace(fire,fire+`
      Object.defineProperty(instance,'fireView',{value:{
        slot:unit.slot,aim:copy(target.position),boss:target.boss,type:target.type
      }});`);
        replace('  _nearest(unit) {',`  _nearest(unit, allowFocus=true) {
    const focus=allowFocus && this.runtime.focus;
    const priority=t=>focus && t.originalId===focus.targetId && t.lifeSegmentId===focus.targetLifeSegmentId ? 1 : 0;`);
        replace('.sort((left, right) => distance(origin, left.position)', '.sort((left, right) => priority(right)-priority(left) || distance(origin, left.position)');
        // Split volleys, 2026-12-30. Rank once at release, including A03. Only
        // dedicated first targets are exclusive; splash, chains and piercing
        // still use their own hit rules after that first contact.
        replace('body, target = this._first(unit), origin = this.runtime.origin(unit),',
            'body, ranked = this._nearest(unit), origin = this.runtime.origin(unit),');
        replace('      const heads = cards.thunder_dual ? this._nearest(unit).slice(0, this.config.normal_cards.thunder_dual.chains) : [target];',
            '      const heads = ranked.slice(0, cards.thunder_dual ? this.config.normal_cards.thunder_dual.chains : 1);');
        const splitKey="unit.god === 'wind' ? 'wind_multi' : `${unit.god}_dual`";
        replace(`    const multi = cards[${splitKey}];
    const count = multi ? this.config.normal_cards[${splitKey}].projectiles : 1;`,
        `    const key = ${splitKey};
    const split = cards[key] && this.config.normal_cards[key];
    const distinct = split && split.distinct_first_targets;
    const count = !split ? 1 : distinct ? Math.min(ranked.length, split.projectiles) : split.projectiles;
    const multi = count > 1;`);
        replace('this._tracking(instance, target, origin, spec.speed_u_s, unit.god);',
            `// D188 / ice-line: snapshot the origin even for a single hit.
      // Only the card held at release adds a continuation to the live base.
      if (unit.god === 'ice' && spec.base_pierce_targets !== undefined) {
        instance.iceLaunch = origin;
        instance.pierceLimit = spec.base_pierce_targets +
          (instance.piercing ? this.config.normal_cards.ice_pierce.additional_targets : 0);
        instance.piercing = instance.pierceLimit > 0;
      }
      this._tracking(instance, ranked[distinct ? index : 0], origin, spec.speed_u_s, unit.god);`);
        replace('speed: this.config.gods.ice.body.speed_u_s, halfWidth: this.config.normal_cards.ice_pierce.half_width_u});',
            `speed: this.config.gods.ice.body.speed_u_s, halfWidth: this.config.normal_cards.ice_pierce.half_width_u,
        iceLaunch: instance.iceLaunch, pierceLimit: instance.pierceLimit});`);
        replace('    const target = this._first(unit);','    const target = unit.god===\'ice\' ? this._nearest(unit,false)[0] : this._first(unit);');
    }
    return source;
};
