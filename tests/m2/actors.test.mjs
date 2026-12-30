import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {poseIndex,gaitPhase} from '../../src/creator/assets/Rehearsal.ts';
const require=createRequire(import.meta.url);
const {sequence,layout}=require('../../tools/m2/sequence.cjs');
const rules=require('../../prototypes/five-gods-v2/data/actor_combat.json');
const stage=require('../../src/creator/assets/resources/stage.json');
const scene=require('../../src/creator/assets/resources/ensemble.json');
const tracks=name=>scene.actors.filter(a=>a.kind===name&&a.track);
const pose=(a,t)=>a.track[poseIndex(a.track,t)];
const near=(a,b)=>assert.ok(Math.abs(a-b)<.00002, a+' != '+b);

test('rebuild reproduces choreography, all poses are in bounds and sorted',()=>{
    const {data}=sequence(stage,rules);
    assert.deepEqual(JSON.parse(JSON.stringify({...data,strips:null})),{...scene,strips:null});
    for(const {track} of scene.actors)if(track){
        assert.equal(poseIndex(track,track[0][0]-.001),-1);
        track.forEach(([time,x,y,key,i],j)=>{
            assert.equal(poseIndex(track,time),j);
            assert.ok(Number.isFinite(x+y)&&i>=0&&i<scene.strips[key].count);
        });
    }
    for(const {cw,ch,count,cols} of Object.values(scene.strips)){
        assert.ok(cw*cols<=2048&&ch*Math.ceil(count/cols)<=2048);
    }
});
test('thrower hands off on the correct pose, flight ends on the wall clock',()=>{
    const e=rules.enemies.thrower,a=tracks('thrower')[0],stones=tracks('stone');
    assert.equal(stones.length,5);
    stones.forEach(({track,start},i)=>{
        const frame=layout.thrower.throw.first+layout.thrower.throw.contact;
        near(start,2.8+e.windup+i*e.interval);
        assert.equal(pose(a,start-.001)[4],frame-1);
        assert.equal(pose(a,start)[4],frame);
        near(track.at(-1)[0]-start,e.wall_stop/e.projectile_speed);
        assert.equal(track.at(-1)[5],0);
        assert.equal(track[0][1]-pose(a,start)[1],21);
        assert.equal(track[0][7],-17);
    });
});
test('bulwark switches armor without resetting its route, both strikes reach contact',()=>{
    const a=tracks('bulwark')[0],b=rules.enemies.bulwark;
    for(const t of [6,10,16,20])assert.equal(pose(a,t)[3],'fold');
    assert.ok(a.track.every((k,i)=>!i||k[2]>=a.track[i-1][2]));
    const hits=scene.effects.filter(e=>e.loss===b.wall_damage);
    near(hits[1].t-hits[0].t,b.interval);
    for(const [i,key] of ['armored','unsealed'].entries()){
        const s=pose(a,hits[i].t);
        assert.equal(s[3],key);
        assert.equal(s[4],layout[key].strike.first+layout[key].strike.contact);
        near(s[2]+32,hits[i].y);
    }
});
test('pet hits only the side lane and finishes after its configured lifetime',()=>{
    const pet=tracks('waterpet')[0],bursts=tracks('splash');
    assert.equal(bursts.length,8);
    for(const [i,a] of bursts.entries()){
        near(a.start,bursts[0].start+i*rules.pet.interval);
        assert.equal(pose(pet,a.start)[4],layout.waterpet.slap.first+layout.waterpet.slap.contact);
        assert.equal(a.track[0][1],pose(pet,a.start)[1]+40);
        assert.equal(a.track[0][7],-22);
    }
    assert.equal(pose(pet,pet.start+rules.pet.lifetime+.00001)[4],layout.waterpet.exit.first);
    assert.equal(pose(pet,21.8)[5],0);
});
test('wall losses equal contact events with no embedded damage values',()=>{
    assert.equal(scene.strips.wall,undefined);
    const effects=scene.effects.filter(e=>e.loss);
    assert.equal(effects.length,7);
    for(const e of effects){
        const i=scene.hud.findIndex(h=>h[0]===e.t);
        assert.equal(scene.hud[i-1][1]-scene.hud[i][1],e.loss);
    }
});

test('short-screen steps follow projected travel and align to fixed armor poses',()=>{
    for(const [kind,stride,scale] of [['bulwark',18,398/548],['thrower',14,430/580],['waterpet',18,430/580]]){
        for(const w of tracks(kind)[0].walks){
            const factor=Math.hypot(w.horizontal,Math.sqrt(1-w.horizontal**2)*scale);
            const cycles=gaitPhase(w,w.end,scale)-gaitPhase(w,w.start,scale);
            const slip=Math.abs(stride*w.cycles*factor/cycles-stride)*.60;
            assert.ok(slip<1.85,kind+' '+slip);
            near(gaitPhase(w,w.end,1),w.phase+w.cycles);
            if(w.matchFold)near(w.cycles-cycles,Math.round(w.cycles-cycles));
        }
    }
});
