// PROTOTYPE - NOT FOR PRODUCTION
// H3 adapter: one authoritative BattleRuntime, no UI wallet or extra RNG.
import { previewTraining } from '../core/training.mjs';
import { Market,defeatPreview } from './market.mjs';
import { BattleRuntime } from '../core/combat.mjs';
import { BattleProjection } from './projection.mjs';

const rejected = reason => ({accepted: false, reason});

/** Synchronous controller, also used by isolated adapter tests. */
export class BattleEngine {
  constructor(data, {identity, seed, clock=Date.now, shopSeed=0, savedMarket=null} = {}) {
    this.data = data;
    this.clock=clock;
    this.market=data.dailyItems ? new Market(data.dailyItems,shopSeed,clock(),savedMarket) : null;
    this.cardAd=null;
    this.settled=null;
    this.identity = identity;
    this.seed = seed;
    this.generation = 0; this.revision = 0; this.battle = null;
    this.visible = true; this.suspended = null; this.projection = new BattleProjection();
    this.expansion = null;
  }

  #metadata() {
    const saved = this.battle.save();
    this.runId = saved.runId;
    const {capacity, summonCount, preference} = saved.roster;
    this.rosterMeta = {capacity, summonCount, preference};
  }

  frame() {
    const trainingPreviews = this.data.config.training?.preview_counts?.slice() ?? [0];
    if (!this.battle) {
      const base={trainingPreviews,generation:this.generation,revision:++this.revision,shop:this.market?.frame(this.clock())};
      return this.market?.showing ? {...this.market.resultView,...base,phase:'result',reopened:true} : {...base,phase:'lobby',marketWarning:this.marketWarning};
    }
    const frame = this.projection.frame(this.battle, {generation: this.generation, revision: ++this.revision,
      runId: this.runId, rosterMeta: this.rosterMeta, config: this.data.config, cards: this.data.cards});
    if (frame.phase==='result') {
      if(this.market && this.settled!==this.runId) {
        this.cardAd=null;
        this.settled=this.runId;
        const reward=frame.result.outcome==='defeat' && this.data.config.defeat_preview
          ? defeatPreview(this.data.config,this.runId,this.battle.save().ledger.rewards) : 0;
        this.market.settle(frame,this.clock(),reward);
      }
      return {...frame,trainingPreviews,expansion:null,shop:this.market?.frame(this.clock()),
        defeatReward:this.market?.resultView?.defeatReward};
    }
    if(frame.choice)frame.choice.attempt=this.cardAd?structuredClone(this.cardAd):null;
    frame.daily=this.battle.dailyView?.();
    return this.expansion ? {...frame,phase:'expansion',expansion:structuredClone(this.expansion)} : {...frame,expansion:null};
  }

  #start(preference, restart, trainingPreview = 0) {
    if (!['wind', 'thunder', 'water', 'fire', 'ice'].includes(preference)) return rejected('preference-required');
    if (restart ? !this.battle?.session.result : this.battle !== null) return rejected('invalid-start-state');
    if (trainingPreview !== 0 && !this.data.config.training?.preview_counts.includes(trainingPreview)) return rejected('invalid-training-preview');
    const trainingCounts = previewTraining(this.data.config, trainingPreview);
    if(this.market?.showing && !restart)return rejected('shop-open');
    this.market?.returnHome();
    this.settled=null;this.cardAd=null;
    const inventory=this.market?.shop.inventory(this.clock());
    const options = {preference, trainingCounts, inventory, seed: this.seed(), runId: this.identity()};
    this.battle = restart ? this.battle.restart(options) : new BattleRuntime({...this.data, ...options});
    this.battle.advanceTo(0);
    this.generation++; this.suspended = null; this.expansion=null; this.projection = new BattleProjection();
    this.#metadata();
    if (!this.visible) this.#visibility(false);
    return {accepted: true};
  }

  #visibility(visible) {
    this.visible = visible;
    if (!this.battle || this.battle.session.result) return {accepted: true};
    if (!visible) {
      if (this.suspended) return {accepted: true};
      if (!this.battle.session.paused) this.battle.session.pause('background');
      this.suspended = this.battle.save();
    } else if (this.suspended) {
      this.battle = BattleRuntime.restore(this.suspended);
      this.suspended = null;
      this.#metadata();
    }
    return {accepted: true};
  }

  #choice(payload) {
    const head = this.battle.session.choiceState.entries[0];
    if (!head || payload.choiceId !== head.id) return rejected('stale-choice');
    if(this.cardAd && payload.action?.op!=='defer')return rejected('verification-pending');
    if(this.cardAd?.status==='pending')return rejected('ad-active');
    if (payload.action?.op === 'entitlement') return rejected('use-local-entitlement');
    return this.battle.choiceAction(payload.action ?? {});
  }

  #beginCard({choiceId}) {
    const state=this.battle.session.choiceState,head=state.entries[0];
    if(!state.opened || !head || head.id!==choiceId || this.battle.session.result)return rejected('stale-choice');
    if(this.cardAd || head.doubleEntitled || head.slots.filter(Boolean).length<2)return rejected('ad-unavailable');
    this.cardAd={choiceId,runId:this.runId,id:this.identity(),status:'pending'};
    return {accepted:true,attemptId:this.cardAd.id};
  }

  #finishCard({choiceId,runId,attemptId,outcome},redeem=false) {
    const a=this.cardAd;
    if(!a || (a.status==='verified' && !redeem) || a.choiceId!==choiceId || a.id!==attemptId || a.runId!==runId || runId!==this.runId ||
        !this.battle || this.battle.session.result)return rejected('stale-attempt');
    if(!['success','failed','cancel','unknown'].includes(outcome))return rejected('invalid-outcome');
    if(outcome==='unknown'){
      a.status='unknown';a.due??=this.clock()+this.data.dailyItems.mock_verify_ms;
    } else if(outcome==='success'){
      // A late receipt can only finish the original head, never the next card.
      if(!this.battle.session.choiceState.opened || this.suspended){
        a.status='verified';return {accepted:true,outcome};
      }
      const result=this.battle.choiceAction({op:'entitlement',kind:'upgrade',runId,choiceId,receiptId:attemptId});
      if(!result.accepted)return result;
      this.cardAd=null;
    } else this.cardAd=null;
    return {accepted:true,outcome};
  }

  poll() {
    const now=this.clock();
    let changed=this.market?.poll(now)??false;
    const a=this.cardAd;
    if(a && ((a.status==='unknown' && now>=a.due) ||
        (a.status==='verified' && !this.suspended && this.battle?.session.pauseReason==='choices'))){
      this.#finishCard({...a,attemptId:a.id,outcome:'success'},true);changed=true;
    }
    return changed;
  }

  #home(abandon) {
    if(abandon){
      if(!this.battle || this.battle.session.result || this.battle.session.pauseReason!=='manual')return rejected('cannot-abandon');
    }else if(!this.market?.showing && !this.battle?.session.result)return rejected('no-result');
    this.battle=null;this.expansion=null;this.suspended=null;this.cardAd=null;
    this.runId=null;this.generation++;this.market?.returnHome();
    return {accepted:true};
  }

  #merge(payload) {
    const units = this.battle.session.units;
    if (!units.some(u => u.slot === payload.sourceSlot && u.id === payload.sourceId)
      || !units.some(u => u.slot === payload.targetSlot && u.id === payload.targetId)) return rejected('stale-unit');
    return this.battle.command({op: 'merge', id: this.identity(), sourceSlot: payload.sourceSlot, targetSlot: payload.targetSlot});
  }

  #openExpansion() {
    const session=this.battle.session,max=this.data.config.rules.max_capacity;
    if(session.expansionUsed)return rejected('expansion-used');
    if(this.expansion||session.paused||session.result)return rejected('invalid-expansion-state');
    if(session.units.length!==this.rosterMeta.capacity)return rejected('not-full');
    if(this.rosterMeta.capacity>=max)return rejected('capacity-max');
    if(!session.pause('local-adapter'))return rejected('invalid-expansion-state');
    this.expansion={id:this.identity(),capacity:this.rosterMeta.capacity,
      gain:Math.min(max-this.rosterMeta.capacity,this.data.config.rules.rewarded_expansion_slots??2)};
    return {accepted:true};
  }

  #finishExpansion(payload) {
    if(!this.expansion||payload.flowId!==this.expansion.id)return rejected('stale-expansion');
    if(!['ad','share'].includes(payload.kind)||!['success','cancel','failed'].includes(payload.outcome))return rejected('invalid-expansion-result');
    const result=payload.outcome==='success'
      ?this.battle.session.grantLocalExpansion({runId:this.runId,receiptId:this.expansion.id})
      :{accepted:true,outcome:payload.outcome,gain:0};
    if(!result.accepted)return result;
    this.expansion=null;this.#metadata();this.battle.session.resume();
    return {...result,outcome:payload.outcome,adapter:'local-simulation'};
  }

  /** Only listed player commands are accepted. No advance/fixture/injection operation. */
  handle(op, payload = {}, generation = this.generation) {
    let result;
    if (op === 'visibility') return {...this.#visibility(payload.visible === true), frame: this.frame()};
    if (generation !== this.generation) return {...rejected('stale-generation'), frame: this.frame()};
    this.poll();
    if(!this.visible)return {...rejected('background'),frame:this.frame()};
    if(op==='home'||op==='abandon')result=this.#home(op==='abandon');
    else if(op==='openShop' && !this.battle && this.market && !this.market.showing)result=this.market.open(this.clock());
    else if(op==='shop' && this.market)result=this.market.handle(payload,this.clock(),this.identity);
    else if(op==='finishAd' && payload.scope==='shop' && this.market)result=this.market.finish(payload,this.clock());
    else if(op==='finishAd' && payload.scope==='choice')result=this.#finishCard(payload);
    else if (op === 'start') result = this.#start(payload.preference, false, payload.trainingPreview);
    else if (op === 'restart') result = this.#start(payload.preference ?? this.rosterMeta?.preference, true, payload.trainingPreview);
    else if (!this.battle) result = rejected('no-run');

    else if(op==='openExpansion')result=this.#openExpansion();
    else if(op==='finishExpansion')result=this.#finishExpansion(payload);
    else if(this.expansion)result=rejected('expansion-active');
    else if (op === 'summon') result = this.battle.command({op: 'summon', id: this.identity()});
    else if (op === 'merge') result = this.#merge(payload);
    else if (op === 'openChoices') result = this.battle.command({op: 'openChoices', id: this.identity()});
    else if (op === 'choice') result = this.#choice(payload);
    else if (op === 'beginChoiceAd') result = this.#beginCard(payload);
    else if (op === 'useDaily') result = this.battle.command({op:'useDaily',itemId:payload.itemId,id:this.identity()});
    else if (op === 'pause') result = {accepted: this.battle.session.pause('manual')};
    else if (op === 'resume') result = {accepted: this.battle.session.resume()};
    else result = rejected('unknown-command');
    if (result.accepted && ['summon', 'merge'].includes(op)) {
      this.#metadata();
      this.projection.effect({kind: op, slot: op === 'merge' ? payload.targetSlot : result.unit?.slot}, this.battle.session.now);
    }
    if(op==='openChoices' && result.accepted)this.poll();
    return {...result, frame: this.frame()};
  }

  /** Advance only active foreground battle time; worker owns pacing. */
  advance(seconds) {
    if (!this.battle || !this.visible || this.battle.session.paused || this.battle.session.result) return false;
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid adapter duration');
    this.battle.advanceTo(this.battle.session.now + seconds);
    return true;
  }
}
