// Verify a completed run. --progress is read-only and never signs off on a partial run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import delivery from '../m2/delivery.cjs';

const out=path.resolve(import.meta.dirname,'../../production/qa/evidence/m413-2026-12-19');
const read=name=>fs.readFileSync(path.join(out,name),'utf8');
const session=JSON.parse(read('web/session.json'));
const interim=process.argv.includes('--progress');
const packets=read('web/timeline.jsonl').split('\n').slice(0,-1).map(x=>JSON.parse(x));
const samples=packets.filter(s=>s.tag!=='frames'),data=packets.filter(s=>s.tag==='frames');
const key=items=>items.slice().sort((a,b)=>a-b);
const percentile=(sorted,p)=>sorted[Math.ceil(p*sorted.length)-1];
const median=items=>percentile(key(items),.5);
const round2=n=>Math.round(n*100)/100;
const mib=n=>round2(n/1048576);
const stats=rows=>{
    if(!rows.length)return null;
    const gaps=key(rows.map(r=>r[1])),draws=key(rows.map(r=>r[5]));
    const avg=gaps.reduce((a,b)=>a+b,0)/gaps.length;
    const peak=rows.reduce((a,b)=>a[1]>b[1]?a:b);
    return {n:gaps.length,avg:round2(avg),callbacksPerSec:round2(1000/avg),
        p50:percentile(gaps,.5),p95:percentile(gaps,.95),p99:percentile(gaps,.99),
        max:gaps.at(-1),maxAt:{wave:peak[2],seconds:peak[6]/100,enemies:peak[3],units:peak[4]},
        over50:gaps.filter(n=>n>50).length,over100:gaps.filter(n=>n>100).length,
        draws95:percentile(draws,.95),drawsMax:draws.at(-1),
        peakEnemies:rows.reduce((n,r)=>Math.max(n,r[3]),0),peakUnits:rows.reduce((n,r)=>Math.max(n,r[4]),0)};
};
function memory(rows){
    if(!rows.length)return null;
    const mid=k=>median(rows.map(s=>s[k]));
    return {samples:rows.length,heapMiB:mib(mid('heap')),totalMiB:mib(mid('total')),backingMiB:mib(mid('backing')),
        textureMiB:mib(mid('texture')),bufferMiB:mib(mid('buffer')),nodes:mid('nodes'),visible:mid('visible'),
        held:mid('held'),assets:mid('assets'),saveBytes:mid('saveBytes'),channels:mid('channels'),records:mid('records'),
        pools:rows.at(-1).pools};
}
const report={build:session.build,hash:session.hash,started:session.started,elapsedMs:session.elapsedMs,
    env:session.env,browser:session.browser,completed:session.complete??false,
    baseline:memory(samples.filter(s=>s.tag==='fresh')),all:stats(data.flatMap(s=>s.rows)),
    firstAfterPoll:stats(data.flatMap(s=>s.rows.slice(0,1))),
    otherIntervals:stats(data.flatMap(s=>s.rows.slice(1))),
    first30s:stats(data.filter(s=>s.round===1).flatMap(s=>s.rows).filter(r=>r[6]<3000)),
    fifth:stats(data.flatMap(s=>s.rows).filter(r=>r[2]===5)),samples:samples.length,
    peakMiB:Object.fromEntries(['heap','total','texture','buffer','backing'].map(k=>[k,mib(Math.max(...samples.map(s=>s[k])))])),
    postGc:memory(samples.filter(s=>s.tag==='diagnostic-gc')),checkpoints:[],rounds:[],flags:[]};
for(const minute of [0,10,20,30]){
    const ms=minute*60000;
    const x=samples.find(s=>s.ms>=ms&&s.round>0);
    if(!x)continue;
    report.checkpoints.push({minute,ms:x.ms,phase:x.phase,round:x.round,energy:x.energy,...memory([x])});
}
let passed=0,balance=0;
for(const r of session.rounds){
    const rows=data.filter(s=>s.round===r.round).flatMap(s=>s.rows);
    const homes=samples.filter(s=>s.round===r.round&&s.tag==='home');
    const part={round:r.round,stage:r.stage,outcome:r.result?.outcome,kills:r.result?.kills,seconds:r.seconds,
        stats:stats(rows),fifth:stats(rows.filter(r=>r[2]===5)),
        dense:stats(rows.filter(r=>r[2]===5&&r[3]>=20)),
        waves:Array.from({length:5},(_,i)=>stats(rows.filter(r=>r[2]===i+1))),
        home:memory(homes.slice(-5)),homeCount:homes.length,ops:r.ops};
    report.rounds.push(part);
    if(interim)continue;
    assert.equal(rows.length,r.frames);
    assert.ok(rows.length>1000&&rows.every(a=>a.length===7&&a.every(Number.isFinite)));
    assert.equal(homes.length,30);
    assert.ok(homes.at(-1).ms-r.end>=30000);
    assert.ok(homes.every(h=>h.channels===0&&h.phase==='lobby'&&!h.active&&!h.battle&&!h.field&&
        Object.values(h.transient).every(v=>v===0)));
    assert.ok(data.filter(s=>s.round===r.round).every(s=>s.run===r.id));
    const start=r.start.profile,end=r.home.profile;
    assert.equal(start.stage,passed+1);
    assert.equal(start.active.runId,r.id);
    // Check elapsed wall time independently of the saved regeneration timestamp.
    // UI polling can lag the six-minute boundary by half a second.
    const firstDebit=session.rounds[0].start.profile.recoveryAt;
    for(const s of samples.filter(s=>s.round===r.round)){
        const t=s.epoch-firstDebit;
        // The next round number is already assigned while waiting at home for energy.
        const debits=s.ms<r.at?r.round-1:r.round;
        const expected=ms=>30-debits*5+Math.floor(Math.max(0,ms)/360000);
        assert.ok(s.energy>=expected(t-750)&&s.energy<=expected(t),JSON.stringify([r.round,s.ms,s.energy,t]));
    }
    assert.equal(start.energy,30-5*r.round+Math.floor((start.recoveryAt-session.rounds[0].start.profile.recoveryAt)/360000));
    assert.equal(start.balance,balance);
    assert.equal(end.active,null);
    assert.equal(end.preference,'thunder');
    assert.equal(end.energy,30-5*r.round+Math.floor((end.recoveryAt-session.rounds[0].start.profile.recoveryAt)/360000));
    if(r.round>1)assert.deepEqual(r.start.inventory,session.rounds[r.round-2].home.inventory);
    const slots=Object.values(r.home.inventory).flat();
    const retained=Object.values(r.start.inventory).flat().filter(id=>id!==r.item.replaceId);
    assert.deepEqual(slots.slice().sort(),[...retained,r.item.itemId].sort());
    assert.ok(slots.includes(r.item.itemId)&&!slots.includes(r.item.replaceId));
    assert.equal(new Set(slots).size,slots.length);
    assert.ok(r.home.inventory.active.length<=2&&r.home.inventory.passive.length<=4);
    if(part.outcome==='victory'){
        assert.equal(part.kills,252);passed++;
        assert.equal(r.claim.amount,50);balance+=50;
    }else{
        assert.equal(part.outcome,'defeat');
        if(r.result.defeatReward>0)balance+=Math.max(1,Math.floor(50*part.kills/1008));
    }
    assert.deepEqual([end.stage,end.passed,end.through,end.balance],[passed+1,passed,passed,balance]);
    assert.deepEqual(end.records.map(v=>v[0]),session.rounds.slice(0,r.round).map(row=>row.id));
    if(part.stats.over100)report.flags.push('round '+r.round+' gap >100 ms');
    if(part.fifth?.p95>=25)report.flags.push('round '+r.round+' full wave 5 p95 >=25 ms');
    if(part.fifth?.draws95>100)report.flags.push('round '+r.round+' full wave 5 draws p95 >100');
}
if(interim){
    console.log('IN PROGRESS',packets.at(-1).ms,report.all?.n,session.failure||session.issues);
    for(const r of report.rounds)console.log(r.round,r.outcome,r.stats?.p95,r.stats?.max,r.fifth?.p95,
        r.home?.heapMiB,r.home?.textureMiB,r.home?.nodes,r.home?.saveBytes);
}else{
    assert.equal(session.complete,true);
    assert.equal(session.rounds.length,7);
    if(session.denied)assert.equal(session.denied.ok,false);
    assert.ok(session.elapsedMs>=1800000);
    assert.equal(report.checkpoints.length,4);
    assert.equal(delivery.folder,session.build);
    assert.equal(session.hash,createHash('sha256').update(fs.readFileSync(path.join(delivery.directory,delivery.demo))).digest('hex'));
    assert.deepEqual(session.errors,[]);assert.deepEqual(session.issues,[]);
    assert.deepEqual(session.restored,session.beforeReload);
    assert.equal(new Set(session.rounds.map(r=>r.id)).size,7);
    assert.ok(samples.every(s=>s.warning===''&&s.overflow===0&&s.saveBytes>0));
    assert.ok(report.all.max<1000,'one-second battle freeze');
    const host=JSON.parse(read('series.json'));
    assert.ok(host.complete);
    const wx=JSON.parse(read('wechatgame.json')),tt=JSON.parse(read('bytedance-mini-game.json'));
    assert.deepEqual(wx.rounds,tt.rounds);
    assert.deepEqual(wx.final,tt.final);
    for(const bundle of [wx,tt]){
        assert.ok(bundle.restored);
        assert.equal(bundle.rounds.length,15);
        assert.deepEqual(bundle.calls,[]);
        assert.equal(bundle.launches,2);
        assert.equal(bundle.final.market.history.length,0);
        assert.equal(bundle.final.market.shop.queue.length,0);
        assert.deepEqual(bundle.final.market.shop.settlements,bundle.rounds.map(r=>r.id));
    }
    const size=o=>Buffer.byteLength(JSON.stringify(o));
    const delta=list=>size(list)-size(list.slice(0,1));
    const last=wx.rounds.at(-1),first=wx.rounds[0];
    const {profile,market:{shop}}=wx.final;
    assert.equal(size({version:1,...wx.final}),last.bytes);
    const initial={active:first.bag.filter(id=>id.startsWith('A')),passive:first.bag.filter(id=>id.startsWith('P'))};
    const growth=last.bytes-first.bytes,records=delta(profile.records),settlements=delta(shop.settlements);
    const inventory=size(shop.inventory)-size(initial);
    report.host={starts:wx.rounds.length,paused:wx.rounds.filter(r=>r.paused).length,
        replacements:wx.rounds.filter(r=>r.replaced).length,passed:last.passed,balance:last.balance,
        slotBytes:{first:first.bytes,last:last.bytes,growth,records,settlements,inventory,other:growth-records-settlements-inventory}};
    report.otherWork={fromMs:host.started-samples[1].epoch,toMs:host.finished-samples[1].epoch};
    for(const part of report.rounds){
        const r=session.rounds[part.round-1];
        part.concurrent=r.end>=report.otherWork.fromMs&&r.at<=report.otherWork.toMs;
    }
    fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(report,null,2)+'\n');
    console.log('Verified',report.elapsedMs,report.all,report.flags);
}
