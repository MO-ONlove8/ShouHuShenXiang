// Desktop telemetry only. No game time control, save injection or simulated ad rewards.
// node tools/m4/endurance.mjs [--pilot]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import browser from '../m2/play.cjs';
import delivery from '../m2/delivery.cjs';
import {play} from '../../tests/m3/campaign-smoke.mjs';

const pilot=process.argv.includes('--pilot');
assert.equal(delivery.version,'m412');
const out=path.resolve(import.meta.dirname,'../../production/qa/evidence/m413-2026-12-19',pilot?'pilot':'web');
fs.mkdirSync(out,{recursive:true});
const log=path.join(out,'timeline.jsonl');
assert.ok(pilot||!fs.existsSync(log),'Preserve the previous run before starting another one');
fs.writeFileSync(log,'');
const emit=row=>fs.appendFileSync(log,JSON.stringify(row)+'\n');
const entry=path.join(delivery.directory,delivery.demo);

// Drain after-draw records to Node every 750 ms. Never retain a game object or prior engine.
function attach(){
    const {b,cc}=inspectM2,dev=cc.director.root.device,gl=dev.gl||dev._gl;
    b.local.seed=37;
    const t=window.endurance={rows:[],last:null,id:null,overflows:0};
    cc.director.on(cc.Director.EVENT_AFTER_DRAW,()=>{
        const now=performance.now(),f=b.frame;
        if(f?.phase!=='battle'||b.suspended||f.runId!==t.id){
            t.id=f?.runId;t.last=null;
        }
        if(f?.phase!=='battle'||b.suspended)return;
        if(t.last!==null){
            if(t.rows.length<1800)t.rows.push([Math.round(now),Math.round((now-t.last)*100)/100,
                f.wave.index,f.enemies.length,f.roster.units.length,dev.numDrawCalls,Math.round(f.now*100)]);
            else t.overflows++;
        }
        t.last=now;
    });
    const ext=gl?.getExtension('WEBGL_debug_renderer_info');
    return {fps:cc.game.frameRate,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null};
}
function inspect(){
    const {cc,b}=inspectM2,g=b.local,p=g.profile,c=b.combat,m=cc.director.root.device.memoryStatus;
    let nodes=0,visible=0;
    function visit(n){nodes++;if(n.activeInHierarchy)visible++;for(const sub of n.children)visit(sub);}
    visit(cc.director.getScene());
    const transient={};
    for(const key of ['flames','effects','units','motions','struck','poses','changed','swings','steps']){
        transient[key]=c[key]?.size??c[key]?.length??null;
    }
    const key='tide.campaign.m3.v1';
    return {epoch:Date.now(),phase:b.frame.phase,now:b.frame.now,stage:p.stage,energy:p.energy,
        passed:p.passed,warning:g.warning,active:!!p.active,battle:!!g.engine.battle,field:b.field.active,
        records:p.snapshot().records.length,saveBytes:new Blob([localStorage.getItem(key+'.'+localStorage.getItem(key))||'']).size,
        nodes,visible,held:b.art.held?.length,assets:cc.assetManager.assets.count,texture:m.textureSize,buffer:m.bufferSize,
        pools:['ground','army','fx','firePool'].map(k=>c[k].list.length),transient,
        channels:b.sound?.channels?.filter(Boolean).length??null,overflow:window.endurance?.overflows??0};
}
function progress(){
    const g=inspectM2.b.local;
    return {profile:g.profile.snapshot(),inventory:g.engine.market.snapshot().shop.inventory,warning:g.warning};
}
function pulse(){
    const {b}=inspectM2,f=b.frame,t=window.endurance;
    const packet={rows:t.rows,phase:f.phase,run:f.runId,now:f.now,wave:f.wave.index,warning:b.local.warning};
    t.rows=[];
    if(f.phase==='battle'){
        const {pendingChoices,coins,roster}=f;
        packet.state={pendingChoices,coins,roster:{capacity:roster.capacity,nextCost:roster.nextCost,
            units:roster.units.map(({id,tier,slot,god})=>({id,tier,slot,god}))}};
        if(pendingChoices){
            const r=b.send('openChoices');
            if(!r?.accepted)throw Error('openChoices '+r?.reason);
            packet.choice=r.frame.choice;
        }
    }else if(f.phase==='result'){
        packet.result={outcome:f.result.outcome,kills:f.kills,reward:b.local.reward,summons:f.roster.summonCount,
            defeatReward:f.defeatReward,shop:f.shop};
    }
    return packet;
}
await browser.run(async open=>{
    const {p,f,errors}=await open(390,844,1,true);
    p.setDefaultTimeout(15000);
    const cdp=await p.context().newCDPSession(p);
    const info=await cdp.send('Browser.getVersion');
    const report={build:delivery.folder,started:new Date().toISOString(),pilot,
        hash:createHash('sha256').update(fs.readFileSync(entry)).digest('hex'),
        browser:info.product,env:await f.evaluate(attach),rounds:[],errors,issues:[]};
    const save=()=>fs.writeFileSync(path.join(out,'session.json'),JSON.stringify(report,null,2)+'\n');
    const issue=(ok,why)=>{if(!ok){console.error(why);report.issues.push(why);save();}};
    const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await wait(140);};
    const shot=name=>p.screenshot({path:path.join(out,name+'.png')});
    const send=(op,args)=>f.evaluate(([op,args])=>{
        const r=inspectM2.b.send(op,args);
        return {ok:r?.accepted,reason:r?.reason,amount:r?.amount};
    },[op,args]);
    let origin=performance.now(),round=0,next=0,checkpoint=0;
    const elapsed=()=>Math.round(performance.now()-origin);
    async function sample(tag){
        const d=await f.evaluate(inspect),heap=await cdp.send('Runtime.getHeapUsage');
        emit({ms:elapsed(),round,tag,heap:heap.usedSize,total:heap.totalSize,backing:heap.backingStorageSize,...d});
        assert.equal(d.warning,'');assert.equal(d.overflow,0);assert.deepEqual(errors,[]);
        if(tag==='home'){
            issue(!d.active&&!d.battle&&!d.field&&!Object.values(d.transient).some(Boolean),'retained battle state '+round);
        }
        if(elapsed()>=checkpoint){
            console.log('Checkpoint',Math.round(elapsed()/1000),round,d.phase,d.now,d.energy,d.nodes);
            checkpoint+=60000;save();
        }
        return d;
    }
    async function monitor(){
        if(elapsed()>=next){await sample('periodic');next=elapsed()+4500;}
        assert.ok(elapsed()<45*60000,'45 minute runtime watchdog');
    }
    const guard=setTimeout(()=>{console.error('wall clock watchdog');void p.close();},46*60000);
    try{
        await sample('fresh');await shot('fresh');
        assert.ok((await send('favor',{god:'thunder'})).ok);
        const ids=new Set();
        for(round=1;round<=7;round++){
            const before=await f.evaluate(progress);
            assert.equal(before.profile.active,null);
            if(before.profile.energy<5){
                assert.equal(round,7);
                const denied=await send('start');
                report.denied=denied;
                if(!denied.ok){
                    issue((await f.evaluate(progress)).profile.energy===before.profile.energy,'debit on refusal');
                    await shot('empty');
                    while(await f.evaluate(()=>inspectM2.b.local.profile.energy<5)){await wait(1000);await monitor();}
                }
            }
            if(await f.evaluate(()=>inspectM2.b.frame.phase==='lobby'))await tap(190,690);
            await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
            if(round===1){origin=performance.now();checkpoint=0;next=0;}
            const start=await f.evaluate(progress),id=start.profile.active.runId;
            assert.ok(!ids.has(id));ids.add(id);
            const row={round,id,at:elapsed(),stage:start.profile.stage,start,ops:{},frames:0};
            report.rounds.push(row);save();
            await sample('start');
            await tap(334,580);
            issue(await f.evaluate(()=>inspectM2.b.frame.roster.units.length===1),'summon tap '+round);
            let prev=-1,lastMove=performance.now(),captured=false,packet;
            for(;;){
                const begin=performance.now();
                packet=await f.evaluate(pulse);
                const {phase,now,run,wave,rows,state,choice}=packet;
                emit({ms:elapsed(),round,tag:'frames',phase,now,run,rows});
                row.frames+=rows.length;
                assert.equal(run,id);assert.equal(packet.warning,'');
                if(phase==='result')break;
                assert.equal(phase,'battle');
                if(now!==prev){prev=now;lastMove=begin;}
                assert.ok(begin-lastMove<12000,'battle clock stalled');
                const commands=[];
                play({frame:()=>state,handle(op,args){
                    if(op!=='openChoices')commands.push([op,args]);
                    row.ops[op]=(row.ops[op]||0)+1;
                    return {accepted:true,frame:{choice}};
                }});
                if(commands.length)await f.evaluate(commands=>{
                    for(const [op,args] of commands){
                        const r=inspectM2.b.send(op,args);
                        if(!r?.accepted)throw Error(op+' '+r?.reason);
                    }
                },commands);
                if(wave===5&&!captured&&now>=235){captured=true;await shot('wave5-'+round);}
                await monitor();
                if(pilot&&elapsed()>22000){await shot('pilot');report.pilotDone=true;return;}
                await wait(Math.max(0,750-(performance.now()-begin)));
            }
            row.end=elapsed();row.seconds=packet.now;
            const {shop,...result}=packet.result;row.result=result;
            await sample('result');await shot('result-'+round);
            if(shop.offer){
                const offer=shop.offer,itemId=offer.counter[0],kind=shop.items.find(i=>i.id===itemId).kind;
                const inventory=shop.inventory[kind],limit=kind==='active'?2:4;
                const args={op:'claim',offerId:offer.id,itemId};
                if(inventory.length>=limit)args.replaceId=inventory[0];
                row.item=args;
                const r=await send('shop',args);
                issue(r.ok,'counter '+round+' '+r.reason);
                if(r.ok)issue(!(await send('shop',args)).ok,'duplicate item '+round);
            }
            assert.ok((await send('home')).ok);
            if(await f.evaluate(()=>inspectM2.b.local.profile.pendingCount>0)){
                row.claim=await send('claimAll');
                issue(row.claim.ok&&!(await send('claimAll')).ok,'claim '+round);
            }
            row.home=await f.evaluate(progress);
            issue(row.home.profile.records.length===round,'record count '+round);
            await sample('return');
            for(let i=0;i<30;i++){await wait(1000);await sample('home');}
            await shot('home-'+round);
            console.log('Completed',round,elapsed(),result.outcome,result.kills,row.home.profile.energy);
            save();
        }
        round=7;
        report.elapsedMs=elapsed();assert.ok(report.elapsedMs>=1800000);
        report.beforeReload=await f.evaluate(progress);
        await cdp.send('HeapProfiler.collectGarbage');
        await sample('diagnostic-gc');
        const ready=p.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:25000});
        await p.reload();await ready;
        const last=p.frames().at(-1);
        await last.evaluate(async()=>{
            const cc=await System.import('cc');
            const b=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle;
            window.inspectM2={b,cc};
        });
        report.restored=await last.evaluate(progress);
        await shot('reload');
        assert.deepEqual(report.restored,report.beforeReload);
        assert.equal(await last.evaluate(()=>inspectM2.b.send('claimAll').accepted),false);
        assert.deepEqual(await last.evaluate(progress),report.restored);
        assert.deepEqual(errors,[]);assert.deepEqual(report.issues,[]);
        report.complete=true;
        console.log('PASS',report.elapsedMs,'ms, 7 rounds and persisted reload');
    }catch(error){
        report.failure=String(error);await shot('failure').catch(()=>{});throw error;
    }finally{clearTimeout(guard);save();}
});
