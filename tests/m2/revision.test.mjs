import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine,liveCards} from '../../src/creator/assets/CombatCore.ts';

// D348. Both roster readiness and projectile profiles must use the same seconds.
test('live timers change exactly once and retain base pet stats alongside the first-hit tide',()=>{
    const live=createEngine(37),old=createEngine(37,'t1');
    const expected={wind:[2.34,10.08,17.28],thunder:[1.872,8.64,14.4],water:[2.34,10.08,26.4],fire:[2.34,8.64,17.28],ice:[2.652,10.08,21.6]};
    for(const [god,times] of Object.entries(expected)){
        const profile=live.data.playerConfig.gods[god];
        assert.deepEqual([profile.body.interval_s,profile.innate.cooldown_s,profile.core.cooldown_s],times);
        assert.equal(live.data.config.gods[god].attack_interval_s,times[0]);
    }
    const {tide_radius_u,...baseWater}=live.data.playerConfig.gods.water.core;
    assert.equal(tide_radius_u,12);
    assert.deepEqual(baseWater,old.data.playerConfig.gods.water.core);
    for(const key of ['actorConfig','dailyItems','runConfig','cards'])assert.deepEqual(live.data[key],old.data[key]);
    assert.deepEqual(live.data.config.rules,old.data.config.rules);
    const catalogue=liveCards(live);
    assert.equal(catalogue.length,23);
    assert.ok(catalogue.every(c=>c.stats&&Object.keys(c.stats).length));
});
test('D349 separates actual spawns across all 28 groups without changing enemies, boss order or rewards',()=>{
    const e=createEngine(37),baseline=createEngine(37,'t1').data.config;
    let count=0,total=0;
    for(const [wi,w] of e.data.config.waves.entries()){
        const prev=baseline.waves[wi];
        assert.equal(w.boss,prev.boss);
        let last=w.boss?0:-1;
        if(w.boss)total++;
        for(const [i,b] of w.batches.entries()){
            count++;
            assert.deepEqual(b.enemies,prev.batches[i].enemies);
            assert.equal(b.entries.length,b.enemies.length);
            for(const row of b.entries){
                assert.ok(row.time>last&&row.time>=b.at_s&&row.time<56);
                assert.ok(row.x>0&&row.x<100);
                last=row.time;total++;
            }
            assert.equal(new Set(b.entries.map(r=>r.x)).size,b.enemies.length);
        }
    }
    assert.equal(count,28);assert.equal(total,252);
    const start=e.handle('start',{preference:'thunder'});
    assert.equal(start.frame.enemies.length,1);
    e.advance(1.24);assert.equal(e.frame().enemies.length,1);
    e.handle('visibility',{visible:false});e.handle('visibility',{visible:true});e.handle('resume');
    e.advance(.02);assert.equal(e.frame().enemies.length,2);
    e.advance(1.01);assert.equal(e.frame().enemies.length,3);
});
test('D352 thunder follows authoritative ability ids and distinct ordered contacts',()=>{
    const e=createEngine(37);
    e.handle('start',{preference:'thunder'});
    for(let k=0;k<3;k++)e.handle('summon');
    e.advance(2);
    const shot=e.frame().projectiles.find(p=>p.kind==='thunder');
    assert.equal(shot.bornAt,1.872);
    e.advance(1);
    const hits=e.battle.session.traceSince(0).entries.filter(x=>x.kind==='resolved-hit'&&x.attackId===shot.id);
    assert.deepEqual(hits.map(x=>x.segmentId),['chain:0','chain:1','chain:2']);
    assert.equal(new Set(hits.map(x=>x.targetId)).size,3);
});
