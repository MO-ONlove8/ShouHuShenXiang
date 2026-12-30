import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as reference from '../../src/server/ReplayCore.mjs';

function start(module) {
    let serial=0;
    const engine=module.createEngine(37,'live',{stage:1,identity:()=>String(++serial),
        clock:()=>1700000000000,training:()=>({})});
    assert.ok(engine.handle('start',{preference:'thunder'}).accepted);
    engine.advance(5);
    assert.ok(engine.battle.activeTargets.length>=2);
    return engine.battle;
}

test('death and clearing controls still observe custom callbacks and revision transitions',()=>{
    function sample(module){
        const a=start(module).actors, id=a._orderedEnemies()[0].id;
        a.onEnemyDeath(id);
        const revisions=[];
        for(const flag of [true,()=>true,false]){
            const read=key=>key===id&&flag?{freezeUntil:20,slow:.2}:{};
            read.isNeutral=flag;
            a._context({controlState:read});
            revisions.push([a.motionRevision,a.observedControls.get(id)]);
        }
        assert.deepEqual(revisions[0][1],{freezeUntil:20,slow:.2});
        assert.equal(revisions[2][0],revisions[0][0]+1);
        return revisions;
    }
    assert.deepEqual(sample(client),sample(reference));
});

test('ordered views see replaced actors and sync keeps extended coordinates detached',()=>{
    const b=start(client),a=b.actors,targets=b.activeTargets;
    const first=a._orderedEnemies()[0];
    const replacement={...first,position:{...first.position,extra:{n:3}}};
    a.enemies.set(first.id,replacement);
    assert.equal(a._orderedEnemies()[0],replacement);
    a.enemies=new Map([...a.enemies].reverse());
    assert.equal(a._orderedEnemies()[0],replacement);
    a._sync(targets);
    const pos=targets.find(t=>t.originalId===first.id).position;
    assert.deepEqual(pos,replacement.position);
    pos.extra.n=-1;
    assert.equal(replacement.position.extra.n,3);
});

test('single-plan motion reuse agrees with independent prediction and expires on movement',()=>{
    const b=start(client),a=b.actors,ref=start(reference),other=ref.actors;
    for(const slow of [0,.3,0]){
        const states=()=>({slow});
        const plan={},to=a.now+.025,options={targets:b.activeTargets,controlState:states};
        const previous={targets:ref.activeTargets,controlState:states};
        assert.equal(a.nextEventTime(a.now,options,plan),other.nextEventTime(other.now,previous));
        const projected=a._endpoints(to,plan);
        const rows=other.predictPositions(to,previous);
        assert.deepEqual(a.predictPositions(to,options),rows);
        for(const {id,position} of rows)assert.deepEqual(projected.get(id),position);
        assert.deepEqual(a.advanceTo(to,options),other.advanceTo(to,previous));
        assert.deepEqual(a.snapshot(),other.snapshot());
    }
});

test('retired projectile boundaries remain queryable across a save and restore',()=>{
    const b=start(client),field=b.field;
    const shot=field.addCrossSection({id:'boundary-test',kind:'line',spawnOrder:1,bornAt:field.now,
        origin:{x:1,y:1},direction:{x:1,y:0},speed:50,halfWidth:0});
    field.advanceTo(shot.endAt);
    assert.ok(field.hasBoundaryAt(shot.endAt));
    const copy=field.constructor.restore(field.snapshot());
    for(const f of [field,copy]){
        assert.ok(f.hasBoundaryAt(shot.endAt));
        assert.equal(f.hasActive,false);
        f.advanceTo(shot.endAt+1);
        assert.ok(f.hasBoundaryAt(shot.endAt));
        assert.equal(f.hasBoundaryAt(f.now),false);
        assert.equal(f.get(shot.id).endedAt,shot.endAt);
        assert.deepEqual(f.visibleInstances,[]);
        const restored=f.constructor.restore(f.snapshot());
        assert.deepEqual(restored.snapshot(),f.snapshot());
        assert.ok(restored.hasBoundaryAt(shot.endAt));
    }
});

test('an ice hit can resume on its original tick, including after restoring between phases',()=>{
    function trace(module){
        const field=start(module).field,now=field.now;
        field.addTracking({id:'ice-1',kind:'ice',spawnOrder:1,bornAt:now,origin:{x:1,y:2},
            facing:{x:1,y:0},speed:8,targetId:'first',lifeSegmentId:'life1'});
        const targets=[{originalId:'first',lifeSegmentId:'life1',birthOrder:1,
            alive:true,attackable:true,inBattlefield:true,downed:false,start:{x:2,y:2},end:{x:2,y:2}}];
        const [contact]=field.predictContacts({from:now,to:now+.5,targets});
        assert.ok(contact);
        field.advanceTo(contact.time,{targets});
        assert.ok(field.consumeContact({...contact,contact}).accepted);
        assert.equal(field.hasActive,false);
        const restored=field.constructor.restore(field.snapshot());
        for(const f of [field,restored]){
            assert.ok(f.continueIce({projectileId:'ice-1',time:contact.time,speed:12,halfWidth:1}).accepted);
            assert.ok(f.hasActive);
            f.advanceTo(contact.time+.1);
            assert.ok(f.get('ice-1').position.x>2);
        }
        assert.deepEqual(field.snapshot(),restored.snapshot());
        return field.snapshot();
    }
    assert.deepEqual(trace(client),trace(reference));
});
