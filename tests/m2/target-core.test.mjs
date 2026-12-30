import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

function fixture(){
    const e=createEngine(37);
    e.market.shop.inventory=()=>({active:['A01','A03'],passive:[]});
    assert(e.handle('start',{preference:'ice'}).accepted);
    return e;
}
const focus=enemy=>({itemId:'A03',targetId:enemy.originalId,targetLifeSegmentId:enemy.lifeSegmentId});
const mark=e=>e.frame().daily.active[1];
test('A01 promotes in place without spending, re-rolling or resetting, including restore',()=>{
    const e=fixture();
    e.handle('summon'); e.advance(1);
    const before=e.frame(),unit=before.roster.units[0];
    const use=targetId=>e.handle('useDaily',{itemId:'A01',targetId});
    assert(!use('pet:1').accepted);
    assert.equal(e.frame().daily.active[0].remaining,0);
    const rng=e.battle.save().rng;
    assert(use(unit.id).accepted);
    const f=e.frame();
    assert.deepEqual(f.roster,{...before.roster,units:[{...unit,tier:unit.tier+1}]});
    assert.deepEqual(e.battle.save().rng,rng);
    assert.equal(f.coins,before.coins);
    assert.equal(f.daily.active[0].remaining,120);
    assert.equal(use(unit.id).reason,'daily-cooldown');
    e.handle('visibility',{visible:false}); e.handle('visibility',{visible:true});
    assert.deepEqual(e.frame().roster,f.roster);
    if(e.battle.session.paused)e.handle('resume');
    assert(e.handle('summon').accepted);
});
test('A03 binds one living segment, respects pause and expires independently of cooldown',()=>{
    const e=fixture();
    const enemy=e.frame().enemies[0],cmd=focus(enemy);
    assert.equal(enemy.attackable,true);
    assert(!e.handle('useDaily',{...cmd,targetLifeSegmentId:'expired'}).accepted);
    assert.equal(mark(e).remaining,0);
    assert(e.handle('useDaily',cmd).accepted);
    assert.equal(mark(e).targetId,cmd.targetId);
    assert.equal(mark(e).activeRemaining,8);
    e.handle('visibility',{visible:false}); e.advance(10); e.handle('visibility',{visible:true});
    if(e.battle.session.paused)e.handle('resume');
    assert.equal(mark(e).targetId,cmd.targetId);
    assert.equal(mark(e).remaining,55);
    e.advance(8);
    assert.equal(mark(e).remaining,47);
    assert.equal(mark(e).targetId,null);
    assert.equal(mark(e).activeRemaining,0);
});
test('A03 prioritizes a distant primary, preserves normal order for other heads, and drops an invalid mark',()=>{
    const e=fixture();e.advance(9);
    assert(e.handle('summon').accepted);
    const a=e.battle.abilities,u=e.battle.session.units[0],ordered=a._nearest(u);
    assert(ordered.length>1);
    const enemy=ordered.at(-1);
    assert(e.handle('useDaily',focus(enemy)).accepted);
    assert.deepEqual(a._nearest(u).map(t=>t.originalId),[enemy,...ordered.slice(0,-1)].map(t=>t.originalId));
    assert.deepEqual(a._nearest(u,false),ordered);
    const progression=a.progression;
    Object.defineProperty(a,'progression',{value:{...progression,normal:{...progression.normal,thunder_dual:true}}});
    a._body({...u,god:'thunder'},a.now);
    assert.deepEqual(e.battle.field.instances.map(p=>p.lock.originalId),[enemy.originalId,ordered[0].originalId]);
    a._innate({...u,god:'ice'},a.now);
    assert.deepEqual([...a.instances.values()].at(-1).center,ordered[0].position);
    e.battle.session.updateCombatTarget(enemy.originalId,{attackable:false});
    e.battle.session.updateCombatTarget(enemy.originalId,{attackable:true});
    assert.equal(mark(e).targetId,null);
    assert.equal(mark(e).remaining,55);
    assert.deepEqual(a._nearest(u),ordered);
});
test('A01 on a fifth-tier unit is rejected without consuming the next charge',()=>{
    const e=createEngine(37);
    e.market.shop.inventory=()=>({active:['A01'],passive:[]});
    // Accelerated fixture only. The normal-duration test above uses the real 120s.
    e.data.dailyItems.items.find(i=>i.id==='A01').cooldown_s=1;
    assert(e.handle('start',{preference:'ice'}).accepted);
    const unit=e.handle('summon').frame.roster.units[0];
    const use=()=>e.handle('useDaily',{itemId:'A01',targetId:unit.id});
    for(let i=1;i<5;i++){
        assert(use().accepted);
        e.advance(1);
    }
    assert.equal(use().accepted,false);
    assert.equal(e.frame().daily.active[0].remaining,0);
    assert.equal(e.frame().roster.units[0].tier,5);
});
test('A03 ends when its target dies, without moving the mark or refunding cooldown',()=>{
    const e=fixture();
    e.advance(9);
    const enemy=e.frame().enemies[0];
    assert(e.handle('useDaily',focus(enemy)).accepted);
    assert(e.battle.session.enqueueResolvedHit({id:'test-hit',time:9.1,originalId:enemy.originalId,
        lifeSegmentId:enemy.lifeSegmentId,attack:{id:'strike'},rawDamage:10000,preCurtainDamage:10000}));
    e.advance(1);
    assert.equal(mark(e).targetId,null);
    assert.equal(mark(e).remaining,54);
    assert(e.frame().enemies.some(t=>t.attackable));
});
