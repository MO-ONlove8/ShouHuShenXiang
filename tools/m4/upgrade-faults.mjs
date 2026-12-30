// M4-06. Node 24.22.2. Run with node tools/m4/upgrade-faults.mjs.
// Use the exported modules on isolated in-memory disks, never the preview or player storage.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import delivery from '../m2/delivery.cjs';
import {device} from './m4-local-restart.mjs';
import {play} from '../../tests/m3/campaign-smoke.mjs';

assert.ok(delivery.localOnly);
const root=path.resolve(import.meta.dirname,'../..');
const source='production/technical/'+(delivery.version==='m502'?'m414':delivery.version==='m404'?'m402':delivery.version==='m414'?'m412':delivery.version==='m412'?'m411':delivery.version==='m411'?'m410':delivery.version==='m410'?'m409':delivery.version==='m409'?'m408':delivery.version==='m408'?'m406':'m404')+'-2026-12-19/packages';
const destination='production/technical/'+delivery.folder+'/packages';
const output=path.join(root,'production/qa/evidence/'+(delivery.compact?delivery.folder:'m406-2026-12-19'),delivery.version==='m404'?'':'fixed','upgrade-faults.json');
const key='tide.campaign.m3.v1';
const before='2026-12-19T05:59:59+08:00';
const after='2026-12-19T06:00:00+08:00';
const active=disk=>key+'.'+disk.get(key);
const read=disk=>JSON.parse(disk.get(active(disk)));
const state=game=>structuredClone({version:1,profile:game.profile.snapshot(),market:game.engine.market.snapshot()});
function summary(game){
    const {stage,passed,balance,energy,preference,pendingCount,counts,active}=game.profile;
    const {inventory}=game.engine.market.snapshot().shop;
    return {stage,passed,balance,energy,preference,pending:pendingCount,thunder:counts.thunder,
        items:Object.values(inventory).flat(),in_battle:!!active};
}
function send(game,op,args){
    const reply=game.handle(op,args);
    assert.equal(reply.accepted,true,op+' '+reply.reason);
    assert.equal(game.warning,'');
    return reply;
}

// Both wins, shop offers, claims and training originate in the old package.
function finish(game){
    send(game,'start');
    const e=game.engine;
    for(let i=0;i<800&&!e.battle.session.result;i++){
        play({frame:()=>e.frame(),handle:(op,args)=>game.handle(op,args)});
        e.advance(.75);
    }
    const frame=e.frame();
    assert.equal(frame.result?.outcome,'victory');
    game.complete(frame);
    assert.equal(game.warning,'');
    const offer=e.market.frame(game.now()).offer;
    const item=offer.counter[0];
    send(game,'shop',{op:'claim',offerId:offer.id,itemId:item});
    send(game,'home');
    return item;
}
async function earn(old){
    const first=await old.boot(before);
    send(first,'favor',{god:'thunder'});
    const item1=finish(first);
    assert.equal(send(first,'claimChest',{stage:1}).amount,50);
    assert.deepEqual(summary(first).items,[item1]);
    const second=await old.boot(after);
    assert.deepEqual(summary(second).items,[],'daily reset before stage two');
    const item2=finish(second);
    const unpaid=new Map(old.disk);
    assert.equal(send(second,'claimChest',{stage:2}).amount,50);
    const paid=new Map(old.disk);
    send(second,'train',{god:'thunder'});
    const trained=new Map(old.disk);
    assert.deepEqual(summary(second),{stage:3,passed:2,balance:0,energy:20,preference:'thunder',
        pending:0,thunder:1,items:[item2],in_battle:false});
    assert.deepEqual(state(second),read(trained));
    // The two successful writes have rotated back to the initial letter. The other
    // slot really contains 100 spent points and must not be selected for recovery.
    assert.equal(trained.get(key),unpaid.get(key));
    assert.notEqual(trained.get(key),paid.get(key));
    assert.equal(read(paid).profile.balance,100);
    assert.equal(trained.get(active(paid)),paid.get(active(paid)));
    send(second,'start');
    send(second,'summon');
    assert.equal(summary(second).energy,15);
    assert.ok(read(old.disk).profile.active);
    return {unpaid,paid,trained,interrupted:new Map(old.disk)};
}

function duplicateChecks(game){
    const prior=state(game);
    for(const stage of [1,2])assert.equal(game.handle('claimChest',{stage}).accepted,false);
    assert.equal(game.handle('claimAll').accepted,false);
    assert.equal(game.handle('train',{god:'thunder'}).accepted,false);
    assert.deepEqual(state(game),prior);
    assert.equal(game.warning,'');
}
function modify(fn){
    return disk=>{
        const value=read(disk);
        fn(value);
        disk.set(active(disk),JSON.stringify(value));
    };
}
const damage={
    invalid_pointer:disk=>disk.set(key,'?'),
    indexed_empty_pointer:disk=>disk.set(key,''),
    orphan_slots:disk=>disk.delete(key),
    missing_active:disk=>disk.delete(active(disk)),
    indexed_empty_active:disk=>disk.set(active(disk),''),
    truncated_active:disk=>disk.set(active(disk),disk.get(active(disk)).slice(0,-1)),
    future_envelope:modify(s=>s.version++),
    future_growth:modify(s=>s.profile.schema_version++),
    future_market:modify(s=>s.market.version++),
    invalid_claim:modify(s=>s.profile.through=s.profile.passed+1),
    malformed_run:modify(s=>s.profile.active.stage=0)
};

// Include explicit save requests and a second boot. A byte comparison alone
// would miss a redundant write of identical bytes to a damaged record.
async function rejectDamage(next,name,inject){
    const {disk}=next;
    inject(disk);
    const beforeFault=new Map(disk);
    let writes=0;
    Object.defineProperty(disk,'set',{configurable:true,value(k,v){
        writes++;
        return Map.prototype.set.call(this,k,v);
    }});
    try{
        for(let i=0;i<2;i++){
            const game=await next.boot(after,{damaged:true});
            assert.equal(game.profile.passed,0,name+' must not restore the stale backup');
            assert.ok(game.handle('favor',{god:'fire'}).accepted);
            game.sync(true);
            game.save();
            assert.match(game.warning,/临时试玩/);
            assert.equal(writes,0,name);
            assert.deepEqual(new Map(disk),beforeFault,name);
        }
    }finally{delete disk.set;}
    return {name,boots:2,writes,temporary:true,all_keys_unchanged:true};
}

async function check(target,api){
    const old=device(target,api,path.join(root,source));
    const next=device(target,api,path.join(root,destination));
    const {unpaid,trained,interrupted}=await earn(old);
    function replace(bytes){
        next.disk.clear();
        for(const [name,raw] of bytes)next.disk.set(name,raw);
        assert.deepEqual(next.disk,bytes);
    }
    replace(trained);
    const upgraded=await next.boot(after);
    assert.deepEqual(state(upgraded),read(trained));
    duplicateChecks(upgraded);
    const restored=summary(upgraded);
    send(upgraded,'favor',{god:'fire'});
    const reopened=await next.boot(after);
    assert.deepEqual(summary(reopened),{...restored,preference:'fire'});
    duplicateChecks(reopened);

    replace(unpaid);
    const pending=await next.boot(after);
    assert.deepEqual(state(pending),read(unpaid));
    assert.equal(pending.profile.pendingCount,1);
    assert.equal(send(pending,'claimChest',{stage:2}).amount,50);
    send(pending,'train',{god:'thunder'});
    const claimed=await next.boot(after);
    assert.deepEqual(state(claimed),read(trained));
    duplicateChecks(claimed);

    replace(interrupted);
    const abandoned=await next.boot(after);
    assert.deepEqual(summary(abandoned),{...restored,energy:15});
    assert.deepEqual(state(abandoned).market,read(interrupted).market);
    duplicateChecks(abandoned);
    assert.deepEqual(state(await next.boot(after)),state(abandoned));

    replace(unpaid);
    const stale=await next.boot(after);
    replace(trained);
    stale.handle('favor',{god:'ice'});
    stale.sync(true);
    assert.match(stale.warning,/存档已变化/);
    assert.deepEqual(next.disk,trained);
    assert.deepEqual(state(await next.boot(after)),read(trained));

    const rejected=[];
    for(const [name,inject] of Object.entries(damage)){
        replace(name==='malformed_run'?interrupted:trained);
        rejected.push(await rejectDamage(next,name,inject));
    }
    return {target,pass:true,source:old.results(),destination:next.results(),restored,
        pending_claimed_once:true,spent_backup_balance:100,duplicate_claims_blocked:true,
        interrupted:summary(abandoned),stale_writer_blocked:true,rejected};
}

function run(target){
    return new Promise((resolve,reject)=>{
        const worker=new Worker(new URL(import.meta.url),{workerData:target});
        worker.once('message',resolve);
        worker.once('error',reject);
        worker.once('exit',code=>reject(Error('worker exited before evidence '+code)));
    });
}
if(!isMainThread)parentPort.postMessage(await check(...workerData));
else{
    const targets=await Promise.all([['wechatgame','wx'],['bytedance-mini-game','tt']].map(async pair=>{
        try{
            const row=await run(pair);
            console.log('PASS',row.target,'trained, pending, interrupted, stale, rejected',row.rejected.length);
            return row;
        }catch(error){
            console.error('FAIL',pair[0],error);
            process.exitCode=1;
            return {target:pair[0],pass:false,reason:error.message};
        }
    }));
    mkdirSync(path.dirname(output),{recursive:true});
    writeFileSync(output,JSON.stringify({source,destination,before,after,seed:37,step_s:.75,
        simulated:['storage','clock','platform','renderer'],targets},null,2)+'\n');
}
