// Exercise the installed offline file through actual Creator touches. Temporary profile only.
const arc=process.env.M2_DELIVERY==='m5arc';
const mist=arc||process.env.M2_DELIVERY==='m5mist';
const crest=mist||process.env.M2_DELIVERY==='m5crest';
const frost=crest||process.env.M2_DELIVERY==='m5frost';
const tide=frost||process.env.M2_DELIVERY==='m5tide';
const trio=tide||process.env.M2_DELIVERY==='m5trio';
const reel=trio||process.env.M2_DELIVERY==='m5reel';
process.env.M2_DELIVERY=arc?'m5arc':mist?'m5mist':crest?'m5crest':frost?'m5frost':tide?'m5tide':trio?'m5trio':reel?'m5reel':'m5pocket';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,arc?'../../production/technical/arc-check':mist?'../../production/technical/mist-check':crest?'../../production/technical/crest-check':frost?'../../production/technical/frost-check':tide?'../../production/technical/tide-check':trio?'../../production/technical/trio-check':reel?'../../production/technical/reel-check':'../../production/ui/pocket-court-2026-12-30/check');
fs.mkdirSync(out,{recursive:true});
const results=[];
run(async open=>{
 for(const [w,h,large] of [[390,844,false],[360,640,true],[430,932,false]]){
   const {p,f,errors}=await open(w,h);
   const box=await p.locator('iframe').boundingBox();
   const H=await f.evaluate(()=>inspectM2.b.height),scale=Math.min(box.width/390,box.height/H);
   const tap=async(x,y)=>{await p.touchscreen.tap(w/2+(x-195)*scale,h/2+(y-H/2)*scale);await p.waitForTimeout(240);};
   const shot=async key=>{await p.waitForTimeout(160);await p.screenshot({path:path.join(out,w+'-'+key+'.png')});};
   const info=()=>f.evaluate(()=>{
     const {b}=inspectM2,f=b.frame;
     return {phase:f.phase,stage:f.stage,training:b.ready.training,modal:b.ready.modal,
       units:f.roster?.units.map(({god,tier,slot})=>({god,tier,slot})),energy:b.local.profile.energy,
       large:b.prefs.large,audio:b.prefs.audio,coins:f.coins,capacity:f.roster?.capacity};
   });
   console.log(w,H);
   await shot('title');
   await tap(195,H*.86);
   await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
   await f.evaluate(large=>{
     const {b}=inspectM2;b.prefs.large=large;b.configure();b.local.seed=1234;b.refresh();
   },large);
   await shot('home');
   const modal=async(name,x,y,cx=335,cy=H/2-114)=>{
     await tap(x,y);assert.equal((await info()).modal,name);await shot(name);
     await tap(cx,cy);assert.equal((await info()).modal,'');
   };
   await modal('energy',86,44);
   await modal('help',215,44);
   await modal('records',195,Math.max(H*.135,94),338,H/2-205);
   await modal('chest',342,H-154);
   await tap(295,H-42);
   assert.ok((await info()).training);
   await shot('training');
   await tap(90,H-42);await tap(190,H-154);
   await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle',null,{timeout:12000});
   const start=await info();assert.equal(start.energy,25);
   await f.waitForFunction(()=>inspectM2.b.sound.music.playing,null,{timeout:5000});
   await f.waitForFunction(()=>!!inspectM2.b.guide.current,null,{timeout:4000});
   await shot('summon');
   await tap(195,44);
   assert.ok(await f.evaluate(()=>inspectM2.b.guide.opened),'first encounter opens from header');
   await tap(195,H/2+185);
   assert.ok(!await f.evaluate(()=>inspectM2.b.guide.opened));
   for(let j=0;j<3;j++)await tap(338,H-244);
   const pair=await info();console.log(w,pair);await shot('pair');
   assert.equal(pair.units.length,3);
   const slots=pair.units.filter(a=>pair.units.some(b=>a.god===b.god&&a.slot!==b.slot));
   assert.equal(slots.length,2);
   for(const u of slots)await tap(37.5+52.5*(u.slot%7),H-155+46*Math.floor(u.slot/7));
   const merged=await info();assert.ok(merged.units.some(u=>u.tier===2));assert.equal(merged.units.length,2);
   await shot('merged');
   await tap(29,42);assert.equal((await info()).phase,'paused');await shot('pause');
   await tap(311,H/2-68);assert.equal((await info()).audio,false);
   await f.waitForFunction(()=>!inspectM2.b.sound.music.playing,null,{timeout:3000});
   await tap(311,H/2-68);assert.equal((await info()).audio,true);
   await f.waitForFunction(()=>inspectM2.b.sound.music.playing,null,{timeout:3000});
   await tap(279,H/2+194);assert.equal((await info()).phase,'battle');
   await f.evaluate(()=>{
     const {b}=inspectM2;
     // Advance elapsed simulation time. No currency, items or roster injected.
     for(let i=0;i<36&&b.frame.phase==='battle';i++){
       if(b.frame.coins>=b.frame.roster.nextCost&&b.frame.roster.units.length<b.frame.roster.capacity)b.send('summon');
       b.engine.advance(.4);b.refresh();
     }
   });
   await shot('combat');
   const guideY=await f.evaluate(()=>inspectM2.b.hud.encounterY);
   await tap(360,guideY);
   const book=await f.evaluate(()=>inspectM2.b.guide.opened);
   if(book){await shot('guide');await tap(195,H/2+185);}
   assert.equal((await info()).phase,'battle');
   assert.deepEqual(errors,[]);
   results.push({w,h,H,start,pair,merged,book,errors});
   await p.close();
 }
 fs.writeFileSync(path.join(out,'touch.json'),JSON.stringify(results,null,2));
 console.log('All offline touch checks passed.');
},true).catch(e=>{console.error(e);process.exitCode=1;});
