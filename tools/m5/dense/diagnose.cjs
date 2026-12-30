// Join isolated local runs by the pinned scene, their battle times and the saved inputs.
// Use from repo root after the memory, trace, pacing and event probes. No game host.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const digest=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
const share=path.resolve(__dirname,'../../../production'),dir=path.join(share,'qa/evidence/m506-tail');
const read=(...parts)=>JSON.parse(fs.readFileSync(path.join(dir,...parts),'utf8'));
const manifest=read('../../../technical/m506-dense/local-build.json');
const previous=read('../m506-dense/comparison.json').trial.combined;
const work=read('tick-work.json'),predictions=read('predictions.json');
const sourceRows=work.sources.flatMap(s=>{
 const rows=read('../m506-dense',s.order,'m506-dense','run-'+s.run+'.json');
 assert.equal(digest(JSON.stringify(rows)),s.sha256);
 return rows;
});
assert.equal(sourceRows.length,previous.n);
assert.equal(sourceRows.filter(r=>r[0]>=25).length,previous.long);
const replay=read('replay-sound.json');
assert.equal(replay.html,manifest.html);
assert.equal(replay.cases.length,2);
const [apart,burst]=replay.cases;
assert.deepEqual([apart.spaced,burst.spaced],[true,false]);
assert.deepEqual(apart.observed,burst.observed);
for(const test of replay.cases){
 assert.deepEqual([test.before,test.queueAfter],[0,0]);
 assert.equal(test.activeAfterGC,test.pendingOps.length);
}
const reproduced=!apart.activeAfterGC&&burst.activeAfterGC>0;
assert.equal(work.scene,manifest.sha256);
assert.equal(work.source,manifest.sourceAfter);
assert.equal(work.input,predictions.input);
assert.equal(work.source,predictions.source);
assert.equal(sum(work.ticks.map(t=>t.long)),previous.longWhileStepping);
assert.equal(work.ticks.length,194);
assert.equal(predictions.totals.equalEndpoints,predictions.totals.pairs);
assert.equal(predictions.totals.equalMotions,predictions.totals.pairs);
for(const a of [work,predictions])assert.deepEqual([a.framesVerified,a.snapshotsVerified],[195,195]);

function sum(values){return values.reduce((a,b)=>a+b,0);}
const quant=(rows,k,p=.95)=>rows.map(r=>r[k]).sort((a,b)=>a-b)[Math.ceil(rows.length*p)-1];
const focus=[251.35,253.05,254.9,258.75];
const audioStats=audio=>{
 assert.ok(audio.length>0&&audio.every(a=>a.queue===0&&a.missing===null&&Number.isInteger(a.active)));
 return sum(audio.map(a=>a.active));
};
function intervals(key,n,summary){
 const raw=read(key,'run-'+n+'.json'),trace=key==='trace'?read(key,'trace-'+n+'.json'):null;
 assert.equal(raw.length,summary.n);
 if(trace){
   assert.equal(trace.matched,raw.length);
   assert.equal(trace.samples.length,raw.length);
   assert.ok(trace.maxSkew<1,'Unreliable timeline alignment');
 }
 let step=0;
 const rows=raw.map(([gap,draws,enemies,units,time,advance,show,before,update,after,offset],i)=>{
   assert.ok(Math.min(gap,before,update,after)>=0&&Math.abs(gap-before-update-after)<.08);
   const active=offset!==null;
   if(active){
     const expected=work.ticks[step++];
     assert.deepEqual([time,enemies,units],[expected.time,expected.enemies,11]);
     assert.ok(offset>=before-.05&&offset+advance<=before+update+.05);
   }else assert.equal(time,step?work.ticks[step-1].time:+summary.start.now.toFixed(2));
   const t=trace?.samples[i];
   if(t)assert.deepEqual([t.i,t.time,t.gap,t.advance],[i,time,gap,advance]);
   return {run:n,gap,time,draws,advance,show,before,update,after,active,gc:t?.gc,rafToDraw:t?.rafToDraw};
 });
 assert.equal(step,194);
 assert.equal(quant(rows,'gap'),summary.p95);
 assert.equal(quant(rows,'draws'),summary.draw95);
 return rows;
}
function windowStats(key){
 const p=read(key,'profile.json');
 assert.equal(p.browser,replay.browser);
 assert.equal(p.scene,manifest.sha256);
 assert.equal(p.runs.length,3);
 assert.deepEqual(p.release.at(-1).live,[]);
 const rows=p.runs.flatMap((run,i)=>intervals(key,i+1,run));
 const long=rows.filter(r=>r.gap>=25),active=rows.filter(r=>r.active);
 const peaks=active.filter(r=>focus.includes(r.time));
 assert.equal(peaks.length,12);
 const summary={n:rows.length,p95:quant(rows,'gap'),p99:quant(rows,'gap',.99),draw95:quant(rows,'draws'),
   steps:active.length,advance95:quant(active,'advance'),long:long.length,
   longExcludingAdvance:long.filter(r=>r.gap-r.advance>=25-1e-6).length,
   longActive:long.filter(r=>r.active).length,slowest:rows.reduce((a,b)=>a.gap>=b.gap?a:b),peaks};
 if(key==='trace'){
   summary.gcOverlaps=rows.filter(r=>r.gc>0).length;
   summary.longGC=long.filter(r=>r.gc>0).length;
 }
 if(key==='live'){
   summary.plays=p.runs.map(r=>sum(Object.values(r.played)));
   assert.ok(summary.plays.every(x=>x>0));
   summary.pending=p.runs.map(r=>audioStats(r.audio));
 }
 summary.desktop=p.runs.every(r=>r.withinDesktopTarget);
 return summary;
}
function heap(key,n){
 const r=read(key,'heap-'+n+'.json');
 return {n,promises:r.classes.find(x=>x.key==='object Promise').count,
   code:r.types.find(x=>x.key==='code').bytes,closures:r.types.find(x=>x.key==='closure').count,
   objects:r.types.find(x=>x.key==='object').bytes};
}
function memory(key){
 const s=read(key,'series.json'),rows=s.rounds,first=rows[0],last=rows.at(-1);
 const long=key==='memory'||key==='paced32';
 assert.ok(s.complete&&s.restored,key+' is incomplete or not restored');
 assert.equal(s.browser,replay.browser);
 assert.equal(s.scene,manifest.sha256);
 assert.equal(rows.length,long?32:5);
 const checkpoints=(long?[2,10,21,32]:[2,5]).map(n=>heap(key,n));
 const pending=[];
 for(const [i,r] of rows.entries()){
   const l=r.lobby;
   assert.deepEqual([r.n,r.outcome,r.kills,r.live,r.records,r.channels,l.pendingLoads],[i+1,'victory',252,0,i+1,0,0]);
   assert.deepEqual(l.refs,{actors:0,session:0,frame:0,engine:1});
   assert.deepEqual(r.buffers,[0,0,0,0]);
   assert.equal(r.runId,reference[i].runId);
   assert.equal(r.now,reference[i].now);
   if(key!=='memory'){
     assert.equal(s.muted,key==='silent');
     assert.equal(s.stepsPerRAF,key.startsWith('paced')?1:6);
     assert.ok(s.muted?r.totalCues===0:r.totalCues>0);
     assert.deepEqual([r.shop.live,r.shop.id,r.shop.settlements],[1,r.runId,r.n]);
     pending.push(audioStats(r.audio));
   }
 }
 const clean=rows.map(r=>r.clean.usedSize);
 const delta=(i,j)=>+((clean[j-1]-clean[i-1])/(j-i)).toFixed(1);
 return {n:rows.length,checkpoints,pending,totalCues:last.totalCues,
   heapStart:first.clean.usedSize,heapEnd:last.clean.usedSize,heapGrowthPct:+((last.clean.usedSize/first.clean.usedSize-1)*100).toFixed(2),
   firstSlope:long?delta(2,10):delta(2,5),lateSlope:long?delta(21,32):null,
   storageBytes:[first.lobby.stored,last.lobby.stored],cleanWithinObservation:last.clean.usedSize<first.clean.usedSize*1.2,
   rangesAfterFirst:Object.fromEntries(['nodes','held','assets','pool','buffer','texture','jsEventListeners'].map(k=>{
     const values=rows.slice(1).map(r=>r[k]??r.lobby[k]??r.dom[k]);
     assert.ok(values.every(Number.isFinite));
     return [k,[Math.min(...values),Math.max(...values)]];
   }))};
}
const reference=read('memory','series.json').rounds;
const windows=Object.fromEntries(['control','trace','live'].map(k=>[k,windowStats(k)]));
const series=Object.fromEntries(['memory','sound','silent','paced','paced32'].map(k=>[k,memory(k)]));
assert.equal(series.sound.totalCues,series.paced.totalCues);
assert.equal(series.paced32.totalCues*5,series.paced.totalCues*32);
const top=work.ticks.toSorted((a,b)=>b.motionCalls-a.motionCalls).slice(0,10);
const result={scene:manifest.sha256,windows,series,reproduced,priorIntervals:previous.n,priorLong:previous.long,
 priorLongInTop10:sum(top.map(t=>t.long)),
 priorLongDuringAdvance:sum(work.ticks.map(t=>t.long)),pairs:predictions.totals};
fs.writeFileSync(path.join(dir,'summary.json'),JSON.stringify(result,null,2)+'\n');
for(const [key,{peaks,...s}] of Object.entries(windows))console.log(key,s);
for(const [key,s] of Object.entries(series))console.log(key,s.heapGrowthPct,s.firstSlope,s.lateSlope,s.pending.at(-1),s.totalCues);
if(!windows.control.desktop||!series.memory.cleanWithinObservation||!series.paced32.cleanWithinObservation)process.exitCode=2;
if(series.paced32.pending.some(Boolean)||windows.live.pending.some(Boolean))process.exitCode=2;
