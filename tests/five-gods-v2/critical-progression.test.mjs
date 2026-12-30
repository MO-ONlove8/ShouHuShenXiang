// PROTOTYPE - NOT FOR PRODUCTION
// D340, AC-464, C01, C10. Only the isolated refresh fixture injects kills.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GOD_IDS} from '../../prototypes/five-gods-v2/core/rules.mjs';
import {criticalProfile, criticalRoll} from '../../prototypes/five-gods-v2/core/critical.mjs';
import {previewTraining, trainOnce, trainingSnapshot} from '../../prototypes/five-gods-v2/core/training.mjs';
import {RunSession} from '../../prototypes/five-gods-v2/core/session.mjs';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';

const data = Object.fromEntries(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(([key,file])=>
  [key,JSON.parse(readFileSync(new URL('../../prototypes/five-gods-v2/data/'+file+'.json',import.meta.url)))]));
const {config,playerConfig}=data;
const countsAt = n=>Object.fromEntries(GOD_IDS.map(god=>[god,n]));
const options = {seed:1,runId:'rg',preference:'wind'};
const start = (extra={}) => new BattleRuntime({...data,...options,...extra});
const profile = (counts, god='fire', team=false)=>criticalProfile(playerConfig,counts,god,{normal:{team_critical:team}},config);
const summon = (b,id)=>b.command({op:'summon',id}).unit;

test('all five gods use basis points from the same training snapshot, with separate trained and final caps',()=>{
  for (const [n,rate] of [[0,300],[1,305],[20,400],[50,550],[99,795],[100,800],[101,800],[1000,800]]) {
    for (const god of GOD_IDS) for(const team of [false,true]){
      assert.deepEqual(profile(countsAt(n),god,team),{criticalBp:rate+(team?700:0),criticalMultiplier:1.75,attackBonus:n});
    }
  }
  const raised = structuredClone(playerConfig);
  raised.critical.team_bonus_bp=900;
  assert.equal(criticalProfile(raised,countsAt(100),'fire',{normal:{team_critical:true}},config).criticalBp,1500);
});

test('paying 100 twice from 99 continues to raise attack after 8% while other gods stay at 7.95%',()=>{
  const state={balance:200,counts:countsAt(99)};
  const first=trainOnce(config,state,'fire');
  const second=trainOnce(config,first,'fire');
  assert.equal(first.balance,100);assert.equal(second.balance,0);
  assert.deepEqual([state,first,second].map(s=>profile(s.counts).criticalBp),[795,800,800]);
  assert.deepEqual([state,first,second].map(s=>profile(s.counts).attackBonus),[99,100,101]);
  assert.equal(profile(second.counts,'water').criticalBp,795);
  assert.equal(trainOnce(config,second,'ice').accepted,false);
  assert.equal(state.balance,200);
});

test('relative gap compares bare attacks only, and insufficient funds never spend or grow',()=>{
  const state={balance:100,counts:{...countsAt(20),wind:30}};
  const before=structuredClone(state);
  assert.equal(trainOnce(config,state,'wind').reason,'training-gap');
  assert.equal(trainOnce(config,{...state,balance:99},'ice').reason,'insufficient-training-balance');
  assert.equal(trainOnce(config,state,'ice').counts.ice,21);
  assert.deepEqual(state,before);
});

test('start snapshots are immutable and reject unknown, unsafe and out-of-gap training counts',()=>{
  const input={fire:2},b=start({trainingCounts:input});
  input.fire=3;
  assert.throws(()=>{b.session.trainingCounts.fire=9},TypeError);
  assert.equal(b.criticalProfile('fire').criticalBp,310);
  for(const invalid of [null,[],{mist:0},{ice:-1},{wind:1.5},{wind:Number.MAX_SAFE_INTEGER},{fire:100}])
    assert.throws(()=>trainingSnapshot(config,invalid));
});

test('a saved run requires all five training records and independent stream states consistent with its seed',()=>{
  const snap=start().save();
  const corrupt=change=>{const bad=structuredClone(snap);change(bad);assert.throws(()=>BattleRuntime.restore(bad))};
  corrupt(s=>{delete s.trainingCounts.water});
  corrupt(s=>s.trainingCounts.fire=100);
  corrupt(s=>s.choiceRng=s.rng);
  corrupt(s=>s.abilityRng=s.rng);
  assert.deepEqual(BattleRuntime.restore(snap).save(),snap);
});

test('restoring rejects an out-of-range or impossible in-flight crit snapshot and a mismatched pet',()=>{
  const b=start({seed:5});
  for(const id of ['a','b','c'])summon(b,id);
  b.advanceTo(1.8);
  const saved=b.save();
  assert.ok(saved.combat.abilities.instances.length>0);
  for(const patch of [{criticalBp:10000,criticalMultiplier:100},{criticalBp:310},{criticalMultiplier:null}]){
    const snap=structuredClone(saved);
    Object.assign(snap.combat.abilities.instances[0],patch);
    assert.throws(()=>BattleRuntime.restore(snap),/critical/i);
  }
  b.actors.summonPet({sourceId:'unit:1',sourceX:0,level:1,attack:10,criticalBp:10000,criticalMultiplier:100,now:b.now});
  assert.throws(()=>BattleRuntime.restore(b.save()),/critical/i);
});

test('water ally targeting never consumes the summon stream, including after restore',()=>{
  const b=start();
  assert.deepEqual([summon(b,'a').god,summon(b,'b').god],['water','ice']);
  const early=b.save();
  b.advanceTo(8.5);
  const late=b.save();
  assert.deepEqual(late.rng,early.rng);
  assert.ok(late.abilityRng.draws>early.abilityRng.draws);
  const restored=BattleRuntime.restore(late);
  assert.equal(summon(restored,'c').god,summon(BattleRuntime.restore(early),'c').god);
  assert.deepEqual(restored.save().abilityRng,late.abilityRng);
});

test('refreshing with a locked card changes only the choice stream and the same next summon is replayed',()=>{
  const s=new RunSession({...data,...options});
  summon(s,'one');summon(s,'two');s.advanceTo(21);
  for(const target of s.activeTargets){
    const id='kill:'+target.originalId;
    s.enqueueResolvedHit({id,time:s.now,originalId:target.originalId,rawDamage:target.maxHp,preCurtainDamage:target.maxHp,attack:{id,damageOncePerOriginal:true}});
  }
  s.advanceTo(21);
  const opened=s.command({op:'openChoices',id:'open'}).choice;
  const cardId=opened.candidates[0].id;
  const other=RunSession.restore(s.snapshot());
  assert.ok(other.choiceAction({op:'lock',cardId}).accepted);
  assert.ok(other.choiceAction({op:'entitlement',runId:other.runId,kind:'upgrade',choiceId:opened.id,receiptId:'one-refresh'}).accepted);
  assert.ok(other.choiceAction({op:'refresh'}).accepted);
  for(const session of [s,other]){
    assert.ok(session.choiceAction({op:'select',cardId}).accepted);
    assert.ok(session.choiceAction({op:'confirm'}).accepted);
  }
  assert.notDeepEqual(s.snapshot().choiceRng,other.snapshot().choiceRng);
  assert.deepEqual(s.snapshot().rng,other.snapshot().rng);
  assert.deepEqual(summon(s,'third'),summon(other,'third'));
  assert.deepEqual(s.progression,other.progression);
});

test('critical rolls distinguish source, segment, target and life while remaining ordered independently',()=>{
  const key=[0,'unit:1','a','1','w1:b1:s1','life1'];
  const rolls=key.map((_,i)=>criticalRoll(...key.with(i,i===0?1:key[i]+'2')));
  assert.equal(new Set([...rolls,criticalRoll(...key)]).size,7);
  assert.deepEqual(rolls.toReversed(),key.map((_,i)=>i).reverse().map(i=>criticalRoll(...key.with(i,i===0?1:key[i]+'2'))));
});

test('lobby trial presets apply to one run, preserve balance through background and reset on retry',()=>{
  let serial=0;
  const e=new BattleEngine(data,{identity:()=>String(++serial),seed:()=>5});
  assert.deepEqual(e.frame().trainingPreviews,[0,20,100]);
  assert.deepEqual(previewTraining(config,20),countsAt(20));
  assert.equal(e.handle('start',{preference:'wind',trainingPreview:99}).accepted,false);
  assert.ok(e.handle('start',{preference:'wind',trainingPreview:100}).accepted);
  assert.equal(e.battle.criticalProfile('fire').criticalBp,800);
  e.handle('visibility',{visible:false});e.handle('visibility',{visible:true});
  assert.deepEqual(e.battle.session.trainingCounts,countsAt(100));
  assert.equal(e.battle.session.totals.coins,45);
  e.handle('resume');
  e.battle.advanceTo(600);
  assert.equal(e.battle.session.result.outcome,'defeat');
  assert.deepEqual(e.frame().trainingPreviews,[0,20,100]);
  assert.ok(e.handle('restart',{preference:'wind'}).accepted);
  assert.deepEqual(e.battle.session.trainingCounts,countsAt(0));
  assert.equal(e.battle.criticalProfile('fire').criticalBp,300);
});

test('keeping the same offer after a refresh leaves real summons, damage and critical rolls unchanged',()=>{
  const direct=start({seed:5});
  for (const id of ['a','b','c']) summon(direct,id);
  direct.advanceTo(56);
  const {choice}=direct.command({op:'openChoices',id:'open'});
  const cardId='team_critical';
  assert.ok(choice.candidates.some(card=>card.id===cardId));
  const viaRefresh=BattleRuntime.restore(JSON.parse(JSON.stringify(direct.save())));
  for (const action of [{op:'lock',cardId},{op:'entitlement',kind:'upgrade',runId:options.runId,choiceId:choice.id,receiptId:'ad'},{op:'refresh'}])
    assert.ok(viaRefresh.choiceAction(action).accepted);
  for(let i=1;i<100;i++)assert.ok(viaRefresh.choiceAction({op:'refresh'}).accepted);
  const play=b=>{
    assert.ok(b.choiceAction({op:'select',cardId}).accepted);
    assert.ok(b.choiceAction({op:'confirm'}).accepted);
    const fourth=summon(b,'fourth');
    assert.ok(fourth);
    b.advanceTo(76);
    const hits=b.session.trace.filter(row=>row.kind==='resolved-hit' && row.at>56);
    assert.ok(hits.some(h=>h.criticalBp===1000 && h.critical));
    return {fourth,hits,totals:b.session.totals};
  };
  assert.deepEqual(play(viaRefresh),play(direct));
  assert.notDeepEqual(viaRefresh.save().choiceRng,direct.save().choiceRng);
  assert.deepEqual(viaRefresh.save().rng,direct.save().rng);
});
