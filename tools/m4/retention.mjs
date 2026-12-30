// node tools/m4/retention.mjs [--gc] — one offline M4-06 Web tab for all five rounds.
// Cocos accounts for graphics resources, not all process, driver or GPU memory.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import browser from '../m2/play.cjs';
import delivery from '../m2/delivery.cjs';

assert.ok(delivery.localOnly && ['m406','m408','m409','m410','m411','m412','m414'].includes(delivery.version));
const gc=process.argv.includes('--gc');
assert.ok(process.argv.slice(2).every(arg=>arg==='--gc'));
const out=path.resolve(import.meta.dirname,'../../production/qa/evidence',delivery.compact?delivery.folder:'m407-2026-12-19','retention');
const demo=path.join(delivery.directory,delivery.demo);
const MiB=2**20, seed=37;
const rows=[], rounds=[];
function median(values){
    if(values.some(v=>!Number.isFinite(v)))return null;
    return [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
}
const fields=['heapUsed','heapTotal','embedderHeap','backingStorage','textureSize','bufferSize',
    'nodes','activeNodes','assets','held','ground','army','fx','firePool'];
const pick=(list,stat)=>Object.fromEntries(fields.map(key=>[key,stat(list.map(r=>r[key]))]));
const delta=(a,b)=>Object.fromEntries(fields.map(key=>[key,
    Number.isFinite(a[key])&&Number.isFinite(b[key])?b[key]-a[key]:null]));

await browser.run(async open=>{
    fs.mkdirSync(out,{recursive:true});
    const {p,f,errors}=await open(390,844,1,true);
    const client=await p.context().newCDPSession(p);
    const info=await client.send('Browser.getVersion');
    const epoch=performance.now();
    const file=path.join(out,gc?'samples-gc.json':'samples.json');
    const report={
        build:delivery.folder,htmlSha256:createHash('sha256').update(fs.readFileSync(demo)).digest('hex'),
        browser:info.product,v8:info.jsVersion,viewport:[390,844],dpr:1,offline:true,
        method:'One tab and one scene. Seed starts at 37. Normal speed, 2 summons, 6s combat, manual exit, 30s home. '+
            (gc?'Separate diagnostic. CDP HeapProfiler.collectGarbage once after baseline and each completed home series, then one immediate sample.':'No forced GC.'),
        units:'Bytes and counts. CDP Runtime.getHeapUsage for the page isolate. Cocos device.memoryStatus accounting. Fields not additive.',
        mobile_process_memory:'NOT ASSESSED — NO DATA',rows,rounds,errors
    };
    const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
    const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await wait(115);};
    const phase=name=>f.waitForFunction(x=>inspectM2.b.frame.phase===x,name,{timeout:10000});
    const sample=async(round,point,second=0,anchor=epoch)=>{
        const at=performance.now();
        const heap=await client.send('Runtime.getHeapUsage');
        const details=await f.evaluate(()=>{
            const {cc,b}=inspectM2,scene=cc.director.getScene(),mem=cc.director.root.device?.memoryStatus;
            let nodes=0,activeNodes=0;
            function visit(node){nodes++;if(node.activeInHierarchy)activeNodes++;for(const c of node.children)visit(c);}
            visit(scene);
            const {phase,now,runId,roster}=b.frame,profile=b.local.profile;
            return {
                phase,runId:runId??null,seconds:now??null,energy:profile.energy,units:roster?.units?.length??0,
                stage:profile.stage,balance:profile.balance,warning:b.local.warning,
                nodes,activeNodes,assets:cc.assetManager.assets?.count??null,held:b.art.held?.length??null,
                textureSize:mem?.textureSize??null,bufferSize:mem?.bufferSize??null,
                ground:b.combat.ground.list.length,army:b.combat.army.list.length,
                fx:b.combat.fx.list.length,firePool:b.combat.firePool.list.length
            };
        });
        const row={round,point,second,atMs:Math.round(at-epoch),sinceAnchorMs:Math.round(at-anchor),
            heapUsed:heap.usedSize,heapTotal:heap.totalSize,embedderHeap:heap.embedderHeapUsedSize??null,
            backingStorage:heap.backingStorageSize??null,...details};
        rows.push(row);
        assert.equal(row.stage,1);assert.equal(row.balance,0);assert.equal(row.warning,'');
        assert.equal(row.energy,30-round*5);
        assert.deepEqual(errors,[]);
        return row;
    };
    async function series(round,point,seconds,expected){
        const start=performance.now(),list=[];
        for(let s=1;s<=seconds;s++){
            await wait(Math.max(0,Math.ceil(start+1000*s-performance.now())));
            const row=await sample(round,point,s,start);
            assert.equal(row.phase,expected);
            list.push(row);
        }
        return list;
    }
    async function afterGc(round){
        await client.send('HeapProfiler.collectGarbage');
        const row=await sample(round,'after-gc');
        assert.equal(row.phase,'lobby');
        // Keep counts only. The page and the CDP client hold no additional Node references.
        const paths=await f.evaluate(()=>{
            const counts={};
            function visit(node,parent){
                const key=parent+'/'+node.name;
                counts[key]=(counts[key]||0)+1;
                for(const child of node.children)visit(child,key);
            }
            visit(inspectM2.cc.director.getScene(),'');
            return counts;
        });
        assert.equal(Object.values(paths).reduce((sum,n)=>sum+n,0),row.nodes);
        return {values:pick([row],median),paths};
    }
    try{
        await f.evaluate(s=>{inspectM2.b.local.seed=s;},seed);
        const initial=await sample(0,'home-ready');
        assert.equal(initial.phase,'lobby');
        await series(0,'baseline',5,'lobby');
        report.baseline=pick(rows.slice(-5),median);
        if(gc)report.baselineAfterGc=await afterGc(0);
        save();
        console.log('Baseline',report.baseline);
        for(let i=1;i<=5;i++){
            await tap(190,690);await phase('battle');
            const start=await sample(i,'start');
            await tap(334,580);await tap(334,580);
            await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===2,null,{timeout:4000});
            const battle=await series(i,'combat',6,'battle');
            assert.ok(battle.at(-1).seconds>5);
            await tap(27,42);await phase('paused');
            await sample(i,'pause');
            await tap(111,616);
            assert.equal(await f.evaluate(()=>inspectM2.b.panels.overlay),'leave');
            await tap(279,492);await phase('lobby');
            await sample(i,'return');
            console.log('Returned',i,'run',start.runId);
            const idle=await series(i,'home',30,'lobby');
            const tail=idle.slice(-5);
            const result={round:i,runId:start.runId,lastFiveMedian:pick(tail,median),
                lastFiveUsed:tail.map(x=>x.heapUsed),maxTimingDeviationMs:Math.max(...idle.map(x=>Math.abs(x.sinceAnchorMs-1000*x.second)))};
            if(gc)result.afterGc=await afterGc(i);
            rounds.push(result);
            save();
            console.log('Round',i,'median',result.lastFiveMedian);
        }
        assert.equal(new Set(rounds.map(r=>r.runId)).size,5);
        report.lastMinusFirst=delta(rounds[0].lastFiveMedian,rounds.at(-1).lastFiveMedian);
        if(gc){
            const first=rounds[0].afterGc,last=rounds.at(-1).afterGc;
            report.afterGcLastMinusFirst=delta(first.values,last.values);
            report.afterGcChangedPaths={};
            for(const name of new Set([...Object.keys(first.paths),...Object.keys(last.paths)])){
                const d=(last.paths[name]??0)-(first.paths[name]??0);
                if(d)report.afterGcChangedPaths[name]=d;
            }
            console.log('GC comparison',report.afterGcLastMinusFirst,report.afterGcChangedPaths);
        }
        report.observedMaxima=pick(rows,vs=>vs.every(Number.isFinite)?Math.max(...vs):null);
        report.jsHeapDeltaMiB=report.lastMinusFirst.heapUsed/MiB;
        report.screenOnly='T1 10 MiB growth reference applies to comparable host memory. Partial metrics cannot establish a pass.';
        report.status='OBSERVED';
        console.log('OBSERVED',report.lastMinusFirst);
    }finally{
        save();
        await client.detach();
    }
});
