// PROTOTYPE - NOT FOR PRODUCTION
// D319/D320 controlled combat fixtures and AC-463. Runs use the actual
// timeline and JSON combat data. Forced units/HP isolate the interaction.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';

const data = Object.fromEntries(Object.entries({
  config:'battle_config',runConfig:'run_config',cards:'cards',playerConfig:'player_combat',
  actorConfig:'actor_combat',runtimeConfig:'runtime_config',dailyItems:'daily_items',
}).map(([key,name])=>[key,JSON.parse(readFileSync(new URL('../../prototypes/five-gods-v2/data/'+name+'.json',import.meta.url),'utf8'))]));
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-8,x+' != '+y);
const replay = b => BattleRuntime.restore(JSON.parse(JSON.stringify(b.save())));
const hits = b => b.session.trace.filter(e=>e.kind==='resolved-hit');
const use = (b,itemId,id=itemId) => b.command({op:'useDaily',itemId,id});
const summon = (b,id='first') => b.command({op:'summon',id}).unit;
const first = b=>b.session.units.find(u=>u.spawnOrder===1);
function fixture({god='fire',active=[],passive=[],hp=1e6,count=1,boss=null,spawn=true,seed=11}={}) {
  const input=structuredClone(data);
  input.config.rules.original_enemy_count=count+Number(!!boss);
  input.config.waves=[{wave:1,boss,batches:[{at_s:0,enemies:Array(count).fill('marcher')}]}];
  input.config.enemies.marcher.health=hp;
  input.runConfig.summon.preferred_weight=1e12;
  input.runtimeConfig.layout.unit_x_by_slot.fill(50);
  const b=new BattleRuntime({...input,inventory:{active,passive},preference:god,seed,runId:'daily'});
  b.advanceTo(0);
  if(spawn)assert.equal(summon(b).god,god);
  return b;
}
function grant(b,...ids) {
  const snap=b.save();
  snap.choices.acquired.push(...ids);snap.choices.earned+=ids.length;
  const restored=BattleRuntime.restore(snap);
  restored.abilities.onProgression(restored.now);
  return restored;
}

test('only the start inventory is used and unknown, duplicate or over-cap items are rejected',()=>{
  const active=['A02'],passive=['P01'],b=fixture({active,passive});
  active.push('A08');passive.length=0;
  const view=b.dailyView();view.active[0].cooldown_s=1;
  assert.equal(b.dailyView().active[0].cooldown_s,60);
  assert.deepEqual(b.dailyView().passive.map(p=>p.id),['P01']);
  assert.equal(use(b,'A08').reason,'daily-not-owned');
  assert.equal(use(fixture({active:['A01']}),'A01').reason,'daily-not-implemented');
  assert.throws(()=>fixture({active:['A02','P01']}));
  assert.throws(()=>fixture({passive:['P01','P01']}));
  assert.throws(()=>fixture({active:['A02','A08','A01']}));
  assert.throws(()=>fixture({passive:['P01','P02','P04','P05','P08']}));
});

test('P05 pays at 7.2-second S2 boundaries, never pays while paused and preserves the next index across restore',()=>{
  const b=fixture({passive:['P05'],spawn:false});
  b.advanceTo(7.199);
  assert.equal(b.session.totals.coins,45);
  b.advanceTo(7.2);
  assert.equal(b.session.totals.coins,47);
  assert.equal(b.dailyView().bonusCoins,2);
  b.advanceTo(21.6);
  assert.equal(b.dailyView().bonusCoins,9);
  b.session.pause('manual');
  b.advanceTo(64.8);
  assert.equal(b.session.now,21.6);
  assert.equal(b.dailyView().bonusCoins,9);
  const restored=replay(b);
  for (const copy of [b,restored]) {
    copy.session.resume();
    copy.advanceTo(64.8);
    assert.deepEqual(copy.session.trace.filter(row=>row.action==='daily-income').map(row=>row.amount),[2,3,4,5,6,7,8,9,10]);
    assert.equal(copy.session.totals.coins,99);
    assert.equal(copy.dailyView().bonusCoins,54);
    copy.advanceTo(72);
    assert.equal(copy.dailyView().bonusCoins,64);
    assert.equal(copy.session.totals.xp,0);
    assert.equal(copy.session.creditDaily(11,10),false);
  }
  assert.deepEqual(b.save(),restored.save());
});

test('A02 and A08 reject missing sources, missing A08 targets, duplicate receipts, pause and cooldown without consuming charges',()=>{
  const b=fixture({active:['A02','A08'],spawn:false});
  const saved=b.save();
  assert.equal(use(b,'A02').reason,'daily-no-source');
  assert.equal(use(b,'A08').reason,'daily-no-source');
  assert.deepEqual(b.save(),saved);
  summon(b);
  b.session.updateCombatTarget(b.activeTargets[0].originalId,{attackable:false});
  assert.equal(use(b,'A08').reason,'daily-no-target');
  assert.equal(use(b,'A02').accepted,true);
  assert.equal(use(b,'A02').reason,'duplicate-command');
  assert.equal(use(b,'A02','again').reason,'daily-cooldown');
  b.advanceTo(2);
  b.session.pause('manual');
  assert.equal(use(b,'A02','while-paused').reason,'paused');
  assert.deepEqual(b.dailyView().active.map(item=>[item.remaining,item.activeRemaining]),[[58,6],[0,0]]);
  const copy=replay(b);
  copy.session.resume();
  copy.advanceTo(60);
  assert.ok(use(copy,'A02','second').accepted);
});

test('A08 snapshots the greatest A, tie-breaks by birth, hits once each without crit, reactions, attachment or second curtain removal',()=>{
  let b=fixture({active:['A02','A08'],passive:['P01'],count:3});
  summon(b,'second');
  const snap=b.save();
  snap.ledger.enemies[0].curtainLayers=3;
  b=BattleRuntime.restore(snap);
  const target=b.activeTargets[1];
  b.hit({attackId:'ice-primer',element:'ice',target,rawDamage:0});
  const initialAttachment=b.elements.stateFor(target.originalId,b.now).attachment;
  assert.ok(initialAttachment);
  assert.equal(b.useDaily({op:'useDaily',id:'bypass',itemId:'A02'}).accepted,false);
  assert.ok(use(b,'A02').accepted);
  assert.ok(use(b,'A08').accepted);
  const cast=b.session.trace.find(e=>e.kind==='daily-cast' && e.itemId==='A08');
  assert.equal(cast.source.id,first(b).id);
  const records=hits(b).filter(row=>row.attackId==='daily:A08:A08');
  assert.equal(records.length,3);
  assert.equal(new Set(records.map(row=>row.targetId)).size,3);
  for (const [i,h] of records.entries()) {
    assert.equal(h.element,'fire');
    close(h.rawDamage,11*6*1.3);
    close(h.hpLoss,h.rawDamage*.9*(i===0?.5:1));
    assert.equal(h.criticalRoll,null);assert.equal(h.critical,false);
    assert.equal(h.reaction,null);assert.deepEqual(h.effects,[]);
  }
  assert.equal(b.activeTargets[0].curtainLayers,2);
  assert.deepEqual(b.elements.stateFor(target.originalId,b.now).attachment,initialAttachment);
  assert.equal(b.dailyView().active[1].remaining,75);
  assert.equal(use(b,'A08','second-use').reason,'daily-cooldown');
  assert.deepEqual(replay(b).save(),b.save());
});

test('A08 selects the stronger merged body and respects bulwark guarding and immune targets',()=>{
  const b=fixture({active:['A08'],boss:'bulwark'});
  const second=summon(b,'other');
  const third=summon(b,'third');
  assert.ok(b.command({op:'merge',id:'merge',sourceSlot:first(b).slot,targetSlot:third.slot}).accepted);
  const [immune,guard]=b.activeTargets;
  b.session.updateCombatTarget(immune.originalId,{damageImmune:true});
  const factor=b.actors.enemyModifiers(guard.originalId,b.now).damageFactor;
  assert.ok(use(b,'A08').accepted);
  const [blocked,hit]=hits(b);
  assert.equal(hit.rawDamage,120);
  assert.equal(hit.element,'fire');
  close(hit.hpLoss,120*(1-guard.resistances.fire)*factor);
  assert.equal(blocked.hpLoss,0);
  assert.notEqual(second.god,'fire');
});

test('A02 changes new projectiles once only and leaves old shots and base attack untouched across expiry and resume',()=>{
  let b=fixture({active:['A02'],passive:['P01']});
  b.advanceTo(1.8);
  assert.ok(use(b,'A02').accepted);
  b.advanceTo(3.6);
  b=replay(b);
  b.advanceTo(11.7);
  const fire=hits(b).filter(h=>h.attackId.startsWith('ability:') && h.segmentId==='direct');
  close(fire[0].rawDamage,11*.8);
  close(fire[1].rawDamage,11*.8*1.3);
  close(fire.at(-1).rawDamage,11*.8);
  assert.ok([...b.abilities.instances.values()].every(instance=>instance.attack===11));
  assert.equal(b.dailyView().active[0].activeRemaining,0);
});

test('P01 and P02 multiply once with attack and speed cards, P04 applies to damage skills only, P08 extends only attachment',()=>{
  let b=grant(fixture({passive:['P01','P02','P04','P08']}),'fire_speed','fire_attack','fire_core_1');
  b=replay(b);
  const unit=first(b), record=b.abilities.records.get(unit.id);
  close(b.session.bodyReadiness(unit.id).duration,1.8/1.1/1.15);
  close(record.innate.duration,7.2*.92);
  close(record.core.duration,14.4*.92);
  close(b.abilities._attack(unit,0),11*data.playerConfig.normal_cards.fire_attack.attack_multiplier);
  const target=b.activeTargets[0];
  const result=b.hit({attackId:'new',target,element:'ice',rawDamage:0});
  assert.equal(result.planned.effects[0].duration,3.5);
  const frozen=b.hit({attackId:'freeze',target,element:'water',rawDamage:0});
  const baseline=fixture();
  baseline.hit({attackId:'new',target:baseline.activeTargets[0],element:'ice',rawDamage:0});
  const same=baseline.hit({attackId:'freeze',target:baseline.activeTargets[0],element:'water',rawDamage:0});
  assert.deepEqual(frozen.planned.effects.filter(e=>e.kind==='freeze'),same.planned.effects.filter(e=>e.kind==='freeze'));
});

test('water pet receives P01 at birth and A02 per new attack, P04 changes summon cooldown only',()=>{
  let b=grant(fixture({god:'water',active:['A02'],passive:['P01','P02','P04']}),'water_core_1');
  const unit=first(b), record=b.abilities.records.get(unit.id);
  close(record.innate.duration,8.4);close(record.core.duration,24.288);
  const target=b.activeTargets[0];
  b.displace(target,{x:50-target.position.x,y:5-target.position.y},0);
  b.abilities._core(unit,0);
  b.advanceTo(.1);
  const pet=b.actors.activePets()[0];
  assert.ok(pet.windup);
  close(pet.attackSnapshot,11);
  assert.ok(use(b,'A02').accepted);
  b=replay(b);
  b.advanceTo(10.8);
  const attacked=hits(b).filter(h=>h.attackId.startsWith('pet:'));
  assert.ok(attacked.length>=5);
  close(attacked[0].rawDamage,6.6);
  close(attacked[1].rawDamage,6.6*1.3);
  close(attacked.at(-1).rawDamage,6.6);
});

test('victory and restart keep shop effects in their own run and reset income and ready slots',()=>{
  const b=fixture({hp:50,active:['A02','A08'],passive:['P01','P05','P08']});
  assert.ok(use(b,'A02').accepted);
  assert.ok(use(b,'A08').accepted);
  assert.equal(b.session.result.outcome,'victory');
  assert.equal(b.session.totals.kills,1);
  b.advanceTo(80);
  assert.equal(b.dailyView().bonusCoins,0);
  assert.equal(use(b,'A08','after').reason,'result-locked');
  const next=b.restart({runId:'new',seed:3,inventory:{active:['A08'],passive:['P02']}});
  assert.equal(next.dailyView().active[0].remaining,0);
  assert.deepEqual(next.dailyView().passive.map(x=>x.id),['P02']);
  assert.equal(next.dailyView().bonusCoins,0);assert.equal(next.dailyAttackMultiplier,1);
  assert.equal(next.session.totals.coins,45);
});

test('A02 expires on the half-open 8s boundary while a projectile from 7.9s keeps its bonus past expiry',()=>{
  let b=fixture({active:['A02']});
  assert.ok(use(b,'A02').accepted);
  const fire=time=>{
    b.advanceTo(time);
    b.abilities._body(first(b),time);
    return [...b.abilities.instances.keys()].at(-1);
  };
  const before=fire(7.9);
  b=replay(b);
  const after=fire(8);
  b.advanceTo(9.5);
  const a=hits(b).find(r=>r.attackId===before);
  const z=hits(b).find(r=>r.attackId===after);
  assert.ok(a.at>8);
  close(a.rawDamage,10*.8*1.3);
  close(z.rawDamage,10*.8);
});

test('a fused fire vortex keeps only the originating wind action’s A02 snapshot',()=>{
  for (const beforeWind of [false,true]) {
    let b=fixture({god:'wind',seed:2,active:['A02']});
    assert.equal(summon(b,'second').god,'fire');
    const target=b.activeTargets[0];
    b.displace(target,{x:50-target.position.x,y:15-target.position.y},0);
    b=grant(b,'wind_core_1','fire_core_1');
    if(beforeWind)assert.ok(use(b,'A02').accepted);
    b.abilities._core(first(b),0);
    if(!beforeWind)assert.ok(use(b,'A02').accepted);
    b.abilities._core(b.session.units.find(u=>u.god==='fire'),0);
    b.advanceTo(.52);
    b=replay(b);
    b.advanceTo(1.1);
    const vortex=hits(b).filter(h=>h.segmentId.startsWith('vortex:'));
    assert.equal(vortex.length,2);
    for(const hit of vortex) {
      assert.equal(hit.element,'fire');
      close(hit.rawDamage,10*data.playerConfig.fusions.fire_vortex.coefficient*(beforeWind?1.3:1));
    }
  }
});
