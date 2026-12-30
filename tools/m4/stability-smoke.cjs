// M4-05. Real offline Web export, isolated browser storage and simulated Creator visibility.
// Does not measure phone performance or send requests to the miniature-game platforms.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const delivery = require('../m2/delivery.cjs');
const {run} = require('../m2/play.cjs');

const destination = path.resolve(__dirname, '../../production/qa/evidence',delivery.version==='m404'?'m405-2026-12-19':delivery.folder+'/fixed');
const write = (name, data) => fs.writeFileSync(path.join(destination, name), JSON.stringify(data,null,2)+'\n');
assert.ok(delivery.localOnly);

run(async open => {
    fs.mkdirSync(destination, {recursive:true});
    const {p, f, errors} = await open(390,844);
    const cdp = await p.context().newCDPSession(p);
    const tap = (x,y) => p.touchscreen.tap(x,y);
    const screen = name => p.screenshot({path:path.join(destination, name+'.png')});
    const snapshot = () => f.evaluate(() => {
        const {b} = inspectM2;
        return {
            phase:b.frame.phase, run:b.frame.runId, hidden:b.suspended,
            time:b.engine.battle.session.now, energy:b.local.profile.energy,
            units:b.frame.roster.units.map(u=>u.id), pointers:b.pointers.size,
            gesture:!!b.gesture, online:b.local.online, warning:b.local.warning
        };
    });
    const event = name => f.evaluate(name => {
        const {cc} = inspectM2;
        for (let i=0; i<2; i++) cc.game.emit(cc.Game[name]);
    }, name);
    const rows = [];
    async function background(ms, phase) {
        const before = await snapshot();
        assert.equal(before.phase,phase);
        assert.equal(before.hidden,false);
        await event('EVENT_HIDE');
        const hidden = await snapshot();
        assert.equal(hidden.hidden,true);
        assert.equal(hidden.gesture,false);
        assert.equal(hidden.pointers,0);
        await p.waitForTimeout(ms);
        assert.deepEqual(await snapshot(),hidden,'scene changed while hidden');
        await event('EVENT_SHOW');
        if (phase==='battle') {
            await f.waitForFunction(t=>inspectM2.b.engine.battle.session.now>t,hidden.time,{timeout:5000});
        } else {
            await p.waitForTimeout(350);
        }
        const after = await snapshot();
        assert.deepEqual(after,{...hidden,hidden:false,time:after.time});
        assert.equal(after.run,before.run);
        assert.deepEqual(after.units,before.units);
        assert.equal(after.energy,25);
        if (phase==='paused') assert.equal(after.time,hidden.time);
        else assert.ok(after.time-hidden.time < 1,'resume caught up the hidden interval');
        rows.push({ms,before,hidden,after});
    }

    assert.equal(await f.evaluate(()=>inspectM2.b.local.profile.energy),30);
    await tap(178,688);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    await tap(334,580);
    await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===1);
    const initial = await snapshot();
    assert.ok(initial.run && !initial.online && !initial.warning);
    await background(10000,'battle');
    await tap(334,580);
    await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===2);
    await screen('resumed');

    // A finger released after a lifecycle change must not trigger an extra purchase.
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:334,y:580,id:1}]});
    assert.equal((await snapshot()).gesture,true);
    await background(1200,'battle');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await p.waitForTimeout(180);
    assert.equal((await snapshot()).units.length,2);

    await tap(27,42);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='paused');
    await background(10000,'paused');
    await screen('still-paused');
    await tap(279,616);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    await tap(334,580);
    await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===3);
    const final = await snapshot();
    assert.equal(final.run,initial.run);
    assert.equal(final.energy,25);
    assert.equal(final.warning,'');
    assert.deepEqual(errors,[]);
    write('visibility.json',{build:delivery.folder,mode:'offline web, simulated Creator events',initial,rows,final,errors});
    console.log('PASS background, stale release, manual pause, three summons, one debit');
}).catch(e=>{console.error(e);process.exitCode=1;});
