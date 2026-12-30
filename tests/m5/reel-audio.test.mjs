// Audio / Logic. The film mix is triggered by live events with four bounded FX voices.
import test from 'node:test';
import assert from 'node:assert/strict';
import {VoiceBudget} from '../../src/creator/assets/VoiceBudget.ts';
import bank from '../../src/creator/assets/resources/audio_bank.json' with {type:'json'};

test('ice phoenix, small orb and fire dragon retain different voices at simultaneous release',()=>{
    const budget=new VoiceBudget(bank);
    const dragon=budget.take('reel_roar',1,0,'core');
    const bird=budget.take('reel_wing',1,0,'core');
    assert.ok(bird>=0&&dragon>=0&&bird!==dragon);
    assert.equal(budget.take('reel_wing',1.1,0,'core'),-1);
    assert.equal(budget.take('reel_orb',1.1,0,'core'),-1);
    assert.ok(budget.take('reel_orb',1.8,0,'core')>=0);
    assert.equal(bank.clips.reel_orb.group,'ice_orb');
    assert.equal(bank.clips.reel_wing.group,'phoenix');
});

test('a point-blank first claw can play the tide just after the summon sound',()=>{
    const budget=new VoiceBudget(bank);
    assert.ok(budget.take('birth',1,0)>=0);
    assert.ok(budget.take('reel_tide',1.25,0)>=0);
    assert.equal(budget.take('reel_claw',1.25,0),-1);
    assert.ok(budget.take('reel_claw',3.65,0)>=0);
});
test('innate feedback remains audible immediately after a plain hit',()=>{
    for(const name of ['reel_gust','reel_focus','bless']){
        const budget=new VoiceBudget(bank);
        assert.ok(budget.take('reel_wind1',1,0)>=0);
        assert.ok(budget.take(name,1.05,0)>=0);
        assert.equal(budget.take(name,1.1,0),-1);
    }
});

test('five elements keep their own impact variants and critical timbre',()=>{
    for(const god of ['wind','water','fire','ice','thunder']){
        const budget=new VoiceBudget(bank);
        const first=god==='thunder'&&bank.clips.reel_thunder0.group==='discharge'?1:0;
        if(first){
            assert.ok(budget.take('reel_thunder0',0,0)>=0);
            assert.equal(budget.take('reel_thunder0',.39,0),-1);
            assert.ok(budget.take('reel_thunder0',.40,0)>=0);
            budget.reset();
        }
        for(let i=first;i<7;i++)assert.equal(bank.clips['reel_'+god+i].family,'impact_'+god);
        assert.ok(budget.take('reel_'+god+first,0,0)>=0);
        assert.equal(budget.take('reel_'+god+(first+1),.94,0),-1);
        assert.ok(budget.take('reel_'+god+(first+1),.95,0)>=0);
        assert.ok(budget.take('reel_crit_'+god,1,.02)>=0);
    }
});
test('one hit leaves a 385ms gap without suppressing other elements for a full second',()=>{
    const budget=new VoiceBudget(bank);
    assert.ok(budget.take('reel_lift_fire',0,0)>=0);
    assert.ok(budget.take('reel_fire0',.4,0)>=0);
    assert.equal(budget.take('reel_ice0',.78,0),-1);
    assert.ok(budget.take('reel_water0',.785,.04)>=0);
    assert.equal(budget.take('reel_crit_fire',1,bank.stale+.01),-1);
});
test('a preceding ice hit does not suppress the frost ring announcement',()=>{
    const budget=new VoiceBudget(bank);
    assert.ok(budget.take('reel_ice1',21.5835,.0165)>=0);
    assert.ok(budget.take('reel_frost',21.66,.04)>=0);
    assert.equal(budget.take('reel_frost',21.73,0),-1);
});
test('all three strikes survive storm windup and the final bolt gets the strongest dip',()=>{
    const budget=new VoiceBudget(bank);
    assert.ok(budget.take('reel_storm',0,0)>=0);
    for(const [i,t] of [.4,.9,1.4].entries()){
        assert.ok(budget.take('reel_bolt'+i,t,.04)>=0);
        assert.equal(budget.take('reel_ice0',t+.1,0),-1);
        assert.equal(budget.take('reel_bolt'+i,t+.02,0),-1);
    }
    assert.ok(bank.clips.reel_bolt2.duck_db>bank.clips.reel_bolt0.duck_db);
});
test('the final bolt wins a simultaneous enemy phase change, including after dragon contact',()=>{
    const budget=new VoiceBudget(bank);
    assert.ok(budget.take('reel_crush',1.2,0)>=0);
    assert.ok(budget.score('reel_bolt2',1.4,.02)>budget.score('close',1.405,.015));
    assert.ok(budget.take('reel_bolt2',1.4,.02)>=0);
});
