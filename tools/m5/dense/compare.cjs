// Score the exact same fourth-stage timeline in AB and BA order.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const integrated=process.argv.includes('--integrated');
const root=path.resolve(__dirname,'../../..'),ev=path.join(root,'production/qa/evidence',integrated?'m506-integrated':'m506-dense');
function quant(values,q=.95){return values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*q)-1];}
function metrics(rows){
 const col=n=>rows.map(row=>row[n]),stepping=rows.filter(r=>r[7]);
 const gap=col(0),long=rows.filter(r=>r[0]>=25);
 return {n:rows.length,p95:quant(gap),p99:quant(gap,.99),max:Math.max(...gap),long:long.length,
   longPct:+(100*long.length/rows.length).toFixed(2),longWhileStepping:long.filter(r=>r[7]).length,
   draw95:quant(col(1)),peak:Math.max(...col(2)),steps:stepping.length,
   step95:quant(stepping.map(r=>r[5])),stepGap95:quant(stepping.map(r=>r[0])),
   stepMean:+(stepping.reduce((n,r)=>n+r[5],0)/stepping.length).toFixed(3)};
}
const counts=new Map();
function batch(direction,variant){
 const dir=path.join(ev,direction,variant),json=f=>JSON.parse(fs.readFileSync(path.join(dir,f+'.json')));
 const report=json('profile'),scene=fs.readFileSync(path.join(root,'production/local',variant,'wechatgame/assets/main/index.js'));
 assert.equal(createHash('sha256').update(scene).digest('hex'),report.scene);
 assert.equal(report.runs.length,3);assert.equal(report.disposed.held,0);
 const rows=[],runs=[];
 for(const [i,s] of report.runs.entries()){
   const data=json('run-'+(i+1));
   let prev=Math.round(s.start.now*20);
   const tickset=new Set([prev]);
   for(const row of data){
     const t=Math.round(row[4]*20),steps=t-prev;
     assert.ok(steps===0||steps===1);tickset.add(t);row.push(steps);prev=t;
     assert.ok(row[0]>0&&row[1]>0&&row[3]===11);
     if(counts.has(t))assert.equal(counts.get(t),row[2]);else counts.set(t,row[2]);
   }
   const result=metrics(data);assert.equal(result.n,s.n);assert.equal(result.p95,s.p95);
   assert.equal(tickset.size,195);assert.equal(result.steps,194);assert.equal(result.peak,37);
   assert.deepEqual([s.home.units,s.home.scratch,s.home.drawOrder,s.home.effects,s.home.channels,s.home.pending],[0,0,0,0,0,0]);
   assert.equal(s.home.energy,30-5*(i+1));assert.equal(s.heroes.length,5);
   assert.equal(result.draw95,s.draw95);assert.equal(s.withinDesktopTarget,result.p95<25&&result.draw95<=100);
   rows.push(...data);runs.push(result);
 }
 return {rows,entry:{scene:report.scene,readyMs:report.readyMs,browser:report.browser,runs,combined:metrics(rows)}};
}
function summarize(variant){
 const a=batch('forward',variant),b=batch('reverse',variant);
 assert.equal(a.entry.scene,b.entry.scene);
 const rows=[...a.rows,...b.rows],byTime=new Map();
 for(const [gap,,enemies,,time,logic,show,step] of rows){
   if(!step)continue;
   if(!byTime.has(time))byTime.set(time,{time,enemies,long:0,gaps:[],advance:[],show:[]});
   const tick=byTime.get(time);
   if(gap>=25)tick.long++;
   tick.gaps.push(gap);tick.advance.push(logic);tick.show.push(show);
 }
 assert.equal(byTime.size,194);
 for(const v of byTime.values())assert.equal(v.gaps.length,6);
 const repeated=[...byTime.values()].filter(x=>x.long>=4);
 return {forward:a.entry,reverse:b.entry,combined:metrics(rows),repeated};
}
const base=summarize(integrated?'m506-dense':'m507wx-local'),trial=summarize(integrated?'m506-integrated':'m506-dense');
assert.equal(counts.size,195);
const met=[...trial.forward.runs,...trial.reverse.runs].every(r=>r.p95<25&&r.draw95<=100);
const report={base,trial,commonTimes:counts.size,met};
fs.writeFileSync(path.join(ev,'comparison.json'),JSON.stringify(report,null,2)+'\n');
console.log({before:base.combined,after:trial.combined,met});
if(!met)process.exitCode=2;
