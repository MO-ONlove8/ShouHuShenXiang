// M4-12. Offline Creator exports with isolated host storage and a per-VM Beijing clock.
// All gameplay branches use earned bytes. A separate arithmetic probe uses an isolated Growth instance.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {device} from './m4-local-restart.mjs';
import delivery from '../m2/delivery.cjs';
import {play} from '../../tests/m3/campaign-smoke.mjs';

const out=path.resolve(import.meta.dirname,'../../production/qa/evidence/m412-2026-12-19');
const slots='tide.campaign.m3.v1';
const dates={first:'2026-12-31T05:59:57',before:'2026-12-31T05:59:59.999',reset:'2026-12-31T06:00:00',
    last:'2026-12-31T23:59:59.999',midnight:'2027-01-01T00:00:00',early:'2027-01-01T00:02:00',
    closed:'2027-01-01T05:59:59.999',open:'2027-01-01T06:00:00',late:'2027-01-01T06:02:00',
    tomorrow:'2027-01-02T06:00:00',returning:'2027-04-01T06:00:00'};
const time=name=>Date.parse(dates[name]+'+08:00');
const stored=disk=>JSON.parse(disk.get(slots+'.'+disk.get(slots)));
const inventory=g=>Object.values(g.engine.market.snapshot().shop.inventory).flat();
const bag=g=>{const d=g.engine.frame().daily;return [...d.active,...d.passive].map(i=>i.id);};
function command(g,op,args){
    const reply=g.handle(op,args);
    assert.ok(reply.accepted,op+': '+reply.reason);
    assert.equal(g.warning,'');
    return reply;
}
function win(g){
    const e=g.engine;
    for(let i=0;i<800&&!e.battle.session.result;i++){
        play({frame:()=>e.frame(),handle:(op,args)=>g.handle(op,args)});
        e.advance(.75);
    }
    const f=e.frame();
    assert.equal(f.result?.outcome,'victory');
    g.complete(f);
    assert.equal(g.warning,'');
    const offer=e.market.frame(g.now()).offer;
    assert.equal(offer.counter.length,3);
    return offer;
}
function take(g,offer){
    const payload={op:'claim',offerId:offer.id,itemId:offer.counter[0]};
    command(g,'shop',payload);
    assert.equal(g.handle('shop',payload).accepted,false);
    return payload.itemId;
}
async function check(target,api){
    const host=device(target,api),cases=[];
    let clock;
    const boot=async(name,disk)=>{
        if(disk){host.disk.clear();for(const [k,v] of disk)host.disk.set(k,v);}
        clock=time(name);
        return host.boot(undefined,{clock:()=>clock});
    };
    function to(g,name){
        assert.ok(time(name)>=clock);clock=time(name);
        g.poll();
        assert.equal(g.now(),clock);
        assert.equal(g.warning,'');
    }
    const mark=(name,g,more={})=>{
        const p=g.profile;
        cases.push({name,at:new Date(clock+8*3600000).toISOString().replace('Z','+08:00'),season:p.season,
            maintenance:p.maintenance,passed:p.passed,stage:p.stage,balance:p.balance,energy:p.energy,
            pending:p.pendingCount,inventory:inventory(g),...more});
        console.log('PASS',target,name);
    };
    let g=await boot('first');
    command(g,'favor',{god:'thunder'});
    command(g,'start');
    const offer=win(g),unclaimed=new Map(host.disk);
    const item=take(g,offer);
    command(g,'home');
    assert.equal(command(g,'claimChest',{stage:1}).amount,50);
    const paid=new Map(host.disk);
    assert.deepEqual(inventory(g),[item]);

    g=await boot('before',unclaimed);
    command(g,'openShop');
    assert.deepEqual(structuredClone(g.engine.market.frame(clock).offer.counter),structuredClone(offer.counter));
    to(g,'reset');
    assert.equal(g.engine.market.frame(clock).closed,'expired');
    assert.equal(g.handle('shop',{op:'claim',offerId:offer.id,itemId:offer.counter[0]}).accepted,false);
    command(g,'home');
    g=await boot('reset');
    assert.equal(g.handle('openShop').accepted,false);
    assert.deepEqual(inventory(g),[]);
    assert.equal(g.profile.pendingCount,1);
    assert.equal(command(g,'claimChest',{stage:1}).amount,50);
    mark('unclaimed counter expires, chest survives',g);

    g=await boot('before',paid);
    command(g,'start');
    assert.deepEqual(bag(g),[item]);
    const snapshot=structuredClone(g.engine.battle.save());
    to(g,'reset');
    assert.deepEqual(structuredClone(g.engine.battle.save()),snapshot);
    assert.deepEqual(bag(g),[item]);
    assert.deepEqual(inventory(g),[]);
    assert.equal(g.profile.energy,20);
    mark('inventory resets, active battle unchanged',g,{bag:bag(g)});
    const next=win(g),secondOffer=new Map(host.disk);
    const nextItem=take(g,next);
    const receipt=new Map(host.disk);
    assert.match(g.reward,/回首页领取/);
    to(g,'midnight');
    console.log(target,'midnight receipt',g.reward);
    assert.equal(g.profile.pendingCount,1);
    assert.equal(g.profile.chestState(2),'locked');
    assert.deepEqual(inventory(g),[nextItem]);
    if(delivery.version!=='m411')assert.equal(g.reward,'上季战果 · 不计入本季');
    to(g,'open');
    assert.deepEqual(inventory(g),[]);
    mark('receipt at season boundary',g,{message:g.reward});
    g=await boot('reset',receipt);
    assert.equal(command(g,'claimChest',{stage:2}).amount,50);
    command(g,'train',{god:'thunder'});
    assert.deepEqual(inventory(g),[nextItem]);
    assert.equal(g.profile.counts.thunder,1);
    assert.equal(g.profile.balance,0);
    const trained=new Map(host.disk);
    mark('cross-day win credited once in new day',g);
    g=await boot('last',secondOffer);
    command(g,'openShop');
    clock=time('midnight'); // User beats the next periodic refresh.
    command(g,'home');
    console.log(target,'immediate home',g.profile.season,g.profile.maintenance);
    if(delivery.version!=='m411')assert.ok(g.profile.maintenance);
    to(g,'midnight');
    assert.equal(g.profile.season,'2027-01');
    assert.equal(g.profile.pendingCount,1);
    mark('return home at midnight',g);

    for(const finish of ['early','late']){
        g=await boot('last',trained);
        assert.equal(g.profile.energy,30);
        command(g,'start');
        assert.equal(g.profile.active.counts.thunder,1);
        const frozen=structuredClone(g.engine.battle.save());
        to(g,'midnight');
        const p=g.profile;
        assert.deepEqual([p.season,p.maintenance,p.passed,p.stage,p.balance,p.pendingCount,p.counts.thunder,p.energy],
            ['2027-01',true,1,2,0,1,0,25]);
        assert.equal(p.active.counts.thunder,1);
        assert.deepEqual(inventory(g),[nextItem]);
        assert.equal(p.snapshot().archive[0].counts.thunder,1);
        const interrupted=new Map(host.disk);
        to(g,finish);
        assert.deepEqual(structuredClone(g.engine.battle.save()),frozen);
        assert.deepEqual(bag(g),[nextItem]);
        assert.deepEqual(inventory(g),finish==='early'?[nextItem]:[]);
        const final=win(g);
        const a=p.snapshot().archive[0];
        assert.equal(a.passed,2);
        assert.equal(a.tail.stage,3);
        assert.equal(a.tail.first,true);
        assert.equal(a.tail.amount,50);
        assert.equal(g.reward,'上季战果 · 不计入本季');
        g.complete(g.engine.frame());
        assert.deepEqual([p.passed,p.pendingCount,p.balance],[1,1,0]);
        const newItem=take(g,final);
        command(g,'home');
        mark('prior season victory '+finish,g,{tail:a.tail});
        if(finish==='early'){
            for(const when of ['early','closed']){
                to(g,when);
                assert.equal(p.maintenance,true);
                const energy=p.energy;
                for(const op of ['start','claimAll','train','claimChest','selectStage']){
                    assert.equal(g.handle(op,{god:'thunder',stage:1}).accepted,false,op);
                }
                assert.deepEqual([p.energy,p.balance,p.pendingCount],[energy,0,1]);
            }
            mark('maintenance gate through last millisecond',g);
            to(g,'open');
            assert.deepEqual(inventory(g),[]);
        }else assert.deepEqual(inventory(g),[newItem]);
        assert.equal(p.maintenance,false);
        assert.equal(p.energy,30);
        assert.equal(command(g,'claimAll').amount,50);
        g=await boot(finish==='early'?'open':'late');
        assert.equal(g.handle('claimChest',{stage:1}).accepted,false);
        assert.equal(g.profile.balance,50);
        command(g,'start');
        assert.equal(g.profile.energy,25);
        assert.deepEqual(bag(g),finish==='early'?[]:[newItem]);
        mark('reopen, inherited chest once, next bag '+finish,g,{bag:bag(g)});
        if(finish==='late'){
            to(g,'tomorrow');
            assert.deepEqual(inventory(g),[]);
            assert.deepEqual(bag(g),[newItem]);
        }
        g=await boot('early',interrupted);
        assert.equal(g.profile.active,null);
        assert.equal(g.profile.balance,0);
        assert.equal(g.profile.pendingCount,1);
        assert.equal(g.profile.snapshot().archive[0].tail,undefined);
        assert.equal(stored(host.disk).profile.active,null);
        assert.ok(g.profile.maintenance);
        mark('forced restart during prior season battle '+finish,g);
    }
    g=await boot('returning',trained);
    assert.deepEqual(Array.from(g.profile.snapshot().archive,row=>row.h),[1,0,0,0]);
    assert.deepEqual([g.profile.season,g.profile.stage,g.profile.pendingCount,g.profile.balance],['2027-04',1,0,0]);
    assert.deepEqual(inventory(g),[]);
    mark('four absent months',g);
    const Growth=g.profile.constructor;
    const probe=new Growth(g.profile.rules,null,time('last'));
    probe.passed=500;probe.stage=501;
    const q=new Growth(probe.rules,probe.snapshot(),Date.parse('2027-03-01T06:00:00+08:00'));
    assert.deepEqual([q.stage,q.pendingCount],[119,118]);
    assert.ok(q.claim(11));
    assert.equal(q.balance,340);
    assert.equal(q.claimAll(),36880);
    assert.equal(q.claimAll(),0);
    assert.equal(q.balance,37220);
    cases.push({name:'isolated stage 500 arithmetic fixture',inherited:Array.from(q.snapshot().archive,r=>r.h),balance:q.balance});
    return {...host.results(),cases};
}
if(!isMainThread)parentPort.postMessage(await check(...workerData));
else{
    assert.ok(delivery.localOnly);
    const targets=await Promise.all([['wechatgame','wx'],['bytedance-mini-game','tt']].map(args=>
        new Promise((resolve,reject)=>{
            const w=new Worker(new URL(import.meta.url),{workerData:args});
            w.once('message',resolve);w.once('error',reject);
            w.once('exit',code=>reject(Error(args[0]+' missing response '+code)));
        })));
    assert.deepEqual(targets[0].cases,targets[1].cases);
    mkdirSync(out,{recursive:true});
    writeFileSync(path.join(out,delivery.version==='m411'?'calendar-before.json':'calendar.json'),JSON.stringify({build:delivery.folder,dates,offset:'+08:00',
        simulated:['SDK','clock','storage','renderer'],targets},null,2)+'\n');
}
