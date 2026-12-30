// M4-04 AC-494. Run on the offline Web export. Only Creator lifecycle events are simulated.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {run}=require('../m2/play.cjs');

run(async(open,qa)=>{
    const {p,f,errors}=await open(390,844);
    await p.touchscreen.tap(178,688);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    await p.touchscreen.tap(334,580);
    await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===1);
    const sample=()=>f.evaluate(()=>{
        const {b}=inspectM2;
        return {run:b.frame.runId,energy:b.local.profile.energy,units:b.frame.roster.units.length,
            time:b.engine.battle.session.now,phase:b.frame.phase,hidden:b.suspended,online:b.local.online};
    });
    const emit=event=>f.evaluate(event=>{
        const {cc}=inspectM2;
        cc.game.emit(cc.Game[event]);
        cc.game.emit(cc.Game[event]);
    },event);
    const before=await sample();
    assert.ok(before.run&&!before.hidden&&!before.online);
    assert.equal(before.energy,25);
    await emit('EVENT_HIDE');
    const hidden=await sample();
    assert.equal(hidden.hidden,true);
    await p.waitForTimeout(1200);
    assert.deepEqual(await sample(),hidden);
    await emit('EVENT_SHOW');
    await f.waitForFunction(t=>inspectM2.b.engine.battle.session.now>t,hidden.time);
    const resumed=await sample();
    assert.deepEqual(resumed,{...before,time:resumed.time});
    await p.screenshot({path:path.join(qa,'foreground.png')});
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(qa,'foreground.json'),JSON.stringify({before,hidden,resumed,errors},null,2)+'\n');
    console.log('PASS original battle continued after duplicate hide/show without another debit');
}).catch(error=>{console.error(error);process.exitCode=1;});
