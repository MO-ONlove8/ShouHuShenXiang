// Actual exported poses. Estimate slip from the authored support-foot curve,
// separately from leg silhouettes, folds and airborne phases.
const {run}=require('./preview.cjs');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
run(async(open,qa)=>{
  const checks=[];
  for(const [w,h] of [[360,640],[390,844],[430,932]]){
    const {p,f,errors}=await open(w,h);
    const steps=await f.evaluate(()=>{
      const {component,b}=inspectM2;
      component.ready=false;b.pause(true);b.skip=false;
      const a=b.timeline.data.actors.find(a=>a.kind==='bulwark');
      const m=b.soldiers[b.timeline.data.actors.indexOf(a)];
      const out=[];
      for(const walk of a.walks){
        const samples=[];
        for(let i=Math.ceil((walk.start+.1)*60);i<(walk.end-.05)*60;i++){
          const t=i/60;
          b.update(t-b.timeline.time);
          const pose=m.sheet.frames.indexOf(m.sprite.spriteFrame);
          samples.push({pose,foot:-m.node.position.y});
        }
        // In a 16-pose walk, a given foot supports the body for 60% of a cycle.
        const displacements=[];
        for(let i=1;i<samples.length;i++){
          if(samples[i].pose!==0||samples[i-1].pose!==15)continue;
          const end=samples.slice(i).find(item=>item.pose===9);
          if(end)displacements.push(Math.abs(end.foot-samples[i].foot-9*18/16));
        }
        out.push({start:walk.start,end:walk.end,displacements});
      }
      return out;
    });
    const drift=steps.flatMap(s=>s.displacements);
    console.log(w,drift.length,Math.max(...drift));
    assert.ok(drift.length>=3&&Math.max(...drift)<2);
    assert.deepEqual(errors,[]);
    if(w===360){
       for(const t of [5.96,6.16,6.36,15.78]){
          await f.evaluate(t=>{const {b}=inspectM2;b.pause(true);b.skip=false;while(b.timeline.time<t-1e-7)b.update(Math.min(1/60,t-b.timeline.time))},t);
          await p.waitForTimeout(100);
          await p.screenshot({path:path.join(qa,'short-'+t+'.png')});
       }
    }
    checks.push({w,h,steps});await p.close();
  }
  fs.writeFileSync(path.join(qa,'stride.json'),JSON.stringify(checks,null,2)+'\n');
}).catch(e=>{console.error(e);process.exitCode=1});
