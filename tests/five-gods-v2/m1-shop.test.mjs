// PROTOTYPE - NOT FOR PRODUCTION
// GDD C06–09 and C11. No system clock or ad SDK is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DailyShop, drawCounter} from '../../prototypes/five-gods-v2/core/shop.mjs';
import items from '../../prototypes/five-gods-v2/data/daily_items.json' with {type:'json'};

const before = Date.parse('2026-12-01T05:59:59.999+08:00');
const reset = before + 1;
const newShop = (seed=1234, now=before) => new DailyShop({items, seed, now});
const replay = (shop, now=before) => DailyShop.restore(JSON.parse(JSON.stringify(shop.snapshot())), {items, now});
const assertOK = result => {assert.ok(result.accepted, result.reason);return result};
const ids = items.items.map(item=>item.id);
const settle = (shop, runId, now=before, outcome='victory') =>
  assertOK(shop.settle({runId, outcome, now})).offerId;
const begin = (shop, offerId, attemptId, now=before) =>
  assertOK(shop.handle('beginAd', {offerId, attemptId}, now));
const finish = (shop, offerId, attemptId, outcome, now=before) =>
  assertOK(shop.handle('finishAd', {offerId, attemptId, outcome}, now));
function openShelf(shop, runId, now=before) {
  const offerId=settle(shop,runId,now);
  assert.equal(shop.view(now).offer.id,offerId);
  begin(shop,offerId,runId,now);
  finish(shop,offerId,runId,'success',now);
  return offerId;
}
function equip(shop, ...requested) {
  for(const itemId of requested) {
    const offerId=openShelf(shop,'get:'+itemId);
    assertOK(shop.handle('claim',{offerId,itemId},before));
  }
}

test('the whole shelf has 8 active and 12 passive items, with the original active cooldowns and 7.2s bag',()=>{
  const {items:rows, inventory, limits}=newShop().summary(before);
  assert.equal(rows.length,20);
  assert.deepEqual(rows.filter(x=>x.kind==='active').map(x=>x.cooldown_s),[120,60,55,60,65,40,45,75]);
  assert.equal(rows.filter(x=>x.kind==='passive').length,12);
  assert.equal(rows.find(x=>x.id==='P05').interval_s,7.2);
  assert.equal(rows.find(x=>x.id==='A02').damage_multiplier,1.3);
  assert.deepEqual(limits,{active:2,passive:4});
  assert.deepEqual(inventory,{active:[],passive:[]});
});

test('only victories and natural defeats enqueue one offer each, even when results replay across reset',()=>{
  const shop=newShop();
  for(const outcome of ['abandon','invalid','unknown',null])
    assert.equal(shop.settle({runId:'same',outcome,now:before}).accepted,false);
  settle(shop,'same',before,'defeat');
  assert.equal(shop.settle({runId:'same',outcome:'victory',now:before}).accepted,false);
  settle(shop,'retry');
  assert.equal(shop.summary(before).pending,2);
  assert.equal(shop.summary(reset).pending,0);
  assert.equal(replay(shop,reset).settle({runId:'retry',outcome:'victory',now:reset}).accepted,false);
});

test('C06 looking at a shelf item never grants it or consumes an ad, a free choice ends the offer',()=>{
  const shop=newShop();
  const offerId=settle(shop,'win');
  const {offer}=shop.view(before);
  assert.equal(new Set(offer.counter).size,3);
  const outside=ids.find(id=>!offer.counter.includes(id));
  const snapshot=shop.snapshot();
  assert.equal(shop.view(before).items.find(x=>x.id===outside).id,outside);
  assert.equal(shop.handle('claim',{offerId,itemId:outside},before).reason,'shelf-locked');
  assert.deepEqual(shop.snapshot(),snapshot);
  const itemId=offer.counter[1];
  assertOK(shop.handle('claim',{offerId,itemId},before));
  assert.deepEqual(Object.values(shop.inventory(before)).flat(),[itemId]);
  assert.equal(shop.handle('beginAd',{offerId,attemptId:'late'},before).accepted,false);
  assert.equal(shop.handle('claim',{offerId,itemId:offer.counter[2]},before).accepted,false);
  assert.equal(replay(shop).view(before).offer,null);
});

test('C07 cancelling a full-slot swap preserves the offer and only a specified same-kind item can be replaced',()=>{
  const shop=newShop();
  equip(shop,'A01','A02','P01','P02','P03','P04');
  const offerId=openShelf(shop,'exchange');
  const beforeSwap=shop.snapshot();
  const act=payload=>shop.handle('claim',{offerId,itemId:'A03',...payload},before);
  assert.equal(act({}).reason,'replacement-required');
  assert.equal(act({replaceId:'P04'}).reason,'invalid-replacement');
  assert.equal(act({replaceId:'A06'}).reason,'invalid-replacement');
  assert.equal(act({itemId:'A02',replaceId:'A01'}).reason,'already-owned');
  assert.deepEqual(shop.snapshot(),beforeSwap);
  assert.deepEqual(replay(shop).view(before).offer,shop.view(before).offer);
  assertOK(act({replaceId:'A01'}));
  assert.deepEqual(shop.inventory(before),{active:['A03','A02'],passive:['P01','P02','P03','P04']});
  assert.equal(act({replaceId:'A02'}).accepted,false);
  const next=openShelf(shop,'passive-swap');
  assertOK(shop.handle('claim',{offerId:next,itemId:'P05',replaceId:'P04'},before));
  assert.deepEqual(shop.inventory(before),{active:['A03','A02'],passive:['P01','P02','P03','P05']});
});

test('a free replacement and an ad-upgraded counter pick both consume exactly one offer',()=>{
  const shop=newShop();
  equip(shop,'A01','A02','P01','P02','P03','P04');
  for(const upgraded of [false,true]){
    const offerId=upgraded?openShelf(shop,'upgraded'):settle(shop,'free');
    const {offer,inventory}=shop.view(before);
    const itemId=offer.counter[0];
    const bucket=items.items.find(x=>x.id===itemId).kind;
    const replaceId=inventory[bucket][0];
    assert.equal(shop.handle('claim',{offerId,itemId},before).reason,'replacement-required');
    assertOK(shop.handle('claim',{offerId,itemId,replaceId},before));
    inventory[bucket][0]=itemId;
    assert.deepEqual(shop.inventory(before),inventory);
    assert.equal(shop.view(before).offer,null);
  }
});

test('C08 cancelled, failed and replayed callbacks keep the same counter and cannot unlock another offer',()=>{
  let shop=newShop();
  const key=settle(shop,'win');
  const original=shop.view(before).offer;
  for(const outcome of ['cancel','failed']){
    begin(shop,key,outcome);
    finish(shop,key,outcome,outcome);
    shop=replay(shop);
    assert.deepEqual(shop.view(before).offer,original);
    assert.equal(shop.handle('beginAd',{offerId:key,attemptId:outcome},before).reason,'duplicate-attempt');
  }
  begin(shop,key,'final');
  assert.equal(shop.handle('finishAd',{offerId:key,attemptId:'cancel',outcome:'success'},before).reason,'stale-attempt');
  assert.equal(shop.handle('finishAd',{offerId:key,runId:'other',attemptId:'final',outcome:'success'},before).reason,'stale-offer');
  finish(shop,key,'final','success');
  shop=replay(shop);
  const delivered=shop.view(before);
  assert.equal(delivered.offer.unlocked,true);
  assert.deepEqual(delivered.offer.counter,original.counter);
  assert.deepEqual(delivered.inventory,{active:[],passive:[]});
  assert.equal(shop.handle('finishAd',{offerId:key,attemptId:'final',outcome:'success'},before).accepted,false);
  assert.equal(shop.handle('beginAd',{offerId:key,attemptId:'extra'},before).accepted,false);
  const itemId=ids.find(id=>!original.counter.includes(id));
  assertOK(shop.handle('claim',{offerId:key,itemId},before));
  assert.equal(Object.values(shop.inventory(before)).flat().length,1);
  const next=settle(shop,'again');
  assert.equal(shop.view(before).offer.unlocked,false);
  assert.equal(shop.handle('finishAd',{offerId:key,attemptId:'final',outcome:'success'},before).accepted,false);
  assertOK(shop.handle('skip',{offerId:next},before));
  assert.equal(shop.handle('claim',{offerId:next,itemId},before).accepted,false);
  assert.equal(shop.view(before).pending,0);
});

test('C09 only the in-flight ad crosses 06:00 and can grant one shelf choice without re-rolling the counter',()=>{
  let shop=newShop();
  equip(shop,'A02','P05');
  const runInventory=shop.inventory(before);
  const key=settle(shop,'prior');
  shop.view(before);
  begin(shop,key,'closing');
  finish(shop,key,'closing','unknown');
  settle(shop,'waiting');
  const rng=shop.snapshot().rng;
  shop=replay(shop,reset);
  assert.deepEqual(shop.inventory(reset),{active:[],passive:[]});
  assert.deepEqual(runInventory,{active:['A02'],passive:['P05']});
  assert.equal(shop.summary(reset).pending,1);
  assert.deepEqual(shop.view(reset).offer,{id:key,runId:'prior',counter:[],carried:true,
    attempt:{id:'closing',status:'unknown'},unlocked:false});
  for(const op of ['claim','beginAd','skip'])
    assert.equal(shop.handle(op,{offerId:key,itemId:'A02',attemptId:'new'},reset).reason,'verification-pending');
  finish(shop,key,'closing','success',reset+60000);
  assert.equal(shop.view(reset+60001).offer.unlocked,true);
  assert.deepEqual(shop.snapshot().rng,rng);
  assertOK(shop.handle('claim',{offerId:key,itemId:'P05'},reset+60001));
  assert.equal(shop.view(reset+60002).pending,0);
  assert.equal(shop.handle('finishAd',{offerId:key,attemptId:'closing',outcome:'success'},reset+60003).accepted,false);
  assert.deepEqual(shop.inventory(reset+60003),{active:[],passive:['P05']});
});

test('pending ads survive multiple dates, but a failed cross-day ad drops the expired counter without disturbing new offers',()=>{
  const now=reset+2*86400000;
  const shop=newShop();
  const key=settle(shop,'old');
  shop.view(before);
  begin(shop,key,'prior');
  const next=settle(shop,'today',now);
  assert.equal(shop.view(now).offer.id,key);
  finish(shop,key,'prior','failed',now);
  assert.equal(shop.view(now).offer.id,next);
  assert.equal(shop.view(now).offer.unlocked,false);
  assert.equal(shop.summary(now).pending,1);
  assert.equal(shop.handle('finishAd',{offerId:key,attemptId:'prior',outcome:'success'},now).accepted,false);
});

test('a late success is due on its delivery day and expires at the next 06:00 even without opening the panel',()=>{
  const shop=newShop();
  const key=settle(shop,'old');
  shop.view(before);
  begin(shop,key,'prior');
  finish(shop,key,'prior','success',reset+86400000+100);
  const untouched=shop.snapshot();
  const sameDay=DailyShop.restore(untouched,{items,now:reset+2*86400000-1});
  assert.equal(sameDay.view(reset+2*86400000-1).offer.unlocked,true);
  const nextDay=DailyShop.restore(untouched,{items,now:reset+2*86400000});
  assert.equal(nextDay.summary(reset+2*86400000).pending,0);
});

test('midnight at season change leaves offers intact, unlocked but unclaimed offers expire exactly at 06:00',()=>{
  const night=Date.parse('2026-11-30T23:59:59+08:00');
  const shop=newShop(1,night);
  openShelf(shop,'night',night);
  const shown=shop.view(night);
  assert.deepEqual(shop.view(before),shown);
  assert.equal(shop.view(reset).pending,0);
  assert.equal(shop.view(before).pending,0);
});

test('front-only drawing uses inventory at first display, never the queue time or number of visits',()=>{
  const shop=newShop();
  const first=settle(shop,'first'),second=settle(shop,'second');
  assert.equal(shop.snapshot().rng.draws,0);
  assert.equal(shop.summary(before).pending,2);
  assert.equal(shop.handle('skip',{offerId:first},before).reason,'unopened-offer');
  const initial=shop.view(before);
  assert.equal(initial.offer.id,first);
  assert.equal(shop.handle('skip',{offerId:second},before).reason,'stale-offer');
  const snapshot=shop.snapshot();
  assert.equal(snapshot.queue[1].counter,null);
  assert.deepEqual(shop.view(before),initial);
  assert.deepEqual(shop.snapshot(),snapshot);
  const taken=initial.offer.counter[0];
  assertOK(shop.handle('claim',{offerId:first,itemId:taken},before));
  const restored=replay(shop);
  assert.deepEqual(restored.view(before),shop.view(before));
  assert.equal(shop.view(before).offer.id,second);
  assert.ok(!shop.view(before).offer.counter.includes(taken));
});

test('stored data is detached and malformed or contradictory inventory and offer records are refused',()=>{
  const shop=newShop();
  equip(shop,'A02','P05');
  settle(shop,'test');
  const display=shop.view(before);
  const snap=shop.snapshot();
  display.inventory.active.length=0;
  display.offer.counter.length=0;
  display.items.pop();
  assert.deepEqual(shop.snapshot(),snap);
  for(const corrupt of [
    s=>s.inventory.active.push('A02'),s=>s.inventory.passive.push('A03'),s=>s.queue[0].counter.push('A02'),
    s=>s.queue[0].counter[0]='P05',s=>s.queue[0].counter[1]=s.queue[0].counter[0],
    s=>s.queue[0].unlocked=null,s=>s.queue[0].attempt={id:'invalid',status:'pending'},
    s=>s.queue[0].id='shop:incorrect',s=>s.rng.draws++
  ]){
    const forged=structuredClone(snap);
    corrupt(forged);
    assert.throws(()=>DailyShop.restore(forged,{items,now:before}));
  }
});

test('C11 exhaustive ordered draws yield 1140 and 364 equally weighted unordered counters with exact 3/M incidence',()=>{
  for(const held of [[],['A02','A08','P01','P02','P04','P05']]){
    const shop=newShop();
    equip(shop,...held);
    const owned=Object.values(shop.inventory(before)).flat();
    const pool=ids.filter(id=>!owned.includes(id));
    const n=pool.length;
    const combos=new Map(), counts=new Map(ids.map(id=>[id,0]));
    for(let i=0;i<n;i++)for(let j=0;j<n-1;j++)for(let k=0;k<n-2;k++){
      const draws=[(i+0.5)/n,(j+0.5)/(n-1),(k+0.5)/(n-2)];
      const ordered=drawCounter(pool,items.counter_size,{next:()=>draws.shift()});
      assert.equal(new Set(ordered).size,3);
      const key=ordered.sort().join('|');
      combos.set(key,(combos.get(key)??0)+1);
      for(const id of ordered) counts.set(id,counts.get(id)+1);
    }
    assert.equal(combos.size,held.length?364:1140);
    assert.ok([...combos.values()].every(n=>n===6));
    for(const [id,hits] of counts)assert.equal(hits/(combos.size*6),held.includes(id)?0:3/n);
  }
});
