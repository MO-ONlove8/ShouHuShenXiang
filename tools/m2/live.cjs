// Whole-loop smoke test with browser default autoplay policy, real tap, real Web Audio.
const {run}=require('./preview.cjs'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844);
 await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip);
 await p.touchscreen.tap(28,45);
 await f.waitForFunction(()=>inspectM2.b.timeline.paused);
 await p.touchscreen.tap(270,507);
 await f.waitForFunction(()=>inspectM2.b.prefs.audio);
 await f.evaluate(()=>{
   const {b}=inspectM2,mix=b.sound;
   const report=window.realAudio={emitted:[],states:{},music:0,short:0,hits:0,peak:0,done:false};
   const start=AudioBufferSourceNode.prototype.start,play=mix.play.bind(mix);
   const onHit=b.onHit,loop=b.onLoop;
   b.onHit=e=>{report.hits++;onHit(e)};
   b.onLoop=dt=>{report.done=true;loop(dt)};
   mix.play=(i,e)=>{report.emitted.push([e.id,e.sound]);play(i,e)};
   AudioBufferSourceNode.prototype.start=function(...args){
      if(!report.done){
          report.states[this.context.state]=(report.states[this.context.state]||0)+1;
          if(this.buffer.duration>1)report.music++;else report.short++;
      }
      return start.apply(this,args);
   };
   const voices=Object.values(mix.sources);
   const sample=()=>{
      report.peak=Math.max(report.peak,voices.filter(v=>v.playing).length);
      if(!report.done)requestAnimationFrame(sample);
   };
   requestAnimationFrame(sample);
 });
 await p.touchscreen.tap(112,570);
 await f.waitForFunction(()=>realAudio.done,null,{timeout:48000});
 const report=await f.evaluate(()=>realAudio);
 const {emitted,...summary}=report;
 console.log(summary,emitted.length);
 fs.writeFileSync(path.join(qa,'live.json'),JSON.stringify({...summary,count:emitted.length,emitted,errors},null,2)+'\n');
 assert.equal(report.hits,104);
 assert.ok(report.music>=1&&report.short>=200&&report.states.running>=200);
 assert.equal(new Set(emitted.map(e=>e[0])).size,emitted.length);
 assert.deepEqual(errors,[]);
 await p.close();
},true).catch(e=>{console.error(e);process.exitCode=1});
