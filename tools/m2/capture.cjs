// Sample the real WebGL scene at fixed time intervals, with the exported event log rendered by audio-check.cjs.
const {run}=require('./preview.cjs');
const {spawn}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs');
const {once}=require('node:events');
const assert=require('node:assert/strict');
run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844,2);
 const frames=process.argv.includes('--test')?3:660;
 const output=path.join(qa,'..','潮膜来袭-战斗音画.mp4');
 const sound=path.join(qa,'preview.wav');
 if(frames>3)assert.ok(fs.existsSync(sound),'Run audio-check.cjs first');
 const info=await f.evaluate(()=>{
    const {cc,component,b}=inspectM2;
    component.ready=false;
    cc.game.pause();
    b.pause(true);b.skip=false;
    const canvas=cc.game.canvas;
    window.pullFrame=()=>{
       cc.game.step();
       const data=canvas.toDataURL('image/jpeg',.956);
       b.update(1/30);
       return data.split(',')[1];
    };
    return [canvas.width,canvas.height];
 });
 console.log(info);
 const ff=frames===3?null:spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0','-i',sound,'-t','22','-c:a','aac','-b:a','96k','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','17','-movflags','faststart',output],{windowsHide:true,stdio:['pipe','ignore','inherit']});
 const done=ff?once(ff,'exit'):null;
 try{
   for(let i=0;i<frames;i++){
      const frame=Buffer.from(await f.evaluate(()=>window.pullFrame()),'base64');
      if(i===0)fs.writeFileSync(path.join(qa,'start.jpg'),frame);
      assert.ok(frame.length>42000,'Empty WebGL capture');
      if(ff&&!ff.stdin.write(frame))await once(ff.stdin,'drain');
      if(i%150===0)console.log(i,frame.length);
   }
 } finally {ff?.stdin.end();}
 if(done)assert.equal((await done)[0],0);
 assert.deepEqual(errors,[]);
 await p.close();
}).catch(e=>{console.error(e);process.exitCode=1});
