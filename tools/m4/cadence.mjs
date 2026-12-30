// Replay the same seconds at different callback rates through both packaged Battle.update methods.
// No display simulation cost or performance claims here. Only the combat state is compared.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import delivery from '../m2/delivery.cjs';
import {device} from './m4-local-restart.mjs';
assert.ok(['m406','m408','m409','m410','m411','m412','m414'].includes(delivery.version));
const out=path.resolve(import.meta.dirname,'../../production/qa/evidence',delivery.compact?delivery.folder:'m407-2026-12-19');
const clock='2026-12-19T13:00:00+08:00';
const report={build:delivery.folder,clock,seed:37,mode:'Isolated VMs, simulated dt, storage and renderer. No measured FPS.',runs:[]};
let reference;
// One-second repeating groups, including a varying rate whose groups total exactly one second.
const series=[30,60,120].map(hz=>[String(hz),Array(hz).fill(1/hz)]);
series.push(['variable',Array(10).fill([.01,.04,.02,.03]).flat()]);
for(const [target,api] of [['wechatgame','wx'],['bytedance-mini-game','tt']]){
    for(const [cadence,pattern] of series){
        const d=device(target,api,path.join(delivery.directory,'packages'));
        const cc={cclegacy:{_RF:{push(){},pop(){}}},_decorator:{ccclass:()=>type=>type},Component:class{},
            Color:class{},Node:class{addChild(){}},Input:{EventType:{}}};
        const {game,load}=await d.boot(clock,{cc});
        const {Battle}=load('Battle.ts');
        const b=new Battle(new cc.Node());
        assert.equal(game.handle('favor',{god:'thunder'}).accepted,true);
        assert.equal(game.handle('start').accepted,true);
        Object.assign(b,{local:game,frame:game.engine.frame(),resize:()=>false,guide:{opened:false},
            damage:{update(){}},combat:{animateFire(){}},refresh(f){this.frame=f;}});
        const checks=[],inputs=[];
        let ticks=0;
        const advance=game.engine.advance.bind(game.engine);
        game.engine.advance=dt=>{ticks++;return advance(dt);};
        for(let i=0;i<12;i++){
            if(i<2){
                const r=game.handle('summon');
                assert.ok(r.accepted);b.frame=r.frame;
                inputs.push({t:i,action:'summon'});
            }
            for(const dt of pattern)b.update(dt);
            assert.equal(b.frame.phase,'battle');
            assert.ok(Math.abs(b.frame.now-i-1)<1e-6);
            assert.equal(ticks,(i+1)*20);
            const snapshot=JSON.stringify(game.engine.battle.save());
            checks.push(createHash('sha256').update(snapshot).digest('hex'));
        }
        assert.ok(b.frame.enemies.length>0);
        assert.equal(game.profile.energy,25);
        if(reference)assert.deepEqual(checks,reference,target+' '+cadence+' differs from reference');
        else reference=checks;
        report.runs.push({...d.results(),cadence,pattern,inputs,checks,ticks,seconds:b.frame.now,
            enemies:b.frame.enemies.length,units:b.frame.roster.units.length,energy:game.profile.energy});
        console.log('PASS',target,cadence,ticks,'ticks',b.frame.enemies.length,'enemies');
    }
}
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'cadence.json'),JSON.stringify(report,null,2)+'\n');
