// M3-B3. Keep the frozen T1 source and M2 targeted build intact.
// The adapter patches wiring only. New cast logic lives in daily-runtime.mjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = fs.readFileSync(path.resolve(__dirname, '../../src/m3/daily-runtime.mjs'), 'utf8')
  .replace(/^export /gm, '');
module.exports = function daily(file, source) {
  const swap = (needle, replacement) => {
    assert.equal(source.split(needle).length, 2, file + ' missing or ambiguous: ' + needle);
    source = source.replace(needle, () => replacement);
  };

  if (file === 'core/daily-effects.mjs') {
    swap('  get attackMultiplier()', `  equipped(id) { return this.#equipped.get(id); }
  get attackMultiplier()`);
    const old = "!['A01','A02','A03','A08'].includes(id)";
    assert.equal(source.split(old).length, 3);
    source = source.replaceAll(old, "thisInvalidActive(id)");
    swap('export class DailyEffects', "const thisInvalidActive = id => !/^A0[1-8]$/.test(id);\nexport class DailyEffects");
    swap("if (id!=='A03' && !hasGod", "if (!['A03','A06','A07'].includes(id) && !hasGod");
  }

  if (file === 'core/abilities.mjs') {
    // A04 follows the merge result once. The existing water buff inherits from the target slot only.
    swap('    for (const id of this.records.keys()) if (!liveIds.has(id))', `    if (result.targetId) {
      const stacks = (inherited?.blessings ?? 0) + (this.records.get(result.sourceId)?.blessings ?? 0);
      if (stacks) this.records.get(result.unit.id).blessings = stacks;
    }
    for (const id of this.records.keys()) if (!liveIds.has(id))`);
    swap('    attack *= this.runtime.dailyAttackMultiplier ?? 1;', `    attack *= this.runtime.dailyAttackMultiplier ?? 1;
    const stacks = this.records.get(unit.id)?.blessings;
    if (stacks) attack *= 1 + stacks * this.runtime.blessingStep;`);
    swap('const dailyMultiplier = this.runtime.dailyDamageMultiplier?.(now) ?? 1;',
      "const dailyMultiplier = (this.runtime.dailyDamageMultiplier?.(now) ?? 1) * (role === 'body' ? 1 : this.runtime.skillMultiplier ?? 1);");
  }

  if (file === 'core/actors.mjs') {
    // A07 samples at release. An in-flight projectile must keep its original amount.
    swap('  _enemySettle(now, controlState) {', `  weakenedDamage(enemy, now, amount) {
    const effect = enemy.weakened;
    return effect && effect.life === enemy.lifeSegmentId && now < effect.expiresAt
      ? amount * effect.factor : amount;
  }
  _enemySettle(now, controlState) {`);
    const start = source.indexOf('  _enemySettle(now, controlState) {');
    const end = source.indexOf('    // A miss/cancellation', start);
    assert.ok(start>0 && end>start);
    const shots = source.slice(start,end);
    source = source.slice(0,start) + shots.replace(/spec\.(wall_damage|remote_damage|pet_damage)\b/g,
      amount => 'this.weakenedDamage(enemy, now, ' + amount + ')') + source.slice(end);
  }

  if (file === 'core/ledger.mjs') {
    // P07 changes the original's final-death award, never adds a second credit.
    swap('  get result() { return copy(this.#state.result); }', `  initializeDaily(shield, bonuses) {
    if (shield) this.#state.wallShield = this.#state.wallHp * shield.wall_fraction;
    if (bonuses) for (const enemy of this.#state.enemies)
      enemy.rewardGold += bonuses.get(enemy.originalId) ?? 0;
  }
  get result() { return copy(this.#state.result); }`);
    swap('kills: s.rewards.length, wallHp: s.wallHp', 'kills: s.rewards.length, wallHp: s.wallHp, wallShield:s.wallShield ?? 0');
    swap('    s.wallHp = Math.max(0, s.wallHp - damage);', `    if (s.wallShield) {
      const absorbed = Math.min(s.wallShield, damage);
      s.wallShield -= absorbed;
      damage -= absorbed;
    }
    s.wallHp = Math.max(0, s.wallHp - damage);`);
  }
  if (file === 'core/roster.mjs') {
    swap('  get capacity() { return this.#capacity; }', `  #dailySlots = 0;
  openDailySlots(slots) {
    const gain = Math.min(slots, this.#config.rules.max_capacity - this.#capacity);
    this.#dailySlots += gain;
    this.#capacity += gain;
  }
  get capacity() { return this.#capacity; }`);
    swap('preference: this.#preference, capacity: this.#capacity,',
      'preference: this.#preference, capacity: this.#capacity, ...(this.#dailySlots ? {dailySlots:this.#dailySlots} : {}),');
    swap('    if (saved.capacity > config.rules.max_capacity', `    roster.#dailySlots = saved.dailySlots ?? 0;
    integer(roster.#dailySlots,'saved daily slots');
    expanded += roster.#dailySlots;
    if (saved.capacity > config.rules.max_capacity`);
  }
  if (file === 'core/session.mjs') {
    swap('  get expansionUsed() {', `  initializeDaily(shield, bounty) {
    const bonuses = bounty && new Map(this.#plan.map(row => {
      const enemy = this.#config.enemies[row.type];
      const amount = enemy.boss ? (row.wave === this.#config.waves.length ?
        bounty.final_boss_coins : bounty.minor_boss_coins) : enemy.elite ? bounty.elite_coins : 0;
      return [row.id,amount];
    }));
    this.#ledger.initializeDaily(shield, bonuses);
  }
  get capacity() { return this.#roster.capacity; }
  openDailySlots(slots) {
    const event = this.#activeEvent;
    if (!this.result && event?.stage === 'S2' && event.payload.data?.kind === 'P06')
      this.#roster.openDailySlots(slots);
  }
  get expansionUsed() {`);
    swap('preCurtainDamage: planned.preCurtainDamage });',
      'preCurtainDamage: planned.preCurtainDamage, curtainBreaker:!!this.#combat?.curtainBreaker });');
  }

  if (file === 'core/combat.mjs') {
    swap('export class BattleRuntime {', `import {SeededRng} from './rng.mjs';
${runtime}
export class BattleRuntime {
  #ground;
  get blessingStep() { return this.#daily.equipped('A04')?.attack_per_stack ?? 0; }
  get skillMultiplier() { return this.#daily.equipped('P03')?.damage_multiplier ?? 1; }
  get dailyHealingMultiplier() { return this.#daily.equipped('P12')?.healing_multiplier ?? 1; }
  get curtainBreaker() { return !!this.#daily.equipped('P11'); }
  canHasten(id) { return canHasten(this.abilities.records.get(id)); }
  #scheduleExpansion() {
    const item = this.#daily.equipped('P06');
    if (item && this.session.capacity < this.#battleConfig.rules.max_capacity)
      this.schedule({time:this.now + item.interval_s, stage:'S2', order:[0,1], data:{kind:'P06'}});
  }
  groundSlow(id) {
    return this.#ground?.slow(this.actors.enemies.get(id)?.position, this.now) ?? 0;
  }`);
    swap('      this.#daily.scheduleIncome(this.session);', `      this.#daily.scheduleIncome(this.session);
      this.session.initializeDaily(this.#daily.equipped('P09'), this.#daily.equipped('P07'));
      this.#scheduleExpansion();
      const mud = this.#daily.equipped('P10');
      if (mud) {
        this.#ground = new DailyGround(mud, new SeededRng({seed:(this.session.seed ^ 0x503130) >>> 0}));
        this.#ground.schedule(this);
      }`);
    swap('    return daily;', `    if (this.#ground?.zone) daily.ground = copy(this.#ground.zone);
    return daily;`);
    swap('    return this.#daily.check(itemId,this.session.now,{', `    if ((itemId==='A04' && !this.abilities.records.has(command.targetId)) ||
        (itemId==='A05' && !this.canHasten(command.targetId)) ||
        (['A06','A07'].includes(itemId) && !this.activeTargets.some(t => hasDailyTarget(itemId, t))))
      return {accepted:false,reason:'daily-no-target'};
    return this.#daily.check(itemId,this.session.now,{`);
    swap('    const item = this.#daily.consume(itemId,this.now);', `    const item = this.#daily.consume(itemId,this.now);
    applyDailyCast(this, item, command.targetId);`);
    swap('      const value = this.elements.motionAt(id, this.#now);', `      const value = this.elements.motionAt(id, this.#now);
      if (this.#ground?.zone) value.slow = Math.max(value.slow, this.groundSlow(id));`);
    swap("petDamageMultiplier:phase === 'pet-start' ? this.dailyDamageMultiplier(this.now) : undefined",
      "petDamageMultiplier:phase === 'pet-start' ? this.dailyDamageMultiplier(this.now) * this.skillMultiplier : undefined");
    swap("    if (data.kind === 'P05') {", `    if (data.kind === 'P06') {
      this.session.openDailySlots(this.#daily.equipped('P06').slots);
      this.#scheduleExpansion();
    } else if (data.kind === 'P10') {
      this.#ground.ready = true;
      this.#ground.attempt(this);
    } else if (data.kind === 'P10-end') {
      this.#ground.zone = null;
      this.invalidateMotion();
    } else if (data.kind === 'P05') {`);
    swap('this.abilities.autoStart(this.now);', 'this.#ground?.attempt(this); this.abilities.autoStart(this.now);');
    swap('daily:this.#daily.snapshot(),', 'daily:this.#daily.snapshot(), ...(this.#ground ? {ground:copy(this.#ground.snapshot())} : {}),');
    swap('    const playerConfig = battle.#daily.playerConfig(state.playerConfig);', `    if (state.ground) battle.#ground = new DailyGround(battle.#daily.equipped('P10'),
      SeededRng.restore(state.ground.rng), copy(state.ground));
    const playerConfig = battle.#daily.playerConfig(state.playerConfig);`);
  }
  if (file === 'adapter/engine.mjs') {
    swap('    const frame = this.projection.frame(this.battle,', `    this.rosterMeta.capacity = this.battle.session.capacity;
    const frame = this.projection.frame(this.battle,`);
  }
  if (file === 'adapter/projection.mjs') {
    swap('return {...unit, innateReadiness:', 'return {...unit, canHasten:battle.canHasten(unit.id), blessings:record?.blessings ?? 0, innateReadiness:');
    swap('wall: {hp: totals.wallHp,', 'wall: {hp: totals.wallHp, shield:totals.wallShield,');
    swap('slow: state.slow?.strength ?? 0,', 'slow: Math.max(state.slow?.strength ?? 0,battle.groundSlow(target.originalId)),');
  }
  return source;
};
