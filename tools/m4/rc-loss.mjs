// RC1 late defeat. Stop acting after the first two waves, let the real engine settle.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {device} from './m4-local-restart.mjs';
import delivery from '../m2/delivery.cjs';
import {play} from '../../tests/m3/campaign-smoke.mjs';
assert.equal(delivery.version,'m414');
const out=path.resolve(import.meta.dirname,'../../production/qa/evidence',delivery.folder);
fs.mkdirSync(out,{recursive:true});
const results=[],time='2026-12-19T11:00:00+08:00';
for(const [target,api] of [['wechatgame','wx'],['bytedance-mini-game','tt']]){
    const host=device(target,api),g=await host.boot(time);
    const handle=(op,args)=>{
        const r=g.handle(op,args);
        assert.ok(r.accepted,op+' '+r.reason);
        assert.equal(g.warning,'');
        return r;
    };
    handle('favor',{god:'thunder'});
    handle('start');
    const e=g.engine;
    for(let i=0;i<800&&!e.battle.session.result;i++){
        if(e.frame().wave.index<=2)play({frame:()=>e.frame(),handle});
        e.advance(.75);
    }
    const f=e.frame();
    console.log(target,f.result.outcome,f.now,f.kills,f.defeatReward);
    assert.equal(f.result.outcome,'defeat');
    assert.ok(f.defeatReward>0);
    const amount=Math.max(1,Math.floor(50*f.kills/(252*4)));
    g.complete(f);
    const paid=structuredClone(g.profile.snapshot());
    assert.equal(paid.balance,amount);
    assert.equal(g.profile.pendingCount,0);
    assert.equal(paid.passed,0);
    g.complete(f);
    assert.deepEqual(structuredClone(g.profile.snapshot()),paid);
    const retry=await host.boot(time);
    assert.deepEqual(structuredClone(retry.profile.snapshot()),paid);
    assert.equal(retry.handle('claimAll').accepted,false);
    assert.equal(retry.profile.balance,amount);
    assert.equal(retry.profile.energy,25);
    results.push({...host.results(),outcome:f.result.outcome,kills:f.kills,amount,reloaded:true});
}
assert.equal(results[0].amount,results[1].amount);
fs.writeFileSync(path.join(out,'loss.json'),JSON.stringify(results,null,2)+'\n');
console.log('PASS earned defeat reward once and reloaded');

