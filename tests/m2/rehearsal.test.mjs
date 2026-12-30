import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Rehearsal} from '../../src/creator/assets/Rehearsal.ts';

const scene={version:1,rate:15,duration:1,hud:[[0,150],[.5,101]],
    numbers:[{time:.1,value:9,critical:false},{time:.1,value:9,critical:true},{time:.7,value:12,critical:true}]};

test('pause and sample inputs never consume events or modify balances',()=>{
    const r=new Rehearsal(scene);
    const got=[];
    const take=e=>got.push(e);
    r.tick(.2,take);r.paused=true;
    r.tick(.8,take);
    assert.equal(r.time,.2);assert.equal(r.hud[1],150);assert.equal(got.length,2);
    r.paused=false;
    assert.equal(r.sample(),true);assert.equal(r.sample(),false);
    r.tick(.6,take);
    assert.deepEqual(got,scene.numbers);
    assert.equal(r.hud[1],101);
    assert.equal(r.tick(.21,take),true);
    assert.equal(r.hud[1],150);
    r.tick(.12,take);
    assert.equal(got.length,5);
});

test('high and low refresh emit the same hits, replay restores initial state',()=>{
    for(const hz of [15,30,60,120]){
        const r=new Rehearsal(scene),events=[];
        for(let i=0;i<Math.floor(.9*hz);i++)r.tick(1/hz,e=>events.push(e));
        assert.deepEqual(events,scene.numbers);
        r.restart();
        assert.equal(r.time,0);
        assert.equal(r.hud[1],150);
    }
});
