// node tools/m4/combat-equivalence.mjs
// M4-11 combat parity only. A packaged M4-10 VM and a local M4-11 import do not
// have comparable runtime costs. Timing measurements live in the Web profile.
import {device} from './m4-local-restart.mjs';
import * as client from '../../src/creator/assets/CombatCore.ts';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const root=path.resolve(import.meta.dirname,'../..');
const baseline='production/technical/m410-2026-12-19/packages';
const candidate='src/creator/assets/CombatCore.ts';
const input='production/qa/evidence/m411-2026-12-19/fixture.json';
const output=path.join(root,'production/qa/evidence/m411-2026-12-19/equivalence.json');
const clock='2026-12-19T13:00:00+08:00';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixtureBytes=fs.readFileSync(path.join(root,input));
const fixture=JSON.parse(fixtureBytes);
assert.equal(fixture.frames.length,318);
assert.equal(fixture.step,.75);
const host=device('wechatgame','wx',path.join(root,baseline));
const {load}=await host.boot(clock,{cc:{cclegacy:{_RF:{push(){},pop(){}}}}});
const old=load('CombatCore.ts');
assert.equal(client.rulesVersion,old.rulesVersion);

function run(m){
    let serial=0,events=0,observations=0,maxTargets=0;
    const engine=m.createEngine(fixture.seed,'live',{stage:1,identity:()=>String(++serial),
        clock:()=>Date.parse(clock),training:()=>({water:0,ice:0,thunder:0,wind:0,fire:0})});
    assert.ok(engine.handle('start',{preference:fixture.preference}).accepted);
    const frames=createHash('sha256'),snapshots=[];
    function sample(f){
        frames.update(JSON.stringify(f));
        observations++;
    }
    function save(seconds){
        assert.ok(Math.abs(engine.battle.session.now-seconds)<1e-6);
        snapshots.push({seconds,sha256:hash(JSON.stringify(engine.battle.save()))});
    }
    for(const [step,ops] of fixture.frames.entries()){
        for(const [op,args] of ops){
            const r=engine.handle(op,args);
            assert.ok(r.accepted,op);
            events++;
            sample(r.frame);
        }
        engine.advance(fixture.step);
        const f=engine.frame();
        sample(f);
        if((step+1)%40===0||step===fixture.frames.length-1)save((step+1)*fixture.step);
        if(step===fixture.frames.length-1){
            assert.deepEqual({wave:f.wave.index,units:f.roster.units.length,
                targets:f.enemies.length,seconds:f.now},fixture.check);
        }
    }
    for(let i=0;i<160;i++){
        engine.advance(.05);
        const f=engine.frame();
        assert.equal(f.wave.index,5);
        sample(f);
        maxTargets=Math.max(maxTargets,f.enemies.length);
    }
    save(246.5);
    return {events,observations,maxTargets,framesSha256:frames.digest('hex'),snapshots};
}

const next=run(client),reference=run(old);
assert.deepEqual(next,reference);
assert.equal(reference.observations,548);
assert.equal(reference.framesSha256,'8a2e97c013c2e35a5856540aad3f6c72645e0866f6fe0619ea3463a4ec8b3445');
const report={mode:'Stage 1, zero training, prefixed commands then 160 fixed 50ms steps. No renderer.',
    clock,seed:fixture.seed,preference:fixture.preference,rules:client.rulesVersion,
    input,inputSha256:hash(fixtureBytes),baseline,exportedScripts:host.results(),
    candidate,candidateSha256:hash(fs.readFileSync(path.join(root,candidate))),
    reference,next,result:'PASS'};
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log('PASS M410 ↔ M411',next.observations,'frames,',next.snapshots.length,'snapshots,',next.framesSha256);
