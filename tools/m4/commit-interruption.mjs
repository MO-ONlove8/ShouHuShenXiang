// M4-06. The same confirmed save is the starting point for each fault.
// All writes go through the real export adapter to a disposable Map.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import delivery from '../m2/delivery.cjs';
import {device} from './m4-local-restart.mjs';
assert.ok(delivery.localOnly);
const root=path.resolve(import.meta.dirname,'../..');
const output=path.join(root,'production/qa/evidence/'+(delivery.compact?delivery.folder:'m406-2026-12-19'),delivery.version==='m404'?'':'fixed');
const packages='production/technical/'+delivery.folder+'/packages';
const time='2026-12-19T14:00:00+08:00';
const key='tide.campaign.m3.v1';
const read=disk=>JSON.parse(disk.get(key+'.'+disk.get(key))).profile;
const lobby=(game,energy)=>{
    assert.equal(game.engine.frame().phase,'lobby');
    assert.equal(game.profile.energy,energy);
    assert.equal(game.profile.balance,0);
    assert.equal(game.profile.pendingCount,0);
    assert.equal(game.profile.stage,1);
    assert.equal(game.profile.preference,'thunder');
    assert.equal(game.engine.market.frame(game.now()).pending,0);
    assert.ok(!game.profile.active&&!game.warning);
};

async function check(target,api){
    const host=device(target,api,path.join(root,packages));
    const {disk,boot}=host;
    const first=await boot(time);
    assert.ok(first.handle('favor',{god:'thunder'}).accepted);
    const baseline=new Map(disk);
    const cases=[];
    for(const part of ['payload','pointer'])for(const moment of ['before','after']){
        for(const recovery of ['foreground','freshVM']){
            disk.clear();
            for(const [k,v] of baseline)disk.set(k,v);
            const game=await boot(time);
            lobby(game,30);
            const previous=disk.get(key);
            const destination=part==='pointer'?key:key+'.'+(previous==='a'?'b':'a');
            let faults=0;
            Object.defineProperty(disk,'set',{configurable:true,value(k,v){
                if(destination===k&&moment==='before'){faults++;throw Error('write rejected');}
                Map.prototype.set.call(this,k,v);
                if(destination===k){faults++;throw Error('acknowledgement lost');}
                return this;
            }});
            try{
                assert.ok(game.handle('start').accepted);
                assert.ok(game.handle('summon').accepted);
                assert.match(game.warning,/本机保存失败/);
                assert.equal(game.profile.energy,25);
                assert.equal(faults,1);
            }finally{delete disk.set;}
            const committed=part==='pointer'&&moment==='after';
            const persisted=read(disk);
            assert.equal(persisted.energy,committed?25:30);
            assert.equal(!!persisted.active,committed);
            assert.equal(disk.get(key+'.'+previous),baseline.get(key+'.'+previous));
            if(recovery==='foreground'){
                game.sync(true);
                assert.equal(game.warning,'');
                assert.equal(read(disk).active.runId,game.profile.active.runId);
                assert.equal(read(disk).energy,25);
                assert.equal(game.engine.frame().roster.units.length,1);
            }
            // A cold boot cannot reconstruct an uncommitted action from a discarded VM.
            const expected=committed||recovery==='foreground'?25:30;
            lobby(await boot(time),expected);
            lobby(await boot(time),expected);
            assert.ok(!read(disk).active);
            cases.push({part,moment,recovery,warning:true,confirmedAtFault:persisted.energy,
                energyAfterTwoBoots:expected,reward:0});
        }
    }
    return {...host.results(),cases};
}
const report={packages,time,simulated:['SDK','clock','storage','VM replacement'],targets:[]};
for(const [target,api] of [['wechatgame','wx'],['bytedance-mini-game','tt']]){
    const result=await check(target,api);
    report.targets.push(result);
    console.log('PASS',target,result.cases.length,'faults and recoveries');
}
fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(output,'commit-interruption.json'),JSON.stringify(report,null,2)+'\n');
