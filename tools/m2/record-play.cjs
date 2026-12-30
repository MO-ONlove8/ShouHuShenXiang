// Capture a continuous stretch at 20 simulation ticks/s. No staged hit events.
const pair=process.argv.includes('--pair');
const {run}=require('./play.cjs'),{prepare,track}=require(pair?'./pair-run.cjs':'./revised-run.cjs');
const {spawn,execFileSync}=require('node:child_process'),{once}=require('node:events');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {render}=require('./mix.cjs');
run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844,2);
 await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip);
 const start=pair?track.start:234,duration=pair?track.duration:10;
 const temp=path.join(qa,'capture.mp4'),sound=path.join(qa,'preview.wav');
 const output=path.join(qa,'..',pair?'雷神普攻与冰凤凰.mp4':'潮膜来袭-第五波.mp4');
 await f.evaluate(prepare,track);
 await f.evaluate(({start,wave})=>{
   window.advanceTrack(start);
   const {cc,b}=inspectM2;
   if(b.frame.now!==start||b.frame.wave.index!==wave)throw Error('unexpected time');
   cc.game.pause();
   window.stats={audio:[],critical:0,hits:0,joint:[],contactFrames:0};
   b.sound.play=(slot,e)=>{if(e.t>=start)stats.audio.push({slot,at:e.t-start,name:e.sound,kind:e.kind})};
   const show=b.damage.show.bind(b.damage);
   b.damage.show=(...args)=>{stats.hits++;if(args[3])stats.critical++;show(...args)};
   window.pullFrame=()=>{
     cc.game.step();
     const stage=b.combat;
     const active=(list,key)=>list.some(piece=>piece.node.active&&piece.sheet===stage.art.sheets[key]);
     if(active(stage.fx.list,'peng'))throw Error('Boss in projectile pool');
     if(active(stage.arcs.sprites,'chargeHit'))stats.contactFrames++;
     if(active(stage.fx.list,'crystalWing')&&active(stage.fx.list,'iceOrb')&&active(stage.arcs.sprites,'filament'))
        stats.joint.push(+(b.frame.now-start).toFixed(2));
     const data=cc.game.canvas.toDataURL('image/jpeg',.96);
     b.update(.05);
     return data.split(',')[1];
   };
 },{start,wave:pair?2:5});
 const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate','20','-vcodec','mjpeg','-i','pipe:0','-pix_fmt','yuv420p','-c:v','libx264','-threads','3','-preset','veryfast','-crf','16',temp],{windowsHide:true,stdio:['pipe','ignore','inherit']});
 const done=once(ff,'exit');
 try{
  for(let i=0;i<duration*20;i++){
    const frame=Buffer.from(await f.evaluate(()=>window.pullFrame()),'base64');
    assert.ok(frame.length>30000);
    if(!ff.stdin.write(frame))await once(ff.stdin,'drain');
  }
 }finally{ff.stdin.end()}
 assert.equal((await done)[0],0);
 const report=await f.evaluate(()=>({...window.stats,now:inspectM2.b.frame.now}));
 assert.ok(Math.abs(report.now-start-duration)<.001&&report.hits>0&&report.audio.length);
 if(pair)assert.ok(report.joint.length&&report.contactFrames, JSON.stringify(report.joint));
 assert.deepEqual(errors,[]);
 await p.close();
 render(qa,report.audio.filter(e=>e.at<duration),{start,duration});
 fs.copyFileSync(path.join(qa,'mix.json'),path.join(qa,pair?'mix-pair.json':'mix-fifth.json'));
 fs.writeFileSync(path.join(qa,pair?'capture-pair.json':'capture.json'),JSON.stringify({...report,audio:report.audio.length,start,duration,errors},null,2)+'\n');
 execFileSync('ffmpeg',['-loglevel','error','-y','-i',temp,'-i',sound,'-c:v','copy','-c:a','aac','-b:a','112k','-movflags','faststart',output],{windowsHide:true});
 fs.unlinkSync(temp);fs.unlinkSync(sound);
}).catch(e=>{console.error(e);process.exitCode=1});
