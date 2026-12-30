import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Store} from '../../src/server/store.mjs';
import {enemyFrames,portraits} from '../../src/creator/assets/EnemyFrames.ts';
import {enemyGuide} from '../../src/creator/assets/EnemyGuide.ts';
import {frontFrames} from '../../src/creator/assets/FrontFrames.ts';
import {EnemyMotion} from '../../src/creator/assets/EnemyMotion.ts';
const read=name=>readFileSync(new URL('../../'+name,import.meta.url));
const json=name=>JSON.parse(read(name));
const resources='src/creator/assets/resources/';
const {enemies}=json('data/m3_campaign.json');
const {strips}=json(resources+'play_ui.json');
const {clips}=json(resources+'audio_bank.json');
const {atlases,sources}=json('production/art/m3-cast-2026-12-16/manifest.json');
const hash=name=>createHash('sha256').update(read(name)).digest('hex');
test('24 portraits and teaching entries match the production roster and original V2 sheets',()=>{
    assert.deepEqual(portraits,Object.keys(enemies));assert.equal(portraits.length,24);
    assert.deepEqual(Object.keys(enemyGuide),portraits);
    assert.equal(strips.castGuide.count,portraits.length);
    for(const [i,id] of portraits.entries()){
        const e=enemyGuide[id];
        assert.equal(e.name,enemies[id].name);
        assert.equal(atlases.castGuide.frames[i].id,id);
        assert.equal(hash(sources[id].file),sources[id].sha256);
        assert.ok(e.hint.length<=14&&e.detail.length<=26&&e.tip.length<=26,id);
    }
});
test('18 unique banks of movement, windup, impact and recovery plus one sparse sound per actor',()=>{
    const expected=portraits.filter(id=>enemies[id].skin!==id);
    assert.deepEqual(Object.keys(enemyFrames),expected);assert.equal(expected.length,18);
    for(const [sheet,s] of Object.entries(atlases)){
        assert.equal(hash(resources+sheet+'.png'),s.sha256);
        assert.equal(s.count,strips[sheet].count);
        assert.ok(s.cols*s.cw<=2048&&Math.ceil(s.count/s.cols)*s.ch<=2048);
        for(const {fit:[x,y,w,h]} of s.frames)assert.ok(x>=2&&y>=2&&x+w<=s.cw-2&&y+h<=s.ch-2);
    }
    for(const [id,p] of Object.entries(enemyFrames)){
        const {sheet,...actions}=p;
        for(const index of Object.values(actions).flat())assert.equal(atlases[sheet].frames[index].id,id);
        assert.ok(new Set(p.walk).size>=3,id);assert.equal(new Set(p.attack).size,4,id);
        assert.ok(read(resources+'sfx/foe_'+id+'.mp3').length>500);
        assert.ok(['skill','counter','wall'].includes(clips['foe_'+id].group));
        const motion=new EnemyMotion();
        for(const [index,prep,age] of [[0,.1,10],[1,.8,10],[2,-1,0],[3,-1,.18]]){
            motion.update({type:id},p,frontFrames[id],2+index*.1,0,0,0,prep,age,10,false);
            assert.equal(motion.sheet,p.sheet,id);
            assert.equal(motion.frame,id==='siege'&&index===1?p.special[0]:p.attack[index],id);
        }
        const held=motion.frame;
        motion.update({type:id,frozen:true},p,frontFrames[id],4,0,0,0,-1,10,10,false);
        if(!['stubborn','frost_shell'].includes(id))assert.equal(motion.frame,held);
    }
});
test('battle flags select armor, exposure, casting, sprint, shatter, revival and direction',()=>{
    function track(id){
        const m=new EnemyMotion(),p=enemyFrames[id];let t=0;
        return (state,index,dx=0)=>{
            m.update({type:id,...state},p,frontFrames[id],t+=.08,0,dx,0,-1,12,8,false);
            if(typeof index==='string'){
                assert.equal(m.sheet,frontFrames[id].sheet,id);
                assert.equal(m.frame,index==='altWalk'?frontFrames[id].alt:frontFrames[id].start+(id==='weaver'?8:0),id);
            }else{
                assert.equal(m.sheet,p.sheet,id);
                assert.equal(m.frame,p.special[index],id);
            }
        };
    }
    for(const id of ['charger','raider']){
        const f=track(id);f({dashWarning:true},0);f({dashing:true},'walk');f({},2);
    }
    const mist=track('magma_frost');mist({superArmor:true},1);mist({iceArmor:true},2);
    track('magma_frost')({iceArmor:true},'altWalk');
    track('shifter')({shifted:true},'altWalk');
    track('tide_thunder')({exposed:true},0);
    track('siege')({superArmor:true},1);
    track('healer')({healing:true},0);
    const revive=track('reviver');revive({downed:true},1);revive({},2);
    const shield=track('shield');shield({curtainLayers:1},'walk');shield({},0);
    const ice=track('stubborn');ice({frozen:true},0);ice({},1);
    const rush=track('recoil');rush({accelerating:true},'walk');rush({},2);
    const turn=track('weaver');turn({},'walk',1);turn({},'walk',-1);
});
test('guide key stable across session renewal and different across accounts, platforms and apps',()=>{
    const store=new Store(':memory:');
    try{
        const key=(id='a',host='wx',app='one')=>store.login([host,app,id]).guideKey;
        const a=key();assert.match(a,/^[a-f0-9]{24}$/);assert.equal(a,key());
        assert.equal(new Set([a,key('b'),key('a','tt'),key('a','wx','two')]).size,4);
    }finally{store.close()}
});
test('a frozen shifter changes palette without advancing; a moving shell stays open on redraw',()=>{
    for(const prep of [-1,.6]){
        const m=new EnemyMotion(),p=enemyFrames.shifter;
        const tick=(now,frozen,shifted)=>m.update({type:'shifter',frozen,shifted},p,frontFrames.shifter,now,frozen?0:3,0,0,prep,10,10,false);
        tick(5.8,false,false);tick(5.95,true,false);
        const index=prep<0?m.frame-frontFrames.shifter.start:p.attack.indexOf(m.frame);
        assert.ok(index>=0);
        for(const t of [6,6.25]){
            tick(t,true,true);
            assert.equal(m.sheet,prep<0?frontFrames.shifter.sheet:p.sheet);
            assert.equal(m.frame,prep<0?frontFrames.shifter.alt+index:p.altAttack[index]);
        }
    }
    const m=new EnemyMotion(),p=enemyFrames.tide_thunder;
    const shell=(now,distance,returning)=>m.update({type:'tide_thunder',boss:true},p,frontFrames.tide_thunder,now,distance,0,0,-1,10,10,false,returning);
    shell(1,1,true);assert.equal(m.frame,frontFrames.tide_thunder.start+1);
    shell(1,0,true);assert.equal(m.frame,frontFrames.tide_thunder.start+1);
    shell(2,0,false);assert.equal(m.frame,p.special[1]);
});
