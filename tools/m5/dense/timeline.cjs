// Extra probes are installed only in a local Playwright session. CDP trace details
// (including any paths) stay in memory. Only relative times and counters are saved.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ms=n=>+(n/1000).toFixed(3);

// Intersect complete events with an interval and merge nested slices.
function union(events,from,to){
 let total=0,end=from;
 for(const event of events){
   if(event.ts>=to)break;
   const left=Math.max(end,event.ts),right=Math.min(to,event.ts+event.dur);
   if(right>left){total+=right-left;end=right;}
 }
 return ms(total);
}
function summarize(events,rows){
 const markers=events.filter(e=>e.name==='dense-draw').sort((a,b)=>a.ts-b.ts);
 assert.equal(markers.length,rows.length+1,'CDP frame markers');
 const main=events.filter(e=>e.pid===markers[0].pid&&e.tid===markers[0].tid&&e.ph==='X')
   .sort((a,b)=>a.ts-b.ts);
 const gc=main.filter(e=>/^(MajorGC|MinorGC|V8\.GC)/.test(e.name));
 const callbacks=main.filter(e=>e.name==='FireAnimationFrame');
 let maxSkew=0;
 const samples=rows.map(([gap,,,,time,advance,,,,,offset],i)=>{
   const from=markers[i].ts,to=markers[i+1].ts;
   maxSkew=Math.max(maxSkew,Math.abs(ms(to-from)-gap));
   const a=callbacks.find(e=>e.ts<=to&&e.ts+e.dur>=to);
   return {i,time,gap,advance,rafToDraw:a?ms(to-a.ts):null,
     gc:union(gc,from,to),advanceGC:offset===null?0:union(gc,from+1000*offset,from+1000*(offset+advance))};
 });
 return {maxSkew:+maxSkew.toFixed(3),callbacks:callbacks.length,gcSlices:gc.length,
   matched:samples.filter(x=>x.rafToDraw!==null).length,samples};
}

// Use steady-state markers rather than cross-process wall-clock timestamps.
async function capture({f,cdp,sample,trace,out,i}){
 if(!trace)return f.evaluate(sample,{tail:true});
 const events=[],onData=({value})=>{
   for(const e of value)if(e.name==='dense-draw'||e.name==='FireAnimationFrame'||/^(MajorGC|MinorGC|V8\.GC)/.test(e.name))
     events.push({name:e.name,pid:e.pid,tid:e.tid,ph:e.ph,ts:e.ts,dur:e.dur});
 };
 cdp.on('Tracing.dataCollected',onData);
 try{
   await cdp.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,v8',transferMode:'ReportEvents'});
   const result=await f.evaluate(sample,{tail:true,trace:true});
   const complete=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));
   await cdp.send('Tracing.end');
   const {dataLossOccurred}=await complete;
   assert.ok(!dataLossOccurred);
   const stats=summarize(events,result.rows);
   fs.writeFileSync(path.join(out,'trace-'+i+'.json'),JSON.stringify(stats)+'\n');
   console.log('timeline',stats.matched,stats.samples.length,stats.gcSlices,stats.maxSkew);
   return result;
 }finally{cdp.off('Tracing.dataCollected',onData);}
}

// BattleEntry.release() already ran. Clear the test bridge, then check liveness
// outside of the browser task in which weak handles were constructed.
async function release(p,f,cdp){
 await f.evaluate(()=>{
   const {b,component}=inspectM2;
   if(component.battle!==null)throw Error('Scene still attached');
   window.exitRefs=Object.fromEntries(Object.entries({view:b,game:b.local,combat:b.combat,
     root:b.root,engine:b.engine,art:b.art,sound:b.sound}).map(([k,v])=>[k,new WeakRef(v)]));
   delete window.inspectM2;
 });
 const checks=[];
 for(const delay of [400,2400]){
   await p.waitForTimeout(delay);
   await cdp.send('HeapProfiler.collectGarbage');
   const heap=await cdp.send('Runtime.getHeapUsage');
   const live=await f.evaluate(()=>Object.keys(window.exitRefs).filter(k=>window.exitRefs[k].deref()));
   checks.push({delay,heap,live});
 }
 console.log('liveness',checks.map(c=>c.live));
 return checks;
}
module.exports={capture,release};
