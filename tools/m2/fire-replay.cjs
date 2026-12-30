// Seed 5: natural opening, then two controlled positions of an existing enemy. No injected casts.
const {run}=require('./play.cjs');
const {render}=require('./mix.cjs');
const {spawn,execFileSync}=require('node:child_process'),{once}=require('node:events');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const start=7.5,duration=3,fps=60;
run(async(open,root)=>{
 const dir=path.dirname(root);
 for(const side of [0,10,90]){
 const qa=side?path.join(root,side===10?'left':'right'):root;
 fs.mkdirSync(qa,{recursive:true});
 const {p,f,errors}=await open(390,844,2);
 await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip);
 const unit=await f.evaluate(({start,side})=>{
   const {cc,component,b}=inspectM2;
   component.ready=false;
   b.engine.seed=()=>5;
   b.send('start',{preference:'fire'});
   b.send('summon');
   cc.game.pause();
   // Simulated 47 point header. The combat engine remains on the normal 50 ms tick.
   globalThis.wx={getWindowInfo:()=>({windowWidth:390,windowHeight:844,statusBarHeight:47})};
   b.hud.layout(844);
   delete globalThis.wx;
   b.configure();
   for(let i=0;i<start*20;i++)b.update(.05);
   if(side){
     // Exercise the normal ability and damage path with a near-wall enemy.
     const battle=b.engine.battle;
     const id=b.frame.enemies.find(u=>u.type==='marcher').originalId;
     const position={x:side,y:17};
     battle.actors.enemies.get(id).position=position;
     battle.session.updateCombatTarget(id,{position});
     battle.invalidateMotion();
   }
   window.fireLog={side,audio:[],shown:[],ticks:[]};
   b.sound.play=(slot,e)=>{if(e.t>=start)fireLog.audio.push({slot,at:e.t-start,name:e.sound,kind:e.kind})};
   window.grab=()=>{
     const now=b.frame.now+b.elapsed;
     cc.game.step();
     const piece=b.combat.firePool.list.find(v=>v.node.active);
     if(b.combat.firePool.list.filter(v=>v.node.active).length>1)throw Error('two sprites for one cast');
     if(piece){
       const node=piece.node,angle=node.angle*Math.PI/180,len=615*node.scale.y*.92;
       const source=b.frame.roster.units[0].slot;
       if(Math.abs(node.position.x-(37.5+52.5*(source%7)))>.1||Math.abs(node.position.y+632-54*Math.floor(source/7))>.1)
         throw Error('beam not anchored on caster');
       const x=node.position.x-Math.sin(angle)*len,y=-node.position.y-Math.cos(angle)*len;
       if(y>0&&x>0&&x<390)throw Error('beam does not cross screen edge');
       if(!fireLog.ray){
         const {aim,slot}=b.frame.zones.find(z=>z.kind==='fire_beam').fireView;
         if(source!==slot)throw Error('wrong fire caster');
         const target=[28+3.14*aim.x,524-aim.y*4.24];
         fireLog.ray={source,from:[node.position.x,-node.position.y],target,angle:node.angle,end:[x,y]};
       }
       const ray=fireLog.ray;
       if(Math.abs(ray.angle-node.angle)>.001||Math.abs((ray.target[0]-node.position.x)*Math.cos(angle)
         +(-node.position.y-ray.target[1])*Math.sin(angle))>.1)throw Error('bent or retargeted fire');
     }
     if(piece)fireLog.shown.push([+now.toFixed(4),piece.sprite.color.a,b.art.sheets.beam.frames.indexOf(piece.sprite.spriteFrame)]);
     const jpg=cc.game.canvas.toDataURL('image/jpeg',.96).split(',')[1];
     b.update(1/60);
     return jpg;
   };
   return b.frame.roster.units[0].god;
 },{start,side});
 assert.equal(unit,'fire');
 const temp=path.join(qa,'fire-silent.mp4');
 const ff=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-pix_fmt','yuv420p','-c:v','libx264','-threads','3','-preset','veryfast','-crf','16',temp],{windowsHide:true,stdio:['pipe','ignore','inherit']});
 const done=once(ff,'exit');
 try{
   for(let i=0;i<fps*duration;i++){
     const frame=Buffer.from(await f.evaluate(()=>grab()),'base64');
     if(i===81||i===98)fs.writeFileSync(path.join(qa,'cast-'+i+'.jpg'),frame);
     if(!ff.stdin.write(frame))await once(ff.stdin,'drain');
   }
 }finally{ff.stdin.end()}
 assert.equal((await done)[0],0);
 const log=await f.evaluate(()=>{
   fireLog.ticks=inspectM2.b.engine.battle.session.traceSince(0).entries.filter(e=>e.kind==='resolved-hit'&&e.segmentId?.startsWith('beam:')).map(e=>[e.at,e.segmentId,e.hpLoss]);
   return fireLog;
 });
 console.log(unit,log.ticks,log.shown.length,log.shown[0],log.shown.at(-1));
 assert.deepEqual(errors,[]);
 assert.ok(log.shown.length>=32&&log.shown.at(-1)[1]<12);
 assert.deepEqual([...new Set(log.ticks.map(t=>t[1]))],['beam:0','beam:1']);
 assert.ok(Math.abs(log.ticks.at(-1)[0]-log.ticks[0][0]-.25)<.00001);
 await p.close();
 fs.writeFileSync(path.join(qa,'fire-live.json'),JSON.stringify({start,duration,fps,unit,errors,...log},null,2)+'\n');
 render(qa,log.audio.filter(e=>e.at<duration),{start,duration});
 if(side)assert.ok((side===10?1:-1)*log.ray.angle>30);
 const movie=side?path.join(qa,'cast.mp4'):path.join(dir,'火神火柱-直线实战.mp4');
 const sound=path.join(qa,'preview.wav');
 execFileSync('ffmpeg',['-loglevel','error','-y','-i',temp,'-i',sound,'-c:v','copy','-c:a','aac','-b:a','112k','-movflags','+faststart',movie],{windowsHide:true});
 if(!side)for(const file of ['火神火柱-实战.mp4','火神火柱-全屏实战.mp4'])fs.copyFileSync(movie,path.join(dir,file));
 fs.unlinkSync(temp);fs.unlinkSync(sound);
 }
 execFileSync('ffmpeg',['-loglevel','error','-y','-i',path.join(root,'left/cast.mp4'),'-i',path.join(root,'right/cast.mp4'),
   '-filter_complex','[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]','-map','[v]','-map','[a]','-c:v','libx264','-threads','3',
   '-preset','veryfast','-crf','16','-movflags','+faststart',path.join(dir,'火神火柱-左右斜射.mp4')],{windowsHide:true});
}).catch(e=>{console.error(e);process.exitCode=1});
