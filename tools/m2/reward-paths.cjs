// Integration + UI (blocking), D360, AC-485–488. Evidence: delivery/qa/reward-*.
// Precondition: fresh profile per isolated Chromium page with an offline SDK fixture.
// Steps: open energy, fill the roster, play through a defeat, preview and claim one item.
// Expected result: no hidden grants, only confirmed closes reward the original operation.
// Pass criteria: exact balance, capacity, inventory, SDK call counts and zero page errors.
const {run}=require('./play.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const delivery=require('./delivery.cjs');

function fixture({provider,mode}){
  const log=window.rewardTest={created:0,loads:0,shows:0,listeners:{}};
  const video={load:async()=>{log.loads++;},show:async()=>{log.shows++;}};
  for(const key of ['Load','Close','Error']){
    video['on'+key]=fn=>{log.listeners[key]=fn;};
    video['off'+key]=fn=>{if(log.listeners[key]===fn)delete log.listeners[key];};
  }
  window.__tideChoiceVideo={
    provider,unit:mode==='off'?'':'fixture-only',
    scopes:mode==='choice'?['choice']:['choice','energy','expand','shop'],
    host:{createRewardedVideoAd(options){
      if(options.adUnitId!=='fixture-only'||options.multiton||
          provider==='wx'&&!options.disableFallbackSharePage)throw Error('Wrong placement');
      log.created++;return video;
    }}
  };
}

async function exercise(open,qa,provider,mode){
  const h=provider==='wx'?844:694,live=mode==='live';
  const {p,f,errors}=await open(390,h,1,true,{script:fixture,arg:{provider,mode}});
  const tap=(x,y)=>p.touchscreen.tap(x,y);
  const frame=()=>f.evaluate(()=>inspectM2.b.frame);
  const energy=()=>f.evaluate(()=>inspectM2.b.local.profile.energy);
  const labels=()=>f.evaluate(()=>{
    const {cc}=inspectM2;
    return cc.director.getScene().getComponentsInChildren(cc.Label)
      .filter(l=>l.node.activeInHierarchy).map(l=>l.string).join('|');
  });
  const snap=async name=>{
    if(delivery.version!=='m210')return;
    await p.waitForTimeout(160);
    await p.screenshot({path:path.join(qa,['reward',provider,mode,name].join('-')+'.png')});
  };
  const callback=outcome=>f.evaluate(outcome=>{
    const {Close,Error:failure}=rewardTest.listeners;
    if(outcome==='failed')return failure();
    if(outcome==='unknown')return Close();
    Close({isEnded:outcome==='success'});
    Close({isEnded:true}); // An already detached listener must be inert.
  },outcome);
  const command=(op,data)=>f.evaluate(([op,data])=>!!inspectM2.b.send(op,data)?.accepted,[op,data]);
  try {
    await f.evaluate(()=>{inspectM2.component.ready=false;inspectM2.b.engine.seed=()=>1;});
    await tap(85,44);
    assert.equal(await energy(),30);
    assert.doesNotMatch(await labels(),/模拟/);
    if(!live){
      assert.doesNotMatch(await labels(),/广告/);
      assert.match(await labels(),/每 6 分钟恢复 1 点/);
      await tap(195,h/2+75);
      assert.equal(await command('energyAd'),false);
      assert.equal(await energy(),30);
    }else{
      for(const outcome of ['cancel','failed','success']){
        await tap(195,h/2+75);
        assert.equal(await energy(),30);
        assert.doesNotMatch(await labels(),/模拟/);
        if(outcome==='success')await f.evaluate(()=>inspectM2.b.suspend(true));
        await callback(outcome);
        if(outcome==='success'){
          assert.equal(await energy(),30);
          await f.evaluate(()=>inspectM2.b.suspend(false));
        }
        assert.equal(await energy(),outcome==='success'?40:30);
      }
    }
    await snap('energy');
    await tap(195,h/2+186);
    await tap(195,h-154);
    assert.equal((await frame()).phase,'battle');
    assert.equal(await energy(),live?35:25);
    const summon=()=>tap(339,h-261);
    for(let i=0;i<3;i++)await summon();
    await f.evaluate(()=>{const b=inspectM2.b;b.engine.advance(30);b.refresh();});
    await summon();await summon();
    const full=(await frame()).roster;
    assert.equal(full.units.length,5);
    assert.equal(full.capacity,5);
    assert.equal(await f.evaluate(()=>inspectM2.b.hud.price.string),live?'扩位':'已满');
    await snap('full');
    if(!live){
      await summon();await p.keyboard.press('s');
      assert.equal((await frame()).phase,'battle');
      assert.equal(await command('openExpansion'),false);
      assert.equal(await command('finishExpansion',{flowId:'stale',kind:'ad',outcome:'success'}),false);
      assert.equal((await frame()).roster.capacity,5);
    }else{
      for(const outcome of ['cancel','failed','success']){
        await summon();
        const current=await frame();
        assert.equal(current.phase,'expansion');
        assert.doesNotMatch(await labels(),/模拟/);
        assert.equal(await command('finishExpansion',{flowId:current.expansion.id,kind:'ad',outcome:'success'}),false);
        await tap(279,h/2+70);
        assert.equal((await frame()).roster.capacity,5);
        await callback(outcome);
        const result=await frame();
        assert.equal(result.phase,'battle');
        assert.equal(result.roster.capacity,outcome==='success'?7:5);
        assert.equal(!!result.roster.expansionUsed,outcome==='success');
      }
    }
    await f.evaluate(()=>{const b=inspectM2.b;b.engine.battle.advanceTo(600);b.refresh();});
    const result=await frame();
    assert.equal(result.phase,'result');assert.equal(result.result.outcome,'defeat');
    const {offer,items}=result.shop;
    assert.equal(offer.counter.length,3);
    const active=items.filter(item=>item.kind==='active');
    const i=active.findIndex(item=>!offer.counter.includes(item.id));
    assert.ok(i>=0);
    const e=Math.min(128,h-694),top=(h-648-e)/2,action=top+559+e;
    const selectShelf=()=>tap(69+84*(i%4),top+325+.51*e+Math.floor(i/4)*(80+.22*e));
    await selectShelf();
    assert.ok((await labels()).includes(active[i].name));
    assert.doesNotMatch(await labels(),/模拟/);
    await snap('shop');
    if(!live){
      assert.doesNotMatch(await labels(),/广告/);
      assert.match(await labels(),/仅查看/);
      assert.match(await labels(),/请从柜台选择/);
      assert.doesNotMatch(await labels(),/✓/);
      await tap(131,action);
      assert.equal(await command('shop',{op:'beginAd',offerId:offer.id}),false);
      assert.equal(await command('finishAd',{scope:'shop',offerId:offer.id,attemptId:'stale',outcome:'success'}),false);
      assert.equal(await command('shop',{op:'claim',offerId:offer.id,itemId:active[i].id}),false);
      assert.deepEqual((await frame()).shop.offer,offer);
      await tap(85,top+196+.25*e);
      assert.match(await labels(),/✓/);
      await snap('counter');
      await tap(195,action);
    }else{
      for(const outcome of ['cancel','failed','unknown']){
        await tap(131,action);
        const ticket=(await frame()).shop.offer.attempt;
        assert.equal(ticket.status,'pending');
        assert.doesNotMatch(await labels(),/模拟/);
        assert.equal(await command('finishAd',{scope:'shop',offerId:offer.id,attemptId:ticket.id,outcome:'success'}),false);
        await callback(outcome);
        const current=(await frame()).shop.offer;
        assert.equal(current.unlocked,false);
        assert.deepEqual(current.counter,offer.counter);
        if(outcome==='unknown'){
          await f.evaluate(()=>{
            const {b}=inspectM2,original=b.engine.clock;
            b.engine.clock=()=>original()+60000;
            try{b.engine.poll();b.refresh();}finally{b.engine.clock=original;}
          });
          assert.equal((await frame()).shop.offer.unlocked,false);
          await tap(283,action+52);
          assert.equal((await frame()).phase,'lobby');
          await callback('success');
          await tap(195,h-337);
          assert.equal((await frame()).shop.offer.unlocked,true);
        }else assert.equal(current.attempt,null);
      }
      await selectShelf();await tap(299,action);
    }
    const shop=(await frame()).shop;
    assert.equal(shop.received,live?active[i].id:offer.counter[0]);
    assert.equal(shop.pending,0);
    assert.equal(await command('shop',{op:'claim',offerId:offer.id,itemId:offer.counter[1]}),false);
    assert.deepEqual([...shop.inventory.active,...shop.inventory.passive],[shop.received]);
    const counts=await f.evaluate(()=>[rewardTest.created,rewardTest.loads,rewardTest.shows,Object.keys(rewardTest.listeners).length]);
    assert.deepEqual(counts,live?[1,9,9,0]:[0,0,0,0]);
    assert.deepEqual(errors,[]);
    return {provider,mode,h,energy:await energy(),capacity:result.roster.capacity,claimed:shop.received,
      counter:offer.counter,counts,errors};
  }finally{await p.close();}
}

run(async(open,qa)=>{
  const results=[];
  for(const provider of ['wx','tt'])for(const mode of ['off','live','choice']){
    const row=await exercise(open,qa,provider,mode);
    results.push(row);console.log(row);
  }
  if(delivery.version==='m210')fs.writeFileSync(path.join(qa,'reward-paths.json'),JSON.stringify({
    method:'Offline Creator export and injected host callbacks. No network or device.',
    countFields:['created','loads','shows','listenersRemaining'],results
  },null,2)+'\n');
}).catch(error=>{console.error(error);process.exitCode=1;});
