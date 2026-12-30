// PROTOTYPE - NOT FOR PRODUCTION
// Story type: Integration; output: this test file; gate: BLOCKING for these scoped D332 paths.
// Independent QA uses accepted commands and seeded state; no unit/counter/receipt injection into saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {RunSession} from '../../prototypes/five-gods-v2/core/session.mjs';
import {SeededRng} from '../../prototypes/five-gods-v2/core/rng.mjs';
import {summonCost} from '../../prototypes/five-gods-v2/core/rules.mjs';

const base=new URL('../../prototypes/five-gods-v2/data/',import.meta.url);
const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([key,file])=>
  [key,JSON.parse(await readFile(new URL(`${file}.json`,base),'utf8'))])));
const hasPair=units=>units.some(a=>a.tier<5&&units.some(b=>a.id!==b.id&&a.god===b.god&&a.tier===b.tier));
function controlledInput(){
  const input=structuredClone(data);input.config.rules.initial_coins=1000000;
  input.runConfig.summon.capacity_growth_probability=0;
  return input;
}
function mergePayload(units){
  const source=units.find(a=>a.tier<5&&units.some(b=>a.id!==b.id&&a.god===b.god&&a.tier===b.tier));
  assert.ok(source,'fixture must expose a real legal pair');
  const target=units.find(b=>source.id!==b.id&&source.god===b.god&&source.tier===b.tier);
  return{sourceId:source.id,sourceSlot:source.slot,targetId:target.id,targetSlot:target.slot};
}

test('real Engine reward recovery activates weighted draws while restart returns to the original distribution',()=>{
  const input=controlledInput();assert.equal(input.runConfig.summon.post_expansion_merge_weight_multiplier,3);
  let identity=0;const engine=new BattleEngine(input,{identity:()=>`merge-qa-${++identity}`,seed:()=>1});
  const prepare=()=>{
    for(let n=0;n<5;n++)assert.equal(engine.handle('summon').accepted,true);
    assert.equal(engine.handle('merge',mergePayload(engine.frame().roster.units)).accepted,true);
    const sixth=engine.handle('summon');assert.equal(sixth.accepted,true);assert.equal(sixth.mergeProtection,'inactive');
    assert.equal(engine.frame().roster.units.length,5);assert.equal(hasPair(engine.frame().roster.units),true);
  };
  assert.equal(engine.handle('start',{preference:'wind'}).accepted,true);prepare();
  for(const outcome of ['cancel','failed']){
    assert.equal(engine.handle('openExpansion').accepted,true);
    const flowId=engine.frame().expansion.id,before=engine.battle.save();
    assert.equal(engine.handle('finishExpansion',{flowId,kind:'ad',outcome}).accepted,true);
    assert.equal(engine.frame().roster.expansionUsed,false);
    assert.deepEqual(engine.battle.save().rng,before.rng);
  }
  assert.equal(engine.handle('openExpansion').accepted,true);
  const flowId=engine.frame().expansion.id;
  assert.equal(engine.handle('finishExpansion',{flowId,kind:'share',outcome:'success'}).accepted,true);
  const saved=JSON.parse(JSON.stringify(engine.battle.save())),restored=BattleRuntime.restore(saved);
  engine.handle('visibility',{visible:false});engine.handle('visibility',{visible:true});
  assert.equal(engine.handle('resume').accepted,true);

  const before=engine.battle.save(),result=engine.handle('summon');
  const replay=restored.command({op:'summon',id:'independent-restored-next'});
  assert.equal(result.unit.god,'wind');assert.equal(result.mergeProtection,'weighted');
  assert.equal(replay.unit.god,result.unit.god);assert.equal(result.unit.tier,1);
  assert.equal(result.cost,summonCost(input.config,before.roster.summonCount+1));
  assert.equal(engine.frame().coins,before.ledger.coins-result.cost);
  assert.deepEqual(engine.battle.save().rng,restored.save().rng);
  assert.deepEqual(engine.battle.save().roster.units,restored.save().roster.units);

  const oldGeneration=engine.generation;
  engine.battle.session.damageWall({id:'independent-controlled-loss',damage:100000});
  assert.equal(engine.handle('restart',{preference:'wind'}).accepted,true);prepare();
  assert.equal(engine.frame().roster.expansionUsed,false);
  assert.equal(engine.handle('finishExpansion',{flowId,kind:'share',outcome:'success'},oldGeneration).reason,'stale-generation');
  const units=engine.frame().roster.units;
  assert.equal(engine.handle('merge',mergePayload(units)).accepted,true);
  const fresh=engine.handle('summon');
  assert.equal(fresh.unit.god,'thunder');assert.equal(fresh.mergeProtection,'inactive');
});

test('a legitimately built higher-tier Session bridges through paid tier-one material after JSON recovery',()=>{
  const input=controlledInput();let serial=0;
  const session=new RunSession({...input,seed:15,preference:'wind',runId:'bridge-independent'});session.advanceTo(0);
  // Deterministic seed 15 reaches the target using greedy legal merges and normal paid summons.
  let ready=false;
  for(let step=0;step<100;step++){
    const saved=session.snapshot(),units=session.units;
    if(!session.expansionUsed&&units.length===saved.roster.capacity){
      assert.ok(hasPair(units),'D344 only leaves a full board here if there is a legal pair');
      assert.equal(session.pause('local-adapter'),true);
      assert.equal(session.grantLocalExpansion({runId:saved.runId,receiptId:'bridge-real-success'}).accepted,true);
      assert.equal(session.resume(),true);
    }
    if(hasPair(units)){
      const payload=mergePayload(units);
      assert.equal(session.command({op:'merge',id:`build-${++serial}`,sourceSlot:payload.sourceSlot,targetSlot:payload.targetSlot}).accepted,true);
      continue;
    }
    if(session.expansionUsed&&saved.roster.capacity===7&&units.length===5&&units.every(u=>u.tier>=2)
      &&Math.min(...units.map(u=>u.tier))===2&&saved.roster.pityMisses<6){ready=true;break;}
    assert.equal(session.command({op:'summon',id:`build-${++serial}`}).accepted,true);
  }
  assert.equal(ready,true);assert.equal(session.snapshot().roster.summonCount,12);
  const saved=JSON.parse(JSON.stringify(session.snapshot())),resumed=RunSession.restore(saved);
  assert.equal(resumed.expansionUsed,true);assert.equal(saved.roster.capacity-saved.roster.units.length,2);
  const rng=SeededRng.restore(saved.rng),roll=rng.next();
  const pool=['wind','thunder','water','ice'];
  let mass=roll*(30+3*17.5),expected=pool.at(-1);
  for(const god of pool){mass-=god==='wind'?30:17.5;if(mass<0){expected=god;break;}}
  const originals=resumed.units,first=resumed.command({op:'summon',id:'bridge-first'});
  assert.equal(first.accepted,true);assert.equal(first.unit.god,expected);assert.equal(first.unit.tier,1);
  assert.equal(first.mergeProtection,'tier-bridge');assert.equal(first.cost,summonCost(input.config,saved.roster.summonCount+1));
  const second=resumed.command({op:'summon',id:'bridge-second'});
  assert.equal(second.unit.god,first.unit.god);assert.equal(second.unit.tier,1);assert.equal(second.mergeProtection,'tier-one-match');
  const lower=resumed.command({op:'merge',id:'bridge-lower',sourceSlot:second.unit.slot,targetSlot:first.unit.slot});
  assert.equal(lower.accepted,true);assert.equal(lower.unit.tier,2);
  const oldTarget=originals.find(u=>u.god===first.unit.god&&u.tier===2);assert.ok(oldTarget);
  const higher=resumed.command({op:'merge',id:'bridge-higher',sourceSlot:lower.unit.slot,targetSlot:oldTarget.slot});
  assert.equal(higher.accepted,true);assert.equal(higher.unit.tier,3);
  const final=resumed.snapshot();assert.equal(final.roster.capacity-final.roster.units.length,2);
  assert.equal(final.roster.expansions.length,1);assert.equal(final.roster.summonCount,saved.roster.summonCount+2);
  assert.equal(final.ledger.coins,saved.ledger.coins-first.cost-second.cost);
  assert.equal(final.roster.units.reduce((sum,u)=>sum+2**(u.tier-1),0),final.roster.summonCount);
});
