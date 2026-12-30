// M5-06 · design/combat-execution-rules.md, G1–G2. Exercise the generated client directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

function start(){
    let serial=0;
    const engine=createEngine(37,'live',{
        stage:1,identity:()=>String(++serial),clock:()=>1700000000000,training:()=>({})
    });
    assert.ok(engine.handle('start',{preference:'thunder'}).accepted);
    return engine;
}

function membership(actors){
    const rows=actors._living();
    assert.deepEqual(rows.active,[...actors.enemies.values()].filter(enemy=>enemy.alive));
    assert.deepEqual(rows.ordered,actors._orderedEnemies().filter(enemy=>enemy.alive));
    return rows;
}

test('same-key replacement updates the live index before sync, including after restore',()=>{
    const engine=start();
    engine.advance(5);
    const battle=engine.battle;
    for(const state of [battle,battle.constructor.restore(battle.save())]){
        const actors=state.actors,targets=state.activeTargets;
        const old=membership(actors).active[0];
        const replacement={...old,position:{x:40,y:47,extra:{n:3}}};
        actors.enemies.set(old.id,replacement);
        actors._sync(targets);
        const pos=targets.find(t=>t.originalId===old.id).position;
        assert.deepEqual(pos,replacement.position);
        pos.extra.n=0;
        assert.equal(replacement.position.extra.n,3);
        assert.equal(membership(actors).active[0],replacement);

        actors.enemies.delete(old.id);
        actors.enemies.set(old.id,old);
        assert.equal(membership(actors).active.at(-1),old);
        assert.equal(membership(actors).ordered[0],old);
        actors.enemies=new Map([...actors.enemies].reverse());
        membership(actors);
        actors.enemies.set(old.id,replacement);
        assert.equal(membership(actors).active[0],replacement);
    }
});

test('masked predictions preserve history and simultaneous deaths, revival and clear refresh membership',()=>{
    const engine=start();
    engine.advance(5);
    const {actors,activeTargets}=engine.battle;
    const initial=membership(actors).ordered.slice();
    assert.ok(initial.length>=2);
    const [first,other]=initial;
    const retained=activeTargets.filter(t=>![first.id,other.id].includes(t.originalId));
    const predicted=actors.predictPositions(actors.now+.1,{targets:retained});
    assert.equal(predicted.length,actors.enemies.size);
    assert.deepEqual(membership(actors).ordered,initial);

    actors._sync(retained);
    assert.ok(!first.alive&&!other.alive);
    assert.deepEqual(membership(actors).ordered,initial.slice(2));
    const target=activeTargets.find(t=>t.originalId===first.id);
    actors.resumeLife({...target,lifeSegmentId:'revived'},actors.now);
    assert.equal(membership(actors).ordered[0],first);
    actors.onEnemyDeath(first.id);
    assert.ok(!membership(actors).active.includes(first));
    actors.enemies.clear();
    assert.equal(membership(actors).active.length,0);
});

test('projectile movement shares corrected endpoints with the matching actor step only',()=>{
    const engine=start();
    assert.ok(engine.handle('summon').accepted);
    const {actors}=engine.battle;
    const predict=actors._predictionEndpoints,advance=actors.advanceTo;
    let pending,reused=0;
    actors._predictionEndpoints=function(time,options){
        assert.equal(pending,undefined);
        pending={time,endpoints:predict.call(this,time,options)};
        return pending.endpoints;
    };
    actors.advanceTo=function(time,options,project,endpoints){
        assert.equal(endpoints,pending?.endpoints);
        if(pending){
            assert.equal(time,pending.time);
            pending=undefined;
            reused++;
        }
        return advance.call(this,time,options,project,endpoints);
    };
    engine.advance(5);
    assert.equal(pending,undefined);
    assert.ok(reused>0);
});

test('returning to the lobby drops the previous battle health and effect records',()=>{
    const engine=start();
    engine.advance(5);
    assert.ok(engine.handle('summon').accepted);
    assert.ok(engine.projection.previousHp.size>0);
    assert.ok(engine.projection.effects.length>0);
    assert.ok(engine.handle('pause').accepted);
    assert.ok(engine.handle('abandon').accepted);
    assert.equal(engine.frame().phase,'lobby');
    assert.equal(engine.projection.previousHp.size,0);
    assert.equal(engine.projection.effects.length,0);
});
