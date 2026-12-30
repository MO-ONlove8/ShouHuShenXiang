// Observe one normal-speed offline battle. Never replace the game clock or alter audio playback.
import {play} from '../../tests/m3/campaign-smoke.mjs';
import browser from '../m2/play.cjs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const prod=path.resolve(import.meta.dirname,'../../production');
const entry=path.join(prod,'technical/m416-2026-12-20/守护神像-M4-RC1.html');
const out=path.join(prod,'qa/evidence/m416-2026-12-20/realtime');
fs.mkdirSync(out,{recursive:true});
const report={hash:createHash('sha256').update(fs.readFileSync(entry)).digest('hex'),seed:37,observations:[],complete:false};
const save=()=>fs.writeFileSync(path.join(out,'audio.json'),JSON.stringify(report,null,2)+'\n');
function measure(){
    const {b}=inspectM2,{sound,frame:f}=b;
    const sources=Object.values({...sound.sources,music:sound.music});
    let pending=0,queue=0,playing=0;
    for(const src of sources){
        // Diagnostics only. Same Cocos 3.8.8 read-only fields as scene-series.mjs.
        const player=src._player?._ccprivate$_player,table=player?._ccprivate$_eventTarget?._callbackTable;
        if(!table||!player._ccprivate$_operationQueue)throw Error('Missing audio diagnostics');
        pending+=Object.keys(table).filter(k=>/^\d+$/.test(k)&&table[k]?.callbackInfos?.some(Boolean)).length;
        queue+=player._ccprivate$_operationQueue.length;
        if(src!==sound.music&&src.playing)playing++;
    }
    return {phase:f.phase,time:f.now??null,wave:f.wave?.index??null,players:sources.length,playing,pending,queue,
        enabled:sound.enabled,music:sound.music.playing,channels:sound.channels.filter(Boolean).length,warning:b.local.warning};
}
await browser.run(async open=>{
    const {p,f,errors}=await open(390,844,1,true);
    report.errors=errors;
    const watch=setTimeout(()=>void p.close(),420000);
    try{
        await f.evaluate(()=>{const {b}=inspectM2;b.local.seed=37;b.send('favor',{god:'thunder'});});
        await p.touchscreen.tap(190,690);
        await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle'&&!!inspectM2.b.sound.music.clip,null,{timeout:16000});
        await p.touchscreen.tap(334,580);
        const start=performance.now();
        let next=0;
        for(;;){
            const {phase,time,state,choice}=await f.evaluate(()=>{
                const {b}=inspectM2,{phase,now,pendingChoices,roster,coins}=b.frame;
                if(phase!=='battle')return {phase,time:now};
                const {capacity,nextCost,units}=roster;
                return {phase,time:now,state:{pendingChoices,coins,roster:{capacity,nextCost,
                    units:units.map(({id,tier,god,slot})=>({id,tier,god,slot}))}},
                    choice:pendingChoices?b.send('openChoices').frame.choice:null};
            });
            if(time>=next||phase==='result'){
                const sample=await f.evaluate(measure);
                report.observations.push(sample);save();
                console.log(sample.phase,sample.wave,sample.time,sample.pending,sample.queue);
                if(next===240)await p.screenshot({path:path.join(out,'late.png')});
                next+=10;
            }
            if(phase==='result')break;
            assert.equal(phase,'battle');
            const ops=[];
            play({frame:()=>state,handle:(op,args)=>{
                if(op!=='openChoices')ops.push([op,args]);
                return {accepted:true,frame:{choice}};
            }});
            if(ops.length)await f.evaluate(ops=>{
                for(const [op,args] of ops)if(!inspectM2.b.send(op,args).accepted)throw Error(op);
            },ops);
            await p.waitForTimeout(750);
        }
        report.wallSeconds=(performance.now()-start)/1000;
        report.end=await f.evaluate(()=>{
            const {b}=inspectM2,{result,now,kills,shop}=b.frame;
            if(shop?.offer&&!b.send('shop',{op:'skip',offerId:shop.offer.id}).accepted)throw Error('shop');
            if(!b.send('home').accepted)throw Error('home');
            return {outcome:result.outcome,now,kills};
        });
        await p.waitForTimeout(5000);
        report.home=await f.evaluate(measure);
        const a=report.observations;
        assert.ok(a.some(x=>x.wave===5)&&a.some(x=>x.music&&x.enabled)&&a.some(x=>x.playing>0));
        assert.ok(a.every(x=>x.warning===''&&x.players===45));
        assert.deepEqual(errors,[]);
        assert.deepEqual([report.home.phase,report.home.queue,report.home.pending,report.home.channels,report.home.playing],['lobby',0,0,0,0]);
        report.complete=true;console.log('PASS normal speed',report.end,report.home);
    }finally{clearTimeout(watch);save();}
},false,pathToFileURL(entry).href);

