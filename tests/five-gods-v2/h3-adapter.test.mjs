// PROTOTYPE - NOT FOR PRODUCTION
// Small controlled adapter fixtures are not player flow or natural-run evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';
import {BattleClient} from '../../prototypes/five-gods-v2/adapter/client.mjs';

const base = new URL('../../prototypes/five-gods-v2/data/', import.meta.url);
const data = Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async ([key, file]) =>
  [key, JSON.parse(await readFile(new URL(`${file}.json`, base), 'utf8'))])));
function make(input = data) {
  let sequence = 0;
  return new BattleEngine(structuredClone(input), {identity: () => `h3-test-${++sequence}`, seed: () => 11});
}
function start(engine) { return engine.handle('start', {preference:'wind'}); }
function summonThree(engine) { for (let i=0;i<3;i++) assert.ok(engine.handle('summon').accepted); }
function choiceFixture() {
  const input = structuredClone(data);
  input.config.rules.original_enemy_count = 2;
  input.config.rules.xp_per_original_enemy = 21; // Controlled two-choice fixture at the current 1.44 curve.
  input.config.enemies.marcher.health = 1;
  input.config.waves = [{wave:1,boss:null,batches:[{at_s:0,enemies:['marcher']},{at_s:20,enemies:['marcher']}]}];
  const engine = make(input); start(engine); summonThree(engine); engine.advance(3);
  assert.equal(engine.frame().pendingChoices, 2);
  return engine;
}
function choose(engine, action, choiceId = engine.frame().choice?.id) {return engine.handle('choice',{action,choiceId});}

test('H3 start requires a preference and begins normal resources without auto-summons', () => {
  const e = make(); assert.equal(e.handle('start').accepted, false);
  const frame = start(e).frame;
  assert.equal(frame.coins,45); assert.equal(frame.wall.hp,3000);
  assert.equal(frame.roster.capacity,5); assert.equal(frame.roster.units.length,0);
  assert.equal(frame.enemies.length,3); assert.equal(frame.wave.index,1);
  assert.equal(e.handle('start',{preference:'fire'}).accepted,false);
});

test('H3 commands retain wallet authority and never queue an unaffordable summon', () => {
  const e=make(); start(e); summonThree(e);
  const before=e.battle.save();
  assert.equal(e.frame().coins,0); assert.equal(e.handle('summon').accepted,false);
  assert.deepEqual(e.battle.save(),before);
  assert.equal(e.handle('advance',{seconds:100}).accepted,false);
});

test('H3 merge rejects stale identities and preserves the legal target slot', () => {
  // Controlled later roster: the new first-two guarantee rules out the old first-two water pair.
  const input=structuredClone(data);input.config.rules.initial_coins=1000;input.config.rules.initial_capacity=14;
  const e=make(input); start(e);for(let n=0;n<6;n++)assert.ok(e.handle('summon').accepted);
  const units=e.frame().roster.units,pair=units.filter(u=>u.god===units.find(u=>units.some(v=>v.id!==u.id&&v.god===u.god)).god);
  const before=e.frame();assert.ok(pair.length>=2);
  const [source,target]=pair;
  const payload={sourceSlot:source.slot,targetSlot:target.slot,sourceId:source.id,targetId:target.id};
  assert.equal(e.handle('merge',{...payload,sourceId:'old-id'}).reason,'stale-unit');
  assert.ok(e.handle('merge',payload).accepted);
  assert.equal(e.frame().roster.units.length,before.roster.units.length-1);
  assert.equal(e.frame().roster.units.find(u=>u.slot===target.slot).tier,2);
  assert.equal(e.frame().coins,before.coins);
});

test('H3 manual pause and hidden page freeze battle time and restore without catch-up', () => {
  const e=make(); start(e); summonThree(e); e.advance(.5);
  e.handle('pause'); const t=e.frame().now;
  assert.equal(e.advance(10),false); assert.equal(e.frame().now,t);
  e.handle('visibility',{visible:false}); e.handle('visibility',{visible:true});
  assert.equal(e.frame().pauseReason,'manual'); assert.equal(e.frame().now,t);
  e.handle('resume'); e.advance(.05);
  e.handle('visibility',{visible:false}); const save=e.battle.save();
  assert.equal(e.handle('summon').reason,'background'); assert.equal(e.advance(100),false);
  e.handle('visibility',{visible:true}); assert.deepEqual(e.battle.save(),save);
  assert.equal(e.frame().pauseReason,'background');
  e.handle('resume'); e.advance(.05); assert.ok(Math.abs(e.frame().now-(t+.1))<1e-9);
});

test('H3 pending is silent and FIFO candidates, locks and selections survive background restoration', () => {
  const e=choiceFixture(); assert.equal(e.frame().phase,'battle');
  assert.ok(e.handle('openChoices').accepted);
  const card=e.frame().choice.candidates[0].id;
  choose(e,{op:'select',cardId:card}); choose(e,{op:'lock',cardId:card});
  const before=e.frame().choice, t=e.frame().now;
  e.handle('visibility',{visible:false}); e.handle('visibility',{visible:true});
  assert.deepEqual(e.frame().choice,before); assert.equal(e.advance(5),false);
  assert.equal(e.handle('resume').accepted,false);
  choose(e,{op:'defer'}); assert.equal(e.frame().phase,'battle'); assert.equal(e.frame().pendingChoices,2);
  e.handle('openChoices'); assert.deepEqual(e.frame().choice,before);
  choose(e,{op:'confirm'}); assert.equal(e.frame().phase,'battle'); assert.equal(e.frame().pendingChoices,1);
  assert.equal(e.frame().now,t); assert.equal(e.frame().choice,null);
});

test('M1 local receipts are choice-bound and one upgrade grants refresh and double selection together', () => {
  const e=choiceFixture(); e.handle('openChoices');
  const id=e.frame().choice.id, cards=e.frame().choice.candidates;
  assert.equal(e.handle('beginChoiceAd',{choiceId:'old'}).reason,'stale-choice');
  const ad=e.handle('beginChoiceAd',{choiceId:id});
  assert.ok(ad.accepted);
  const ack={scope:'choice',runId:e.frame().runId,choiceId:id,attemptId:ad.attemptId,outcome:'success'};
  assert.ok(e.handle('finishAd',ack).accepted);
  assert.equal(e.handle('finishAd',ack).accepted,false);
  choose(e,{op:'lock',cardId:cards[0].id});
  assert.equal(e.handle('beginChoiceAd',{choiceId:id}).accepted,false);
  assert.ok(choose(e,{op:'refresh'}).accepted);
  assert.equal(e.frame().choice.refreshUsed,true); assert.equal(e.frame().choice.doubleEntitled,true);
  assert.ok(choose(e,{op:'refresh'}).accepted);
  const current=e.frame().choice.candidates;
  assert.equal(choose(e,{op:'confirm'}).accepted,false); choose(e,{op:'select',cardId:current[0].id});
  choose(e,{op:'select',cardId:current[1].id}); assert.ok(choose(e,{op:'confirm'}).accepted);
  e.handle('openChoices');
  assert.equal(choose(e,{op:'defer'},id).reason,'stale-choice');
  assert.equal(e.frame().choice.doubleEntitled,false);
});

test('H3 projection cannot mutate combat and excludes planned/dead history from the rendered enemy list', () => {
  const e=choiceFixture(), saved=e.battle.save();
  const frame=e.frame(); frame.coins=999; frame.roster.units[0].tier=5;
  assert.deepEqual(e.battle.save(),saved);
  assert.equal(e.frame().enemies.length,0); assert.equal(e.frame().coins,saved.ledger.coins);
  for(let i=0;i<20;i++)e.projection.effect({kind:'hit',position:{x:50,y:50}},e.frame().now);
  assert.equal(e.frame().fx.length,6);
});

test('H3 natural result locks commands and restart creates an independent normal-resource run', () => {
  const input=structuredClone(data); input.config.rules.original_enemy_count=1;
  input.config.enemies.marcher.health=1;
  input.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:['marcher']}]}];
  const e=make(input); start(e); summonThree(e); e.advance(3);
  const old=e.frame(); assert.equal(old.result.outcome,'victory');
  assert.equal(e.handle('summon').accepted,false);
  assert.ok(e.handle('restart',{preference:'ice'}).accepted);
  const fresh=e.frame(); assert.notEqual(fresh.runId,old.runId); assert.equal(fresh.generation,old.generation+1);
  assert.equal(fresh.now,0); assert.equal(fresh.coins,45); assert.equal(fresh.kills,0);
  assert.equal(fresh.roster.units.length,0); assert.equal(fresh.pendingChoices,0);
  assert.equal(e.handle('summon',{},old.generation).reason,'stale-generation');
});

class FakeWorker {
  constructor(){this.listeners={};this.messages=[];this.terminated=false;}
  addEventListener(type,callback){this.listeners[type]=callback;}
  postMessage(message){this.messages.push(message);}
  terminate(){this.terminated=true;}
  emit(message){this.listeners.message({data:message});}
}
test('H3 client ignores late old-run frames and accepts only increasing revisions', async () => {
  const worker=new FakeWorker(), client=new BattleClient({workerFactory:()=>worker});
  worker.emit({type:'ready',frame:{phase:'lobby',generation:0,revision:1}}); await client.ready;
  const request=client.start({preference:'wind'}); await Promise.resolve();
  worker.emit({type:'response',id:1,result:{accepted:true,frame:{phase:'battle',generation:1,revision:2}}});
  assert.equal((await request).accepted,true);
  worker.emit({type:'frame',frame:{phase:'result',generation:0,revision:100}});
  worker.emit({type:'frame',frame:{phase:'error',generation:1,revision:1}});
  assert.equal(client.latestFrame.phase,'battle'); client.dispose();
});

test('H3 client reports worker failure and rejects in-flight commands rather than hanging', async () => {
  const worker=new FakeWorker(),client=new BattleClient({workerFactory:()=>worker});
  worker.emit({type:'ready',frame:{phase:'lobby',generation:0,revision:1}}); await client.ready;
  const pending=client.summon(); await Promise.resolve();
  worker.emit({type:'error',error:'fixture failure'});
  await assert.rejects(pending,/fixture failure/); assert.equal(worker.terminated,true);
  assert.equal(client.latestFrame.phase,'error');
});

test('H3 phoenix presentation gains lightning only after an actual book contact succeeds', () => {
  const e=make(); start(e);
  const b=e.battle, carrier={id:'fixture-phoenix',kind:'phoenix',sourceId:'fixture-source',spawnOrder:1,
    bornAt:0,endAt:10,attackSnapshot:10,origin:{x:50,y:0},direction:{x:0,y:1},speed:10,halfWidth:8};
  b.field.addCrossSection(carrier); b.book.registerCarrier(carrier);
  b.book.registerThunder({id:'fixture-thunder',spawnOrder:2,bornAt:0,endAt:1,attackSnapshot:10,strikeTimes:[0]});
  assert.equal(Boolean(e.frame().projectiles.find(p=>p.id===carrier.id).synergy),false);
  assert.equal(b.book.probeThunder({thunderId:'fixture-thunder',center:{x:50,y:0},radius:9,time:0}).length,1);
  assert.equal(e.frame().projectiles.find(p=>p.id===carrier.id).synergy,'thunder_phoenix');
});
