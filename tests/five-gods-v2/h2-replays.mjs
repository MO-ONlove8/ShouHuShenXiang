// PROTOTYPE - NOT FOR PRODUCTION
// Actual g1 inputs and a declared deterministic local player policy; no free resources.
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';

function improveRoster(battle, sequence) {
  const session = battle.session;
  let changed = true;
  while (changed && !session.result) {
    changed = false;
    const units = session.units;
    outer: for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      if (units[i].god === units[j].god && units[i].tier === units[j].tier && units[i].tier < 5) {
        const result = battle.command({op:'merge',id:`policy:${sequence.value++}`,sourceSlot:units[j].slot,targetSlot:units[i].slot});
        changed = result.accepted;
        break outer;
      }
    }
    if (!changed) changed = battle.command({op:'summon',id:`policy:${sequence.value++}`}).accepted;
  }
}
function chooseEarned(battle, sequence) {
  const session = battle.session;
  while (session.pendingChoices && !session.result) {
    const result = battle.command({op:'openChoices',id:`policy:${sequence.value++}`});
    if (!result.accepted) break;
    const candidates = result.choice.candidates;
    // Prefer an eligible core card, otherwise the first offered card. No refresh/double receipts.
    const card = candidates.find(card=>card.kind==='core') ?? candidates[0];
    if (!card) { battle.choiceAction({op:'defer'}); break; }
    battle.choiceAction({op:'select',cardId:card.id});
    if (!battle.choiceAction({op:'confirm'}).accepted) throw new Error('Natural policy could not confirm an offered card');
  }
}
export function runH2Natural(data, {seed = 11, preference = 'wind', runId = 'h2-natural', limit = 600} = {}) {
  const battle = new BattleRuntime({...data,seed,preference,runId});
  const sequence = {value:1};
  battle.advanceTo(0);improveRoster(battle,sequence);
  for (let time = 0.5; time <= limit && !battle.session.result; time += 0.5) {
    battle.advanceTo(time);
    if (!battle.session.result) { chooseEarned(battle,sequence); improveRoster(battle,sequence); }
  }
  const session = battle.session;
  const trace = session.trace;
  return {
    seed, preference, run_id: runId,
    input_policy: 'spend only earned coins; merge equal same-god tiers into older target; choose first offered core else first card; one action pass each0.5battle seconds',
    injected_damage: false, injected_cards: false, injected_coins: false,
    result: session.result, simulation_time: session.now, reached_limit: !session.result,
    totals: session.totals, wave_starts: session.waveStarts,
    roster: session.units.map(({id,god,tier,slot})=>({id,god,tier,slot})),
    acquired_cards: session.progression.acquired,
    accepted_hits: trace.filter(row=>row.action==='hit' && row.accepted).length,
    actual_wall_hits: trace.filter(row=>row.kind==='actor-event' && row.event.kind==='wall-damage').length,
    reactions: trace.filter(row=>row.kind==='resolved-hit' && row.reaction).map(({at,reaction,targetId})=>({at,reaction,targetId})),
    synergies: battle.book.snapshot().conversions ?? [],
    limitations: ['无界面自动策略，不是玩家试玩或胜率统计', '仅g1、无培养及每日道具', '固定内部运动精度0.05秒，非性能验收'],
  };
}
