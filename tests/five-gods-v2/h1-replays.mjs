// PROTOTYPE - NOT FOR PRODUCTION
// H1 controlled integration evidence; hits are supplied by the fixture, not gameplay AI.
import { RunSession } from '../../prototypes/five-gods-v2/core/session.mjs';

export function runH1Replays({ config, runConfig, cards }) {
  const create = runId => new RunSession({ config, runConfig, cards, seed: 11, preference: 'wind', runId });
  const clear = session => {
    for (const target of session.targets.filter(t => t.alive)) session.enqueueResolvedHit({
      id: `injected:${target.originalId}`, time: session.now, originalId: target.originalId,
      rawDamage: target.maxHp, preCurtainDamage: target.maxHp,
      attack: { id: `fixture:${target.originalId}`, damageOncePerOriginal: true },
    });
    session.advanceTo(session.now);
  };
  const early = create('h1-controlled-early-clear');
  for (let i = 0; i < 3; i++) early.command({ id: `summon:${i}`, op: 'summon' });
  const wallet = early.totals.coins;
  const rejectedBefore = early.snapshot();
  const rejected = early.command({ id: 'no-funds', op: 'summon' });
  const rejectedUnchanged = JSON.stringify(rejectedBefore) === JSON.stringify(early.snapshot());
  early.advanceTo(0); clear(early); early.advanceTo(7); clear(early); early.advanceTo(14); clear(early);
  const open = early.command({ id: 'open-first', op: 'openChoices' });
  const saved = JSON.parse(JSON.stringify(early.snapshot()));
  const recovered = RunSession.restore(saved);
  const restoreEqual = JSON.stringify(recovered.snapshot()) === JSON.stringify(saved);
  recovered.advanceTo(10000);
  const pauseIgnoredOfflineTime = recovered.now === 14;
  recovered.choiceAction({ op: 'select', cardId: open.choice.candidates[0].id });
  recovered.choiceAction({ op: 'confirm' });
  let guard = 0;
  while (!recovered.result && guard++ < 100) {
    const spawns = recovered.snapshot().pending.filter(e => e.payload.action === 'spawn').map(e => e.time);
    if (!spawns.length) throw new Error('Controlled clear fixture stopped before all originals settled');
    recovered.advanceTo(Math.min(...spawns)); clear(recovered);
  }
  if (guard >= 100) throw new Error('Controlled replay did not close');
  const overlap = create('h1-controlled-overlap'); overlap.advanceTo(112);
  const defeat = create('h1-controlled-defeat'); defeat.advanceTo(0);
  defeat.enqueueProjectile({ id: 'wall-before-kill', time: 5.95, target: 'wall', damage: config.rules.wall_hp });
  const target = defeat.targets.find(t => t.alive);
  defeat.enqueueResolvedHit({ id: 'late-kill', time: 6.05, originalId: target.originalId,
    rawDamage: target.maxHp, preCurtainDamage: target.maxHp, attack: { id: 'late-kill' } });
  defeat.advanceTo(10);
  return {
    fixture_id: 'h1-run-state-controlled-v1', seed: 11, natural_playtest: false, input_damage: 'fixture-injected',
    checks: { initial_three_summons_balance: wallet, rejected_summon: rejected, rejected_state_unchanged: rejectedUnchanged,
      json_restore_equal: restoreEqual, paused_advance_ignored: pauseIgnoredOfflineTime },
    dynamic_clear: recovered.snapshot(), overlap_at_112: overlap.snapshot(), early_defeat: defeat.snapshot(),
  };
}
