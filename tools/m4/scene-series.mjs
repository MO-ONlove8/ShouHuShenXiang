// Diagnostic control only. Same stage, seed, inputs and empty inventory. One real Web scene.
// Advance in 0.75 s increments and collect garbage between rounds. Never use for frame timing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';
import {play} from '../../tests/m3/campaign-smoke.mjs';
import delivery from '../m2/delivery.cjs';
import browser from '../m2/play.cjs';

const diagnose=process.argv.includes('--heap');
const audio=process.argv.find(x=>x.startsWith('--audio='))?.slice(8);
if(audio)assert.ok(['burst','single','mute'].includes(audio)&&!diagnose);
assert.ok(delivery.version==='m412'||((diagnose||audio)&&delivery.version==='m414'));
const extended=diagnose||!!audio||process.argv.includes('--extended'),count=audio?3:extended?20:6;
const out=path.resolve(import.meta.dirname,'../../production/qa/evidence',
    audio?'m414-2026-12-19/audio-'+delivery.version+'-'+audio:diagnose?'m414-2026-12-19/heap-'+delivery.version:'m413-2026-12-19/'+(extended?'extended':'control'));
fs.mkdirSync(out,{recursive:true});
const seed=37,step=.75,rounds=[],frames=[];
// Only retain aggregate node self sizes. Do not write Chrome heap contents, strings or objects.
async function breakdown(cdp){
    const chunks=[];
    const add=({chunk})=>chunks.push(chunk);
    cdp.on('HeapProfiler.addHeapSnapshotChunk',add);
    try{await cdp.send('HeapProfiler.takeHeapSnapshot',{reportProgress:false});}
    finally{cdp.off('HeapProfiler.addHeapSnapshotChunk',add);}
    const {snapshot,nodes,strings}=JSON.parse(chunks.join(''));
    const {node_fields:fields,node_types}=snapshot.meta;
    const byType={},objects=Object.create(null),idx=fields.indexOf('self_size'),type=fields.indexOf('type'),name=fields.indexOf('name');
    assert.ok(Math.min(idx,type,name)>=0);
    function inc(table,key,bytes){
        const row=table[key]??(table[key]={count:0,bytes:0});
        row.count++;row.bytes+=bytes;
    }
    for(let i=0;i<nodes.length;i+=fields.length){
        const group=node_types[type][nodes[i+type]],bytes=nodes[i+idx];
        inc(byType,group,bytes);
        if(group==='object')inc(objects,strings[nodes[i+name]],bytes);
    }
    return {byType,objects};
}
let serial=0;
const e=createEngine(seed,'live',{stage:1,identity:()=>String(++serial),clock:()=>Date.now(),
    training:()=>({fire:0,wind:0,water:0,thunder:0,ice:0})});
assert.ok(e.handle('start',{preference:'thunder'}).accepted);
while(!e.battle.session.result&&frames.length<800){
    const ops=[];
    play({frame:()=>e.frame(),handle:(op,args)=>{ops.push([op,args]);return e.handle(op,args);}});
    frames.push(ops);
    e.advance(step);
}
assert.equal(e.frame().result.outcome,'victory');
function census(){
    const {b,cc}=inspectM2,c=b.combat,paths={};
    let nodes=0,visible=0;
    function visit(n,parent){
        const k=parent+'/'+n.name;
        paths[k]=(paths[k]||0)+1;nodes++;if(n.activeInHierarchy)visible++;
        for(const child of n.children)visit(child,k);
    }
    visit(cc.director.getScene(),'');
    const d=cc.director.root.device.memoryStatus;
    return {phase:b.frame.phase,warning:b.local.warning,energy:b.local.profile.energy,battle:!!b.engine.battle,
        held:b.art.held.length,assets:cc.assetManager.assets.count,nodes,visible,paths,
        channels:b.sound.channels.filter(Boolean).length,texture:d.textureSize,buffer:d.bufferSize,
        pools:['ground','army','fx','firePool'].map(k=>c[k].list.length)};
}
await browser.run(async open=>{
    const {p,f,errors}=await open(390,844,1,true,extended?{script:()=>{
        // Independent diagnostic clock only. Advance 30 minutes between starts.
        window.controlTime=Date.parse('2026-12-19T08:00:00+08:00');
        Date.now=()=>window.controlTime;
        window.instances=[];
    }}:undefined);
    const cdp=await p.context().newCDPSession(p);
    const save=()=>fs.writeFileSync(path.join(out,'control.json'),JSON.stringify({build:delivery.folder,seed,step,extended,
        commands:frames.flat().length,steps:frames.length,rounds,errors},null,2)+'\n');
    try{
        if(diagnose){
            await cdp.send('HeapProfiler.enable');
            await f.evaluate(ops=>{window.replay=ops;},frames);
        }
        await f.evaluate(mode=>{
            const {b}=inspectM2;
            if(mode==='mute')b.prefs.audio=false;
            window.stride=mode==='single'?1:6;
            b.send('favor',{god:'thunder'});
            b.update=()=>{};
        },audio);
        for(let round=1;round<=count;round++){
            await f.evaluate(({seed,round})=>{
                const {b}=inspectM2;
                if(window.instances&&round>1){window.controlTime+=1800000;b.local.poll();}
                if(!b.send('selectStage',{stage:1}).accepted)throw Error('stage selection');
                b.local.seed=seed;
                b.send('start');
            },{seed,round});
            const started=await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle',null,{timeout:12000});
            await started.dispose();
            const result=await f.evaluate(async({ops:input,step})=>{
                const {b}=inspectM2;
                const frames=input??window.replay;
                if(window.replay)window.instances.splice(0,Math.max(0,window.instances.length-1));
                window.instances?.push({engine:new WeakRef(b.engine),battle:new WeakRef(b.engine.battle),
                    session:new WeakRef(b.engine.battle.session)});
                for(let i=0;i<frames.length;i++){
                    for(const [op,raw] of frames[i]){
                        const args=raw?{...raw}:raw;
                        // Run-local identifiers differ, but the same seats and cards are chosen.
                        if(op==='choice')args.choiceId=b.frame.choice.id;
                        if(op==='merge'){
                            const units=b.frame.roster.units;
                            args.sourceId=units.find(u=>u.slot===args.sourceSlot).id;
                            args.targetId=units.find(u=>u.slot===args.targetSlot).id;
                        }
                        const r=b.send(op,args);
                        if(!r?.accepted)throw Error(op+' '+r?.reason+' at '+i);
                    }
                    b.engine.advance(step);
                    const next=b.engine.frame();
                    if(next.phase==='result')b.local.complete(next);
                    b.refresh(next,false);
                    if(i%window.stride===0)await new Promise(r=>requestAnimationFrame(r));
                }
                const {result,now,kills,roster,runId}=b.frame;
                return {runId,now,kills,summons:roster.summonCount,outcome:result.outcome};
            },{ops:diagnose?null:frames,step});
            assert.deepEqual([result.now,result.summons,result.kills,result.outcome],
                [e.frame().now,e.frame().roster.summonCount,252,'victory']);
            await f.evaluate(()=>{
                const {b}=inspectM2;
                if(!b.send('shop',{op:'skip',offerId:b.frame.shop.offer.id}).accepted)throw Error('shop');
                if(!b.send('home').accepted)throw Error('home');
                if(b.local.profile.pendingCount)b.send('claimAll');
            });
            await p.waitForTimeout(1600);
            await cdp.send('HeapProfiler.collectGarbage');
            const heap=await cdp.send('Runtime.getHeapUsage');
            if(diagnose&&[1,5,10,15,20].includes(round)){
                const sizes=await breakdown(cdp);
                fs.writeFileSync(path.join(out,'groups-'+round+'.json'),JSON.stringify(sizes,null,2)+'\n');
            }
            const details=await f.evaluate(census);
            if(audio){
                details.audio=await f.evaluate(()=>{
                    const {sound}=inspectM2.b;
                    // Read-only diagnostic for the locked 3.8.8 web export. Never used in game code.
                    return Object.entries({...sound.sources,music:sound.music}).map(([name,src])=>{
                        const player=src._player?._ccprivate$_player;
                        const table=player?._ccprivate$_eventTarget?._callbackTable;
                        const pending=table?Object.keys(table).filter(k=>/^\d+$/.test(k)&&table[k]?.callbackInfos?.some(Boolean)).length:null;
                        return {name,pending,queue:player?._ccprivate$_operationQueue?.length};
                    });
                });
                console.log(audio,details.audio.filter(x=>x.pending!==null).length,details.audio.reduce((s,x)=>s+x.pending,0),details.audio.reduce((s,x)=>s+x.queue,0));
                assert.ok(details.audio.length>0&&details.audio.every(x=>x.pending!==null&&x.queue===0));
                if(audio!=='burst')assert.ok(details.audio.every(x=>x.pending===0),'unreleased audio callback');
            }
            if(extended)details.live=await f.evaluate(n=>Object.fromEntries(
                ['engine','battle','session'].map(k=>[k,window.instances.flatMap((item,i)=>item[k].deref()?[n-window.instances.length+i+1]:[])])),round);
            assert.equal(details.phase,'lobby');
            assert.equal(details.battle,false);
            assert.equal(details.channels,0);
            assert.equal(details.warning,'');
            assert.equal(details.energy,extended?25:30-5*round);
            assert.deepEqual(errors,[]);
            rounds.push({round,result,heap:heap.usedSize,backing:heap.backingStorageSize,...details});
            save();
            console.log(round,details.nodes,details.visible,details.pools,heap.usedSize,details.texture,details.buffer);
        }
        assert.equal(new Set(rounds.map(r=>r.result.runId)).size,count);
        if(diagnose){
            await p.waitForTimeout(5000);
            await cdp.send('HeapProfiler.collectGarbage');
            fs.writeFileSync(path.join(out,'idle.json'),JSON.stringify(await cdp.send('Runtime.getHeapUsage'))+'\n');
            for(const r of rounds)assert.deepEqual(r.live,{engine:[r.round],battle:[],session:[]});
        }
        if(extended)assert.deepEqual(rounds.at(-1).live,{engine:[count],battle:[],session:[]});
        assert.deepEqual(rounds.at(-1).paths,rounds.at(-2).paths);
        assert.equal(rounds.at(-1).held,rounds[0].held);
        assert.equal(rounds.at(-1).assets,rounds[0].assets);
        assert.ok(rounds.at(-1).heap<rounds[0].heap*1.2,'diagnostic heap growth >=20%');
        console.log('PASS',count,'controlled replays');
    }finally{save();}
});
