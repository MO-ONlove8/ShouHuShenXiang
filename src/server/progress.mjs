// A bounded, disposable replay cache. Only Store writes terminal state.
import {Worker} from 'node:worker_threads';
import limits from '../../data/m3_service.json' with {type:'json'};
import {isDeepStrictEqual} from 'node:util';

export class ReplayCache{
    runs=new Map();
    stop(id){
        const entry=this.runs.get(id);
        if(!entry)return;
        this.runs.delete(id);
        clearTimeout(entry.timeout);
        void entry.worker.terminate();
        entry.resolve?.(null);
    }
    close(){for(const id of this.runs.keys())this.stop(id);}
    warm(run,request,now){
        const id=run.runId;
        if(!Array.isArray(request?.events)||request.events.length>limits.max_events||
            !Number.isFinite(request.end)||request.end<=0||
            request.end*1000>now-run.started+limits.clock_tolerance_ms)return;
        let entry=this.runs.get(id);
        if(!entry){
            if(this.runs.size>=4)return;
            const worker=new Worker(new URL('./replay.mjs',import.meta.url),{workerData:{job:'m3-progress',run}});
            this.runs.set(id,entry={worker,grants:run.grants,last:0});
            const stop=()=>{if(this.runs.get(id)===entry)this.stop(id);};
            worker.once('error',stop);
            worker.once('exit',stop);
            worker.on('message',answer=>{
                if(this.runs.get(id)!==entry)return;
                if(!answer.ok)return stop();
                if(answer.final){
                    entry.resolve(answer.frame);stop();
                }else entry.busy=false;
            });
        }
        if(entry.resolve||entry.busy||entry.last>=request.end)return;
        entry.last=request.end;entry.busy=true;
        clearTimeout(entry.timeout);
        entry.timeout=setTimeout(()=>this.stop(id),limits.heartbeat_ms*4);
        entry.worker.postMessage({request,now,final:false});
    }
    finish([run,request,now]){
        const entry=this.runs.get(run.runId);
        if(!entry)return null;
        if(!isDeepStrictEqual(entry.grants,run.grants)){
            this.stop(run.runId);return null;
        }
        return new Promise(resolve=>{
            entry.resolve=resolve;
            clearTimeout(entry.timeout);
            entry.timeout=setTimeout(()=>this.stop(run.runId),limits.lease_ms/2);
            entry.worker.postMessage({request,now,final:true});
        });
    }
}
