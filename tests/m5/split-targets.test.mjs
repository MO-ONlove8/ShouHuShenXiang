// Gameplay / integration. Exercise the generated client and replay rules with identical inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as replay from '../../src/server/ReplayCore.mjs';

const cards={wind:'wind_multi',fire:'fire_dual',ice:'ice_dual',thunder:'thunder_dual'};
function volley(engine,god,{alone=false,focus=false,multi=true}={}){
    const e=engine.createEngine(37);
    e.market.shop.inventory=()=>({active:['A03'],passive:[]});
    assert.ok(e.handle('start',{preference:god}).accepted);
    if(!alone)e.advance(9);
    assert.ok(e.handle('summon').accepted);
    const a=e.battle.abilities,unit={...e.battle.session.units[0],god};
    const targets=a._nearest(unit);
    assert.ok(alone?targets.length===1:targets.length>2);
    if(focus){
        const marked=targets.at(-1);
        assert.ok(e.handle('useDaily',{itemId:'A03',targetId:marked.originalId,targetLifeSegmentId:marked.lifeSegmentId}).accepted);
        e.battle.session.updateCombatTarget(targets[0].originalId,{attackable:false});
    }
    const p=a.progression;
    Object.defineProperty(a,'progression',{value:{...p,normal:{...p.normal,ice_pierce:true,[cards[god]]:multi}}});
    a._body(unit,a.now);
    const shots=e.battle.field.instances.map(p=>{
        const {primary,spread,secondary,piercingCoefficient}=a.instances.get(p.id);
        return {id:p.lock.originalId,life:p.lock.lifeSegmentId,primary,spread,secondary,piercingCoefficient};
    });
    return {shots,targets};
}
for(const [side,engine] of [['client',client],['replay',replay]]){
    for(const god of Object.keys(cards)){
        test(side+' '+god+' assigns distinct nearest enemies and keeps split coefficients',()=>{
            const {shots,targets}=volley(engine,god);
            assert.deepEqual(shots.map(s=>s.id),targets.slice(0,2).map(t=>t.originalId));
            assert.deepEqual(shots.map(s=>s.life),targets.slice(0,2).map(t=>t.lifeSegmentId));
            for(const shot of shots){
                assert.equal(shot.primary,god==='fire'?.6:.75);
                if(god==='ice')assert.equal(shot.piercingCoefficient,.5625);
                if(god==='wind')assert.equal(shot.spread,.2625);
                if(god==='thunder')assert.ok(Math.abs(shot.secondary-.2625)<1e-8);
            }
        });
        test(side+' '+god+' keeps the marked first target but skips it and untargetable enemies for the extra shot',()=>{
            const {shots,targets}=volley(engine,god,{focus:true});
            assert.deepEqual(shots.map(s=>s.id),[targets.at(-1).originalId,targets[1].originalId]);
        });
        test(side+' '+god+' fires exactly one full-strength shot against a lone target',()=>{
            const {shots}=volley(engine,god,{alone:true});
            assert.equal(shots.length,1);
            assert.deepEqual(shots,volley(engine,god,{alone:true,multi:false}).shots);
        });
    }
}
