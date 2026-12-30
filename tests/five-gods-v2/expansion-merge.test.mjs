// PROTOTYPE - NOT FOR PRODUCTION
// Controlled legal summon/merge histories, not natural balance or a promise of permanent freedom from blocking.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Roster} from '../../prototypes/five-gods-v2/core/roster.mjs';
import {SeededRng} from '../../prototypes/five-gods-v2/core/rng.mjs';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';

const base=new URL('../../prototypes/five-gods-v2/data/',import.meta.url);
const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([key,file])=>
  [key,JSON.parse(await readFile(new URL(`${file}.json`,base),'utf8'))])));
const copy=value=>structuredClone(value);
class ScriptedRng{
  draws=0; values=[];
  next(){this.draws++;return this.values.shift()??0;}
  push(...values){this.values.push(...values);}
}
const hasPair=units=>units.some((a,i)=>a.tier<5&&units.some((b,j)=>i!==j&&a.god===b.god&&a.tier===b.tier));

// Build identities and tiers through accepted commands. Configuration disables the NEW protection
// only while arranging specialised boundary states; no unit/receipt/counter is injected into a save.
function fixture(spec=[['thunder',2],['water',2],['ice',2],['wind',2],['fire',1]],{preference='wind',initialCapacity=5,expand=true}={}){
  spec=[...spec].sort((a,b)=>b[1]-a[1]); // Finish deep trees before accumulating unrelated completed bodies.
  const config=copy(data.config),run=copy(data.runConfig),rng=new ScriptedRng();
  config.rules.initial_capacity=initialCapacity;run.summon.capacity_growth_probability=0;
  run.summon.post_expansion_merge_weight_multiplier=1;run.summon.pity_miss_limit=1000000;
  let roster=new Roster({config,runConfig:run,rng,preference}),serial=0;
  const add=god=>{
    if(roster.units.length===roster.capacity){
      assert.ok(expand&&!roster.expansionUsed,'arrange requires more than its allowed slots');
      assert.ok(roster.expand({receiptId:'arranged-success',now:0}).accepted);
    }
    const saved=roster.snapshot(),pool=run.summon.god_order.filter(g=>!(saved.summonCount===1&&g===saved.firstSummonGod));
    const weight=g=>g===preference?run.summon.preferred_weight:run.summon.other_weight;
    const before=pool.slice(0,pool.indexOf(god)).reduce((sum,g)=>sum+weight(g),0),total=pool.reduce((sum,g)=>sum+weight(g),0);
    rng.push((before+weight(god)/2)/total,0,.99);
    const result=roster.summon({coins:1000000,now:0,commandId:`arrange-${++serial}`});
    assert.ok(result.accepted);assert.equal(result.unit.god,god);return result.unit;
  };
  // Seed the first two distinct gods, then consume those real seeds in each recursive tree.
  const seeds=new Map([[spec[0][0],add(spec[0][0])],[spec[1][0],add(spec[1][0])]]);
  const make=(god,tier)=>{
    if(tier===1){if(seeds.has(god)){const unit=seeds.get(god);seeds.delete(god);return unit;}return add(god);}
    const a=make(god,tier-1),b=make(god,tier-1);
    // D344: claim the reward while full with a legal pair, before merging it.
    // Filling a board with no pairs now opens a free slot automatically.
    if (expand && !roster.expansionUsed && roster.units.length===roster.capacity) {
      assert.ok(roster.expand({receiptId:'arranged-success',now:0}).accepted);
    }
    const result=roster.merge({sourceSlot:a.slot,targetSlot:b.slot,now:0,commandId:`arrange-merge-${++serial}`});
    assert.ok(result.accepted);return result.unit;
  };
  for(const [god,tier] of spec)make(god,tier);
  if(expand&&!roster.expansionUsed){assert.equal(roster.units.length,roster.capacity);assert.ok(roster.expand({receiptId:'arranged-success',now:0}).accepted);}
  run.summon.pity_miss_limit=7;run.summon.post_expansion_merge_weight_multiplier=3;
  const saved=roster.snapshot();roster=Roster.restore(saved,{config,runConfig:run,rng});
  return {config,run,rng,roster,add,saved};
}
function draw(f,roll=0,id=`protected-${f.roster.summonCount}`){
  f.rng.push(roll,0,.99);return f.roster.summon({coins:1000000,now:0,commandId:id});
}

test('after a successful reward a two-slot no-pair roster summons a real merge partner rather than an isolated god',()=>{
  const f=fixture(),before=f.roster.snapshot(),draws=f.rng.draws;
  assert.equal(hasPair(f.roster.units),false);assert.deepEqual(f.roster.units.filter(u=>u.tier===1).map(u=>u.god),['fire']);
  assert.ok(before.expansions.length===1&&before.capacity-before.units.length===2);
  const result=draw(f,0);
  assert.equal(result.unit.god,'fire');assert.equal(result.unit.tier,1);assert.equal(result.cost,75);
  assert.equal(f.rng.draws-draws,3);assert.ok(hasPair(f.roster.units));
  const prior=f.roster.units.find(u=>u.god==='fire'&&u.id!==result.unit.id);
  assert.ok(f.roster.merge({sourceSlot:result.unit.slot,targetSlot:prior.slot,now:0,commandId:'real-protected-merge'}).accepted);
});

test('the last free slot with no other pair matches any available tier-one god using original relative weights',()=>{
  const f=fixture([['thunder',2],['water',2],['ice',2],['wind',2],['fire',1],['water',1]]);
  // Re-restore after the controlled additional summon; no pair, two different one-tier seeds, one slot.
  f.roster=Roster.restore(f.roster.snapshot(),{config:f.config,runConfig:f.run,rng:f.rng});
  assert.equal(f.roster.capacity-f.roster.units.length,1);assert.equal(hasPair(f.roster.units),false);
  const result=draw(f,.99);assert.equal(result.unit.god,'fire');assert.ok(hasPair(f.roster.units));
});

test('two free slots and six misses seed the preference before tier-one matching and reset the original pity counter',()=>{
  const f=fixture([['wind',2],['thunder',2],['water',2],['ice',2],['fire',1]]),before=f.rng.draws;
  assert.equal(f.roster.snapshot().pityMisses,6);assert.equal(f.roster.units.some(u=>u.god==='wind'&&u.tier===1),false);
  const result=draw(f,.99);assert.equal(result.unit.god,'wind');assert.equal(result.pityMisses,0);
  assert.equal(result.guaranteed,false);assert.equal(f.rng.draws-before,2);
});

test('the existing seventh-miss guarantee overrides last-slot matching and consumes no god draw',()=>{
  const f=fixture([['wind',2],['thunder',2],['water',2],['ice',2],['fire',1]]);
  const beforeSeed=f.roster.snapshot();
  const disabled=copy(f.run);disabled.summon.post_expansion_merge_weight_multiplier=1;disabled.summon.pity_miss_limit=1000000;
  f.roster=Roster.restore(beforeSeed,{config:f.config,runConfig:disabled,rng:f.rng});
  draw(f,.55,'seventh-miss'); // A water seed under unprotected 30/17.5 buckets.
  f.roster=Roster.restore(f.roster.snapshot(),{config:f.config,runConfig:f.run,rng:f.rng});
  assert.equal(f.roster.snapshot().pityMisses,7);assert.equal(f.roster.capacity-f.roster.units.length,1);
  const before=f.rng.draws,result=draw(f,.99);
  assert.equal(result.unit.god,'wind');assert.equal(result.guaranteed,true);assert.equal(result.pityMisses,0);
  assert.equal(f.rng.draws-before,2);
});

test('a no-tier-one two-slot roster starts the lowest reachable second-tier bridge',()=>{
  const f=fixture([['thunder',2],['water',2],['ice',2],['fire',2],['wind',2]],{preference:'wind'});
  assert.equal(f.roster.capacity-f.roster.units.length,2);assert.equal(hasPair(f.roster.units),false);
  const result=draw(f,.99);assert.equal(result.unit.god,'ice');
  const second=draw(f,0);assert.equal(second.unit.god,'ice');
  const seed=f.roster.units.find(u=>u.id===result.unit.id);
  const merge=f.roster.merge({sourceSlot:second.unit.slot,targetSlot:seed.slot,now:0,commandId:'bridge-pair'});
  assert.ok(merge.accepted);assert.equal(merge.unit.tier,2);
  assert.ok(hasPair(f.roster.units));
});

test('three free slots can start a third-tier bridge instead of introducing an absent fifth god',()=>{
  const f=fixture([['thunder',3],['water',3],['ice',3],['fire',3]],{preference:'fire'});
  assert.equal(f.roster.capacity-f.roster.units.length,3);assert.equal(f.roster.units.some(u=>u.tier===1),false);
  const result=draw(f,0);assert.equal(result.unit.god,'thunder');assert.equal(result.unit.tier,1);
});

test('an unreachable high-tier bridge uses a best-effort existing seed without granting free tiers or space',()=>{
  const f=fixture([['thunder',4],['water',4],['ice',4],['fire',4],['wind',4]],{preference:'wind',initialCapacity:6});
  assert.equal(f.roster.capacity-f.roster.units.length,3);assert.equal(f.roster.units.every(u=>u.tier===4),true);
  const before=f.roster.snapshot(),result=draw(f,0);
  assert.ok(result.accepted);assert.equal(result.mergeProtection,'best-effort');assert.equal(result.unit.tier,1);assert.equal(result.capacityAfter,before.capacity);
  assert.equal(f.roster.units.reduce((sum,u)=>sum+2**(u.tier-1),0),before.summonCount+1);
});

test('tier-five bodies are excluded as merge targets and an all-five field falls back to the original pool',()=>{
  const f=fixture([['thunder',5],['water',5],['ice',5],['fire',5],['wind',5]],{preference:'wind',initialCapacity:7});
  assert.equal(f.roster.units.every(u=>u.tier===5),true);assert.equal(hasPair(f.roster.units),false);
  const result=draw(f,0);assert.equal(result.unit.god,'wind');assert.equal(result.unit.tier,1);
});

test('an existing legal pair keeps normal sampling with each present tier-one god weighted three times only once',()=>{
  for(const [roll,expected] of [[.49,'fire'],[.88,'ice']]){
    const f=fixture([['thunder',2],['water',2],['ice',2],['wind',2],['fire',1],['fire',1]]);assert.ok(hasPair(f.roster.units));
    const result=draw(f,roll);assert.equal(result.unit.god,expected);
  }
});

test('restricted matching retains the preference mass instead of turning eligible gods into equal buckets',()=>{
  for(const [roll,expected] of [[.63,'wind'],[.64,'fire']]){
    // Build four tier-two units so the reward can be claimed on a full pair.
    const f=fixture([['thunder',2],['water',2],['ice',2],['fire',2],['wind',1],['fire',1]]);
    assert.equal(hasPair(f.roster.units),false);
    const result=draw(f,roll);assert.equal(result.unit.god,expected);assert.equal(result.mergeProtection,'tier-one-match');
  }
});

test('three free slots with a tier-one seed use the normal weighted branch even when no pair exists',()=>{
  const f=fixture([['thunder',2],['water',2],['fire',1],['fire',1],['ice',1]],{preference:'water'});
  const pair=f.roster.units.filter(u=>u.god==='fire');
  assert.ok(f.roster.merge({sourceSlot:pair[0].slot,targetSlot:pair[1].slot,now:0,commandId:'make-more-space'}).accepted);
  assert.equal(f.roster.capacity-f.roster.units.length,3);assert.equal(hasPair(f.roster.units),false);
  const result=draw(f,.88);assert.equal(result.unit.god,'ice');assert.equal(result.mergeProtection,'weighted');
});

test('natural capacity and an enabled tuning key cannot activate protection without a successful reward receipt',()=>{
  const f=fixture(undefined,{initialCapacity:7,expand:false});
  assert.equal(f.roster.expansionUsed,false);assert.equal(f.roster.capacity-f.roster.units.length,2);
  const result=draw(f,0);assert.equal(result.unit.god,'wind');assert.equal(result.mergeProtection,'inactive');
});

test('one free slot with no tier-one body remains a best-effort original draw and never creates an illegal high-tier match',()=>{
  const f=fixture([['wind',3],['thunder',2],['water',2],['ice',2],['fire',2],['wind',2]],{preference:'wind'});
  assert.equal(f.roster.capacity-f.roster.units.length,1);assert.equal(hasPair(f.roster.units),false);
  const result=draw(f,.99);assert.equal(result.unit.god,'ice');assert.equal(result.unit.tier,1);assert.equal(hasPair(f.roster.units),false);
  assert.equal(result.autoOpened,true);assert.equal(f.roster.capacity-f.roster.units.length,1);
});

test('failed duplicate full and unaffordable summons preserve pity snapshots and random draws after reward',()=>{
  const f=fixture(),saved=f.roster.snapshot(),draws=f.rng.draws;
  assert.equal(f.roster.summon({coins:0,now:0,commandId:'poor'}).reason,'insufficient_coins');
  assert.equal(f.roster.summon({coins:10000,now:0,commandId:saved.commands[0].commandId}).reason,'duplicate_command');
  assert.deepEqual(f.roster.snapshot(),saved);assert.equal(f.rng.draws,draws);
  draw(f);draw(f);const full=f.roster.snapshot(),fullDraws=f.rng.draws;
  assert.equal(f.roster.summon({coins:10000,now:0,commandId:'full'}).reason,'full');
  assert.deepEqual(f.roster.snapshot(),full);assert.equal(f.rng.draws,fullDraws);
});

test('rewarded protection and the shared RNG produce identical next commands across JSON restoration',()=>{
  const f=fixture(),leftRng=new SeededRng({seed:73}),rightRng=SeededRng.restore(leftRng.snapshot()),saved=f.roster.snapshot();
  const left=Roster.restore(saved,{config:f.config,runConfig:f.run,rng:leftRng});
  const right=Roster.restore(JSON.parse(JSON.stringify(saved)),{config:f.config,runConfig:JSON.parse(JSON.stringify(f.run)),rng:rightRng});
  for(let n=0;n<2;n++){
    const command={coins:1000000,now:0,commandId:`resumed-${n}`};
    assert.deepEqual(left.summon(command),right.summon(command));
  }
  assert.deepEqual(left.snapshot(),right.snapshot());assert.deepEqual(leftRng.snapshot(),rightRng.snapshot());
  const fresh=new Roster({config:f.config,runConfig:f.run,rng:new SeededRng({seed:73}),preference:'wind'});
  assert.equal(fresh.expansionUsed,false);assert.equal(fresh.summonCount,0);
});

test('cancelled and failed local rewards do not enable protection while a successful share does',()=>{
  const input=copy(data);input.config.rules.initial_coins=100000;input.runConfig.summon.capacity_growth_probability=0;
  let n=0;const engine=new BattleEngine(input,{identity:()=>`merge-reward-${++n}`,seed:()=>11});
  engine.handle('start',{preference:'wind'});for(let i=0;i<5;i++)assert.ok(engine.handle('summon').accepted);
  for(const outcome of ['cancel','failed']){
    engine.handle('openExpansion');const flowId=engine.frame().expansion.id;
    assert.ok(engine.handle('finishExpansion',{flowId,kind:'ad',outcome}).accepted);
    assert.equal(engine.battle.session.expansionUsed,false);
  }
  engine.handle('openExpansion');const flowId=engine.frame().expansion.id;
  assert.ok(engine.handle('finishExpansion',{flowId,kind:'share',outcome:'success'}).accepted);
  engine.handle('visibility',{visible:false});engine.handle('visibility',{visible:true});
  assert.equal(engine.battle.session.expansionUsed,true);assert.equal(engine.battle.save().runConfig.summon.post_expansion_merge_weight_multiplier,3);
});

test('missing or one-valued tuning leaves all new protection branches disabled and invalid factors fail early',()=>{
  for(const value of [undefined,1]){
    const f=fixture(),run=copy(f.run);if(value===undefined)delete run.summon.post_expansion_merge_weight_multiplier;
    else run.summon.post_expansion_merge_weight_multiplier=value;
    f.roster=Roster.restore(f.roster.snapshot(),{config:f.config,runConfig:run,rng:f.rng});
    assert.equal(draw(f,0).unit.god,'wind');
  }
  for(const value of [null,0,.9,Infinity,NaN,'3',Number.MAX_VALUE]){
    const run=copy(data.runConfig);run.summon.post_expansion_merge_weight_multiplier=value;
    assert.throws(()=>new Roster({config:data.config,runConfig:run,rng:{next:()=>0},preference:'wind'}));
  }
});
