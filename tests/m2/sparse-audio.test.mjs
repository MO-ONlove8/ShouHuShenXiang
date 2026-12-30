import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VoiceBudget} from '../../src/creator/assets/VoiceBudget.ts';
import bank from '../../src/creator/assets/resources/audio_bank.json' with {type:'json'};
import old from './fixtures/m25r_audio_bank.json' with {type:'json'};

test('M2.6 reduces frequency without turning down the mix or changing sample lengths',()=>{
    assert.equal(bank.music,old.music);
    for(const [key,clip] of Object.entries(old.clips)){
        assert.equal(bank.clips[key].gain,clip.gain);
        assert.equal(bank.clips[key].duration,clip.duration);
    }
    const v=new VoiceBudget(bank);
    for(const cue of ['cast_ice','cast_fire','down','toss','slap'])assert.equal(v.take(cue,0,0),-1,cue);
    assert.ok(v.take('cast_ice',0,0,'core')>=0);
    assert.equal(v.take('hit_ice',.28,0),-1);
    assert.ok(v.take('hit_water',.75,0)>=0);
});
test('a whole crowd shares one hit gap and repeated lightning rests longer',()=>{
    const v=new VoiceBudget(bank);
    assert.ok(v.take('hit_thunder',0,0)>=0);
    assert.equal(v.take('hit_water',.69,0),-1);
    assert.equal(v.take('hit_thunder',.71,0),-1);
    assert.ok(v.take('hit_water',.71,0)>=0);
    assert.ok(v.take('hit_thunder',1.42,0)>=0);
    assert.ok(v.take('critical',1.43,0)>=0);
    assert.equal(v.take('critical',2.15,0),-1);
    assert.ok(v.take('rock',2.16,0)>=0);
    assert.equal(v.take('rock',2.66,0),-1);
    assert.ok(v.take('open',2.66,0)>=0);
    assert.equal(v.take('storm',2.68,0),-1);
    assert.ok(v.take('storm',2.83,0)>=0);
    assert.equal(v.take('hit_ice',3,0),-1);
    v.reset();
    assert.ok(v.take('hit_thunder',0,0)>=0);
    assert.equal(v.take('open',1,.25),-1);
});
test('rapid mixed attacks leave room for music without queuing expired attacks',()=>{
    const v=new VoiceBudget(bank);
    const hits=['hit_thunder','hit_ice','hit_water','hit_fire','hit_wind'];
    const play=[];
    for(let tick=0;tick<200;tick++){
        for(const name of ['cast_thunder','down',hits[tick%5]])if(v.take(name,tick*.05,0)>=0)play.push(name);
    }
    assert.ok(play.length<=15&&play.length>=8,String(play.length));
    assert.ok(play.every(name=>hits.includes(name)));
});

test('generic launch samples stay quiet, including innate ice before a real phoenix',()=>{
    const v=new VoiceBudget(bank);
    assert.equal(v.take('cast_ice',1,0,'innate'),-1);
    assert.equal(v.take('cast_thunder',1,0,'innate'),-1);
    assert.equal(v.take('cast_ice',1,0,'body'),-1);
    assert.ok(v.take('cast_ice',1.01,0,'core')>=0);
    assert.equal(v.take('critical',1.09,0),-1);
    assert.ok(v.take('trunk',1.12,0)>=0);
});

test('an active core can yield its channel to a wall strike, never to an ordinary impact',()=>{
    const v=new VoiceBudget({...bank,voices:1});
    assert.equal(v.take('dragon',0,0,'core'),0);
    assert.equal(v.take('hit_fire',.72,0),-1);
    assert.equal(v.take('rock',.74,0),0);
    assert.equal(v.take('open',.76,0),0);
    assert.equal(v.take('storm',1,0,'core'),-1);
    v.reset();
    assert.equal(v.take('storm',0,0,'core'),0);
    assert.equal(v.take('missing',1,0),-1);
});
