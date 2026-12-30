// B3 isolated simulation tests. Frozen M1 sources with M2 targeting and M3 daily
// adapters only. Use node --test tests/m3/daily.test.mjs under Node 24.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,createRequire} from 'node:module';
import {configureDaily} from '../../src/m3/daily.mjs';
import {DailyGround} from '../../src/m3/daily-runtime.mjs';
import targeted from '../../tools/m2/targeted.cjs';
import daily from '../../tools/m3/daily.cjs';
const base = new URL('../../prototypes/five-gods-v2/',import.meta.url);
const require = createRequire(base.href+'daily-tests.cjs');
const hooks = registerHooks({load(url,context,nextLoad) {
  const result = nextLoad(url,context);
  if (!url.startsWith(base.href) || !url.endsWith('.mjs')) return result;
  const file = url.slice(base.href.length);
  return {...result,source:daily(file,targeted(file,result.source.toString()))};
}});
const {BattleEngine} = await import(new URL('adapter/engine.mjs',base));
const {BattleRuntime} = await import(new URL('core/combat.mjs',base));
hooks.deregister();
const files = {config:'battle_config',runConfig:'run_config',cards:'cards',actorConfig:'actor_combat',
  playerConfig:'player_combat',runtimeConfig:'runtime_config',dailyItems:'daily_items'};
function tables(){
  const result = structuredClone(Object.fromEntries(Object.entries(files)
    .map(([key,file])=>[key,require('./data/'+file+'.json')])));
  const baseTargeted = require('../../data/m26_targeted.json');
  for(const item of result.dailyItems.items)Object.assign(item,baseTargeted[item.id]);
  return configureDaily(result);
}
function fixture(active=[],passive=[],change=()=>{}){
  const data=tables(); change(data);
  let i=0;
  const e=new BattleEngine(data,{seed:()=>37,identity:()=>String(++i),clock:()=>1700000000000});
  e.market.shop.inventory=()=>({active,passive});
  assert.ok(e.handle('start',{preference:'ice'}).accepted);
  return e;
}
const use=(e,itemId,targetId)=>e.handle('useDaily',{itemId,targetId});
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y);

test('EX01 · 20 unique implemented items with two active and four passive slots',()=>{
  const t=tables().dailyItems;
  assert.equal(t.items.length,20);
  assert.equal(new Set(t.items.filter(item=>item.implemented).map(item=>item.id)).size,20);
  assert.deepEqual(t.limits,{active:2,passive:4});
  assert.equal(t.items.filter(item=>item.kind==='active').length,8);
});

test('EX03/28 · blessings keep the old attack, add on merge, persist on restore and reset on new run',()=>{
  const e=fixture(['A04','A01'],['P01'],data=>{data.config.rules.initial_coins=1000;});
  assert.equal(use(e,'A04','pet:1').accepted,false);
  for(let i=0;i<6;i++)e.handle('summon');
  const units=e.frame().roster.units;
  const a=units.find(u=>units.some(v=>v.god===u.god&&v.id!==u.id));
  const b=units.find(v=>v.god===a.god&&v.id!==a.id);
  const abi=e.battle.abilities, shot=abi._profile(a,'body',0);
  assert.ok(use(e,'A04',a.id).accepted);
  assert.equal(use(e,'A04',b.id).reason,'daily-cooldown');
  close(shot.attack,11);
  close(abi._attack(a,0),12.1);
  // Direct fixture for two stacked sources, without waiting five cooldowns.
  abi.records.get(a.id).blessings=2;
  abi.records.get(b.id).blessings=3;
  assert.ok(e.handle('merge',{sourceId:a.id,targetId:b.id,sourceSlot:a.slot,targetSlot:b.slot}).accepted);
  const merged=e.frame().roster.units.find(u=>u.slot===b.slot);
  assert.equal(merged.blessings,5);
  close(abi._attack(merged,0),33);
  assert.ok(use(e,'A01',merged.id).accepted);
  const restored=BattleRuntime.restore(e.battle.save());
  assert.equal(restored.abilities.records.get(merged.id).blessings,5);
  assert.equal(restored.dailyView().active[0].remaining,60);
  const fresh=fixture(['A04']);fresh.handle('summon');
  assert.equal(fresh.frame().roster.units[0].blessings,0);
});

test('EX07 · hourglass halves current skill time only, rejects ready targets',()=>{
  const e=fixture(['A05'],['P04']);
  const unit=e.handle('summon').frame.roster.units[0];
  assert.ok(unit.canHasten);
  const record=e.battle.abilities.records.get(unit.id);
  record.core=e.battle.abilities._newClock('test',4,0);
  const before=record.innate.remaining;
  assert.ok(use(e,'A05',unit.id).accepted);
  close(record.innate.remaining,before/2);
  assert.equal(record.core.remaining,2);
  assert.equal(record.innate.duration,before);
  assert.equal(e.frame().daily.active[0].remaining,65);
  const ready=fixture(['A05']);
  const u=ready.handle('summon').frame.roster.units[0];
  const r=ready.battle.abilities.records.get(u.id);
  r.innate=ready.battle.abilities._newClock('ready',4,0,true);
  assert.equal(use(ready,'A05',u.id).accepted,false);
  assert.equal(ready.frame().daily.active[0].remaining,0);
});

test('EX08/09 · current enemies receive slow and weakness, new enemies and old shots do not',()=>{
  const e=fixture(['A06','A07']);
  const targets=e.battle.activeTargets, first=targets[0];
  const actors=e.battle.actors, actor=actors.enemies.get(first.originalId);
  const old=actors.weakenedDamage(actor,0,20);
  assert.ok(use(e,'A06').accepted);
  assert.ok(use(e,'A07').accepted);
  close(e.battle.elements.motionAt(actor.id,0).slow,.5);
  assert.equal(actors.weakenedDamage(actor,0,20),14);
  assert.equal(actors.weakenedDamage(actor,8,20),20);
  assert.equal(old,20);
  assert.equal(actors.weakenedDamage({...actor,lifeSegmentId:'new'},1,20),20);
  const restored=BattleRuntime.restore(e.battle.save());
  assert.equal(restored.actors.weakenedDamage(restored.actors.enemies.get(actor.id),3,20),14);
  e.advance(8);
  assert.equal(e.battle.elements.motionAt(actor.id,8).slow,0);
  assert.ok(e.battle.activeTargets.length>targets.length);
  assert.ok(e.frame().enemies.every(t=>t.slow===0));
});

test('EX05/10 · skill ×1.20 and team ×1.30 only apply to eligible action snapshots',()=>{
  const e=fixture(['A02','A08'],['P03']);
  const unit=e.handle('summon').frame.roster.units[0];
  const a=e.battle.abilities;
  const old=a._profile(unit,'innate',0);
  use(e,'A02');
  close(a._profile(unit,'body',0).dailyMultiplier,1.3);
  close(a._profile(unit,'innate',0).dailyMultiplier,1.56);
  close(a._profile(unit,'core',0).dailyMultiplier,1.56);
  close(old.dailyMultiplier,1.2);
  assert.ok(use(e,'A08').accepted);
  close(e.battle.session.trace.find(x=>x.itemId==='A08').rawDamage,78);
});

test('P06 and P05 · simultaneous periodic events add free slots and coins, restore without restarting',()=>{
  const e=fixture([],['P05','P06'],d=>{d.config.rules.wall_hp=100000;});
  e.advance(34.99);
  assert.equal(e.frame().roster.capacity,5);
  e.battle.advanceTo(35);
  assert.equal(e.frame().roster.capacity,6);
  const saved=e.battle.save();
  assert.equal(saved.roster.dailySlots,1);
  assert.equal(e.frame().daily.bonusCoins,14);
  assert.equal(saved.roster.expansions.length,0);
  const b=BattleRuntime.restore(saved);
  const summon=b.command({op:'summon',id:'after-growth'});
  assert.ok(summon.accepted);
  b.advanceTo(70);
  assert.equal(b.session.capacity,summon.capacityAfter+1);
  assert.equal(b.save().roster.dailySlots,2);
  assert.equal(b.dailyView().bonusCoins,54);
});

test('P07 · bounty is part of the original single award, with minor/final boss distinction',()=>{
  const e=fixture([],['P07'],d=>{for(const spec of Object.values(d.config.enemies))if(!spec.boss)spec.elite=true;});
  const rows=e.battle.save().ledger.enemies;
  assert.equal(rows.find(x=>x.originalId.endsWith(':w3:boss')).rewardGold,220);
  assert.equal(rows.find(x=>x.originalId.endsWith(':w5:boss')).rewardGold,440);
  const t=e.battle.activeTargets[0];
  const attack={attackId:'hero',element:'wind',target:t,rawDamage:1e4};
  const prev=e.frame().coins;
  const amount=e.data.config.enemies[t.type].reward_gold+5;
  assert.equal(e.battle.hit(attack).rewardGold,amount);
  assert.equal(e.battle.hit(attack).accepted,false);
  assert.equal(e.frame().coins,prev+amount);
});

test('P09 · absorb projectile and melee in one shield pool, no duplicate or restore refill',()=>{
  const e=fixture([],['P09']);
  assert.equal(e.frame().wall.shield,900);
  const s=e.battle.session;
  s.enqueueProjectile({id:'projectile',time:1,target:'wall',damage:500});
  e.advance(1);
  assert.equal(e.frame().wall.shield,400);
  const restored=BattleRuntime.restore(e.battle.save()).session;
  assert.equal(restored.totals.wallShield,400);
  assert.ok(restored.damageWall({id:'one',damage:500}));
  assert.equal(restored.damageWall({id:'one',damage:500}),false);
  assert.equal(restored.totals.wallHp,2900);
  assert.equal(restored.totals.wallShield,0);
});

test('P10 · deterministic ground has fixed center, independent stream and expiration',()=>{
  const e=fixture([],['P10']);const rng=e.battle.save().rng;
  e.advance(20);
  const zone=e.frame().daily.ground;
  assert.equal(zone.radius,8);
  assert.equal(zone.expiresAt,26);
  assert.ok(e.frame().enemies.some(t=>t.slow===.2));
  const restored=BattleRuntime.restore(e.battle.save());
  assert.deepEqual(restored.dailyView().ground,zone);
  assert.deepEqual(restored.save().rng,rng);
  restored.advanceTo(22);
  assert.deepEqual(restored.dailyView().ground,zone);
  restored.advanceTo(26);
  assert.equal(restored.dailyView().ground,undefined);
  assert.ok(restored.save().pending.some(event=>event.time===40&&event.payload.data?.kind==='P10'));
});

test('P10 · idle interval waits for first target, then starts new interval',()=>{
  const item=tables().dailyItems.items.find(a=>a.id==='P10');
  const ground=new DailyGround(item,{next:()=>0});
  const runtime={now:20,activeTargets:[],schedule:()=>{},invalidateMotion:()=>{}};
  ground.ready=true;ground.attempt(runtime);
  assert.equal(ground.ready,true);assert.equal(ground.zone,null);
  runtime.now=25;
  runtime.activeTargets=[{alive:true,position:{x:20,y:20}}];
  ground.attempt(runtime);
  assert.equal(ground.ready,false);
  assert.equal(ground.slow({x:28,y:20},25),.2);
  assert.equal(ground.slow({x:28.001,y:20},25),0);
  assert.equal(ground.slow({x:20,y:20},31),0);
});

test('EX15/16 · first positive curtain hit breaks two layers once and P12 reduces actual healing',()=>{
  const e=fixture([],['P11','P12']);
  const saved=e.battle.save();
  const t=e.battle.activeTargets[0];
  const survivor=saved.ledger.enemies.find(x=>x.originalId===t.originalId);
  survivor.curtainLayers=3;survivor.hp=survivor.maxHp=300;saved.ledger.curtainDamageFactor=.5;
  const runtime=BattleRuntime.restore(saved);
  for(const [i,loss] of [0,45,45,90].entries()){
    const hit=runtime.hit({attackId:'hit'+i,element:'wind',target:t,rawDamage:i?100:0});
    close(hit.hpLoss,loss);
    assert.equal(hit.extraCurtain,i===1);
    assert.equal(runtime.activeTargets[0].curtainLayers,[3,1,0,0][i]);
  }
  close(runtime.dailyHealingMultiplier*12,8.4);
  close(runtime.dailyHealingMultiplier*4,2.8);
});
