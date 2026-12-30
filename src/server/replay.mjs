// Replay only player inputs. The client has no authority over damage, outcome or rewards.
import {replayGrant} from './rewards.mjs';
// Generated alongside the Creator client, with the same rule digest and
// deterministic inputs. Node keeps native spread and private fields.
import {createEngine,rulesVersion} from './ReplayCore.mjs';
import limits from '../../data/m3_service.json' with {type:'json'};
import {isMainThread,workerData,parentPort} from 'node:worker_threads';

const allowed=new Set(['summon','merge','openChoices','choice','useDaily','pause','resume']);
function runner(run){
    if(run.rules!==rulesVersion)throw Error('RULES_VERSION');
    let prefix=[];
    const grants=new Map((run.grants||[]).map(g=>[g.id,g]));
    let serial=0;
    const e=createEngine(run.seed,'live',{stage:run.stage,identity:()=>serial++?run.runId+'-'+serial:run.runId,
        training:()=>run.counts,clock:()=>run.started,externalAds:true});
    e.frozenInventory=run.inventory;
    if(!e.handle('start',{preference:run.preference}).accepted)throw Error('START');
    const advance=(t,end)=>{
        const dt=t-e.battle.session.now;
        if(!Number.isFinite(t)||dt< -1e-6||t>end+1e-6)throw Error('TIME');
        if(dt>0)e.advance(dt);
        if(Math.abs(e.battle.session.now-t)>1e-5)throw Error('CLOCK');
    };
    return (request,now,final)=>{
        const {events,end}=request;
        if(!Array.isArray(events)||events.length>limits.max_events||!Number.isFinite(end)||end<0||
            end*1000>now-run.started+limits.clock_tolerance_ms)throw Error('BAD_TIMELINE');
        if(events.length<prefix.length||JSON.stringify(events.slice(0,prefix.length))!==JSON.stringify(prefix))
            throw Error('CHANGED_PREFIX');
        for(let i=prefix.length;i<events.length;i++){
            const [time,op,payload]=events[i];
            advance(time,end);
            if(op==='reward'){
                if(!replayGrant(e,grants,payload?.id).accepted)throw Error('REWARD');
                continue;
            }
            if(!allowed.has(op)||!e.handle(op,payload).accepted)throw Error('COMMAND');
        }
        advance(end,end);
        prefix=events;
        if(!final)return true;
        const f=e.frame();
        if(f.phase!=='result'||f.runId!==run.runId)throw Error('UNFINISHED');
        return {runId:f.runId,result:f.result,kills:f.kills,wave:f.wave,now:f.now,defeatReward:f.defeatReward||0,
            roster:{summonCount:f.roster.summonCount},progression:{acquired:f.progression.acquired}};
    };
}
export function verify(run,request,now){return runner(run)(request,now,true);}
if(!isMainThread&&workerData?.job==='m3-verify'){
    try{parentPort.postMessage(verify(...workerData.input));}catch{parentPort.postMessage(null);}
}
if(!isMainThread&&workerData?.job==='m3-progress'){
    const step=runner(workerData.run);
    parentPort.on('message',({request,now,final})=>{
        try{parentPort.postMessage({ok:true,final,frame:step(request,now,final)});}
        catch{parentPort.postMessage({ok:false});parentPort.close();}
    });
}
