// Simulated SDK callbacks in isolated offline pages only. No production ad requests.
const {run}=require('./play.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
function sdk({provider,configured}){
 const log=window.videoTest={shows:0,loads:0,created:0};
 const listeners={};
 const ad={load:async()=>{log.loads++;},show:async()=>{log.shows++;}};
 for(const key of ['Load','Close','Error']){
   ad['on'+key]=fn=>{listeners[key]=fn;};
   ad['off'+key]=fn=>{if(listeners[key]===fn)delete listeners[key];};
 }
 log.listeners=listeners;
 window.__tideChoiceVideo={provider,unit:configured?'fixture-only':'',host:{
   createRewardedVideoAd(opts){
      if(opts.adUnitId!=='fixture-only'||opts.multiton||provider==='wx'&&!opts.disableFallbackSharePage)throw Error('options');
      log.created++;return ad;
   }
 }};
}
run(async(open,qa)=>{
 const results=[];
 for(const provider of ['wx','tt'])for(const configured of [false,true]){
   const h=provider==='wx'?844:694;
   const {p,f,errors}=await open(390,h,1,true,{script:sdk,arg:{provider,configured}});
   const tap=(x,y)=>p.touchscreen.tap(x,h/2+y);
   const snap=async name=>{await p.waitForTimeout(120);await p.screenshot({path:path.join(qa,'ad-'+provider+'-'+name+'.png')});};
   const state=()=>f.evaluate(()=>{
     const {b}=inspectM2;
     return {phase:b.frame.phase,choice:b.frame.choice,now:b.frame.now,shows:videoTest.shows,
       texts:b.panels.labels.filter(l=>l.node.active).map(l=>l.string)};
   });
   await f.evaluate(()=>{
     const {b,component}=inspectM2;
     component.ready=false;b.engine.seed=()=>37;
     b.send('start',{preference:'thunder'});
     for(const [at,sourceId,targetId] of [[0],[.75],[1.5],[18.75],[19.5],[20.25,'unit:4','unit:1'],[27.75],[28.5,'unit:5','unit:3']]){
       b.engine.advance(at-b.frame.now);b.refresh();
       if(!sourceId)b.send('summon');
       else{
         const slot=id=>b.frame.roster.units.find(u=>u.id===id).slot;
         b.send('merge',{sourceId,targetId,sourceSlot:slot(sourceId),targetSlot:slot(targetId)});
       }
     }
     b.engine.advance(38.25-b.frame.now);b.refresh();b.send('openChoices');
   });
   await tap(130,configured?-152:-128);if(configured)await tap(322,-152);
   const before=await state(),verify=async()=>{
     const current=await state();
     for(const key of ['id','candidates','selected','locked'])assert.deepEqual(current.choice[key],before.choice[key]);
     assert.equal(current.now,before.now);
     assert.ok(!current.texts.join().includes('模拟'));
     return current.choice;
   };
   assert.equal(before.choice.selected.length,1);
   assert.equal(before.choice.locked.length,configured?1:0);
   const watch=()=>tap(195,148);
   await watch();
   if(!configured){
     await snap('disabled');
     assert.doesNotMatch(before.texts.join(),/广告|锁定|模拟|双选/);
     await tap(111,231);
     assert.equal((await state()).phase,'battle');
     await f.evaluate(()=>inspectM2.b.send('openChoices'));
     await f.evaluate(()=>inspectM2.b.send('beginChoiceAd',{choiceId:inspectM2.b.frame.choice.id}));
     assert.equal((await verify()).attempt,null);
     assert.equal((await state()).shows,0);
     await tap(279,231);
     assert.equal((await state()).phase,'battle');
   }else{
     assert.equal((await verify()).attempt.status,'pending');
     await snap('pending');await watch();
     assert.equal((await state()).shows,1);
     await f.evaluate(()=>{window.stale=videoTest.listeners.Close;stale({isEnded:false})});
     assert.equal((await verify()).doubleEntitled,false);
     await watch();
     await f.evaluate(()=>{stale({isEnded:true});videoTest.listeners.Error()});
     assert.equal((await verify()).attempt,null);
     await snap('failed');await watch();
     if(provider==='wx'){
       await f.evaluate(()=>{
         const b=inspectM2.b;b.suspend(true);
         const cb=videoTest.listeners.Close;cb({isEnded:true});cb({isEnded:true});
       });
       assert.equal((await verify()).doubleEntitled,false);
       await f.evaluate(()=>inspectM2.b.suspend(false));
     }else{
       await f.evaluate(()=>{
         videoTest.listeners.Close(undefined);
         const b=inspectM2.b;b.engine.clock=()=>Date.now()+60000;b.engine.poll();b.refresh();
       });
       assert.equal((await verify()).attempt.status,'unknown');
       await snap('unknown');
       await p.keyboard.press('Escape');
       assert.equal((await state()).phase,'battle');
       await f.evaluate(()=>{
          const b=inspectM2.b;videoTest.listeners.Close({isEnded:true});
          b.send('openChoices');b.engine.poll();b.refresh();
       });
     }
     const won=await verify();
     assert.ok(won.doubleEntitled&&won.refreshEntitled);
     await snap('success');
     for(let n=0;n<4;n++)await watch();
     assert.equal((await state()).choice.refreshCount,4);
     assert.equal((await state()).shows,3);
     await tap(125,-42);await tap(279,255);
     assert.equal((await state()).phase,'battle');
     assert.equal(await f.evaluate(()=>inspectM2.b.frame.progression.acquired.length),2);
   }
   assert.deepEqual(errors,[]);
   const counts=await f.evaluate(()=>[videoTest.created,videoTest.loads,videoTest.shows,Object.keys(videoTest.listeners).length]);
   assert.deepEqual(counts,configured?[1,3,3,0]:[0,0,0,0]);
   results.push({provider,configured,h,counts,errors,phase:(await state()).phase,acquired:await f.evaluate(()=>inspectM2.b.frame.progression.acquired.length)});
   console.log(results.at(-1));await p.close();
 }
 fs.writeFileSync(path.join(qa,'choice-video.json'),JSON.stringify({mode:'offline injected callbacks',results},null,2));
}).catch(e=>{console.error(e);process.exitCode=1});
