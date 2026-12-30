// Live combat and replay. Start the moving enemies at known distances,
// then use the original tracking, contact tickets and damage resolver.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as replay from '../../src/server/ReplayCore.mjs';

function volley(engine,points,{pierce=false,dual=false,marked=false}={}){
    const game=engine.createEngine(80,'live',{stage:1});
    const {config}=game.data,batch=config.waves[0].batches[0];
    config.rules.original_enemy_count+=points.length-batch.enemies.length;
    batch.entries=points.map(([x])=>({time:0,x}));
    batch.enemies=points.map(()=>'marcher');
    if(marked)game.market.shop.inventory=()=>({active:['A03'],passive:[]});
    assert.ok(game.handle('start',{preference:'ice'}).accepted);
    assert.ok(game.handle('summon').accepted);
    const b=game.battle,a=b.abilities,unit=a.units[0],targets=b.activeTargets;
    assert.equal(unit.god,'ice');assert.equal(unit.slot,3);
    const origin=b.origin(unit);
    for(const [i,t] of targets.entries()){
        const [x,y]=points[i],position={x,y};
        b.actors.enemies.get(t.originalId).position=position;
        b.session.updateCombatTarget(t.originalId,{position});
    }
    b.invalidateMotion();
    if(marked){
        const [head]=targets;
        assert.ok(game.handle('useDaily',{itemId:'A03',targetId:head.originalId,
            targetLifeSegmentId:head.lifeSegmentId}).accepted);
    }
    const p=a.progression;
    Object.defineProperty(a,'progression',{value:{...p,normal:{...p.normal,ice_pierce:pierce,ice_dual:dual}}});
    a._body(unit,a.now);
    return {game,b,origin,ids:targets.map(t=>t.originalId)};
}
const impacts=b=>b.session.traceSince(0).entries.filter(e=>e.kind==='resolved-hit'&&e.element==='ice');
const lane=[[60,40],[65,60],[70,80],[73,92],[60,16],[60,52]];

for(const [side,engine] of [['client',client],['replay',replay]]){
    test(side+' an unupgraded ice shot continues through the next enemy on its line only',()=>{
        const {game,b,ids}=volley(engine,[[50,35],[50,61],[50,76]]);
        game.advance(.8);
        assert.deepEqual(impacts(b).map(h=>h.targetId),ids.slice(0,2));
        assert.deepEqual(impacts(b).map(h=>h.segmentId),['direct','pierce']);
        assert.deepEqual(impacts(b).map(h=>h.rawDamage),[10,7.5]);
        assert.equal(b.field.instances[0].endReason,'hit_limit');
    });
    test(side+' a marked oblique hit follows the shooter-to-contact line, never enemy velocity or a nearby decoy',()=>{
        const {game,b,origin,ids}=volley(engine,lane,{marked:true,pierce:true});
        // The fixed-step field can lag by one step. Sample after the tick
        // following the contact at ~0.253 s and before the next at ~0.379 s.
        game.advance(.34);
        const shot=b.field.instances[0],d=shot.direction;
        assert.equal(shot.kind,'ice_continuation');
        assert.ok(d.x>0&&d.y>0);
        assert.ok(Math.abs((shot.origin.x-origin.x)*d.y-(shot.origin.y-origin.y)*d.x)<1e-9);
        assert.ok(shot.position.y>shot.origin.y);
        game.advance(.5);
        const hits=impacts(b);
        assert.deepEqual(hits.map(h=>h.targetId),ids.slice(0,3));
        assert.deepEqual(hits.map(h=>h.rawDamage),[10,7.5,7.5]);
        assert.ok(hits.every((h,i)=>h.attackId===shot.id&&(!i||h.at>hits[i-1].at)));
    });
    test(side+' split ice bolts each keep their own first target, direction, and pierce budget',()=>{
        const points=[[40,40],[60,40],[35,60],[65,60],[30,80],[70,80]];
        const {game,b,ids}=volley(engine,points,{dual:true,pierce:true});
        game.advance(.7);
        const shots=b.field.instances;
        assert.equal(shots.length,2);
        for(const [i,shot] of shots.entries()){
            assert.deepEqual(shot.hitIds,[ids[i],ids[2+i],ids[4+i]]);
            assert.deepEqual(impacts(b).filter(h=>h.attackId===shot.id).map(h=>h.rawDamage),[7.5,5.625,5.625]);
        }
    });
    test(side+' a continuation with no aligned survivor flies out instead of going back to another enemy',()=>{
        const {game,b,ids}=volley(engine,[[40,40],[40,20],[40,76]],{marked:true});
        game.advance(.9);
        const shot=b.field.instances[0];
        assert.deepEqual(shot.hitIds,[ids[0]]);
        assert.equal(shot.endReason,'boundary');
        assert.equal(shot.position.y,100);
    });
    test(side+' restoring on either side of first contact preserves the launch ray and card count',()=>{
        const {game,b,ids}=volley(engine,lane,{marked:true,pierce:true});
        game.advance(.15);
        const tracking=engine.createSession({},b.save());
        game.advance(.15);
        const crossing=engine.createSession({},b.save());
        for(const restored of [tracking,crossing]){
            restored.advanceTo(.8);
            assert.deepEqual(impacts(restored).map(h=>h.targetId),ids.slice(0,3));
        }
    });
}
