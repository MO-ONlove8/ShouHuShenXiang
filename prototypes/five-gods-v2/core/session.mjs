// PROTOTYPE - NOT FOR PRODUCTION
// H1 headless single-run integration. H2 owns real attacks, AI, reactions and pets.
import { BattleTimeline, EVENT_STAGES } from './timeline.mjs';
import { CombatLedger } from './ledger.mjs';
import { WaveDirector } from './waves.mjs';
import { SeededRng } from './rng.mjs';
import { trainingSnapshot } from './training.mjs';
import { Roster } from './roster.mjs';
import { ChoiceQueue } from './choices.mjs';
import { validateConfig, spawnPlan, finite, GOD_IDS } from './rules.mjs';

const clone = value => structuredClone(value);
const choiceSeed = seed => (seed ^ 0x43415244) >>> 0; // CARD
const abilitySeed = seed => (seed ^ 0x4142494c) >>> 0; // ABIL
function identifier(value) {
  if (typeof value !== 'string' || !value.length) throw new TypeError('Missing run/event ID');
  return value;
}

export class RunSession {
  #config; #runConfig; #cards; #plan; #runId;
  #seed; #trainingCounts; #choiceRng; #abilityRng;
  #rng; #roster; #choices; #waves; #ledger; #timeline;
  #pending = new Map(); #serial = 0; #trace = []; #commandResults = Object.create(null);
  #pauseReason = null;
  #combat = null; #activeContext = null; #activeEvent = null;

  constructor({ config, runConfig, cards, seed, preference, runId, trainingCounts }) {
    this.#config = validateConfig(config); this.#runConfig = clone(runConfig); this.#cards = clone(cards);
    this.#runId = identifier(runId); this.#plan = spawnPlan(this.#config, runId);
    this.#rng = new SeededRng({ seed });
    this.#seed = seed;
    this.#trainingCounts = trainingSnapshot(this.#config, trainingCounts);
    // One independent stream for the FIFO. Opening or refreshing a choice must
    // never advance the summon stream. Critical hits are keyed, not drawn.
    this.#choiceRng = new SeededRng({seed: choiceSeed(seed)});
    this.#abilityRng = new SeededRng({seed: abilitySeed(seed)});
    this.#roster = new Roster({ config: this.#config, runConfig: this.#runConfig, rng: this.#rng, preference });
    this.#choices = new ChoiceQueue({ cards: this.#cards, rng: this.#choiceRng, weights: this.#runConfig.choice_weights });
    this.#waves = new WaveDirector({ config: this.#config, plan: this.#plan });
    this.#ledger = new CombatLedger({
      plan: this.#plan.map(row => ({ id: row.id, birthOrder: row.birth_order,
        health: this.#config.enemies[row.type].health, rewardGold: this.#config.enemies[row.type].reward_gold,
        position: { x: row.x, y: row.wall_distance } })),
      initialCoins: this.#config.rules.initial_coins, wallHp: this.#config.rules.wall_hp,
      xpPerEnemy: this.#config.rules.xp_per_original_enemy, xpCurveOffset: this.#config.rules.xp_curve_offset,
      xpThresholdMultiplier: this.#config.rules.xp_threshold_multiplier,
      curtainDamageFactor: this.#runConfig.curtain_damage_factor,
    });
    this.#timeline = new BattleTimeline({ handlers: this.#handlers() });
    this.#scheduleWave(this.#waves.start());
  }

  #handlers() { return { run: (event, ctx) => this.#handle(event, ctx) }; }
  get seed() { return this.#seed; }
  get runId() { return this.#runId; }
  get trainingCounts() { return this.#trainingCounts; }
  get now() { return this.#timeline.now; }
  get paused() { return this.#timeline.paused; }
  get pauseReason() { return this.#pauseReason; }
  get result() { return this.#ledger.result; }
  get totals() { return this.#ledger.totals; }
  get units() { return this.#roster.units; }
  get expansionUsed() { return this.#roster.expansionUsed; }
  get targets() { return this.#ledger.targets(); }
  get activeTargets() { return this.#ledger.targets({activeOnly: true}); }
  get progression() { return this.#choices.progression; }
  get pendingChoices() { return this.#choices.pendingCount; }
  get waveStarts() { return this.#waves.starts; }
  get trace() { return clone(this.#trace); }
  traceSince(cursor = 0) { return {entries:clone(this.#trace.slice(cursor)),nextCursor:this.#trace.length}; }
  get choiceState() { return this.#choices.snapshot(); }
  get position() { return this.#timeline.position; }
  get nextPendingTime() { return Math.min(...[...this.#pending.values()].map(e => e.time)); }

  attachCombat(driver) {
    if (this.#combat) throw new Error('A session has one combat driver');
    this.#combat = driver;
    return this;
  }
  bodyReadiness(unitId) { return this.#roster.bodyReadiness(unitId); }
  random() { return this.#abilityRng.next(); }
  updateCombatTarget(id, changes) { return this.#ledger.updateTarget(id, changes); }
  logCombat(record) { this.#trace.push({ action: 'combat', ...clone(record) }); }
  registerCombatProjectile(projectile) { return this.#ledger.registerProjectile(projectile); }
  settleCombatProjectile(id, at) { return this.#ledger.settleProjectile(id, at); }
  cancelCombatProjectile(id) { return this.#ledger.cancelProjectile(id); }
  guardCombat() { this.#guard(this.now, this.#activeEvent?.round ?? this.#roundFor(this.now, 'S8')); }
  damageWall({ id, damage, at = this.now }) {
    const accepted = this.#ledger.wallDamage({ eventId: id, damage, at });
    this.#syncResult();
    return accepted;
  }
  isActiveDailyCommand(command) {
    const event = this.#activeEvent;
    return event?.stage === 'S2' && event.payload.action === 'command'
      && event.payload.data === command && command.op === 'useDaily';
  }
  creditDaily(index, amount) {
    const event = this.#activeEvent;
    if (event?.stage !== 'S2' || event.payload.data?.kind !== 'P05' || event.payload.data.index !== index) return false;
    if (!this.#ledger.creditDaily({eventId:event.id,amount})) return false;
    this.#trace.push({action:'daily-income',itemId:'P05',index,at:event.time,amount});
    return true;
  }
  combatHit({ attack, originalId, lifeSegmentId, rawDamage, id }, resolver) {
    if (this.result) return { accepted: false, reason: 'result-locked' };
    this.#ledger.registerAttack(attack);
    const target = this.#ledger.target(originalId);
    const elementAttempted = this.#ledger.elementAttemptFor(attack.id, originalId);
    const planned = resolver({ target, elementAttempted });
    const result = this.#ledger.hit({ eventId: id, attackId: attack.id, originalId, lifeSegmentId,
      at: this.now, rawDamage, preCurtainDamage: planned.preCurtainDamage });
    this.#trace.push({ action: 'hit', at: this.now, ...result });
    this.#syncRewards(); this.#guard(this.now, this.#activeEvent?.round ?? this.#roundFor(this.now, 'S8'));
    return { ...result, planned };
  }
  scheduleCombat({ id, time, stage, order = [], data, local = false, round }) {
    if (local) {
      if (!this.#activeContext) throw new Error('Local combat event needs an active parent');
      const parent = this.#activeEvent;
      const event = { id: `${this.#runId}:combat:${id}`, time: parent.time, round: parent.round,
        stage: parent.stage, order: [parent.order[0], ...order], type: 'run', payload: { action: 'combat', data: clone(data) } };
      const accepted = this.#activeContext.emitChild(event);
      if (accepted) this.#pending.set(event.id, event);
      return accepted;
    }
    return this.#schedule({ id: `combat:${id}`, time, stage, round: round ?? this.#roundFor(time, stage), order,
      action: 'combat', data: clone(data) });
  }

  #roundFor(time, stage) {
    const position = this.#timeline.position;
    if (!position || position.time !== time) return 0;
    return position.round + (EVENT_STAGES.indexOf(stage) <= EVENT_STAGES.indexOf(position.stage) ? 1 : 0);
  }

  #schedule({ id, time, round = this.#roundFor(time, 'S8'), stage, order = [], action, data = null }) {
    const event = { id: `${this.#runId}:${id}`, time, round, stage, order, type: 'run', payload: { action, data } };
    const accepted = this.#timeline.schedule(event);
    if (accepted) this.#pending.set(event.id, event);
    return accepted;
  }

  #guard(time, round) {
    this.#schedule({ id: `guard:${time}:${round}`, time, round, stage: 'S8', order: [0], action: 'guard' });
  }

  #scheduleWave(opened) {
    this.#trace.push({ action: 'wave-start', wave: opened.wave, at: opened.at, reason: opened.reason, round: opened.round });
    for (const row of opened.spawns) {
      this.#schedule({ id: `spawn:${row.id}`, time: row.time, round: row.at_s === 0 ? opened.round : 0,
        stage: 'S1', order: [row.birth_order], action: 'spawn', data: { originalId: row.id } });
      this.#guard(row.time, row.at_s === 0 ? opened.round : 0);
    }
    if (opened.deadline !== null) this.#schedule({ id: `deadline:${opened.wave}`, time: opened.deadline, round: 0,
      stage: 'S8', order: [1], action: 'deadline', data: { wave: opened.wave } });
  }

  #syncRewards() { this.#choices.syncEarned(this.#ledger.totals.choices); }
  #syncResult() {
    if (this.#ledger.result && this.#timeline.lockResult(this.#ledger.result)) {
      this.#trace.push({ action: 'result', ...this.#ledger.result });
    }
  }

  #handle(e, ctx) {
    this.#activeContext = ctx; this.#activeEvent = e;
    this.#combat?.beforeEvent(e.time);
    this.#pending.delete(e.id);
    const { action, data } = e.payload;
    if (action === 'spawn') {
      if (this.#ledger.spawn(data.originalId)) {
        this.#waves.markSpawned(data.originalId);
        this.#trace.push({ action: 'spawn', originalId: data.originalId, at: e.time });
        this.#combat?.onSpawn(this.#ledger.target(data.originalId), this.#plan.find(row => row.id === data.originalId).type, e.time);
      }
    } else if (action === 'command') {
      const result = this.#applyCommand(data, e.time);
      this.#commandResults[data.id] = clone(result);
      this.#trace.push({ action: 'command', command: data.op, id: data.id, at: e.time, ...clone(result) });
      this.#guard(e.time, e.round);
    } else if (action === 'hit') {
      // H2 injects real resolved attack instances through this typed boundary.
      this.#ledger.registerAttack(data.attack);
      const target = this.#ledger.target(data.originalId);
      const result = this.#ledger.hit({ eventId: e.id, attackId: data.attack.id, originalId: data.originalId,
        lifeSegmentId: data.lifeSegmentId ?? target.lifeSegmentId, at: e.time,
        rawDamage: data.rawDamage, preCurtainDamage: data.preCurtainDamage });
      this.#trace.push({ action: 'hit', at: e.time, ...result });
      this.#syncRewards(); this.#guard(e.time, e.round);
    } else if (action === 'wall-projectile' || action === 'pet-projectile') {
      this.#ledger.settleProjectile(data.projectileId, e.time);
      this.#trace.push({ action, at: e.time, projectileId: data.projectileId });
      this.#guard(e.time, e.round);
    } else if (action === 'enemy-melee') {
      const source = this.#ledger.target(data.originalId);
      if (source.alive && source.lifeSegmentId === data.lifeSegmentId) {
        this.#ledger.wallDamage({ eventId: e.id, damage: data.damage, at: e.time });
      }
      this.#guard(e.time, e.round);
    } else if (action === 'combat') {
      if (!this.#combat) throw new Error('Restore combat snapshots through BattleRuntime.restore');
      this.#combat.handleEvent(data, e);
    } else if (action === 'guard' || action === 'deadline') {
      const opened = this.#waves.consider({ now: e.time, round: e.round, targets: this.activeTargets,
        expectedWave: action === 'deadline' ? data.wave : this.#waves.current });
      if (opened) this.#scheduleWave(opened);
      else {
        // Future harmless/pet events and stale deadlines do not postpone victory.
        const sameTimeCombat = [...this.#pending.values()].some(p => p.time === e.time &&
          (['hit', 'enemy-melee', 'wall-projectile', 'spawn'].includes(p.payload.action) ||
            (p.payload.action === 'combat' && p.payload.data.blockVictory === true)));
        this.#ledger.tryVictory({ at: e.time, stage: 'S8', hasPendingCombatEvents: sameTimeCombat });
      }
    } else throw new Error(`Unknown run action: ${action}`);
    this.#syncResult();
    if (!this.result) this.#combat?.afterEvent(e);
    this.#activeContext = null; this.#activeEvent = null;
  }

  #rosterDraft(command, now) {
    const rng = SeededRng.restore(this.#rng.snapshot());
    const roster = Roster.restore(this.#roster.snapshot(), { config: this.#config, runConfig: this.#runConfig, rng });
    const result = command.op === 'summon'
      ? roster.summon({ coins: this.#ledger.totals.coins, now, commandId: command.id })
      : roster.merge({ ...command, now, commandId: command.id });
    return { result, rng, roster };
  }

  #applyCommand(command, now) {
    if (this.result) return { accepted: false, reason: 'result-locked' };
    if (command.op === 'summon' || command.op === 'merge') {
      const oldUnits = this.units;
      const draft = this.#rosterDraft(command, now);
      if (!draft.result.accepted) return draft.result;
      if (command.op === 'summon') {
        const debit = this.#ledger.spendCoins({ eventId: `summon:${command.id}`, amount: draft.result.cost });
        if (!debit.accepted) return debit;
      }
      this.#rng = draft.rng; this.#roster = draft.roster;
      this.#combat?.onRoster(draft.result, oldUnits, now);
      return draft.result;
    }
    if (command.op === 'useDaily') return this.#combat.useDaily(command);
    if (command.op === 'openChoices') {
      const opened = this.#choices.open({ unitTypes: this.units.map(unit => unit.god) });
      if (opened.accepted) { this.#pauseReason = 'choices'; this.#timeline.pause(); }
      return opened;
    }
    return { accepted: false, reason: 'unknown-command' };
  }

  /** Immediate accepted player command, after input gates. Invalid input leaves RNG/queue untouched. */
  command(command) {
    identifier(command?.id);
    if (this.result) return { accepted: false, reason: 'result-locked' };
    if (this.paused) return { accepted: false, reason: 'paused' };
    if (Object.hasOwn(this.#commandResults, command.id)) return { accepted: false, reason: 'duplicate-command' };
    if (!['summon', 'merge', 'openChoices', 'useDaily'].includes(command.op)) return { accepted: false, reason: 'unknown-command' };
    if (command.op === 'useDaily') {
      if (!this.#combat) return {accepted:false,reason:'unknown-command'};
      const check = this.#combat.checkDaily(command.itemId);
      if (!check.accepted) return check;
    } else if (command.op !== 'openChoices') {
      const draft = this.#rosterDraft(command, this.now);
      if (!draft.result.accepted) return draft.result;
    } else if (!this.pendingChoices) return { accepted: false, reason: 'no-pending-choice' };
    this.#schedule({ id: `command:${command.id}`, time: this.now, round: this.#roundFor(this.now, 'S2'), stage: 'S2',
      order: [++this.#serial], action: 'command', data: clone(command) });
    this.#timeline.runUntil(this.now);
    return clone(this.#commandResults[command.id] ?? { accepted: false, reason: 'not-executed' });
  }

  /** Explicitly typed local reward callback, bound to a run and FIFO opportunity. No SDK claim. */
  choiceAction(action) {
    if (this.result) return { accepted: false, reason: 'result-locked' };
    if (!this.paused || this.#pauseReason !== 'choices') return { accepted: false, reason: 'not-in-choice' };
    let result;
    if (action.op === 'select') result = this.#choices.toggleSelect(action.cardId);
    else if (action.op === 'lock') result = this.#choices.toggleLock(action.cardId);
    else if (action.op === 'refresh') result = this.#choices.refresh();
    else if (action.op === 'entitlement') {
      if (action.runId !== this.#runId) return { accepted: false, reason: 'wrong-run' };
      result = this.#choices.grantEntitlement(action);
    } else if (action.op === 'confirm') result = this.#choices.confirm();
    else if (action.op === 'defer') result = this.#choices.defer();
    else return { accepted: false, reason: 'unknown-choice-action' };
    if (result.accepted && ['confirm', 'defer'].includes(action.op)) {
      if (action.op === 'confirm') this.#combat?.onProgression(this.now);
      this.#pauseReason = null; this.#timeline.resume(); this.#timeline.runUntil(this.now);
    }
    return clone(result);
  }

  advanceTo(battleTime) {
    finite(battleTime, 'battle time');
    const result = this.#timeline.runUntil(battleTime);
    for (const unit of this.units) this.#roster.bodyReadiness(unit.id).advanceTo(this.now);
    return result;
  }

  pause(reason = 'manual') {
    if (this.result || this.paused || !['manual', 'background', 'local-adapter'].includes(reason)) return false;
    this.#pauseReason = reason; this.#timeline.pause(); return true;
  }

  /** Explicit same-run local receipt while the expansion simulation is paused. No SDK proof. */
  grantLocalExpansion({runId,receiptId}) {
    if(this.result)return {accepted:false,reason:'result-locked'};
    if(runId!==this.#runId)return {accepted:false,reason:'wrong-run'};
    if(!this.paused||this.#pauseReason!=='local-adapter')return {accepted:false,reason:'not-in-expansion'};
    const result=this.#roster.expand({receiptId,now:this.now});
    if(result.accepted)this.#trace.push({action:'local-expansion',at:this.now,receiptId,...clone(result)});
    return result;
  }
  resume() {
    if (!this.paused || this.#pauseReason === 'choices' || this.result) return false;
    this.#pauseReason = null; this.#timeline.resume(); return true;
  }

  /** A result can start an independent new run; this never grants account first-clear rewards. */
  restart({ runId, seed, trainingCounts = this.#trainingCounts, preference = this.#roster.snapshot().preference }) {
    if (!this.result) throw new Error('Restart requires a settled run');
    if (runId === this.#runId) throw new RangeError('A new run needs a fresh runId');
    return new RunSession({ config: this.#config, runConfig: this.#runConfig, cards: this.#cards, seed, preference, runId, trainingCounts });
  }

  /** H2/test adapter boundary. This does not generate attacks or inject resources by itself. */
  enqueueResolvedHit({ id, time, originalId, lifeSegmentId, rawDamage, preCurtainDamage, attack }) {
    if (this.result) return false;
    identifier(id); finite(time, 'hit time'); finite(rawDamage, 'raw damage'); finite(preCurtainDamage, 'pre-curtain damage');
    this.#ledger.target(originalId); identifier(attack?.id);
    if (rawDamage === 0 && preCurtainDamage !== 0) throw new RangeError('Positive pre-curtain damage from zero raw damage');
    if (lifeSegmentId !== undefined) identifier(lifeSegmentId);
    CombatLedger.restore(this.#ledger.snapshot()).registerAttack(attack);
    const accepted = this.#schedule({ id, time, round: this.#roundFor(time, 'S4'), stage: 'S4', order: [2, this.#serial + 1],
      action: 'hit', data: { originalId, ...(lifeSegmentId === undefined ? {} : { lifeSegmentId }), rawDamage, preCurtainDamage, attack: clone(attack) } });
    if (accepted) this.#serial++;
    return accepted;
  }

  enqueueProjectile({ id, time, target, damage }) {
    identifier(id); finite(time, 'projectile time'); finite(damage, 'projectile damage');
    if (this.result) return false;
    // Admit the event before changing its projectile ledger; rejected IDs consume nothing.
    if (time < this.now) throw new RangeError('Projectile arrival is in the past');
    if (!['wall', 'pet'].includes(target)) throw new TypeError('Invalid projectile target');
    const accepted = this.#schedule({ id, time, round: this.#roundFor(time, 'S7'), stage: 'S7', order: [this.#serial + 1],
      action: target === 'wall' ? 'wall-projectile' : 'pet-projectile', data: { projectileId: id } });
    if (accepted) { this.#serial++; this.#ledger.registerProjectile({ id, target, damage }); }
    return accepted;
  }

  enqueueMelee({ id, time, originalId, lifeSegmentId, damage }) {
    if (this.result) return false;
    identifier(id); finite(time, 'melee time'); finite(damage, 'melee damage');
    this.#ledger.target(originalId); identifier(lifeSegmentId);
    const accepted = this.#schedule({ id, time, round: this.#roundFor(time, 'S7'), stage: 'S7', order: [this.#serial + 1], action: 'enemy-melee',
      data: { originalId, lifeSegmentId, damage } });
    if (accepted) this.#serial++;
    return accepted;
  }

  snapshot() {
    return { version: 2, runId: this.#runId, trainingCounts: clone(this.#trainingCounts),
      choiceRng: this.#choiceRng.snapshot(), abilityRng: this.#abilityRng.snapshot(),
      config: clone(this.#config), runConfig: clone(this.#runConfig), cards: clone(this.#cards),
      rng: this.#rng.snapshot(), roster: this.#roster.snapshot(), choices: this.#choices.snapshot(), waves: this.#waves.snapshot(),
      ledger: this.#ledger.snapshot(), timeline: this.#timeline.snapshot(), pending: [...this.#pending.values()].map(clone),
      serial: this.#serial, trace: clone(this.#trace), commandResults: clone(this.#commandResults), pauseReason: this.#pauseReason,
      ...(this.#combat ? { combat: this.#combat.snapshot() } : {}) };
  }

  static restore(saved) {
    if (saved?.version !== 2 || !saved.choiceRng || !saved.abilityRng) throw new TypeError('Unsupported session snapshot');
    if (!saved.trainingCounts || GOD_IDS.some(god => !Object.hasOwn(saved.trainingCounts, god))) throw new TypeError('Incomplete training snapshot');
    const session = new RunSession({ config: saved.config, runConfig: saved.runConfig, cards: saved.cards,
      seed: saved.rng.seed, preference: saved.roster.preference, runId: saved.runId, trainingCounts: saved.trainingCounts });
    session.#rng = SeededRng.restore(saved.rng);
    if (saved.choiceRng.seed !== choiceSeed(session.seed)) throw new TypeError('Mismatched choice stream');
    session.#choiceRng = SeededRng.restore(saved.choiceRng);
    if (saved.abilityRng.seed !== abilitySeed(session.seed)) throw new TypeError('Mismatched ability stream');
    session.#abilityRng = SeededRng.restore(saved.abilityRng);
    session.#roster = Roster.restore(saved.roster, { config: session.#config, runConfig: session.#runConfig, rng: session.#rng });
    session.#choices = ChoiceQueue.restore(saved.choices, { cards: session.#cards, rng: session.#choiceRng, weights: session.#runConfig.choice_weights });
    session.#waves = WaveDirector.restore(saved.waves, { config: session.#config, plan: session.#plan });
    session.#ledger = CombatLedger.restore(saved.ledger);
    if ((saved.ledger.xpThresholdMultiplier ?? 1) !== (session.#config.rules.xp_threshold_multiplier ?? 1)) {
      throw new TypeError('Saved ledger XP multiplier disagrees with battle config');
    }
    session.#timeline = BattleTimeline.restore(saved.timeline, { handlers: session.#handlers() });
    session.#pending = new Map(saved.pending.map(event => [event.id, clone(event)]));
    session.#serial = saved.serial; session.#trace = clone(saved.trace); session.#commandResults = Object.assign(Object.create(null), clone(saved.commandResults));
    // Cross-check the existing award trace rather than keeping a second quota counter.
    const expansions = saved.roster.expansions ?? [], awards = session.#trace.filter(entry => entry.action === 'local-expansion');
    if (awards.length !== expansions.length || awards.some((award,index) => {
      const entry = expansions[index];
      return award.receiptId !== entry.receiptId || award.at !== entry.at
        || award.capacityBefore !== entry.before || award.capacityAfter !== entry.after;
    })) throw new TypeError('Saved expansion receipts disagree with award history');
    session.#pauseReason = saved.pauseReason;
    return session;
  }
}
