import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChoiceVideo} from '../../src/creator/assets/ChoiceVideo.ts';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

import {rewardConfig} from '../../tools/m2/reward-config.mjs';
test('platform isolation, disabled live fields, missing IDs and invalid public configuration',()=>{
  const row={mode:'live',adUnitId:'fixture-only',enabled:['choice']};
  const config=tt=>rewardConfig({wx:row,tt:{...row,...tt}});
  const separate=config({mode:'off'});
  assert.deepEqual(separate.wx,{unit:row.adUnitId,scopes:['choice']});
  assert.deepEqual(separate.tt,{unit:'',scopes:[]});
  assert.deepEqual(config({adUnitId:''}).tt,separate.tt);
  assert.deepEqual(config({enabled:[]}).tt,separate.tt);
  for(const invalid of [{mode:'test'},{adUnitId:'tt'+'1'.repeat(18)},{enabled:['unknown']},{enabled:['shop','shop']}])
    assert.throws(()=>config(invalid));
});

const scopes=['choice','energy','expand','shop'];
const host={createRewardedVideoAd(){throw Error('no request at boot')}};
test('disabled and mixed platforms never expose unconfigured placements',()=>{
  const off=new ChoiceVideo(true,{host,provider:'tt',unit:'',scopes});
  const wx=new ChoiceVideo(true,{host,provider:'wx',unit:'wx-fixture',scopes:['choice']});
  const testOnly=new ChoiceVideo(false,undefined,true);
  for(const k of scopes){
    assert.equal(off.enabled(k),false);
    assert.equal(wx.enabled(k),k==='choice');
    assert.equal(testOnly.enabled(k),true);
    assert.equal(new ChoiceVideo(true,undefined,true).enabled(k),false);
    assert.equal(new ChoiceVideo(false,undefined,false).enabled(k),false);
  }
});
test('unknown real shop close cannot be resolved by mock timer or save reload',()=>{
  let now=100000,serial=0;
  const create=market=>createEngine(37,'live',{clock:()=>now,identity:()=>String(++serial),market,externalAds:true});
  const e=create();
  e.market.settle({runId:'round',result:{outcome:'victory'},roster:{},progression:{acquired:[]}},now,0);
  const offerId=e.frame().shop.offer.id;
  const {attemptId,accepted}=e.handle('shop',{op:'beginAd',offerId});
  assert.ok(accepted);
  const receipt={scope:'shop',attemptId,offerId};
  assert.ok(e.handle('finishAd',{...receipt,outcome:'unknown'}).accepted);
  const saved=e.market.snapshot();
  now+=60000;e.poll();
  assert.equal(e.frame().shop.offer.unlocked,false);
  assert.equal(e.frame().shop.offer.attempt.status,'unknown');
  const restored=create(saved);
  restored.handle('openShop');restored.poll();
  assert.equal(restored.frame().shop.offer.unlocked,false);
  assert.equal(restored.frame().shop.offer.attempt,null);
  assert.ok(e.handle('finishAd',{...receipt,outcome:'success'}).accepted);
  assert.ok(e.frame().shop.offer.unlocked);
  assert.ok(!e.handle('finishAd',{...receipt,outcome:'success'}).accepted);
});
