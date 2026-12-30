// Acceptance on a wide desktop window with mouse, keyboard and no emulated touch.
const {run}=require('./play.cjs'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
run(async(open,qa)=>{
 const {p,f,errors}=await open(1280,800,1,false);
 const bounds=await p.locator('iframe').boundingBox();
 const click=async(x,y)=>{
   await p.mouse.click(bounds.x+x*bounds.width/390,bounds.y+y*bounds.height/844);
   await p.waitForTimeout(120);
 };
 const state=()=>f.evaluate(()=>{
   const b=inspectM2.b,f=b.frame;
   return {phase:f.phase,now:f.now,preference:f.roster?.preference,trial:f.daily?.active.length,
     count:f.roster?.summonCount,musicAt:b.sound.music.currentTime,music:b.sound.music.playing,settings:b.prefs,coins:f.coins};
 });
 await click(293,802);await click(235,548);await click(95,802);
 await click(195,690);
 assert.equal((await state()).phase,'battle');
 await click(339,583);await p.keyboard.press('s');await p.waitForTimeout(100);await click(339,583);
 await p.waitForTimeout(2200);
 const started=await state();
 assert.equal(started.count,3);assert.equal(started.preference,'fire');
 assert.equal(started.trial,0);assert.equal(started.music,true);
 await p.keyboard.press('Escape');await p.waitForTimeout(200);
 const paused=await state();
 assert.equal(paused.phase,'paused');assert.equal(paused.music,true);
 await p.waitForTimeout(2110);
 const continued=await state();
 assert.ok(continued.musicAt>paused.musicAt+1.5);
 assert.equal(continued.now,paused.now);
 await click(279,616);
 await p.waitForTimeout(220);
 const resumed=await state();
 assert.ok(resumed.musicAt>continued.musicAt);
 await click(27,43);const before=await state();
 for(const dy of [-68,-18,32,82])await click(260,422+dy);
 const settings=await state();
 assert.equal(before.now,settings.now);assert.equal(settings.music,false);
 assert.deepEqual(settings.settings,{large:true,quiet:true,contrast:true,audio:false});
 await click(279,616);
 await p.waitForTimeout(400);
 const muted=await state();
 assert.equal(muted.music,false);assert.ok(muted.now>settings.now);
 const hidden=await f.evaluate(()=>{
    const {b,cc}=inspectM2;
    const at=b.frame.now;
    cc.game.emit(cc.Game.EVENT_HIDE);b.update(2);
    cc.game.emit(cc.Game.EVENT_SHOW);
    return {at,now:b.frame.now,phase:b.frame.phase};
 });
 assert.equal(hidden.phase,'battle');assert.equal(hidden.at,hidden.now);
 await click(28,40);await click(111,616);await click(279,492);
 assert.equal((await state()).phase,'lobby');
 await click(195,690);
 const restart=await state();
 assert.equal(restart.phase,'battle');assert.equal(restart.count,0);assert.equal(restart.preference,'fire');
 assert.deepEqual(errors,[]);
 const evidence={viewport:[1280,800],started,paused,continued,resumed,settings,muted,hidden,restart,errors};
 console.log(evidence);
 fs.writeFileSync(path.join(qa,'desktop.json'),JSON.stringify(evidence,null,2)+'\n');
},true).catch(e=>{console.error(e);process.exitCode=1});
