import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as reference from '../../src/server/ReplayCore.mjs';

function start(module){
    let serial=0;
    const engine=module.createEngine(37,'live',{stage:1,identity:()=>String(++serial),
        clock:()=>1700000000000,training:()=>({})});
    assert.ok(engine.handle('start',{preference:'thunder'}).accepted);
    assert.ok(engine.handle('summon').accepted);
    engine.advance(2.5);
    return engine.battle;
}

test('same-time and future readiness previews agree with replay without mutating slots',()=>{
    const a=start(client),b=start(reference);
    const previous=a.save();
    assert.ok(a.session.units.length);
    for(const dt of [0,.001,.2,.55,2,0]){
        assert.equal(a.abilities.nextReadyTime(a.now+dt),b.abilities.nextReadyTime(b.now+dt));
    }
    assert.throws(()=>a.abilities.nextReadyTime(a.now-.1),RangeError);
    assert.deepEqual(a.save(),previous);
});

test('same-tick slow, freeze and clear each invalidate observations without changing the clock',()=>{
    function run(module){
        const a=start(module),target=a.activeTargets[0],at=a.now,samples=[];
        const observe=()=>{
            a.afterEvent({payload:{}});
            const seen=a.actors.observedControls.get(target.originalId);
            samples.push([seen.slow,seen.freezeUntil,a.actors.motionRevision,a.elements.nextExpiry]);
        };
        observe();observe();
        assert.deepEqual(samples[0],samples[1]);
        assert.ok(a.elements.applyStatus({...target,at,kind:'slow',strength:.2,duration:2}).accepted);
        observe();
        assert.equal(samples.at(-1)[0],.2);
        assert.ok(a.elements.applyStatus({...target,at,kind:'freeze',duration:1}).accepted);
        observe();
        assert.equal(samples.at(-1)[1],at+1);
        assert.ok(a.elements.clearTarget({...target,at}).accepted);
        observe();
        assert.deepEqual(samples.at(-1).slice(0,2),[0,0]);
        return samples;
    }
    assert.deepEqual(run(client),run(reference));
});

test('dead actors keep stationary endpoints in public predictions and actor snapshots',()=>{
    function run(module){
        const b=start(module),a=b.actors,id=b.activeTargets[0].originalId;
        a.onEnemyDeath(id);
        const rows=a.predictPositions(a.now+.02,{targets:b.activeTargets});
        assert.equal(rows.length,a.enemies.size);
        assert.deepEqual(rows.find(row=>row.id===id).position,a.getEnemy(id).position);
        a.advanceTo(a.now+.02,{targets:b.activeTargets});
        return [rows,a.snapshot()];
    }
    assert.deepEqual(run(client),run(reference));
});

test('P10 ground slows follow position through a restore and end on the replay tick',()=>{
    function run(module){
        let serial=0;
        const e=module.createEngine(37,'live',{stage:1,identity:()=>String(++serial),
            clock:()=>1700000000000,training:()=>({})});
        e.market.shop.inventory=()=>({active:[],passive:['P10']});
        assert.ok(e.handle('start',{preference:'ice'}).accepted);
        e.advance(20);
        assert.ok(e.frame().enemies.some(t=>t.slow===.2));
        const b=e.battle.constructor.restore(e.battle.save());
        const expiry=b.dailyView().ground.expiresAt;
        const samples=[];
        for(const at of [21,23,expiry-.05,expiry,expiry+.05]){
            b.advanceTo(at);
            samples.push(b.actors.snapshot());
        }
        assert.equal(b.dailyView().ground,undefined);
        return samples;
    }
    assert.deepEqual(run(client),run(reference));
});
