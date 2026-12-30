// Apply checked source hooks to the pinned T1 modules; see src/m3/behaviors.mjs.
const assert=require('node:assert/strict');
const use=names=>"import {"+names+"} from '../../../src/m3/behaviors.mjs';\n";

module.exports=(file,source)=>{
    const swap=(needle,value)=>{
        assert.equal(source.split(needle).length,2,file+' missing or ambiguous '+needle);
        source=source.replace(needle,()=>value);
    };
    if(file==='adapter/projection.mjs'){
        swap('phase: actor?.phase ?? null, guarding: actor?.guarding ?? false,',`phase: actor?.phase ?? null, guarding: actor?.guarding ?? false,
        dashWarning:!!actor?.dash?.warning, dashing:!!actor?.dash&&!actor.dash.warning,
        healing:!!actor?.healCast, superArmor:!!target.superArmor,
        shifted:!!actor?.shifted, shiftWarning:!!target.shiftWarning,
        exposed:actor?.exposedUntil>now, iceArmor:!!actor?.armorFlip,
        curtainLayers:target.curtainLayers??0, accelerating:actor?.recoilUntil>now,`);
    }
    if(file==='core/actors.mjs'){
        source="import {SeededRng} from './rng.mjs';\n"+
            use('setupBehavior,boundary,planBehavior,movement,startBehavior,finishHealing,interrupt,hasArmor,syncHop')+source;
        swap('this.enemies.set(id, enemy);',`setupBehavior(this,enemy,this.config.enemies[type],SeededRng);
    this.enemies.set(id, enemy);`);
        swap('enemy.position = updates.get(enemy.id);',`enemy.position = updates.get(enemy.id);
      if(enemy.hop)syncHop(enemy);`);
        swap('|| actor.windup) return zero;','|| actor.windup || actor.dash?.warning || actor.turning || actor.healCast) return zero;');
        swap('speed = spec.speed * (1 - control.slow);',`speed = spec.speed * (1 - control.slow) * (actor.recoilUntil>now ? 1+spec.recoil_bonus : 1);`);
        swap("const stop = actor.type === 'tempest'",`if(spec.expose_duration&&!actor.returning)return zero;
    if(actor.dash||actor.path||spec.dash_once){
      const route=movement(this,actor,spec,now,speed,control.slow);
      if(route)return route;
    }
    const stop = actor.type === 'tempest'`);
        swap('if (contact) contacts.push(',`if(motion.goal && due(motion.until,now) && motion.until<=now+TIME_EPS)end=motion.goal;
      if (contact) contacts.push(`);
        swap('if (!enemy.alive || enemy.windup || !due(enemy.readyAt, enemy.clock)',`if (!enemy.alive || enemy.windup || enemy.dash || enemy.healCast || enemy.turning || enemy.returning || !due(enemy.readyAt, enemy.clock)`);
        swap("if (enemy.type === 'bulwark') add(enemy.guardUntil);",`planBehavior(this,enemy,spec,now,context.controlState,add);
      if (enemy.type === 'bulwark') add(enemy.guardUntil);`);
        swap("if (enemy.type === 'bulwark') {",`boundary(this,enemy,spec,now,events);
      if (enemy.type === 'bulwark') {`);
        swap('enemy.ownerPetId = pet.id; enemy.chasing = true;',`if(enemy.dash)enemy.dash=null;
      if(enemy.hop)enemy.hop=null;
      enemy.ownerPetId = pet.id; enemy.chasing = true;`);
        swap('if (this._canStart(enemy, now, controlState)) {',`if(enemy.path||spec.dash_range||spec.heal_start)startBehavior(this,enemy,spec,now,controlState);
      if (this._canStart(enemy, now, controlState)) {`);
        swap("if (spec.ranged) this._wallProjectile(enemy, now, spec.wall_damage, action.attackOrder, events);",`if (spec.ranged) {
            this._wallProjectile(enemy, now, spec.wall_damage, action.attackOrder, events);
            if(spec.expose_duration)enemy.exposedUntil=now+spec.expose_duration;
          }`);
        swap("case 'claim': return this._claim(now);",`case 'heal': return finishHealing(this,now,context.controlState,options.heal);
      case 'claim': return this._claim(now);`);
        swap('applyDisplacement({id, vector, duration, now = this.now})', 'applyDisplacement({id, vector, duration, now = this.now,pull=false})');
        swap('if (vector.x === 0 && vector.y === 0) return false;',`const spec=this.config.enemies[actor.type];
    if (spec&&hasArmor(actor,spec))return false;
    if(spec?.push_factor&&!pull)vector={x:vector.x*spec.push_factor,y:vector.y*spec.push_factor};
    if (vector.x === 0 && vector.y === 0) return false;`);
        swap('if (duration === 0) {',`if(spec)interrupt(actor,spec,now,pull,vector);
    if (duration === 0) {`);
    }
    if(file==='core/abilities.mjs'){
        swap('vector.y * scale}, duration))','vector.y * scale}, duration,true))');
    }
    if(file==='core/elements.mjs'){
        swap('record.freeze = { expiresAt: deadline(at, effect.duration),','record.freeze = { expiresAt: deadline(at, effect.duration*(target.freezeFactor??1)),');
    }
    if(file==='core/combat.mjs'){
        source=use('describeBehavior')+source;
        swap('this.actors = new ActorSystem({config: actorConfig});',`this.actors = new ActorSystem({config: actorConfig});
    this.actors.hopSeed = this.session.seed;`);
        swap('battle.actors = ActorSystem.restore(state.actors, {config: state.actorConfig});',`battle.actors = ActorSystem.restore(state.actors, {config: state.actorConfig});
    battle.actors.hopSeed = session.seed;`);
        swap("['S6', 'claim']", "['S5','heal'], ['S6', 'claim']");
        swap('if (sameTime && stage <= position.stage) continue;',`if (sameTime && stage <= position.stage) continue;
      if (stage==='S5' && !this.#actorConfig.enemies.healer) continue;`);
        swap('return {...target, type: type ?? null, boss:',`const described={...target, type: type ?? null, boss:`);
        swap('...this.#battleConfig.enemies[type].resistances}} : {})};',`...this.#battleConfig.enemies[type].resistances}} : {})};
      return describeBehavior(described,this.actors.enemies.get(target.originalId),this.#actorConfig.enemies[type],this.#battleConfig.enemies,this.now);`);
        swap('displace(target, vector, duration) {','displace(target, vector, duration,pull=false) {');
        swap('applyDisplacement({id: target.originalId, vector, duration, now: this.now})','applyDisplacement({id: target.originalId, vector, duration, now: this.now,pull})');
        swap("petDamageMultiplier:phase === 'pet-start'",`heal:phase==='heal'?(id,life,amount,limit)=>this.session.healCombatTarget(id,life,amount,limit,this.dailyHealingMultiplier??1):undefined,
      petDamageMultiplier:phase === 'pet-start'`);
    }
    if(file==='core/session.mjs'){
        swap('  updateCombatTarget(id, changes) {',`  healCombatTarget(...args) { return this.#ledger.healEnemy(...args); }
  updateCombatTarget(id, changes) {`);
    }
    if(file==='core/ledger.mjs'){
        swap('  updateTarget(originalId, changes) {',`  healEnemy(originalId,life,amount,limit,multiplier) {
    const e=this.#enemy(originalId);
    if(this.#state.result||e.status!=='alive'||e.lifeSegmentId!==life)return 0;
    const allowed=Math.max(0,Math.min(e.maxHp-e.hp,amount,limit-(e.healed??0)));
    const actual=allowed*multiplier;
    if(!(actual>0&&actual<=allowed))return 0;
    e.hp+=actual;e.healed=(e.healed??0)+actual;
    return actual;
  }
  updateTarget(originalId, changes) {`);
    }
    return source;
};
