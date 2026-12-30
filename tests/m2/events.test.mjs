import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {Rehearsal} from '../../src/creator/assets/Rehearsal.ts';
import {VoiceBudget} from '../../src/creator/assets/VoiceBudget.ts';
const require=createRequire(import.meta.url);
const scene=require('../../src/creator/assets/resources/ensemble.json');
const bank=require('../../src/creator/assets/resources/audio_bank.json');
const previousBank=require('./fixtures/m25r_audio_bank.json');
const archivedBank=require('./fixtures/m24_audio_bank.json');
const noop=()=>{};

test('all indexed shots, effects, hits and HUD changes have a single owner',()=>{
    const events=scene.events;
    const ordered=a=>a.sort((a,b)=>a-b);
    for(const [key,table] of [['shot',scene.shots],['fx',scene.effects],['hit',scene.numbers],['meter',scene.hud]]){
        const ids=events.flatMap(e=>e[key]??[]);
        assert.deepEqual(ordered(ids),table.map((_,i)=>i).slice(key==='meter'?1:0));
    }
    for(const e of events){
        if(e.sound)assert.ok(bank.clips[e.sound]);
        if(e.shot!==undefined){
            const hits=events.filter(h=>h.kind==='impact'&&h.cast===e.cast);
            assert.equal(hits.length,1);
            assert.equal(hits[0].t,scene.shots[e.shot].arr);
        }
        if(e.hit!==undefined){
            const h=scene.numbers[e.hit];
            assert.equal(h.time,e.t);
            assert.equal(e.sound==='critical',h.critical);
        }
        for(const i of e.fx??[])assert.equal(scene.effects[i].t,e.t);
    }
});
for(const [version,profile,expected] of [['M2.4',archivedBank,214],['M2.5r',previousBank,169]])
test(version+' consumes all 393 events at 15 through 120 Hz and preserves distinct lightning hits',()=>{
    const reference=scene.events.map(e=>e.id);
    assert.equal(reference.length,393);
    for(const hz of [15,30,60,90,120]){
        const r=new Rehearsal(scene),seen=[],hits=[],played=[],mix=new VoiceBudget(profile);
        for(let i=0;i<hz*scene.duration;i++)r.tick(1/hz,h=>hits.push(h),(e,age)=>{
            seen.push(e.id);
            if(e.sound&&mix.take(e.sound,e.t,age)>=0)played.push(e.sound);
        });
        assert.deepEqual(seen,reference);
        assert.deepEqual(hits,scene.numbers);
        assert.ok(r.time<.00001);
        assert.equal(played.length,expected);
        for(const [key,n] of [['bless',3],['storm',6],['slap',8],['critical',9],['rock',5],['trunk',2]]){
            assert.equal(played.filter(v=>v===key).length,n);
        }
    }
});
test('M2.5r baseline: a full roster shares cast and impact cooldowns but never gates a critical behind an ordinary hit',()=>{
    assert.equal(bank.voices,4);
    const budget=new VoiceBudget(previousBank);
    for(const id of ['wind','thunder','water','fire','ice']){
        assert.equal(bank.clips['cast_'+id].gain,.25);
        assert.equal(bank.clips['hit_'+id].gain,.32);
        assert.equal(budget.take('cast_'+id,0,0)>=0,id==='wind');
        assert.equal(budget.take('hit_'+id,0,0)>=0,id==='wind');
    }
    assert.ok(budget.take('critical',.01,0)>=0);
    assert.equal(budget.take('hit_fire',.169,0),-1);
    assert.ok(budget.take('hit_water',.17,0)>=0);
    assert.equal(budget.take('cast_ice',.229,0),-1);
    assert.ok(budget.take('cast_thunder',.23,0)>=0);
});
test('replay, loop boundary and stale frames never replay expired sounds or lose first impact',()=>{
    const r=new Rehearsal(scene),hits=[],sounds=[],end=[];
    r.tick(21.6,noop);
    r.tick(1.2,h=>hits.push(h.time),(e,age)=>{if(e.sound&&age<=bank.stale)sounds.push(e.sound)},dt=>end.push(dt));
    assert.deepEqual(hits,[21.65,scene.numbers[0].time]);
    assert.ok(end.length===1&&Math.abs(end[0]-.8)<1e-8);
    assert.ok(!sounds.includes('down')&&!sounds.includes('cast_wind')&&sounds.includes('birth'));
    assert.ok(r.effects.every(e=>e.t+e.duration>r.time));
    assert.ok(r.shots.every(e=>e.stop>=r.time));
    r.paused=true;
    r.tick(1,assert.fail,assert.fail);
    r.restart();assert.equal(r.shots.length+r.effects.length+r.poses.length,0);
    r.tick(0.44,noop);
    assert.equal(r.shots.length,1);
    r.tick(Number.MAX_VALUE,noop);
    assert.ok(r.time<scene.duration);
});
test('invalid cue ids and reversed timestamps fail before playback',()=>{
    const a=scene.events[0];
    assert.throws(()=>new Rehearsal({...scene,events:[a,a]}),/duplicate/);
    assert.throws(()=>new Rehearsal({...scene,events:[a,{...a,id:1,t:0}]}),/Unordered/);
});
test('stopping a projectile alone cannot invent a hit, critical or reward',()=>{
    const shot=scene.events.find(e=>e.kind==='launch');
    const r=new Rehearsal({...scene,events:[{...shot,id:0}]});
    const emitted=[];
    r.tick(shot.t,assert.fail,e=>emitted.push(e.sound));
    assert.equal(r.shots.length,1);
    r.tick(1,assert.fail,e=>emitted.push(e.sound));
    assert.equal(r.shots.length,0);
    assert.deepEqual(emitted,[shot.sound]);assert.deepEqual(r.hud,scene.hud[0]);
});
test('low-priority clips cannot starve wall hits or core cues, cooldown never crosses mute/reset',()=>{
    const v=new VoiceBudget({...previousBank,voices:2});
    assert.equal(v.take('slap',0,.3),-1);
    assert.equal(v.take('counter',0,.01),0);
    assert.equal(v.take('cast_wind',0,.01),1);
    assert.equal(v.take('down',.01,0),-1);
    assert.equal(v.take('rock',.02,0),0);
    assert.equal(v.take('trunk',.03,0),-1);
    assert.equal(v.take('storm',.03,0),1);
    v.reset();
    assert.equal(v.take('trunk',.03,0),0);
    assert.equal(v.take('missing',.04,0),-1);
});
