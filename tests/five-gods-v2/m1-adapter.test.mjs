// PROTOTYPE - NOT FOR PRODUCTION
// Integration + logic, BLOCKING. tests/five-gods-v2/m1-adapter.test.mjs
// M1 A3b/A4, D341/D342, AC-463/466/467/468. Synthetic compact arena except C10 and AC-463.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';
import {defeatPreview} from '../../prototypes/five-gods-v2/adapter/market.mjs';
import {spawnPlan} from '../../prototypes/five-gods-v2/core/rules.mjs';

const tables = {
  config:'battle_config', runConfig:'run_config', cards:'cards', playerConfig:'player_combat',
  actorConfig:'actor_combat', runtimeConfig:'runtime_config', dailyItems:'daily_items'
};
const data = Object.fromEntries(Object.entries(tables).map(([key,name])=>[key,JSON.parse(
  readFileSync(new URL('../../prototypes/five-gods-v2/data/'+name+'.json', import.meta.url),'utf8')
)]));
const midnight = Date.parse('2026-12-15T00:00:00+08:00');
const beforeReset = Date.parse('2026-12-15T05:59:59+08:00');
const delay = data.dailyItems.mock_verify_ms;

function fixture({time=midnight, full=false}={}) {
  const input = structuredClone(data);
  if (!full) {
    // No result or receipt injection. One real kill gives two queued card opportunities.
    input.config.rules.original_enemy_count=2;
    input.config.rules.xp_per_original_enemy=21;
    input.config.rules.wall_hp=1;
    input.config.enemies.marcher.health=1;
    input.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:['marcher']},{at_s:20,enemies:['marcher']}]}];
  }
  let serial=0;
  const create=savedMarket=>new BattleEngine(input,{
    seed:()=>full?5:11, identity:()=>'qa-'+(++serial), clock:()=>time, shopSeed:495, savedMarket
  });
  return {e:create(), tick:ms=>{time+=ms;}, restore:saved=>create(structuredClone(saved))};
}
function accept(result) { assert.equal(result.accepted,true,result.reason); return result.frame; }
function reject(result) { assert.equal(result.accepted,false); }
function start(e,summon=true) {
  accept(e.handle('start',{preference:'wind'}));
  if(summon) for(let i=0;i<3;i++)accept(e.handle('summon'));
}
function cards(e,seconds=3){
  start(e); e.advance(seconds);
  return accept(e.handle('openChoices'));
}
function choose(e,choiceId,op,cardId){return e.handle('choice',{choiceId,action:{op,cardId}});}
function beginCard(e) {
  const {choice,runId}=e.frame();
  const res=e.handle('beginChoiceAd',{choiceId:choice.id});
  accept(res);
  return {scope:'choice',choiceId:choice.id,runId,attemptId:res.attemptId};
}
function beginShop(e) {
  const offer=e.frame().shop.offer;
  const res=e.handle('shop',{op:'beginAd',offerId:offer.id});
  accept(res);
  return {scope:'shop',offerId:offer.id,attemptId:res.attemptId};
}
const finish=(e,proof,outcome='success')=>e.handle('finishAd',{...proof,outcome});
const buy=(e,offerId,itemId,replaceId)=>e.handle('shop',{op:'claim',offerId,itemId,replaceId});
const snapshot=e=>JSON.parse(JSON.stringify(e.market.snapshot()));
function settle(e,win){
  start(e,win); e.advance(75);
  const f=e.frame();
  assert.equal(f.phase,'result');
  assert.equal(f.result.outcome,win?'victory':'defeat');
  return f;
}

test('C04/05 single upgrade preserves selection and locks, two grants commit exactly once, next FIFO head is free',()=>{
  const {e}=fixture();
  const {choice,pendingChoices}=cards(e);
  assert.equal(pendingChoices,2);
  const [first,second]=choice.candidates.map(o=>o.id);
  accept(choose(e,choice.id,'select',first));
  accept(choose(e,choice.id,'lock',second));
  const before=e.frame().choice;
  reject(choose(e,choice.id,'refresh'));
  const proof=beginCard(e);
  reject(e.handle('beginChoiceAd',{choiceId:choice.id}));
  reject(finish(e,{...proof,scope:'shop'}));
  reject(finish(e,{...proof,runId:'wrong-run'}));
  reject(finish(e,{...proof,choiceId:'wrong-head'}));
  const upgraded=accept(finish(e,proof)).choice;
  assert.deepEqual(upgraded.candidates,before.candidates);
  assert.deepEqual(upgraded.selected,[first]);
  assert.deepEqual(upgraded.locked,[second]);
  assert.ok(upgraded.doubleEntitled && upgraded.refreshEntitled);
  reject(finish(e,proof));
  reject(e.handle('beginChoiceAd',{choiceId:choice.id}));
  accept(choose(e,choice.id,'select',second));
  const applied=accept(choose(e,choice.id,'confirm'));
  assert.deepEqual(applied.progression.acquired,[first,second].sort());
  reject(choose(e,choice.id,'confirm'));
  const next=accept(e.handle('openChoices')).choice;
  assert.notEqual(next.id,choice.id);
  assert.ok(!next.doubleEntitled && !next.refreshEntitled);
  assert.equal(next.refreshCount,0);
  reject(finish(e,proof));
  reject(choose(e,next.id,'refresh'));
});

test('canceled and failed card ads preserve the unmodified head, old callback cannot steal the retry',()=>{
  const {e}=fixture();
  const {choice}=cards(e);
  const id=choice.candidates[0].id;
  accept(choose(e,choice.id,'select',id));
  const before=e.frame().choice;
  for(const failure of ['cancel','failed']){
    const stale=beginCard(e);
    accept(finish(e,stale,failure));
    assert.deepEqual(e.frame().choice,before);
    reject(finish(e,stale));
  }
  const proof=beginCard(e);
  accept(finish(e,proof));
  assert.deepEqual(accept(choose(e,choice.id,'confirm')).progression.acquired,[id]);
});

test('unresolved choice blocks spend, refresh and a second ad, with original verified head restored after defer',()=>{
  const {e,tick}=fixture();
  const {choice,now}=cards(e);
  accept(choose(e,choice.id,'select',choice.candidates[0].id));
  const proof=beginCard(e);
  accept(finish(e,proof,'unknown'));
  reject(e.handle('beginChoiceAd',{choiceId:choice.id}));
  for(const op of ['refresh','confirm']) reject(choose(e,choice.id,op));
  const deferred=accept(choose(e,choice.id,'defer'));
  assert.equal(deferred.phase,'battle');
  tick(delay);e.poll();
  const reopened=accept(e.handle('openChoices'));
  assert.equal(reopened.now,now);
  assert.deepEqual(reopened.choice.candidates,choice.candidates);
  assert.equal(reopened.choice.doubleEntitled,true);
  assert.deepEqual(reopened.choice.selected,[choice.candidates[0].id]);
  reject(finish(e,proof));
});

test('a verified deferred choice cannot be revoked by a contradictory late callback',()=>{
  const {e,tick}=fixture();
  const {choice}=cards(e);
  const proof=beginCard(e);
  accept(finish(e,proof,'unknown'));
  accept(choose(e,choice.id,'defer'));
  tick(delay+1);e.poll();
  finish(e,proof,'failed');
  const reopened=accept(e.handle('openChoices'));
  assert.equal(reopened.choice.doubleEntitled,true);
  assert.equal(reopened.choice.refreshEntitled,true);
  assert.equal(reopened.choice.attempt,null);
});

test('C10 default first wave gives identical next summon and damage after 100 refreshes with the same card',()=>{
  function play(refresh) {
    const {e}=fixture({full:true});
    const {choice,now}=cards(e,56);
    const id='team_critical';
    assert.ok(choice.candidates.some(card=>card.id===id));
    accept(choose(e,choice.id,'select',id));
    if(refresh) {
      accept(choose(e,choice.id,'lock',id));
      accept(finish(e,beginCard(e)));
      for(let i=1;i<=100;i++) {
        const next=accept(choose(e,choice.id,'refresh')).choice;
        assert.equal(next.refreshCount,i);
        assert.deepEqual(next.selected,[id]);
      }
      const before=e.frame();
      accept(e.handle('visibility',{visible:false}));
      assert.equal(e.advance(20),false);
      assert.deepEqual(accept(e.handle('visibility',{visible:true})).choice,before.choice);
      accept(choose(e,choice.id,'defer'));
      assert.deepEqual(accept(e.handle('openChoices')).choice,before.choice);
      assert.equal(e.frame().now,now);
    }
    accept(choose(e,choice.id,'confirm'));
    const roster=accept(e.handle('summon')).roster;
    e.advance(20);
    const log=e.battle.session.trace.filter(row=>row.kind==='resolved-hit'&&row.at>now);
    assert.ok(log.some(hit=>hit.criticalBp===1000&&hit.critical));
    return {roster,log,totals:e.battle.session.totals};
  }
  assert.deepEqual(play(true),play(false));
});

test('a late receipt cannot unlock a new battle even when the FIFO choice ID is reused',()=>{
  const {e}=fixture();
  const first=cards(e);
  const proof=beginCard(e);
  accept(finish(e,proof,'unknown'));
  accept(choose(e,first.choice.id,'defer'));
  e.advance(75);
  const result=e.frame();
  assert.equal(result.phase,'result');
  reject(finish(e,proof));
  accept(e.handle('home'));
  const second=cards(e);
  assert.equal(second.choice.id,first.choice.id);
  assert.notEqual(second.runId,first.runId);
  const current=beginCard(e);
  reject(e.handle('finishAd',{...proof,outcome:'success'},first.generation));
  reject(finish(e,proof));
  assert.equal(e.frame().choice.doubleEntitled,false);
  assert.equal(e.frame().choice.attempt.id,current.attemptId);
  accept(finish(e,current));
});

test('C06 winning and losing enqueue two independent shops, deferred first shop is stable and second rolls only when shown',()=>{
  const {e,restore}=fixture();
  const win=settle(e,true),offer=win.shop.offer;
  assert.equal(win.shop.pending,1);
  assert.deepEqual(e.frame().shop.offer,offer);
  assert.equal(win.shop.items.length,20);
  assert.equal(new Set(offer.counter).size,3);
  const outside=win.shop.items.find(row=>!offer.counter.includes(row.id)).id;
  reject(buy(e,offer.id,outside));
  assert.equal(accept(e.handle('home')).shop.pending,1);
  const loss=settle(e,false);
  assert.equal(loss.shop.pending,2);
  assert.equal(loss.shop.older,true);
  assert.deepEqual(loss.shop.offer,offer);
  const saved=snapshot(e);
  assert.equal(saved.shop.queue[1].counter,null);
  const restored=restore(saved);
  const first=accept(restored.handle('openShop'));
  assert.equal(first.result.outcome,'victory');
  assert.deepEqual(first.shop.offer,offer);
  const prize=offer.counter[0];
  const claimed=accept(buy(restored,offer.id,prize));
  assert.equal(claimed.shop.pending,1);
  assert.equal(claimed.shop.received,prize);
  reject(buy(restored,offer.id,offer.counter[1]));
  reject(restored.handle('shop',{op:'beginAd',offerId:offer.id}));
  accept(restored.handle('home'));
  const second=accept(restored.handle('openShop'));
  assert.equal(second.result.outcome,'defeat');
  assert.equal(second.shop.offer.runId,loss.runId);
  assert.equal(second.shop.offer.counter.includes(prize),false);
  reject(restored.handle('shop',{op:'skip',offerId:offer.id}));
  accept(restored.handle('shop',{op:'skip',offerId:second.shop.offer.id}));
  assert.equal(accept(restored.handle('home')).shop.pending,0);
  reject(restored.handle('openShop'));
});

test('C08 cancel, retry, old callback, wrong scope, claim, replay and reload keep one daily grant',()=>{
  const {e,restore}=fixture();
  const {shop}=settle(e,true),offer=shop.offer;
  for(const failure of ['cancel','failed']){
    const stale=beginShop(e);
    accept(finish(e,stale,failure));
    assert.deepEqual(e.frame().shop.offer,offer);
    reject(finish(e,stale));
  }
  const proof=beginShop(e);
  reject(finish(e,{...proof,scope:'choice'}));
  reject(finish(e,{...proof,offerId:'another-shop'}));
  reject(buy(e,offer.id,offer.counter[0]));
  const after=accept(finish(e,proof));
  assert.equal(after.shop.offer.unlocked,true);
  reject(finish(e,proof));
  const loaded=restore(snapshot(e));
  const reopened=accept(loaded.handle('openShop'));
  assert.deepEqual(reopened.shop.offer,after.shop.offer);
  const prize=shop.items.find(row=>row.implemented && !offer.counter.includes(row.id));
  accept(buy(loaded,offer.id,prize.id));
  reject(buy(loaded,offer.id,offer.counter[1]));
  reject(finish(loaded,proof));
  const latest=restore(snapshot(loaded));
  const inventory=latest.frame().shop.inventory;
  assert.deepEqual([...inventory.active,...inventory.passive],[prize.id]);
  assert.equal(latest.frame().shop.pending,0);
  reject(latest.handle('openShop'));
});

test('C09 verification crosses Beijing reset, rejects all other grants and converts to exactly one shelf choice',()=>{
  const {e,tick}=fixture({time:beforeReset});
  const {shop}=settle(e,false);
  const proof=beginShop(e);
  accept(finish(e,proof,'unknown'));
  reject(e.handle('shop',{op:'skip',offerId:proof.offerId}));
  reject(e.handle('shop',{op:'beginAd',offerId:proof.offerId}));
  reject(buy(e,proof.offerId,shop.offer.counter[0]));
  accept(e.handle('home'));
  tick(120000);e.poll();
  const current=accept(e.handle('openShop')).shop;
  assert.equal(current.pending,1);
  assert.equal(current.day,shop.day+1);
  assert.equal(current.offer.id,proof.offerId);
  assert.equal(current.offer.carried,true);
  assert.deepEqual(current.offer.counter,[]);
  assert.equal(current.offer.unlocked,true);
  reject(finish(e,proof));
  accept(buy(e,proof.offerId,'P01'));
  reject(buy(e,proof.offerId,'P05'));
  assert.deepEqual(accept(e.handle('home')).shop.inventory.passive,['P01']);
});

test('replaying an unknown shop response does not indefinitely extend its original verification deadline',()=>{
  const {e,tick}=fixture();
  settle(e,true);
  const proof=beginShop(e);
  accept(finish(e,proof,'unknown'));
  tick(delay-1);
  finish(e,proof,'unknown');
  tick(2); e.poll();
  assert.equal(e.frame().shop.offer.unlocked,true);
  assert.equal(e.frame().shop.offer.attempt,null);
});

test('shop metadata rejects an unsupported version and a missing queued result',()=>{
  const {e,restore}=fixture();
  settle(e,false);
  const saved=snapshot(e);
  assert.throws(()=>restore({...saved,version:0}));
  assert.throws(()=>restore({...saved,history:[]}));
  assert.equal(accept(restore(saved).handle('openShop')).result.outcome,'defeat');
});

test('restoring a shop prompt interrupted before viewing never grants the whole shelf',()=>{
  const {e,restore}=fixture();
  const {shop}=settle(e,true);
  const stale=beginShop(e);
  const fresh=restore(snapshot(e));
  assert.deepEqual(accept(fresh.handle('openShop')).shop.offer,shop.offer);
  reject(finish(fresh,stale));
  assert.equal(fresh.frame().shop.offer.unlocked,false);
});

test('abandon is accepted only while manually paused and neither issues a new shop nor drops the old one',()=>{
  const {e}=fixture();
  const old=settle(e,false).shop.offer;
  accept(e.handle('home')); start(e);
  reject(e.handle('abandon'));
  accept(e.handle('pause'));
  const lobby=accept(e.handle('abandon'));
  assert.equal(lobby.phase,'lobby');
  assert.equal(lobby.shop.pending,1);
  reject(e.handle('abandon'));
  assert.deepEqual(accept(e.handle('openShop')).shop.offer,old);
});

test('AC-463 defeat preview checks exact first-two-wave original IDs and counts duplicates only once',()=>{
  const runId='M1:identity';
  const plan=spawnPlan(data.config,runId);
  const reward=rows=>defeatPreview(data.config,runId,rows.map(row=>({originalId:row.id})));
  const killed=plan.slice(0,126);
  assert.equal(plan.length,252);
  assert.equal(plan.filter(x=>x.wave<=2).length,43);
  assert.equal(reward([]),0);
  assert.equal(reward(killed),6);
  assert.equal(reward(plan.slice(0,43)),2);
  assert.equal(reward(killed.concat(killed)),6);
  for(let i=0;i<43;i++){
    assert.equal(reward(killed.with(i,plan[126])),0);
    assert.equal(reward(killed.with(i,{id:'other-run'})),0);
  }
  assert.equal(reward(plan),12);
});

test('C07 changing the same type at both caps preserves the offer on cancel and replaces exactly one item',()=>{
  const {e,restore}=fixture();
  for(const item of ['A01','A02','P01','P02','P04','P05']){
    const {shop}=settle(e,false);
    accept(finish(e,beginShop(e)));
    accept(buy(e,shop.offer.id,item));
    accept(e.handle('home'));
  }
  const {shop}=settle(e,true);
  const selected='A08';
  accept(finish(e,beginShop(e)));
  assert.equal(buy(e,shop.offer.id,selected).reason,'replacement-required');
  reject(buy(e,shop.offer.id,selected,'P01'));
  const afterCancel=restore(snapshot(e));
  const retained=accept(afterCancel.handle('openShop')).shop;
  assert.deepEqual(retained.inventory,shop.inventory);
  assert.equal(retained.offer.unlocked,true);
  const received=accept(buy(afterCancel,shop.offer.id,selected,'A01')).shop;
  assert.deepEqual(received.inventory.active,['A08','A02']);
  assert.deepEqual(received.inventory.passive,shop.inventory.passive);
  reject(buy(afterCancel,shop.offer.id,'P08','P01'));
  accept(afterCancel.handle('home'));
  start(afterCancel);
  const next=afterCancel.frame().daily;
  assert.deepEqual(next.active.map(i=>i.id),received.inventory.active);
  assert.deepEqual(next.passive.map(i=>i.id),received.inventory.passive);
});

test('an unresolved shop restored from JSON retains the original deadline on either side of the reset',()=>{
  const {e,tick,restore}=fixture({time:beforeReset});
  settle(e,false);
  const proof=beginShop(e);
  accept(finish(e,proof,'unknown'));
  const saved=snapshot(e);
  tick(delay-1);
  const after=restore(saved);
  const locked=accept(after.handle('openShop'));
  assert.equal(locked.shop.offer.attempt.id,proof.attemptId);
  assert.equal(locked.shop.offer.unlocked,false);
  tick(2);after.poll();
  assert.equal(after.frame().shop.offer.unlocked,true);
  reject(finish(after,proof));
  assert.deepEqual(after.frame().shop.offer.counter,[]);
});

test('failure after reset cannot restore an expired counter, receipt or older waiting shop',()=>{
  const {e,tick}=fixture({time:beforeReset});
  settle(e,true);
  accept(e.handle('home'));
  const older=settle(e,false);
  assert.equal(older.shop.pending,2);
  const proof=beginShop(e);
  accept(finish(e,proof,'unknown'));
  tick(1200);
  const expired=accept(finish(e,proof,'failed'));
  assert.equal(expired.shop.pending,0);
  assert.equal(expired.shop.offer,null);
  reject(finish(e,proof));
  accept(e.handle('home'));
  reject(e.handle('openShop'));
});

test('new battle freezes its daily inventory even when the shop expires and the app is suspended',()=>{
  const {e,tick}=fixture({time:beforeReset});
  const {shop}=settle(e,true);
  assert.ok(shop.offer.counter.includes('P05'));
  accept(buy(e,shop.offer.id,'P05'));
  accept(e.handle('home'));
  start(e,false);
  e.advance(7.15);
  const frozen=e.frame();
  assert.equal(frozen.daily.bonusCoins,0);
  assert.deepEqual(frozen.daily.passive.map(item=>item.id),['P05']);
  accept(e.handle('visibility',{visible:false}));
  tick(120000);e.poll();
  assert.equal(e.advance(120),false);
  const resumed=accept(e.handle('visibility',{visible:true}));
  assert.equal(resumed.now,frozen.now);
  assert.deepEqual(resumed.daily,frozen.daily);
  accept(e.handle('resume'));
  e.advance(.05);
  assert.equal(e.frame().daily.bonusCoins,2);
  assert.equal(e.frame().coins,frozen.coins+2);
  accept(e.handle('pause'));
  const home=accept(e.handle('abandon'));
  assert.deepEqual(home.shop.inventory.passive,[]);
  start(e,false);
  e.advance(7.2);
  assert.equal(e.frame().daily.bonusCoins,0);
  assert.deepEqual(e.frame().daily.passive,[]);
});
