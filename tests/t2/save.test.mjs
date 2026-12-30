// T2 fixtures only. No real player, game balance changes or platform API calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {packProfile,loadProfile,claimChest,suspend,resume} from '../../tools/t2/save.mjs';
import {DailyShop} from '../../prototypes/five-gods-v2/core/shop.mjs';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import config from '../../prototypes/five-gods-v2/data/battle_config.json' with {type:'json'};
import dailyItems from '../../prototypes/five-gods-v2/data/daily_items.json' with {type:'json'};
import cards from '../../prototypes/five-gods-v2/data/cards.json' with {type:'json'};
import runConfig from '../../prototypes/five-gods-v2/data/run_config.json' with {type:'json'};
import playerConfig from '../../prototypes/five-gods-v2/data/player_combat.json' with {type:'json'};
import actorConfig from '../../prototypes/five-gods-v2/data/actor_combat.json' with {type:'json'};
import runtimeConfig from '../../prototypes/five-gods-v2/data/runtime_config.json' with {type:'json'};

const data={config,dailyItems,cards,runConfig,playerConfig,actorConfig,runtimeConfig};
const actor={host:'wechatgame',app_key:'fixture',account_key:'local-one'};
const before=Date.parse('2026-12-15T05:59:59.999+08:00');
const trusted={actor,season:'2026-12',current_revision:7,items:dailyItems,now:before};
const makeShop=()=>new DailyShop({items:dailyItems,seed:37,now:before});
const makeProfile=(shop=makeShop())=>({actor:{...actor},revision:7,season:trusted.season,
  passed:3,claimed:[1],stamina:17,training:{thunder:0,wind:1,ice:0,water:1,fire:2},shop:shop.snapshot()});
const sha=s=>createHash('sha256').update(s).digest('hex');
function rewrite(encoded,change){
  const doc=JSON.parse(JSON.parse(encoded).data);
  change(doc);
  const data=JSON.stringify(doc);
  return JSON.stringify({data,sha256:sha(data)});
}
test('same-platform second device reads profile as a copy, without the live battle',()=>{
  const original=makeProfile(),bytes=packProfile(original);
  const restored=loadProfile(bytes,trusted);
  assert.deepEqual(restored,original);
  restored.claimed.push(3);
  assert.deepEqual(original.claimed,[1]);
  assert.throws(()=>packProfile({...original,run:{}}),/shape/);
});
test('wrong host, app, account, revision, season and backwards day require reconciliation',()=>{
  const bytes=packProfile(makeProfile());
  for(const delta of [{host:'bytedance-mini-game'},{app_key:'other'},{account_key:'other'}]){
    assert.throws(()=>loadProfile(bytes,{...trusted,actor:{...actor,...delta}}),/wrong-account/);
  }
  assert.throws(()=>loadProfile(bytes,{...trusted,current_revision:8}),/revision-conflict/);
  assert.throws(()=>loadProfile(bytes,{...trusted,season:'2027-01'}),/season-reconcile/);
  assert.throws(()=>loadProfile(bytes,{...trusted,now:before-86400000}),/clock-reconcile/);
});
test('unknown format, missing fields, invalid claims and damaged bytes never modify original',()=>{
  const original=makeProfile(),bytes=packProfile(original);
  for(const version of [0,2])assert.throws(()=>loadProfile(rewrite(bytes,r=>r.schema_version=version),trusted),/unsupported-version/);
  assert.throws(()=>loadProfile(rewrite(bytes,r=>delete r.body.training.wind),trusted),/shape/);
  for(const claimed of [[0],[1,1],[4]])assert.throws(()=>packProfile({...original,claimed}),/chest/);
  assert.throws(()=>loadProfile(bytes.replace('local-one','local-two'),trusted),/checksum/);
  assert.throws(()=>loadProfile(bytes.slice(0,-2),trusted),SyntaxError);
  assert.deepEqual(loadProfile(bytes,trusted),original);
});
test('a stale device cannot double claim, old retries only return the original receipt',()=>{
  const store={profile:makeProfile(),receipts:[]};
  const request={actor,season:trusted.season,stage:2,expected_revision:7,request_id:'a'};
  const first=claimChest(store,request);
  assert.equal(first.store.profile.revision,8);
  assert.throws(()=>claimChest(first.store,{...request,request_id:'b'}),/revision-conflict/);
  assert.throws(()=>claimChest(first.store,{...request,request_id:'b',expected_revision:8}),/not-claimable/);
  assert.throws(()=>claimChest(first.store,{...request,stage:3}),/request-reused/);
  const next=claimChest(first.store,{...request,stage:3,request_id:'b',expected_revision:8});
  const retry=claimChest(next.store,request);
  assert.deepEqual(retry.receipt,first.receipt);
  assert.deepEqual(retry.store.profile.claimed,[1,2,3]);
  assert.equal(retry.store.receipts.length,2);
  assert.equal(retry.store.profile.revision,9);
});
test('merchant keeps head and original counter, claims just one and queues the next',()=>{
  const shop=makeShop();
  const offerId=shop.settle({runId:'one',outcome:'victory',now:before}).offerId;
  const offer=shop.view(before).offer;
  assert.equal(offer.counter.length,3);
  assert.ok(shop.settle({runId:'two',outcome:'victory',now:before}).accepted);
  const copy=loadProfile(packProfile(makeProfile(shop)),trusted);
  const same=DailyShop.restore(copy.shop,{items:dailyItems,now:before});
  assert.deepEqual(same.view(before).offer,offer);
  const itemId=offer.counter[0];
  assert.ok(same.handle('claim',{offerId,itemId},before).accepted);
  assert.equal(same.handle('claim',{offerId,itemId},before).accepted,false);
  assert.equal(same.view(before).offer.runId,'two');
});
test('06:00 drops old counter but retains a pending ad for one verified grant',()=>{
  const shop=makeShop();
  const offerId=shop.settle({runId:'old',outcome:'victory',now:before}).offerId;
  shop.view(before);
  const ad={offerId,attemptId:'in-flight'};
  assert.ok(shop.handle('beginAd',ad,before).accepted);
  assert.ok(shop.handle('finishAd',{...ad,outcome:'unknown'},before).accepted);
  const now=before+1,body=loadProfile(packProfile(makeProfile(shop)),{...trusted,now});
  const same=DailyShop.restore(body.shop,{items:dailyItems,now});
  assert.deepEqual(same.view(now).offer.counter,[]);
  assert.equal(same.handle('claim',{offerId,itemId:'A02'},now).accepted,false);
  const success={...ad,outcome:'success'};
  assert.ok(same.handle('finishAd',success,now).accepted);
  assert.ok(same.handle('claim',{offerId,itemId:'A02'},now).accepted);
  assert.equal(same.handle('finishAd',success,now).accepted,false);
  assert.deepEqual(same.inventory(now).active,['A02']);
});

function running(){
  const binding={actor,process_id:'process-A',run_id:'test-11',sequence:1,config_hash:sha(JSON.stringify(data))};
  const battle=new BattleRuntime({...data,seed:11,preference:'wind',allowExpansion:false,runId:binding.run_id});
  battle.advanceTo(0);
  assert.ok(battle.command({op:'summon',id:'once'}).accepted);
  battle.advanceTo(3.75);
  return {binding,battle,encoded:suspend(binding,battle)};
}
test('foreground restores an actual M1 combat state and advancing both produces identical state',()=>{
  const {binding,battle,encoded}=running();
  const copy=resume(encoded,binding,'foreground');
  assert.deepEqual(copy.save(),battle.save());
  battle.advanceTo(8.25);
  copy.advanceTo(8.25);
  assert.deepEqual(copy.save(),battle.save());
});
test('no resume after kill, disconnect, new process or stale configuration, sequence or run',()=>{
  const {binding,encoded}=running();
  for(const cause of ['killed','disconnect','abandoned','cold-start'])assert.throws(()=>resume(encoded,binding,cause),/invalid-resume/);
  for(const delta of [{process_id:'B'},{sequence:2},{run_id:'test-12'},{config_hash:'0'.repeat(64)}]){
    assert.throws(()=>resume(encoded,{...binding,...delta},'foreground'),/stale-/);
  }
  assert.throws(()=>resume(encoded,{...binding,actor:{...actor,account_key:'other'}},'foreground'),/wrong-account/);
  assert.throws(()=>loadProfile(encoded,trusted),/wrong-channel/);
  assert.throws(()=>resume(packProfile(makeProfile()),binding,'foreground'),/wrong-channel/);
});
