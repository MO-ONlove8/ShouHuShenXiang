// PROTOTYPE - NOT FOR PRODUCTION
// Round 2 controlled regression cases; these do not establish natural-run balance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Roster} from '../../prototypes/five-gods-v2/core/roster.mjs';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';
import {xpThreshold,choiceCount,validateConfig} from '../../prototypes/five-gods-v2/core/rules.mjs';
import {CombatLedger} from '../../prototypes/five-gods-v2/core/ledger.mjs';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';

const base=new URL('../../prototypes/five-gods-v2/data/',import.meta.url);
const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([key,file])=>
  [key,JSON.parse(await readFile(new URL(`${file}.json`,base),'utf8'))])));

function fullEngine(){
  const input=structuredClone(data);input.config.rules.initial_coins=10000;input.runConfig.summon.capacity_growth_probability=0;
  let sequence=0;const engine=new BattleEngine(input,{identity:()=>`round2-${++sequence}`,seed:()=>11});
  assert.ok(engine.handle('start',{preference:'wind'}).accepted);
  for(let n=0;n<5;n++)assert.ok(engine.handle('summon').accepted);
  return engine;
}
function grant(engine,kind='ad'){
  assert.ok(engine.handle('openExpansion').accepted);
  const flowId=engine.frame().expansion.id;
  assert.ok(engine.handle('finishExpansion',{flowId,kind,outcome:'success'}).accepted);
  return flowId;
}

for(const kind of ['ad','share'])test(`a successful ${kind} expansion exhausts the shared run allowance even after filling seven slots and restoring`,()=>{
  // Arrange: a real successful reward is followed by ordinary summons to fill the newly opened slots.
  const engine=fullEngine(),receipt=grant(engine,kind);
  for(let n=0;n<2;n++)assert.ok(engine.handle('summon').accepted);
  assert.equal(engine.frame().roster.units.length,7);
  engine.handle('visibility',{visible:false});engine.handle('visibility',{visible:true});
  assert.ok(engine.handle('resume').accepted);
  const before=engine.battle.save();
  // Act: a new flow and a direct new receipt both try to award again in the same restored run.
  assert.equal(engine.handle('openExpansion').reason,'expansion-used');
  assert.equal(engine.frame().roster.expansionUsed,true);
  assert.ok(engine.battle.session.pause('local-adapter'));
  const paused=engine.battle.save();
  assert.equal(engine.battle.session.grantLocalExpansion({runId:paused.runId,receiptId:'another-receipt'}).reason,'expansion-used');
  assert.deepEqual(engine.battle.save(),paused);
  assert.equal(engine.handle('finishExpansion',{flowId:receipt,kind:kind==='ad'?'share':'ad',outcome:'success'}).reason,'stale-expansion');
  assert.equal(engine.frame().roster.capacity,before.roster.capacity);
});

test('restoring a roster rejects two distinct successful expansion receipts',()=>{
  const engine=fullEngine();grant(engine);
  const saved=engine.battle.save();
  const forged=structuredClone(saved.roster);
  forged.capacity=9;forged.expansions.push({receiptId:'second-success',at:0,before:7,after:9});
  assert.throws(()=>Roster.restore(forged,{config:data.config,runConfig:data.runConfig,rng:{next:()=>0}}),/expansion/i);
});

test('same-run restoration rejects an omitted award history or a mismatched XP multiplier',()=>{
  const engine=fullEngine();grant(engine);
  const saved=engine.battle.save();
  for(const mutate of [snapshot=>{snapshot.roster.expansions=[];},snapshot=>{snapshot.trace=snapshot.trace.filter(entry=>entry.action!=='local-expansion');},
    snapshot=>{snapshot.ledger.xpThresholdMultiplier=1;}]){
    const inconsistent=structuredClone(saved);mutate(inconsistent);
    assert.throws(()=>BattleRuntime.restore(inconsistent),/expansion|multiplier/i);
  }
  assert.equal(BattleRuntime.restore(JSON.parse(JSON.stringify(saved))).session.expansionUsed,true);
});

test('a fresh run resets the reward allowance while a stale previous generation cannot consume it',()=>{
  const engine=fullEngine(),oldGeneration=engine.generation,oldReceipt=grant(engine);
  engine.battle.session.damageWall({id:'controlled-loss',damage:100000});
  assert.ok(engine.handle('restart',{preference:'wind'}).accepted);
  assert.equal(engine.frame().roster.capacity,5);
  assert.equal(engine.frame().roster.expansionUsed,false);
  for(let n=0;n<5;n++)assert.ok(engine.handle('summon').accepted);
  assert.equal(engine.handle('finishExpansion',{flowId:oldReceipt,kind:'share',outcome:'success'},oldGeneration).reason,'stale-generation');
  assert.equal(engine.frame().roster.expansionUsed,false);
  grant(engine,'share');assert.equal(engine.frame().roster.capacity,7);
});

test('unknown and malformed reward callbacks keep one pending flow without awarding or allowing a second flow',()=>{
  const engine=fullEngine();assert.ok(engine.handle('openExpansion').accepted);
  const flow=engine.frame().expansion,paused=engine.battle.save();
  assert.equal(engine.handle('finishExpansion',{flowId:flow.id,kind:'ad',outcome:'unknown'}).reason,'invalid-expansion-result');
  assert.equal(engine.handle('openExpansion').accepted,false);
  assert.deepEqual(engine.battle.save(),paused);
  assert.equal(engine.frame().expansion.id,flow.id);
  assert.equal(engine.frame().roster.expansionUsed,false);
  assert.ok(engine.handle('finishExpansion',{flowId:flow.id,kind:'ad',outcome:'cancel'}).accepted);
  const cancelled=engine.frame();assert.equal(cancelled.roster.expansionUsed,false);
  grant(engine,'share');assert.equal(engine.frame().roster.expansionUsed,true);
});

test('natural summon capacity growth remains independent after the single rewarded expansion',()=>{
  // Arrange: deterministic zero rolls, initially no growth so five summons fill the initial roster.
  const input=structuredClone(data),run=structuredClone(data.runConfig);run.summon.capacity_growth_probability=0;
  let draws=0;const rng={next(){draws++;return 0;}};
  let roster=new Roster({config:input.config,runConfig:run,rng,preference:'wind'});
  for(let n=1;n<=5;n++)assert.ok(roster.summon({coins:10000,now:0,commandId:`natural-${n}`}).accepted);
  assert.ok(roster.expand({receiptId:'single-reward',now:0}).accepted);
  const saved=roster.snapshot();run.summon.capacity_growth_probability=1;
  roster=Roster.restore(saved,{config:input.config,runConfig:run,rng});
  // Act / Assert: a successful summon still grows naturally by one and consumes its ordinary growth draw.
  const before=draws,result=roster.summon({coins:10000,now:0,commandId:'natural-6'});
  assert.equal(result.capacityBefore,7);assert.equal(result.capacityAfter,8);assert.equal(draws-before,3);
  assert.equal(roster.expansionUsed,true);
  assert.equal(roster.snapshot().expansions.length,1);
});

test('the live 1.44 XP curve issues at exact integer crossings and leaves 252 XP at ten choices',()=>{
  assert.equal(data.config.rules.xp_threshold_multiplier,1.44);
  const thresholds=[9,21,35,52,72,96,121,150,182,216,254];
  assert.deepEqual(thresholds.map((_,index)=>xpThreshold(data.config,index+1)),thresholds);
  for(const [index,threshold] of thresholds.entries()){
    assert.equal(choiceCount(data.config,threshold-1),index);
    assert.equal(choiceCount(data.config,threshold),index+1);
  }
  assert.equal(choiceCount(data.config,252),10);
  // Independent exact decimal arithmetic catches ceil drift at integer products and at safe-XP extremes.
  for(const rank of [20,100,100000,10000000]){
    const n=BigInt(rank),exact=(144n*n*(n+5n)+99n)/100n;
    assert.equal(xpThreshold(data.config,rank),Number(exact));
    assert.equal(choiceCount(data.config,Number(exact)),rank);
    assert.equal(choiceCount(data.config,Number(exact)-1),rank-1);
  }
  const n=BigInt(choiceCount(data.config,Number.MAX_SAFE_INTEGER)),amount=BigInt(Number.MAX_SAFE_INTEGER)*100n;
  assert.ok(144n*n*(n+5n)<=amount);assert.ok(144n*(n+1n)*(n+6n)>amount);
  assert.throws(()=>xpThreshold(data.config,Number.MAX_SAFE_INTEGER),/unsafe integer/);
});

test('invalid XP multipliers fail while omitted legacy fixture data preserves the old curve',()=>{
  for(const multiplier of [0,-1,Infinity,NaN,1.151,'1.15']){
    const input=structuredClone(data.config);input.rules.xp_threshold_multiplier=multiplier;
    assert.throws(()=>validateConfig(input));
    assert.throws(()=>choiceCount(input,20));
  }
  const legacy=structuredClone(data.config);delete legacy.rules.xp_threshold_multiplier;
  assert.equal(xpThreshold(validateConfig(legacy),1),6);assert.equal(choiceCount(legacy,202),11);
});

test('reward ledger preserves multiplier and does not duplicate threshold rewards across JSON restore',()=>{
  const count=254,plan=Array.from({length:count},(_,i)=>({id:`xp-${i}`,birthOrder:i+1,health:1,rewardGold:1,position:{x:0,y:10}}));
  let ledger=new CombatLedger({plan,initialCoins:45,wallHp:3000,xpPerEnemy:1,xpCurveOffset:data.config.rules.xp_curve_offset,
    xpThresholdMultiplier:data.config.rules.xp_threshold_multiplier,curtainDamageFactor:.5});
  const grants=[];
  for(let n=0;n<count;n++){
    const id=`xp-${n}`;ledger.spawn(id);ledger.registerAttack({id:`attack-${n}`});
    const hit={eventId:`hit-${n}`,attackId:`attack-${n}`,originalId:id,lifeSegmentId:ledger.target(id).lifeSegmentId,at:n,rawDamage:1,preCurtainDamage:1};
    const result=ledger.hit(hit);if(result.newChoices)grants.push(n+1);
    if([7,8,19,20,251,252,253].includes(n)){
      const saved=JSON.parse(JSON.stringify(ledger.snapshot()));ledger=CombatLedger.restore(saved);
      assert.equal(ledger.hit(hit).accepted,false);assert.deepEqual(ledger.snapshot(),saved);
    }
    assert.equal(ledger.totals.choices,choiceCount(data.config,n+1));
  }
  assert.deepEqual(grants,[9,21,35,52,72,96,121,150,182,216,254]);
  assert.equal(ledger.snapshot().xpThresholdMultiplier,1.44);
});

test('the gameplay queue and HUD agree at eight and nine XP and after background restore',()=>{
  // Controlled hit input exercises the actual session/ledger/projection chain, without gifting choices.
  const input=structuredClone(data);input.config.rules.original_enemy_count=10;
  input.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:Array(10).fill('marcher')}]}];
  input.config.enemies.marcher.health=1;
  let serial=0;const engine=new BattleEngine(input,{identity:()=>`xp-hud-${++serial}`,seed:()=>11});
  engine.handle('start',{preference:'wind'});
  assert.equal(engine.frame().xpTarget,9);assert.equal(engine.frame().xpPrevious,0);
  for(let n=0;n<9;n++){
    const target=engine.battle.targets.find(e=>e.alive);
    engine.battle.session.enqueueResolvedHit({id:`hud-hit-${n}`,time:(n+1)/100,originalId:target.originalId,
      lifeSegmentId:target.lifeSegmentId,rawDamage:1,preCurtainDamage:1,attack:{id:`hud-attack-${n}`}});
    engine.advance((n+1)/100-engine.battle.session.now);
    if(n===7){
      assert.equal(engine.frame().xp,8);assert.equal(engine.frame().pendingChoices,0);assert.equal(engine.frame().xpTarget,9);
      engine.handle('visibility',{visible:false});engine.handle('visibility',{visible:true});engine.handle('resume');
    }
  }
  const frame=engine.frame();assert.equal(frame.xp,9);assert.equal(frame.pendingChoices,1);
  assert.equal(frame.xpPrevious,9);assert.equal(frame.xpTarget,21);
  engine.handle('visibility',{visible:false});engine.handle('visibility',{visible:true});engine.handle('resume');
  assert.equal(engine.frame().pendingChoices,1);assert.equal(engine.frame().xpTarget,21);
  engine.handle('openChoices');assert.equal(engine.frame().choice.candidates.length,0);
});
