// Live thunder basic attacks. Exercise the generated games with ordinary
// moving enemies and the real S4 contact, retarget and damage handlers.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as replay from '../../src/server/ReplayCore.mjs';

function volley(engine,points,cards={}){
    const game=engine.createEngine(9,'live',{stage:1});
    const {config}=game.data,batch=config.waves[0].batches[0];
    config.rules.original_enemy_count+=points.length-batch.enemies.length;
    batch.entries=points.map(([x])=>({time:0,x}));
    batch.enemies=points.map(()=>'marcher');
    assert.ok(game.handle('start',{preference:'thunder'}).accepted);
    assert.ok(game.handle('summon').accepted);
    const b=game.battle,a=b.abilities,unit=a.units[0],targets=b.activeTargets;
    assert.equal(unit.god,'thunder');
    for(const [i,t] of targets.entries()){
        const [x,y]=points[i],position={x,y};
        b.actors.enemies.get(t.originalId).position=position;
        b.session.updateCombatTarget(t.originalId,{position});
    }
    b.invalidateMotion();
    const p=a.progression;
    Object.defineProperty(a,'progression',{value:{...p,normal:{...p.normal,...cards}}});
    a._body(unit,a.now);
    return {game,b,ids:targets.map(t=>t.originalId)};
}
const impacts=b=>b.session.traceSince(0).entries.filter(e=>e.kind==='resolved-hit'&&e.element==='thunder');
const lane=[[50,15],[50,16],[50,17],[50,29],[50,40],[50,88],[50,97]];

for(const [side,engine] of [['client',client],['replay',replay]]){
    test(side+' a near or distant moving enemy stays locked until the quarter-second tick',()=>{
        for(const y of [15,97]){
            const {game,b}=volley(engine,[[50,y]]);
            game.advance(.249);
            const [shot]=b.field.instances;
            assert.equal(shot.pulseS,.25);
            assert.deepEqual(shot.position,b.activeTargets[0].position);
            assert.ok(shot.position.y<y);
            assert.deepEqual(impacts(b),[]);
            game.advance(.001);
            const last=b.field.get(shot.id).lastContact;
            assert.deepEqual(last.point,b.activeTargets[0].position);
            assert.ok(last.point.y<shot.position.y);
            assert.deepEqual(impacts(b).map(h=>h.at),[.25]);
        }
    });
    test(side+' each hop retains one tick, its damage and the card limit across a mid-hop restore',()=>{
        for(const n of [3,5,7]){
            const {game,b,ids}=volley(engine,lane,{thunder_5:n>=5,thunder_7:n===7});
            game.advance(.4);
            const [shot]=b.field.instances;
            assert.deepEqual(shot.hitIds,[ids[0]]);
            assert.equal(shot.lock.originalId,ids[1]);
            assert.deepEqual(shot.position,b.activeTargets[1].position);
            const restored=engine.createSession({},JSON.parse(JSON.stringify(b.save())));
            game.advance(1.4);
            restored.advanceTo(1.8);
            const hits=impacts(b);
            assert.deepEqual(impacts(restored),hits);
            assert.deepEqual(hits.map(h=>h.targetId),ids.slice(0,n));
            assert.deepEqual(hits.map(h=>h.at),ids.slice(0,n).map((_,i)=>(i+1)*.25));
            assert.deepEqual(hits.map(h=>h.rawDamage),ids.slice(0,n).map((_,i)=>i?3.5:10));
            assert.ok(hits.every((h,i)=>h.attackId===shot.id&&h.segmentId==='chain:'+i));
        }
    });
    test(side+' losing the lock on a first or subsequent target cancels that chain',()=>{
        for(const count of [0,1]){
            const {game,b}=volley(engine,lane);
            game.advance(.18+.25*count);
            const [shot]=b.field.instances;
            b.session.updateCombatTarget(shot.lock.originalId,{attackable:false});
            game.advance(1);
            assert.equal(impacts(b).length,count);
            assert.equal(b.field.get(shot.id).endReason,'target_invalid');
        }
    });
    test(side+' dual chains lock different heads and pulse independently at the same time',()=>{
        const {game,b,ids}=volley(engine,lane,{thunder_dual:true});
        game.advance(.8);
        const shots=b.field.instances;
        assert.deepEqual(shots.map(s=>s.hitIds[0]),ids.slice(0,2));
        for(const s of shots){
            const hits=impacts(b).filter(h=>h.attackId===s.id);
            assert.deepEqual(hits.map(h=>h.at),[.25,.5,.75]);
            assert.equal(new Set(s.hitIds).size,3);
            assert.equal(hits[0].rawDamage,7.5);
            assert.ok(hits.slice(1).every(h=>Math.abs(h.rawDamage-2.625)<1e-10));
        }
    });
    test(side+' real casts keep their own cooldown and the T1 profile keeps pursuit',()=>{
        for(const profile of ['live','t1']){
            const game=engine.createEngine(9,profile,{stage:1});
            assert.ok(game.handle('start',{preference:'thunder'}).accepted);
            assert.ok(game.handle('summon').accepted);
            game.advance(4.2);
            const [first,second]=game.battle.field.instances;
            if(profile==='live'){
                assert.deepEqual([first.bornAt,second.bornAt],[1.872,3.744]);
                assert.deepEqual(impacts(game.battle).map(h=>h.at),[2.122,2.372,2.622,3.994]);
            }else{
                assert.deepEqual([first.bornAt,second.bornAt],[1.44,2.88]);
                assert.equal('pulseS' in first,false);
                assert.ok(impacts(game.battle)[0].at>first.bornAt+.35);
            }
        }
    });
}
