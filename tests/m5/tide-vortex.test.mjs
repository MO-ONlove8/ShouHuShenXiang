// Live rules and replay, using real actor clocks, elemental reactions and motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as replay from '../../src/server/ReplayCore.mjs';

function group(engine,x=[48,59,61],types=[],times=[]){
    const game=engine.createEngine(37,'live',{stage:1});
    const batch=game.data.config.waves[0].batches[0];
    game.data.config.rules.original_enemy_count+=x.length-batch.enemies.length;
    batch.entries=x.map((x,i)=>({time:times[i]??0,x}));
    batch.enemies=x.map((_,i)=>types[i]??'marcher');
    // Exercise boss displacement scaling without changing the level's boss wave.
    game.data.actorConfig.enemies.runner.boss=true;
    assert.ok(game.handle('start',{preference:'wind'}).accepted);
    const b=game.battle, [one,two,three]=b.activeTargets;
    return {game,b,one,two,three};
}
function pet(b,sourceId='test'){
    const {id}=b.actors.summonPet({sourceId,sourceX:48,level:1,attack:10,...b.abilities.criticalProfile('water')});
    const actor=b.actors.pets.get(id);
    actor.position.y=99;
    b.invalidateMotion();
    return actor;
}
function cast(game,level=1){
    const b=game.battle,a=b.abilities;
    assert.ok(game.handle('summon').accepted);
    const unit={...a.units[0],god:'wind'};
    Object.defineProperty(a,'progression',{value:{...a.progression,core:{wind:level}},configurable:true});
    a._first=()=>b.activeTargets[0];
    a._core(unit,a.now);
    delete a._first;
    return [...a.instances.values()].at(-1);
}
const events=(b,kind)=>b.session.traceSince(0).entries.filter(e=>e.action==='combat'&&e.kind===kind);
const tides=b=>events(b,'pet-tide');
const state=(b,t)=>b.elements.stateFor(t.originalId,b.now);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' != '+y);

function guardContacts(b){
    // Catch infinitesimal retries at the 4u claim and 1.5u stop boundaries
    // without letting a regression hang the entire suite. Each probe is <=3s.
    let ticks=0;
    const next=b.actors.nextEventTime;
    b.actors.nextEventTime=function(...args){
        if(++ticks>1500)assert.fail('motion planner stalled at '+b.now);
        return next.apply(this,args);
    };
}

for(const [side,engine] of [['client',client],['replay',replay]]){
    test(side+' first pet contact casts one tide, once per pet even after restore',()=>{
        const {b,game,one,two,three}=group(engine);
        const actor=pet(b);
        game.advance(.2);
        assert.ok(actor.windup);
        assert.equal(tides(b).length,0);
        assert.equal(state(b,two).attachment,null);
        game.advance(.2);
        const [pulse]=tides(b);
        assert.ok(pulse);
        assert.equal(pulse.petId,actor.id);
        assert.equal(pulse.at,events(b,'actor-event').find(e=>e.event.kind==='pet-attack').at);
        assert.deepEqual(pulse.center,actor.position);
        assert.equal(pulse.radius,12);
        assert.deepEqual(pulse.targetIds,[one.originalId,two.originalId]);
        assert.equal(events(b,'resolved-hit').filter(e=>e.targetId===one.originalId).length,1);
        assert.equal(state(b,one).attachment.element,'water');
        assert.equal(state(b,two).attachment.element,'water');
        assert.equal(state(b,three).attachment,null);
        assert.equal(b.activeTargets[1].hp,two.hp);
        const restored=engine.createSession({},b.save());
        restored.advanceTo(3);
        assert.equal(events(restored,'actor-event').filter(e=>e.event.kind==='pet-attack').length,2);
        assert.equal(tides(restored).length,1);
        const buddy=pet(restored,'buddy');
        restored.advanceTo(3.5);
        assert.deepEqual(tides(restored).map(e=>e.petId),[actor.id,buddy.id]);
    });
    test(side+' lost windup does not spend the pulse, which respects immunity and reacts without damage',()=>{
        const {b,game,one,two,three}=group(engine,[48,50,54]);
        guardContacts(b);
        const actor=pet(b);
        game.advance(.2);
        assert.equal(actor.windup.targetId,one.originalId);
        b.hit({attackId:'finish',element:'wind',target:one,rawDamage:500});
        game.advance(.3);
        assert.equal(tides(b).length,0);
        game.advance(1.9);
        b.hit({attackId:'chill',element:'ice',target:three,rawDamage:0});
        b.session.updateCombatTarget(two.originalId,{attachmentImmune:true});
        game.advance(.5);
        assert.equal(tides(b).length,1);
        assert.equal(state(b,two).attachment,null);
        assert.equal(state(b,three).frozen,true);
        assert.equal(b.activeTargets.find(t=>t.originalId===three.originalId).hp,three.hp);
    });
    test(side+' tide touches all legal neighbours, without reapplying water to a reacting claw target',()=>{
        const {b,game,one}=group(engine,[48,53,54,55,56,57,58]);
        pet(b);
        b.hit({attackId:'burn',element:'fire',target:one,rawDamage:0});
        const ids=b.activeTargets.map(t=>t.originalId);
        b.session.updateCombatTarget(ids[5],{attackable:false});
        b.session.updateCombatTarget(ids[6],{attachmentImmune:true});
        game.advance(.4);
        assert.equal(tides(b).length,1);
        assert.equal(state(b,one).attachment,null);
        assert.deepEqual(b.activeTargets.slice(1).map(t=>state(b,t).attachment?.element),
            ['water','water','water','water',undefined,undefined]);
    });
    for(const [level,outer,inner] of [[1,14,8],[2,16,10]]){
        test(side+' level '+level+' gathers outside its damage circle gradually, clipping the pull at the end of the window',()=>{
            const {b,game,two,three}=group(engine,[48,48+outer-1,48+outer+1]);
            const v=cast(game,level);
            game.advance(.49);
            assert.equal(events(b,'displacement').length,0);
            game.advance(.51);
            const x=id=>b.actors.enemies.get(id).position.x;
            assert.ok(x(two.originalId)<two.position.x-1);
            assert.equal(v.radius,inner);
            assert.equal(v.pullRadius,outer);
            assert.equal(b.activeTargets[1].hp,two.hp);
            assert.equal(x(three.originalId),three.position.x);
            const moves=events(b,'displacement').filter(e=>e.targetId===two.originalId);
            assert.equal(moves.length,1);
            close(moves[0].duration,2.5);
            close(Math.hypot(moves[0].vector.x,moves[0].vector.y),10);
            const restored=engine.createSession({},b.save());
            restored.advanceTo(3.1);
            assert.ok(restored.actors.enemies.get(two.originalId).position.x<two.position.x-9);
            assert.ok(restored.activeTargets[1].hp<two.hp);
            assert.equal(restored.actors.enemies.get(three.originalId).position.x,three.position.x);
        });
    }
    test(side+' bosses move at half speed and overlapping vortices cannot stack velocity or pull toward the wall',()=>{
        const {b,game,two}=group(engine,[48,58,60],['marcher','runner','marcher']);
        assert.ok(two.boss);
        cast(game);
        cast(game);
        game.advance(.8);
        const moves=events(b,'displacement').filter(e=>e.targetId===two.originalId);
        assert.equal(moves.length,1);
        close(moves[0].duration,2.5);
        close(Math.hypot(moves[0].vector.x,moves[0].vector.y),5);
        game.advance(2);
        for(const e of events(b,'displacement'))assert.ok(e.vector.y>=0);
    });
    test(side+' fire vortex retains the outer band but a late arrival is released at expiry',()=>{
        const {b,game}=group(engine,[48,61,60],[],[0,0,1.8]);
        const v=cast(game);
        b.book.registerCarrier({id:'dragon',kind:'fire_dragon',spawnOrder:2,sourceId:'fire',
            bornAt:0,endAt:.5,origin:{x:48,y:95},direction:{x:0,y:1},speed:40,halfWidth:5,attackSnapshot:10});
        game.advance(3.4);
        const late=b.activeTargets[2],book=b.book.get(v.id);
        assert.equal(book.fire.kind,'fire_vortex');
        assert.ok(!book.directIds.includes(late.originalId));
        const moves=events(b,'displacement').filter(e=>e.targetId===late.originalId);
        assert.equal(moves.length,1);
        close(moves[0].at,2);
        close(moves[0].at+moves[0].duration,book.endAt);
        close(Math.hypot(moves[0].vector.x,moves[0].vector.y),4);
    });
    test(side+' each vortex only captures five, and spends no damage slots on its outer band',()=>{
        const {b,game}=group(engine,[48,57,58,59,60,61,35]);
        const v=cast(game);
        game.advance(.6);
        assert.equal(v.pullTargetIds.length,5);
        assert.equal(new Set(v.pullTargetIds).size,5);
        assert.deepEqual(b.book.get(v.id).directIds,[b.activeTargets[0].originalId]);
        game.advance(2.6);
        assert.equal(v.pullTargetIds.length,5);
        assert.ok(b.book.get(v.id).directIds.length<=5);
    });
}

test('client and replay retain the same tide and moving vortex through different advance cadences',()=>{
    function run(engine,steps){
        const {game,b}=group(engine);
        cast(game);
        pet(b);
        guardContacts(b);
        for(const dt of steps)game.advance(dt);
        const v=events(b,'displacement');
        assert.ok(v.length>0);
        assert.equal(tides(b).length,1);
        return [tides(b),v,b.activeTargets.map(t=>[t.position,t.hp,state(b,t)])];
    }
    assert.deepEqual(run(client,[.5,.25,1.25,1]),run(replay,[3]));
});
