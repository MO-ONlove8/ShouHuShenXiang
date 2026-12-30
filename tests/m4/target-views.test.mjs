// M4-08. The unmodified replay build is the reference for client-only read optimizations.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as replay from '../../src/server/ReplayCore.mjs';

function started(module){
    let serial=0;
    const e=module.createEngine(37,'live',{stage:1,identity:()=>String(++serial),
        clock:()=>1700000000000,training:()=>({})});
    assert.ok(e.handle('start',{preference:'thunder'}).accepted);
    assert.ok(e.handle('summon').accepted);
    e.advance(2.5);
    return e;
}

test('targeting ignores inactive ledger rows without asking for full target snapshots',()=>{
    const e=started(client),b=e.battle;
    const u=b.session.units[0],nearest=b.abilities._nearest(u);
    assert.ok(nearest.length>0&&nearest.length<b.targets.length);
    const lock=nearest[0];
    Object.defineProperty(b,'targets',{get(){assert.fail('full ledger copied during targeting');}});
    assert.deepEqual(b.abilities._nearest(u),nearest);
    assert.deepEqual(b.abilities._target(lock),lock);
    assert.deepEqual(b.abilities._first(),b.activeTargets.find(x=>x.alive&&x.attackable&&x.inBattlefield));
});

test('rendering copies only active projectiles and keeps terminated records available to snapshots',()=>{
    const e=started(client),field=e.battle.field;
    const added=field.addCrossSection({id:'test-line',kind:'line',spawnOrder:999,bornAt:field.now,
        origin:{x:1,y:1},direction:{x:1,y:0},speed:1,halfWidth:0,metadata:{slot:3}});
    const all=field.instances;
    Object.defineProperty(field,'instances',{configurable:true,get(){assert.fail('all projectiles cloned before filter');}});
    const shot=e.frame().projectiles.find(p=>p.id==='test-line');
    assert.ok(shot);
    shot.position.y=-99;shot.metadata.slot=-99;
    delete field.instances;
    assert.deepEqual(field.instances,all);
    field.advanceTo(added.endAt);
    assert.equal(e.frame().projectiles.some(p=>p.id===added.id),false);
    assert.equal(field.snapshot().instances.find(p=>p.id===added.id).endedAt,added.endAt);
});

test('target snapshots remain detached and identical to replay after moves, legal target changes and restoration',()=>{
    const e=started(client),ref=started(replay),b=e.battle;
    const before=b.activeTargets,one=before[0];
    assert.ok(one.alive);
    for(const list of [b.targets,b.activeTargets,b.session.targets,b.session.activeTargets]){
        const same=list.find(x=>x.originalId===one.originalId);
        same.position.x=-99;same.hp=-99;same.attackable=false;
        if(same.resistances)same.resistances.fire=-99;
        list.reverse();
    }
    assert.deepEqual(b.activeTargets,before);
    for(const engine of [e,ref]){
        const s=engine.battle.session;
        assert.ok(s.updateCombatTarget(one.originalId,{attackable:false,position:{x:4,y:7}}));
        assert.equal(engine.battle.abilities._target(one),null);
        assert.ok(s.updateCombatTarget(one.originalId,{attackable:true}));
    }
    assert.deepEqual(b.activeTargets,ref.battle.activeTargets);
    assert.deepEqual(b.targets,ref.battle.targets);
    assert.deepEqual(e.frame(),ref.frame());
    assert.deepEqual(b.save(),ref.battle.save());
    assert.deepEqual(client.createSession({},b.save()).targets,b.targets);
});

test('restored targets preserve optional healing, revival and any extended ledger fields',()=>{
    const save=started(client).battle.save(),first=save.ledger.enemies.find(t=>t.status==='alive');
    first.healed=2;
    first.revival={delay:1,hp:1};
    for(const extra of [{},{futureScalar:13}]){
        Object.assign(first,extra);
        const b=client.createSession({},save),ref=replay.createSession({},save);
        assert.deepEqual(b.targets,ref.targets);
        const row=b.activeTargets.find(t=>t.originalId===first.originalId);
        row.revival.hp=0;row.healed=0;
        assert.deepEqual(b.activeTargets,ref.activeTargets);
    }
});
