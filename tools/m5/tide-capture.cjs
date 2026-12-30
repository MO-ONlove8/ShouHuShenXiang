// Record two disposable QA encounters in the exported Creator client. Group
// the first three enemy spawns and grant level-one cards at known times. No
// input to the hit logic, effects, audio renderer, movement or damage values.
'use strict';
process.env.M2_DELIVERY='m5tide';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,'../../production/technical/tide-check');
const cases=[
  {seed:42,god:'wind',grant:{75:'water',101:'wind'},start:68,end:259},
  {seed:12,god:'ice',grant:{151:'ice',220:'fire'},start:145,end:353}
];
async function capture(open,spec){
  const {p,f,errors}=await open(390,844,1,true,{script:()=>{
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(target,...args){
      const result=connect.call(this,target,...args);
      if(target===this.context.destination){
        const stream=window.gameMix??(window.gameMix=this.context.createMediaStreamDestination());
        if(stream.context===this.context)connect.call(this,stream,...args);
      }
      return result;
    };
  }});
  try{
    await p.touchscreen.tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(({seed,god})=>{
      const {b,component}=inspectM2;
      component.ready=false;b.local.seed=seed;
      if(!b.send('favor',{god})?.accepted)throw Error('favor');
      const make=b.local.make;
      b.local.make=function(...args){
        const e=make.apply(this,args);
        e.data.config.waves[0].batches[0].entries=[50,38,62].map(x=>({x,time:0}));
        return e;
      };
    },spec);
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle'&&inspectM2.b.sound.music.playing);
    const {video,tides,casts,rays,widths}=await f.evaluate(async({grant,start,end})=>{
      const {b}=inspectM2,battle=b.engine.battle,session=battle.session;
      let n=0;
      const widths=[];
      function tick(){
        if([0,15,30].includes(n)&&!b.send('summon')?.accepted)throw Error('summon');
        const god=grant[n];
        if(god){
          const progress=session.progression;
          progress.core[god]=1;progress.acquired.push(god+'_core_1');
          Object.defineProperty(session,'progression',{value:progress,configurable:true});
          battle.onProgression(session.now);
        }
        b.update(.05);n++;
        if(n===123||n===172){
          const xs=battle.activeTargets.slice(0,3).map(t=>t.position.x);
          widths.push(Math.max(...xs)-Math.min(...xs));
        }
      }
      while(n<start)tick();
      await new Promise(r=>setTimeout(r,400));
      const stream=document.getElementById('GameCanvas').captureStream(30);
      stream.addTrack(gameMix.stream.getAudioTracks()[0]);
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:3800000});
      const parts=[];
      const movie=new Promise(resolve=>{
        recorder.ondataavailable=e=>parts.push(e.data);
        recorder.onstop=()=>{
          const r=new FileReader();
          r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(new Blob(parts));
        };
      });
      recorder.start();
      const begin=performance.now();
      while(n<end){
        await new Promise(requestAnimationFrame);
        const target=Math.min(end,start+Math.floor((performance.now()-begin)/50));
        while(n<target)tick();
      }
      recorder.stop();
      const log=session.traceSince(0).entries;
      return {video:await movie,tides:log.filter(e=>e.kind==='pet-tide'),
        casts:log.filter(e=>e.kind==='ability-start'&&e.role!=='body').map(e=>[e.god,e.role,e.at]),
        rays:battle.field.instances.filter(a=>['fire_dragon','phoenix'].includes(a.kind))
          .map(q=>[q.kind,q.endAt,q.position,q.endReason]),widths};
    },spec);
    const report={tides,casts,rays,widths};
    console.log(spec.seed,JSON.stringify(report));
    fs.writeFileSync(path.join(out,'fixture-'+spec.seed+'.webm'),Buffer.from(video,'base64'));
    fs.writeFileSync(path.join(out,'fixture-'+spec.seed+'.json'),JSON.stringify(report,null,2));
    assert.deepEqual(errors,[]);
    if(spec.seed===42){
      assert.equal(tides.length,1);assert.equal(tides[0].targetIds.length,3);
      assert.ok(widths[0]>23&&widths[1]<6);
    }else{
      assert.equal(rays.length,2);
      assert.ok(rays.every(q=>q[3]==='boundary'));
    }
  }finally{await p.context().close();}
}
run(async open=>{
  fs.mkdirSync(out,{recursive:true});
  for(const spec of cases)await capture(open,spec);
},true).catch(e=>{console.error(e);process.exitCode=1;});
