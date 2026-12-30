// Exercise real touch events in the exported scene. Only the network wait is stubbed.
const {run}=require('./play.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
run(async(open,qa)=>{
 const results=[];
 for(const h of [844,694,910]){
   const {p,f,errors}=await open(390,h);
   const cdp=await p.context().newCDPSession(p);
   const y=h-154;
   const touch=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y,id:0}]});
   const swipe=async (xs,cancel=false)=>{
     await touch('touchStart',xs[0]);
     for(const x of xs.slice(1))await touch('touchMove',x);
     await touch(cancel?'touchCancel':'touchEnd');
   };
   await f.evaluate(()=>{
     const {b}=inspectM2;
     b.arenaReady=false;
     window.entry={requests:0,renders:0};
     const render=b.ready.render.bind(b.ready);
     b.ready.render=()=>{entry.renders++;render();};
     b.art.openArena=()=>new Promise(resolve=>{entry.requests++;window.allowEntry=resolve;});
   });
   const check=()=>f.evaluate(()=>[entry.requests,entry.renders,inspectM2.b.local.profile.energy,inspectM2.b.frame.phase]);
   await swipe([190,204],true);
   await swipe([190,260,190]);
   await swipe([289,305,292]);
   await swipe([76,84]);
   await swipe([86,79]);
   await swipe([190,215]);
   assert.deepEqual(await check(),[0,0,30,'lobby'],'cancel, long drag, exit/reentry and cross-boundary touches must not start');
   await swipe([190,204]);
   const pending=await check();
   assert.equal(pending[0],1,'first tap with 14 point drift dropped');
   await swipe([190]);
   assert.deepEqual(await check(),[1,0,30,'lobby']);
   await f.evaluate(()=>allowEntry());
   const ready=await check();
   assert.deepEqual(ready,[1,0,25,'battle']);
   await p.touchscreen.tap(337,h-260);
   assert.equal(await f.evaluate(()=>inspectM2.b.frame.roster.units.length),1);
   // CDP sends a non-cancelable touchcancel. Creator still attempts preventDefault.
   assert.deepEqual(errors.filter(s=>!s.startsWith('Ignored attempt to cancel a touchcancel event with cancelable=false')),[]);
   results.push({h,pending,ready,errors});
   await p.close();
 }
 fs.writeFileSync(path.join(qa,'entry.json'),JSON.stringify(results,null,2));
 console.log('PASS',results);
}).catch(e=>{console.error(e);process.exitCode=1;});
