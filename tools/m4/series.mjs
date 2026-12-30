// M4-13 local export diagnostics. 15 settled games in the same VM, then a fresh VM on its disk.
// Simulated adapter clock for natural energy only. Does not measure device performance.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import delivery from '../m2/delivery.cjs';
import {play} from '../../tests/m3/campaign-smoke.mjs';
import {device} from './m4-local-restart.mjs';

// M5-09 reuses the settlement assertions on a separate, verified WeChat build.
const wxSoak=process.argv.includes('--preload');
const wxBuild=wxSoak?await import('../m5/wx505.mjs'):null;
if(!wxSoak){
    assert.ok(['m412','m414'].includes(delivery.version));
    assert.ok(delivery.localOnly);
}
const out=path.resolve(import.meta.dirname,'../../production/qa/evidence',
    wxSoak?'m509':delivery.version==='m412'?'m413-2026-12-19':'m416-2026-12-20/series/series');
fs.mkdirSync(out,{recursive:true});
const anchor=Date.parse('2026-12-19T08:00:00+08:00');
const key='tide.campaign.m3.v1';
const snapshot=x=>structuredClone(x);
const check=(ok,op)=>assert.ok(ok.accepted,op+' '+ok.reason);
const commands=(game,op,args)=>{
    const r=game.handle(op,args);
    check(r,op);assert.equal(game.warning,'');
    return r;
};
const state=g=>snapshot({profile:g.profile.snapshot(),market:g.engine.market.snapshot()});
const save=(name,value)=>fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(value,null,2)+'\n');
const diskState=host=>JSON.parse(host.disk.get(key+'.'+host.disk.get(key)));

async function campaign(target,api){
    const host=device(target,api,wxBuild?.packageFolder),rounds=[],ids=new Set();
    let at=anchor;
    const boot=()=>host.boot(undefined,{clock:()=>at});
    const game=await boot(),p=game.profile;
    const send=(op,args)=>commands(game,op,args);
    send('favor',{god:'thunder'});
    let passed=0,balance=0,last;
    for(let round=1;round<=(wxSoak?24:15);round++){
        const minute=round<=7?(round-1)*5:(round-6)*30;
        at=anchor+minute*60000;
        game.poll();
        // Replay a cleared stage, then return to the frontier. Include one real idle defeat.
        if(round===4&&passed)send('selectStage',{stage:1});
        else if(p.stage!==passed+1)send('selectStage',{stage:passed+1});
        const before=state(game),stage=p.stage,replay=stage<=passed;
        const cost=stage<=10?50:340;
        const base=replay?(stage>passed-10?Math.floor(cost*.1):5):cost;
        const f=send('start').frame,id=f.runId,e=game.engine;
        assert.ok(!ids.has(id));ids.add(id);
        assert.equal(f.roster.units.length,0);
        assert.equal(p.active.runId,id);
        assert.equal(p.energy,30+Math.floor(minute/6)-5*round);
        assert.equal(game.handle('start').accepted,false);
        const expectedBag=Object.values(before.market.shop.inventory).flat().sort();
        const actualBag=[...f.daily.active,...f.daily.passive].map(i=>i.id).sort();
        assert.deepEqual(actualBag,expectedBag);
        let paused=false;
        for(let n=0;n<800&&!e.battle.session.result;n++){
            if(!paused&&n===40){
                send('pause');
                const time=e.frame().now;
                e.advance(5);
                assert.equal(e.frame().now,time);
                send('resume');paused=true;
            }
            if(round!==5)play({frame:()=>e.frame(),handle:(op,args)=>send(op,args)});
            e.advance(.75);
        }
        const end=e.frame();
        assert.equal(end.phase,'result');
        assert.ok(['victory','defeat'].includes(end.result.outcome));
        const win=end.result.outcome==='victory',first=win&&!replay;
        if(round===5)assert.ok(!win);
        if(win)assert.equal(end.kills,252);
        const amount=win?base:end.defeatReward>0?Math.max(1,Math.floor(base*end.kills/(252*4))):0;
        game.complete(end);
        const once=state(game);
        game.complete(end);assert.deepEqual(state(game),once);
        if(first)passed=stage;
        assert.equal(p.passed,passed);
        assert.equal(p.pendingCount,first?1:0);
        assert.equal(p.balance,balance+(first?0:amount));
        const {inventory,offer,items,limits}=end.shop;
        assert.equal(offer.runId,id);
        const itemId=offer.counter[0],kind=items.find(i=>i.id===itemId).kind,slots=inventory[kind];
        const args={op:'claim',offerId:offer.id,itemId};
        if(last)assert.equal(game.handle('shop',last).accepted,false);
        if(slots.length===limits[kind]){
            const reject=game.handle('shop',args);
            assert.equal(reject.accepted,false);
            assert.equal(reject.reason,'replacement-required');
            assert.deepEqual(state(game),once);
            args.replaceId=slots[0];
        }
        send('shop',args);last=args;
        assert.equal(game.handle('shop',args).accepted,false);
        send('home');
        assert.equal(e.battle,null);
        assert.equal(p.active,null);
        if(first)assert.equal(send('claimChest',{stage}).amount,amount);
        assert.equal(game.handle('claimAll').accepted,false);
        balance+=amount;
        assert.equal(p.balance,balance);
        assert.equal(p.energy,30+Math.floor(minute/6)-5*round);
        const after=state(game),m=after.market;
        assert.equal(m.shop.queue.length,0);assert.equal(m.history.length,0);
        assert.equal(m.shop.settlements.length,round);
        assert.deepEqual(after.profile.records.map(r=>r[0]),Array.from(ids));
        assert.equal(p.through,passed);
        const bag=Object.values(m.shop.inventory).flat();
        assert.equal(new Set(bag).size,bag.length);
        assert.ok(bag.includes(itemId)&&!bag.includes(args.replaceId));
        assert.deepEqual(bag.slice().sort(),expectedBag.filter(x=>x!==args.replaceId).concat(itemId).sort());
        const {version,...stored}=diskState(host);
        assert.equal(version,1);assert.deepEqual(stored,after);
        if(p.energy<5){
            assert.equal(game.handle('start').accepted,false);
            assert.deepEqual(state(game),after);
        }
        const bytes=Buffer.byteLength(host.disk.get(key+'.'+host.disk.get(key)));
        if(wxSoak){
            assert.equal(game.warning,'');
            assert.ok(paused);
            assert.equal(host.disk.size,3);
            global.gc?.();
        }
        rounds.push({round,minute,id,stage,replay,paused,seconds:end.now,outcome:end.result.outcome,kills:end.kills,
            ...(wxSoak?{heapBytes:process.memoryUsage().heapUsed,wallMs:Math.round(performance.now())}:{}),
            first,passed,energy:p.energy,amount,balance,itemId,replaced:args.replaceId??null,bag,bytes});
        console.log(target,round,stage,end.result.outcome,passed,balance,p.energy,bytes);
        save(target,{...host.results(),rounds});
    }
    const prior=state(game);
    const restored=await boot();
    assert.deepEqual(state(restored),prior);
    assert.equal(restored.handle('claimAll').accepted,false);
    assert.equal(restored.handle('openShop').accepted,false);
    assert.deepEqual(state(restored),prior);
    assert.ok(rounds.some(r=>r.first)&&rounds.some(r=>r.replay));
    assert.ok(rounds.some(r=>r.replaced));
    const result={...host.results(),rounds,restored:true,final:prior};
    save(target,result);
    return result;
}

function separate(target,api){
    return new Promise((resolve,reject)=>{
        const w=new Worker(new URL(import.meta.url),{workerData:[target,api]});
        w.once('message',resolve);
        w.once('error',reject);
        w.once('exit',code=>reject(Error(target+' exited without results ('+code+')')));
    });
}
if(wxSoak){
    const summary={build:wxBuild.variant,clock:'isolated VM, accelerated play and recovery',complete:false,started:Date.now()};
    save('series',summary);
    const result=await campaign('wechatgame','wx');
    const seconds=result.rounds.reduce((sum,x)=>sum+x.seconds,0);
    assert.ok(seconds>=1800);
    save('series',{...summary,complete:true,finished:Date.now(),seconds,rounds:result.rounds.length,
        restored:result.restored,forcedGc:!!global.gc});
}else if(!isMainThread)parentPort.postMessage(await campaign(...workerData));
else{
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
const summary={build:delivery.folder,started:Date.now(),clock:'2026-12-19T08:00:00+08:00, isolated VM',complete:false};
save('series',summary);
try{
    const [wx,tt]=await Promise.all([separate('wechatgame','wx'),separate('bytedance-mini-game','tt')]);
    assert.deepEqual(tt.rounds,wx.rounds);
    assert.deepEqual(tt.final,wx.final);
    summary.complete=true;
    console.log('PASS 15 rounds on both exports and identical restored state');
}finally{
    summary.finished=Date.now();
    save('series',summary);
}
}
