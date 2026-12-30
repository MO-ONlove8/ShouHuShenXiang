// Node 24 • node tools/m3/benchmark.mjs [stage]
// Reproducible local diagnostic, not a production load test. No account access.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {performance} from 'node:perf_hooks';
import {play} from '../../tests/m3/campaign-smoke.mjs';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as server from '../../src/server/ReplayCore.mjs';
import {ReplayCache} from '../../src/server/progress.mjs';
import {verify} from '../../src/server/replay.mjs';
import limits from '../../data/m3_service.json' with {type:'json'};

const run={runId:'bench',seed:37,stage:Number(process.argv[2]??1),rules:client.rulesVersion,
    preference:'thunder',started:Date.parse('2026-12-16T12:00:00+08:00'),
    counts:{wind:0,thunder:0,fire:0,ice:0,water:0}};
function start(module){
    assert.equal(module.rulesVersion,run.rules);
    let serial=0;
    const e=module.createEngine(run.seed,'live',{stage:run.stage,clock:()=>run.started,externalAds:true,
        identity:()=>serial++?run.runId+'-'+serial:run.runId,training:()=>run.counts});
    assert.ok(e.handle('start',{preference:run.preference}).accepted);
    return e;
}
// Generate the same accepted no-ad input stream once, outside the measurements.
function record(){
    const e=start(server),events=[];
    const driver={frame:()=>e.frame(),handle:(op,payload={})=>{
        events.push([e.battle.session.now,op,payload]);
        return e.handle(op,payload);
    }};
    while(!e.battle.session.result&&e.battle.session.now<600){play(driver);e.advance(.75);}
    assert.ok(e.battle.session.result);
    return {events,end:e.battle.session.now};
}
const request=record();
const now=run.started+Math.ceil(request.end*1000);
console.log(JSON.stringify({node:process.version,stage:run.stage,seed:run.seed,end:request.end,events:request.events.length}));

// Advance exactly to each recorded input boundary as in replay.mjs, then compare
// the complete authoritative state, not only the outcome.
function replay(module,label){
    const before=performance.now(),e=start(module);
    const advance=t=>{const dt=t-e.battle.session.now;if(dt>0)e.advance(dt);};
    for(const [t,op,payload] of request.events){
        advance(t);
        assert.ok(e.handle(op,payload).accepted);
    }
    advance(request.end);
    const frame=e.frame(),elapsedMs=Math.round(performance.now()-before),snapshot=e.battle.save();
    const sha256=createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    console.log(JSON.stringify({label,elapsedMs,result:frame.result,kills:frame.kills,sha256}));
    return {frame,snapshot};
}
const native=replay(server,'ES2022');
assert.deepEqual(native,replay(client,'ES2017'));

// Verify through the actual server and its worker. Wait for each simulated
// heartbeat to be accepted, then measure the final, still unprocessed tail.
const before=performance.now();
const cold=verify(run,request,now);
console.log(JSON.stringify({coldMs:Math.round(performance.now()-before)}));
assert.deepEqual(cold.result,native.frame.result);
const cache=new ReplayCache();
try{
    let checkpoints=0;
    const interval=limits.heartbeat_ms/1000;
    for(let end=interval;end<request.end;end+=interval){
        cache.warm(run,{end,events:request.events.filter(([t])=>t<=end)},run.started+end*1000);
        const [answer]=await once(cache.runs.get(run.runId).worker,'message');
        assert.ok(answer.ok);
        checkpoints++;
    }
    assert.ok(checkpoints>0);
    const last=performance.now();
    const warm=await cache.finish([run,request,now]);
    const tailMs=Math.round(performance.now()-last);
    assert.deepEqual(warm,cold);
    console.log(JSON.stringify({checkpoints,remainingSeconds:request.end-checkpoints*interval,tailMs,identical:true}));
}finally{cache.close();}
