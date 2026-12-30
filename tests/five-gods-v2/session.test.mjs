// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RunSession } from '../../prototypes/five-gods-v2/core/session.mjs';
const base = new URL('../../prototypes/five-gods-v2/data/', import.meta.url);
const config = JSON.parse(await readFile(new URL('battle_config.json', base), 'utf8'));
const runConfig = JSON.parse(await readFile(new URL('run_config.json', base), 'utf8'));
const cards = JSON.parse(await readFile(new URL('cards.json', base), 'utf8'));

function session(extra = {}) { return new RunSession({ config, runConfig, cards, seed: 11, preference: 'wind', runId: 'h1', ...extra }); }
function kill(s, target, time = s.now, id = `kill:${target.originalId}`) {
  return s.enqueueResolvedHit({ id, time, originalId: target.originalId, rawDamage: target.maxHp,
    preCurtainDamage: target.maxHp, attack: { id, damageOncePerOriginal: true } });
}
function clearActive(s, time = s.now) {
  s.targets.filter(t => t.alive).forEach(t => kill(s, t, time)); s.advanceTo(time);
}
function advanceAndClear(s, time) { s.advanceTo(time); clearActive(s); }

test('real initial wallet handles three commands serially and rejected inputs preserve the complete state', () => {
  const s = session(); s.advanceTo(0);
  for (const [i,cost] of [10,15,20].entries()) {
    const result = s.command({ id: `summon${i}`, op: 'summon' });
    assert.equal(result.accepted, true); assert.equal(result.cost, cost);
  }
  assert.equal(s.totals.coins, 0); assert.equal(s.units.length, 3);
  const before = s.snapshot();
  assert.equal(s.command({ id: 'no-money', op: 'summon' }).accepted, false);
  assert.equal(s.command({ id: 'bad-merge', op: 'merge', sourceSlot: 0, targetSlot: 0 }).accepted, false);
  assert.deepEqual(s.snapshot(), before);
});

test('a legal same-kind merge spends no coins or RNG and inherits only its target clock', () => {
  // Seed 1 naturally yields water/ice/water across the protected first two;
  // normal 45 coins still fund the three ingredients, without injected units.
  const s=session({seed:1});for(let n=0;n<3;n++)s.command({id:`s${n}`,op:'summon'});s.advanceTo(.9);
  const water=s.units.filter(u=>u.god==='water');assert.equal(water.length,2);
  const before=s.snapshot(), target=water[1];
  const merged=s.command({id:'merge',op:'merge',sourceSlot:water[0].slot,targetSlot:target.slot});
  assert.equal(merged.accepted,true);assert.equal(merged.unit.slot,target.slot);assert.equal(merged.unit.tier,2);
  assert.equal(s.totals.coins,0);assert.deepEqual(s.snapshot().rng,before.rng);
  assert.equal(merged.unit.bodyReadiness.remaining,target.bodyReadiness.remaining);
  assert.equal(s.units.length,2);assert.equal(s.snapshot().roster.summonCount,3);
  assert.equal(s.units.some(u=>u.id===water[0].id||u.id===target.id),false);
});

test('a temporary empty field does not skip W1 batches; its real clear boundary starts W2 immediately', () => {
  const s = session(); s.advanceTo(0); clearActive(s);
  s.advanceTo(10); clearActive(s);
  assert.equal(s.waveStarts.length, 1);
  advanceAndClear(s, 14); advanceAndClear(s, 21);
  assert.deepEqual(s.waveStarts.map(w => [w.wave,w.at,w.reason]), [[1,0,'initial'],[2,21,'cleared']]);
  const w2 = s.targets.filter(t => t.alive);
  assert.equal(w2.length, 6);
  assert.equal(w2.every(t => t.originalId.includes(':w2:')), true);
  assert.equal(s.totals.kills, 15); // New 0-second batch was not hit by earlier W1 damage.
});

test('56-second overlap preserves earlier enemies and those enemies block a later early clear', () => {
  const s = session(); s.advanceTo(56);
  assert.deepEqual(s.waveStarts.map(w => w.at), [0,56]);
  assert.equal(s.targets.filter(t => t.alive && t.originalId.includes(':w1:')).length, 15);
  s.advanceTo(81.2);
  s.targets.filter(t => t.alive && t.originalId.includes(':w2:')).forEach(t => kill(s,t)); s.advanceTo(s.now);
  assert.equal(s.waveStarts.length, 2);
  s.advanceTo(112);
  assert.deepEqual(s.waveStarts.map(w => w.at), [0,56,112]);
});

test('clear and deadline at 56 open one wave and stale boundaries cannot jump again', () => {
  const s = session(); s.advanceTo(55);
  s.targets.filter(t => t.alive).forEach(t => kill(s,t,56)); s.advanceTo(56);
  assert.equal(s.waveStarts.length, 2); assert.equal(s.waveStarts[1].at,56);
  assert.equal(s.targets.filter(t => t.alive).length,6);
  assert.equal(s.totals.kills,15);
});

test('all 252 real planned identities settle via dynamically advanced waves, without budget injection', () => {
  const s = session();
  // Deliberately injected resolved hits, not AI/DPS/natural playtest evidence.
  // Adapt to actual starts rather than hardcoding fixed 0/56/112/168/224 schedule.
  let iterations = 0;
  while (!s.result && iterations++ < 100) {
    const snap = s.snapshot();
    const spawns = snap.pending.filter(e => e.payload.action === 'spawn').map(e => e.time);
    const next = spawns.length ? Math.min(...spawns) : s.now;
    s.advanceTo(next); clearActive(s);
  }
  assert.ok(iterations < 100);
  // Build exact IEEE timestamps from independent D339 offsets, without rounding the event clock.
  const third = 21 + 25.2, fourth = third + 33.6, fifth = fourth + 42;
  assert.deepEqual(s.result, { outcome: 'victory', at: fifth + 50.4 });
  assert.deepEqual(s.waveStarts.map(w => w.at), [0,21,third,fourth,fifth]);
  assert.deepEqual(s.totals, { coins:5825, xp:252, choices:10, kills:252, wallHp:3000 });
  assert.equal(s.pendingChoices,10);
  assert.equal(s.choiceState.entries.every(e => e.generated === false),true);
  assert.equal(s.enqueueResolvedHit({id:'late',time:s.now+1,originalId:s.targets[0].originalId,
    rawDamage:100,preCurtainDamage:100,attack:{id:'late'}}),false);
});

test('late resolved hits/melee and duplicate adapter events leave serial and full session snapshot unchanged', () => {
  const s=session();s.advanceTo(0);const target=s.targets.find(t=>t.alive);
  const hit={id:'unique-hit',time:1,originalId:target.originalId,rawDamage:1,preCurtainDamage:1,attack:{id:'shot'}};
  assert.equal(s.enqueueResolvedHit(hit),true);
  const beforeDuplicate=s.snapshot();
  assert.equal(s.enqueueResolvedHit(hit),false);
  assert.deepEqual(s.snapshot(),beforeDuplicate);
  s.enqueueProjectile({id:'break-wall',time:.5,target:'wall',damage:3000});s.advanceTo(2);
  const beforeLocked=s.snapshot();
  assert.equal(s.enqueueResolvedHit({...hit,id:'late',time:3}),false);
  assert.equal(s.enqueueMelee({id:'late-melee',time:3,originalId:target.originalId,lifeSegmentId:target.lifeSegmentId,damage:1}),false);
  assert.deepEqual(s.snapshot(),beforeLocked);
});

test('malformed H2 adapter inputs are rejected before queuing or committing any attack state', () => {
  const s=session();s.advanceTo(0);const t=s.targets.find(t=>t.alive), before=s.snapshot();
  assert.throws(()=>s.enqueueResolvedHit({id:'p0-invalid',time:1,originalId:t.originalId,
    rawDamage:0,preCurtainDamage:1,attack:{id:'invalid'}}));
  assert.deepEqual(s.snapshot(),before);
  assert.throws(()=>s.enqueueResolvedHit({id:'policy-invalid',time:1,originalId:t.originalId,
    rawDamage:1,preCurtainDamage:1,attack:{id:'invalid',damageOncePerOriginal:1}}));
  assert.deepEqual(s.snapshot(),before);
  assert.throws(()=>s.enqueueMelee({id:'unknown',time:1,originalId:'unknown',lifeSegmentId:'unknown:life1',damage:1}));
  assert.throws(()=>s.enqueueMelee({id:'missing-life',time:1,originalId:t.originalId,damage:1}));
  assert.deepEqual(s.snapshot(),before);
});

test('a local background pause retains battle time, seed and pending waves across JSON restore', () => {
  const s = session(); s.command({ id:'first',op:'summon' }); s.advanceTo(6);
  s.pause('background'); const before=s.snapshot(); s.advanceTo(10000);
  assert.deepEqual(s.snapshot(),before);
  const resumed=RunSession.restore(JSON.parse(JSON.stringify(before)));
  assert.equal(resumed.pauseReason,'background'); assert.equal(resumed.resume(),true);
  resumed.advanceTo(7); s.resume(); s.advanceTo(7);
  assert.deepEqual(resumed.snapshot(),s.snapshot());
  assert.deepEqual(resumed.command({id:'second',op:'summon'}),s.command({id:'second',op:'summon'}));
  assert.deepEqual(resumed.snapshot(),s.snapshot());
});

test('an independent restart resets all run state and keeps old earned totals isolated', () => {
  const s=session();s.command({id:'summon',op:'summon'});advanceAndClear(s,0);
  assert.throws(()=>s.restart({runId:'new',seed:11}));
  s.enqueueProjectile({id:'break',time:1,target:'wall',damage:3000});s.advanceTo(1);
  const old=s.snapshot(), fresh=s.restart({runId:'new',seed:11});
  assert.deepEqual(fresh.totals,{coins:45,xp:0,choices:0,kills:0,wallHp:3000});
  assert.equal(fresh.units.length,0);assert.equal(fresh.pendingChoices,0);assert.equal(fresh.now,0);
  assert.equal(fresh.snapshot().roster.summonCount,0);assert.equal(fresh.snapshot().rng.draws,0);
  assert.equal(fresh.targets.every(t=>t.originalId.startsWith('new:')&&t.status==='planned'),true);
  assert.equal(fresh.result,null);assert.deepEqual(s.snapshot(),old);
  assert.throws(()=>s.restart({runId:'h1',seed:11}));
});

test('Boss deaths pay independently and never bypass remaining enemies or planned batches', () => {
  const s=session();s.advanceTo(224);
  const small=s.targets.find(t=>t.originalId.endsWith('w3:boss'));
  const big=s.targets.find(t=>t.originalId.endsWith('w5:boss'));
  kill(s,small);kill(s,big);s.advanceTo(224);
  assert.equal(s.totals.coins,645);assert.equal(s.totals.kills,2);assert.equal(s.result,null);
  assert.equal(s.targets.some(t=>t.status==='planned'),true);
  assert.equal(s.targets.some(t=>t.alive),true);
});

test('FIFO manual opening pauses, defers and restores exact candidates without generating later entries', () => {
  const s=session(); s.command({id:'first',op:'summon'}); advanceAndClear(s,0); advanceAndClear(s,7); advanceAndClear(s,14);
  assert.equal(s.pendingChoices,1);
  const opened=s.command({id:'open1',op:'openChoices'}); assert.equal(opened.accepted,true);
  assert.equal(s.paused,true); assert.equal(s.pauseReason,'choices');
  const saved=s.snapshot(), candidateIds=opened.choice.candidates.map(c=>c.id);
  assert.ok(candidateIds.length>0);
  const restored=RunSession.restore(JSON.parse(JSON.stringify(saved)));
  assert.equal(restored.resume(),false);
  assert.equal(restored.command({id:'no-summon',op:'summon'}).reason,'paused');
  assert.deepEqual(restored.snapshot(),saved);
  assert.equal(restored.choiceAction({op:'defer'}).accepted,true);
  const reopened=restored.command({id:'open2',op:'openChoices'});
  assert.deepEqual(reopened.choice.candidates.map(c=>c.id),candidateIds);
  assert.equal(restored.choiceAction({op:'select',cardId:candidateIds[0]}).accepted,true);
  assert.equal(restored.choiceAction({op:'confirm'}).accepted,true);
  assert.equal(restored.paused,false); assert.equal(restored.pendingChoices,0);
  assert.equal(restored.progression.acquired.length,1);
});

test('wall zero before a later kill locks defeat while same-time kill cancels an unissued living-source melee', () => {
  const early=session(); early.advanceTo(0);
  early.enqueueProjectile({id:'wall-shot',time:5.95,target:'wall',damage:3000});
  kill(early,early.targets.find(t=>t.alive),6.05); early.advanceTo(10);
  assert.deepEqual(early.result,{outcome:'defeat',at:5.95}); assert.equal(early.totals.kills,0);
  const before=early.snapshot(); assert.equal(early.command({id:'after',op:'summon'}).accepted,false);
  assert.deepEqual(early.snapshot(),before);
  const same=session(); same.advanceTo(0); const enemy=same.targets.find(t=>t.alive);
  same.enqueueMelee({id:'melee',time:1,originalId:enemy.originalId,lifeSegmentId:enemy.lifeSegmentId,damage:3000});
  kill(same,enemy,1); same.advanceTo(1);
  assert.equal(same.result,null);assert.equal(same.totals.wallHp,3000);assert.equal(same.totals.kills,1);
});

test('a future pet projectile does not block final victory, but a legal old wall projectile does', () => {
  for(const target of ['pet','wall']){
    const s=session();s.enqueueProjectile({id:'old',time:300,target,damage:20});
    let iterations=0;
    while(s.totals.kills<252&&iterations++<100){
      const times=s.snapshot().pending.filter(e=>e.payload.action==='spawn').map(e=>e.time);
      s.advanceTo(times.length?Math.min(...times):s.now); clearActive(s);
    }
    assert.equal(s.totals.kills,252);
    if(target==='pet')assert.equal(s.result.outcome,'victory');
    else{assert.equal(s.result,null);s.advanceTo(300);assert.equal(s.result.outcome,'victory');assert.equal(s.totals.wallHp,2980);}
  }
});
