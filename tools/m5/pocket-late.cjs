// UI / Integration | BLOCKING | production/ui/pocket-court-2026-12-30/check/late-*.png
// Precondition: M5 pocket offline HTML, clean browser context, no network or SDK placements.
// Steps: defer and resume an upgrade, finish a campaign run, inspect the shelves and claim;
//        enter a second clean run, defend with no summons, cancel and then confirm skipping.
// Expected result: same offer on reentry, exactly one acquired card, distinct victory/defeat
//                  screens, a single item or none, and both routes return to the lobby.
// Pass criteria: all state assertions hold and the browser reports zero errors or HTTP requests.
// Usage: node tools/m5/pocket-late.cjs  (NODE_PATH includes Playwright)
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const arc=process.env.M2_DELIVERY==='m5arc';
const mist=arc||process.env.M2_DELIVERY==='m5mist';
const crest=mist||process.env.M2_DELIVERY==='m5crest';
const frost=crest||process.env.M2_DELIVERY==='m5frost';
const tide=frost||process.env.M2_DELIVERY==='m5tide';
const trio=tide||process.env.M2_DELIVERY==='m5trio';
const reel=trio||process.env.M2_DELIVERY==='m5reel';
process.env.M2_DELIVERY=arc?'m5arc':mist?'m5mist':crest?'m5crest':frost?'m5frost':tide?'m5tide':trio?'m5trio':reel?'m5reel':'m5pocket';
const {directory,demo}=require('../m2/delivery.cjs');
const file=pathToFileURL(path.join(directory,demo)).href;
const qa=path.resolve(__dirname,arc?'../../production/technical/arc-check':mist?'../../production/technical/mist-check':crest?'../../production/technical/crest-check':frost?'../../production/technical/frost-check':tide?'../../production/technical/tide-check':trio?'../../production/technical/trio-check':reel?'../../production/technical/reel-check':'../../production/ui/pocket-court-2026-12-30/check');
fs.mkdirSync(qa,{recursive:true});
const source=fs.readFileSync(path.resolve(__dirname,'../../tests/m3/campaign-smoke.mjs'),'utf8');
const policy=source.slice(source.indexOf('const priority='),source.indexOf('if(import.meta.main)'))
  .replace('export function','function');
assert.match(policy,/function play\(engine\)/);

async function verify(browser,w,h,won){
  const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,
    hasTouch:true,offline:true,serviceWorkers:'block'});
  const p=await ctx.newPage();
  const errors=[];
  p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url());});
  try{
    await Promise.all([p.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:25000}),p.goto(file)]);
    const f=p.frames()[1],bounds=await p.locator('iframe').boundingBox();
    const H=await f.evaluate(async()=>{
      const cc=await System.import('cc');
      window.b=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle;
      return b.height;
    });
    const scale=Math.min(bounds.width/390,bounds.height/H);
    const tap=async(x,y)=>{
      await p.touchscreen.tap(bounds.x+bounds.width/2+(x-195)*scale,bounds.y+bounds.height/2+(y-H/2)*scale);
      await f.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    };
    const shot=async name=>p.screenshot({path:path.join(qa,'late-'+name+'-'+w+'.png')});
    const animate=async seconds=>f.evaluate(t=>{
      b.panels.update(t);
      return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
    },seconds);
    const state=()=>f.evaluate(()=>({
      phase:b.frame.phase,now:b.frame.now,choice:b.frame.choice,acquired:b.frame.progression?.acquired,
      outcome:b.frame.result?.outcome,shop:b.frame.shop,mode:b.shop.mode,selected:b.shop.selected,
      tab:b.shop.tab,passed:b.local.profile.passed,energy:b.local.profile.energy
    }));
    const phase=async next=>assert.equal((await state()).phase,next);
    assert.ok(await f.evaluate(()=>!!b.title));
    await tap(195,H*.86);
    await f.waitForFunction(()=>!b.title&&!b.enterGuard);
    await phase('lobby');
    // Only the isolated in-memory test instance is controlled. Leave the actual game clocks
    // and asset bundles untouched and hand the existing campaign bot real engine commands.
    await f.evaluate(large=>{
      b.local.seed=37;
      if(!b.send('favor',{god:'thunder'})?.accepted)throw Error('favor');
      if(large)b.send('pref',{key:'large'});
      if(b.video.enabled('shop')||b.video.enabled('choice'))throw Error('Unexpected ad placement');
      b.update=()=>{};
    },w===360);
    await f.evaluate('(()=>{const assert={ok(v,m){if(!v)throw Error(m)}};'+policy+';window.play=play;})()');
    await tap(190,H-154);
    await f.waitForFunction(()=>b.frame.phase==='battle');
    assert.equal((await state()).energy,25);
    const advance=async untilChoice=>{
      // Drain events by wave sections so the renderer never receives a full run of effects.
      for(let chunk=0;chunk<27;chunk++){
        const next=await f.evaluate(({untilChoice,won})=>{
          const e=b.engine;
          for(let i=0;i<30&&!e.battle.session.result;i++){
            if(untilChoice&&e.frame().pendingChoices)break;
            if(won)play({frame:()=>e.frame(),handle:(op,args)=>b.local.handle(op,args)});
            e.advance(.75);
          }
          const next=e.frame();
          if(next.phase==='result')b.local.complete(next);
          b.refresh(next);
          return {phase:next.phase,pending:next.pendingChoices};
        },{untilChoice,won});
        if(won&&!untilChoice&&chunk===5&&next.phase==='battle')await shot('battle');
        if(next.phase==='result'||(untilChoice&&next.pending))return next.pending;
      }
      assert.fail('No result after 607.5 simulation seconds');
    };
    if(won){
      assert.ok(await advance(true));
      if(trio)await f.evaluate(()=>{
        window.cardAudio=[];
        for(const key of ['open','pick','confirm']){
          const source=b.sound.sources['reel_offer_'+key],play=source.play.bind(source);
          source.play=()=>{cardAudio.push(key);play();};
        }
      });
      await tap(195,H-52);
      await phase('choices');
      const {choice,now}=await state();
      assert.equal(choice.candidates.length,3);
      if(trio){
        await animate(.165);await shot('flip');
        await tap(321,H/2-13);
        assert.deepEqual((await state()).choice.selected,[],'tapping a card back only reveals it');
        await animate(.9);
      }
      await shot('cards');
      const i=await f.evaluate(()=>{
        let chosen;
        // Ask the campaign policy which of the current three it would select.
        play({frame:()=>b.frame,handle:(op,payload)=>{
          if(payload?.action?.op==='select')chosen=payload.action.cardId;
          return {accepted:true,frame:b.frame};
        }});
        return b.frame.choice.candidates.findIndex(c=>c.id===chosen);
      });
      assert.ok(i>=0);
      const card=choice.candidates[i];
      await tap(trio?69+i*126:81+i*114,H/2-(trio?13:71));
      if(trio)await animate(.36);
      assert.deepEqual((await state()).choice.selected,[card.id]);
      await shot('selected');
      await tap(trio?195:111,H/2+(trio?237:209));await phase('battle');
      await tap(195,H-52);await phase('choices');
      if(trio){
        await tap(195,H/2+180);
        assert.ok(!await f.evaluate(()=>b.panels.reel.flying),'an invisible button must not confirm');
        await animate(.66);
      }
      const again=await state();
      assert.equal(again.now,now);
      assert.equal(again.choice.id,choice.id);
      assert.deepEqual(again.choice.selected,[card.id]);
      await tap(trio?195:279,H/2+(trio?180:209));
      if(trio){
        await animate(.32);await shot('flight');
        assert.equal((await state()).now,now);
        assert.deepEqual(await f.evaluate(()=>cardAudio),['open','pick','open','confirm']);
        await animate(.45);
      }
      await phase('battle');
      assert.deepEqual((await state()).acquired,[card.id]);
      if(card.unit_type!=='team'){
        const side=await f.evaluate(()=>b.hud.side);
        await tap(360,side);
        assert.equal(await f.evaluate(()=>b.showing),card.unit_type);
        await shot('owned');await tap(150,315);
        assert.equal(await f.evaluate(()=>b.showing),'');
      }
      await f.evaluate(()=>b.engine.advance(.75));
    }
    await advance(false);
    const before=await state();
    assert.equal(before.phase,'result');
    assert.equal(before.outcome,won?'victory':'defeat');
    assert.equal(before.passed,won?1:0);
    assert.equal(new Set(before.shop.offer.counter).size,3);
    assert.equal(before.shop.offer.unlocked,false);
    await shot(before.outcome);
    const extra=Math.min(128,H-694),top=(H-648-extra)/2;
    const action=top+559+extra;
    if(won){
      await tap(193,top+261+.4*extra);
      assert.equal((await state()).tab,'passive');
      await tap(69,top+311+.49*extra);await shot('shelf');
      await tap(195,action);
      assert.deepEqual((await state()).shop.offer,before.shop.offer);
      await tap(85,top+196+.25*extra);
      const chosen=before.shop.offer.counter[0];
      assert.equal((await state()).selected,chosen);
      await shot('counter');await tap(195,action);
      const {shop}=await state();
      assert.equal(shop.received,chosen);
      assert.deepEqual([...shop.inventory.active,...shop.inventory.passive],[chosen]);
      assert.equal(shop.pending,0);
      await shot('received');
    }else{
      await tap(110,action+52);
      assert.equal((await state()).mode,'skip');
      await shot('skip');
      await tap(110,H/2+73);
      assert.deepEqual((await state()).shop.offer,before.shop.offer);
      await tap(110,action+52);await tap(280,H/2+73);
      const {shop}=await state();
      assert.equal(shop.closed,'skipped');
      assert.deepEqual(shop.inventory,before.shop.inventory);
      await shot('skipped');
    }
    await tap(195,H/2+171);
    await phase('lobby');
    if(won){
      await tap(195,Math.max(H*.135,94));
      assert.equal(await f.evaluate(()=>b.ready.modal),'records');
      await shot('record');
      const reward=await f.evaluate(()=>b.local.profile.value(1));
      await tap(311,H/2-127);
      assert.equal(await f.evaluate(()=>b.local.profile.balance),reward);
      assert.equal(await f.evaluate(()=>b.local.profile.pendingCount),0);
      await shot('claimed');
      await tap(338,H/2-205);
      // Earn the second half of the training price normally in stage two.
      await f.evaluate(()=>{b.local.seed=37;});
      await tap(190,H-154);await phase('battle');
      assert.equal(await f.evaluate(()=>b.frame.stage),2);
      await advance(false);
      assert.equal((await state()).outcome,'victory');
      await tap(110,action+52);await tap(280,H/2+73);
      await tap(195,H/2+171);await phase('lobby');
      await tap(195,Math.max(H*.135,94));
      const total=reward+await f.evaluate(()=>b.local.profile.value(2));
      await tap(149,H/2+197);
      assert.equal(await f.evaluate(()=>b.local.profile.balance),total);
      await tap(338,H/2-205);
      await tap(293,H-42);await tap(235,184);
      assert.equal(await f.evaluate(()=>b.local.profile.preference),'wind');
      const price=await f.evaluate(()=>b.engine.data.config.training.cost);
      await tap(320,184);
      assert.equal(await f.evaluate(()=>b.local.profile.counts.wind),1);
      await shot('trained');
      await Promise.all([p.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:25000}),p.reload()]);
      const saved=await p.frames()[1].evaluate(async()=>{
        const cc=await System.import('cc');
        const b=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle;
        const {passed,preference,balance,pendingCount}=b.local.profile;
        return {passed,preference,balance,pendingCount,wind:b.local.profile.counts.wind};
      });
      assert.deepEqual(saved,{passed:2,preference:'wind',balance:total-price,pendingCount:0,wind:1});
      console.log('PASS both first clears, training and lobby preference survived reload',saved);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',w,h,before.outcome,before.now,won?'choice + claim':'cancel + skip','lobby');
  }catch(error){console.error({w,h,errors});throw error;}
  finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu','--enable-unsafe-swiftshader']});
  try{await verify(browser,390,844,true);await verify(browser,360,640,false);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
