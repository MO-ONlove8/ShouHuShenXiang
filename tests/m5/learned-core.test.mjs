// Live rules and authoritative replay: first learning shortens one clock, not its period.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as replay from '../../src/server/ReplayCore.mjs';
import {play} from '../m3/campaign-smoke.mjs';
import tuning from '../../data/m25_combat.json' with {type:'json'};

for(const [side,engine] of [['client',client],['replay',replay]]){
    test(side+' learning water through the real card flow keeps the first windup through pause and resets to full cooldown',()=>{
        const game=engine.createEngine(37,'live',{stage:1});
        assert.ok(game.handle('start',{preference:'thunder'}).accepted);
        for(let i=0;i<100&&!game.frame().pendingChoices;i++){play(game);game.advance(.75);}
        const {choice}=game.handle('openChoices').frame;
        const action=(op,cardId)=>game.handle('choice',{choiceId:choice.id,action:{op,cardId}});
        assert.ok(action('select','water_core_1').accepted);
        game.advance(1);
        // The roster is in slot order. A later one-star summon can occupy
        // a lower slot than the highest-tier, earliest-spawned first caster.
        const [caster]=game.frame().roster.units.filter(u=>u.god==='water')
            .sort((a,b)=>b.tier-a.tier||a.spawnOrder-b.spawnOrder);
        assert.ok(caster);
        const ready=()=>game.frame().roster.units.find(u=>u.id===caster.id).coreReadiness;
        assert.ok(!ready());
        assert.ok(action('confirm').accepted);
        const learned=game.frame().now;
        assert.equal(ready().remaining,.6);
        assert.ok(game.handle('pause').accepted);game.advance(2);
        assert.equal(ready().remaining,.6);
        assert.ok(game.handle('resume').accepted);
        game.advance(.59);assert.equal(game.frame().pets.length,0);
        game.advance(.01);assert.equal(game.frame().pets.length,1);
        assert.equal(ready().lastConsumedAt,learned+.6);
        assert.equal(ready().remaining,26.4);
        game.advance(.11);
        const next=ready();
        assert.ok(next.now>learned+.6);
        assert.ok(Math.abs(next.remaining-(26.4-(next.now-next.lastConsumedAt)))<1e-7);
    });
    test(side+' an initial core waits for an attackable enemy and cannot duplicate its first cast',()=>{
        const game=engine.createEngine(37);
        game.handle('start',{preference:'thunder'});
        assert.ok(game.handle('summon').accepted);
        const a=game.battle.abilities,unit=a.units[0],id=game.frame().enemies[0].originalId;
        Object.defineProperty(a,'progression',{value:{...a.progression,core:{[unit.god]:1}}});
        game.battle.session.updateCombatTarget(id,{attackable:false});
        a.onProgression(0);
        game.advance(.7);
        const clock=a.records.get(unit.id).core;
        assert.ok(clock.ready);assert.equal(clock.snapshot().lastConsumedAt,null);
        game.battle.session.updateCombatTarget(id,{attackable:true});
        game.advance(.1);
        const casts=game.battle.session.traceSince(0).entries.filter(e=>e.kind==='ability-start'&&e.role==='core');
        assert.equal(casts.length,1);
        assert.ok(casts[0].at>=.7);
    });
    for(const god of ['wind','water','thunder','ice','fire']){
        test(side+' '+god+' only accelerates the earliest highest-tier caster and never resets on another card',()=>{
            const game=engine.createEngine(37);
            game.handle('start',{preference:god});
            for(let i=0;i<3;i++)assert.ok(game.handle('summon').accepted);
            const a=game.battle.abilities;
            // Keep real clocks and spawn order; present two tied high-tier casters of this god.
            const units=a.units.map((u,i)=>({...u,god,tier:i===0?1:2}));
            const progression={...a.progression,core:{[god]:1}};
            Object.defineProperties(a,{units:{value:units},progression:{value:progression}});
            a.onProgression(0);
            const clocks=units.map(u=>a.records.get(u.id).core);
            const duration=game.data.playerConfig.gods[god].core.cooldown_s;
            assert.deepEqual(clocks.map(c=>c.remaining),[duration,tuning.learned_core_windup_s,duration]);
            a.onProgression(.2);progression.core[god]=2;a.onProgression(.3);
            assert.ok(Math.abs(clocks[1].remaining-.3)<1e-8);
            for(const c of clocks)assert.equal(c.duration,duration);
        });
    }
}
