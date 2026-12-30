import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {enemyFrames,portraits} from '../../src/creator/assets/EnemyFrames.ts';
import {frontFrames} from '../../src/creator/assets/FrontFrames.ts';
import {EnemyMotion} from '../../src/creator/assets/EnemyMotion.ts';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url));
const hash=path=>createHash('sha256').update(read(path)).digest('hex');
const resources='src/creator/assets/resources/';
test('22 front walks plus two phase palettes cover exactly 384 packed cells',()=>{
    const {atlases,rigs}=JSON.parse(read('production/art/m35-2026-12-18/registration.json'));
    const {strips}=JSON.parse(read(resources+'play_ui.json'));
    assert.deepEqual(Object.keys(frontFrames),portraits.filter(id=>!['bulwark','tempest'].includes(id)));
    const cells=new Set();
    for(const [id,f] of Object.entries(frontFrames)){
        assert.equal(f.count,16);
        assert.ok(f.stride>0);
        assert.equal(f.alt!==undefined,['shifter','magma_frost'].includes(id));
        for(const base of [f.start,f.alt].filter(Number.isInteger)){
            const rig=rigs[id+(base===f.start?'':'_alt')];
            assert.equal(hash(rig.file),rig.sha256,id);
            for(let i=base;i<base+f.count;i++){
                assert.ok(i>=0&&i<strips[f.sheet].count,id);
                cells.add(f.sheet+'#'+i);
            }
        }
    }
    assert.equal(cells.size,384);
    for(const [key,{sha256,width,height,...s}] of Object.entries(atlases)){
        assert.deepEqual(strips[key],s);
        assert.equal(hash(resources+key+'.png'),sha256);
        assert.equal(width,s.cw*s.cols);
        assert.equal(height,s.ch*Math.ceil(s.count/s.cols));
        assert.ok(Math.max(width,height)<=2048);
    }
});
test('only the weaver turns on a lateral bound, including same-tick redraws',()=>{
    for(const [type,p] of Object.entries(enemyFrames)){
        const m=new EnemyMotion(),f=frontFrames[type];
        const u={type,dashing:['charger','raider'].includes(type),accelerating:type==='recoil'};
        for(let i=0;i<33;i++){
            const t=1+i*.05;
            for(const redraw of [false,true]){
                m.update(u,p,f,t,redraw?0:f.stride/f.count,redraw?0:i%2?1:-1,redraw?0:-1,-1,10,.01,false);
                assert.equal(m.sheet,f.sheet,type);
                const phase=(i+1)%f.count;
                const expected=type==='weaver'?8+Math.floor(8*phase/f.count):phase;
                assert.equal(m.facing,type==='weaver'&&i%2===0?-1:1,type);
                assert.equal(m.frame,f.start+expected,type);
            }
        }
    }
});
test('weaver loads, lifts, freezes and lands on the same simulation phase and shadow',()=>{
    const front=frontFrames.weaver,pose=enemyFrames.weaver;
    for(const side of [-1,1]){
        const m=new EnemyMotion();
        function tick(grounded,phase,frozen=false,quiet=false,dir=side){
            m.update({type:'weaver',frozen},pose,front,3,0,0,0,-1,10,10,quiet,false,
                {grounded,phase,side:dir,length:Math.hypot(4,6)});
            assert.equal(m.sheet,front.sheet);
            return [m.frame-front.start,m.lift,m.facing,m.shadow];
        }
        assert.deepEqual(tick(true,0),[3,0,1,1]); // spawn has no incoming hop
        assert.deepEqual(tick(true,.5),[4,0,side,1]);
        assert.deepEqual(tick(false,0),[8,0,side,1]);
        const peak=tick(false,.5);
        assert.deepEqual(peak,[12,15,side,.64]);
        assert.deepEqual(tick(false,.5,true),peak);
        assert.deepEqual(tick(false,.5,false,true),[12,5,side,.64]);
        for(let i=0;i<8;i++){
            const contact=tick(true,i/8,false,false,-side);
            assert.deepEqual(contact,[i,0,i<3?side:i===3?1:-side,1]);
            assert.deepEqual(tick(true,i/8,true,false,-side),contact);
        }
        assert.deepEqual(tick(false,.5,false,false,-side),[12,15,-side,.64]);
        m.update({type:'weaver'},pose,front,4,0,0,0,.1,10,10,false);
        assert.equal(m.facing,1,'attack uses its own pose');
    }
});
test('a straight hop back after wall knockback still crouches and tucks its feet',()=>{
    const m=new EnemyMotion(),front=frontFrames.weaver;
    const pose=(side,grounded,phase)=>{
        m.update({type:'weaver'},enemyFrames.weaver,front,3,0,0,0,-1,10,10,false,
            false,{side,grounded,phase,length:3});
        return [m.frame-front.start,m.facing,m.lift];
    };
    pose(-1,false,.95);
    assert.deepEqual(pose(0,true,.86),[6,-1,0]);
    assert.deepEqual(pose(0,false,.5),[12,-1,15]);
});
test('returning to a gait consumes the armor pose even between simulation ticks',()=>{
    const m=new EnemyMotion(),type='magma_frost',bank=frontFrames[type];
    const tick=(time,iceArmor,dy)=>m.update({type,iceArmor},enemyFrames[type],bank,time,-dy*4.24,0,dy,-1,10,10,false);
    tick(8.98,false,0);
    tick(9.01,true,0);
    assert.equal(m.sheet,enemyFrames[type].sheet);
    tick(9.08,true,-.072);
    const f=m.frame;
    tick(9.11,true,0);
    assert.equal(m.sheet,bank.sheet);
    assert.equal(m.frame,f);
});
