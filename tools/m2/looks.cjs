const {run}=require('./preview.cjs');
const path=require('node:path');
const assert=require('node:assert/strict');
run(async(open,qa)=>{
 for(const [w,h] of [[390,844],[360,640],[430,932]]){
   const {p,f,errors}=await open(w,h);
   await f.evaluate(()=>{
     const {component,b}=inspectM2;
     component.ready=false;
     window.seek=target=>{
       b.pause(true);
       b.skip=false;
       for(let i=0;i<Math.ceil(target*60);i++)b.update(Math.min(1/60,target-b.timeline.time));
     };
   });
   const snap=async name=>{
     await p.waitForTimeout(180);
     await p.screenshot({path:path.join(qa,name+'.png')});
   };
   if(w===390){
    for(const [t,n] of [[.96,'birth'],[2.12,'run'],[3.46,'slap'],[3.57,'throw'],[3.83,'release'],[4.08,'stone'],[4.25,'wall'],[7.25,'open'],[9.05,'fire'],[13,'guard'],[14.99,'windup'],[15.38,'strike'],[15.78,'both'],[19.22,'strike2'],[21.38,'exit']]){
     await f.evaluate(t=>seek(t),t);await snap(n);
    }
   }
   await f.evaluate(()=>{seek(1.03);const b=inspectM2.b;b.prefs.large=true;b.configure()});
   await p.touchscreen.tap(Math.round(w/2),Math.round(h*.38));
   await f.evaluate(()=>inspectM2.b.update(.08));
   await snap('test-'+w);
   await p.touchscreen.tap(Math.round(w*.077),Math.round(h*.053));await snap('pause-'+w);
   console.log(w, await f.evaluate(()=>[inspectM2.b.timeline.paused,inspectM2.b.height]));
   assert.deepEqual(errors,[]);
   await p.close();
 }
}).catch(e=>{console.error(e);process.exitCode=1});
