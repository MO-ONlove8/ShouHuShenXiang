// Offline Creator scene, real page and controller. No changes to production timing or gameplay.
const {run}=require('./play.cjs');
const path=require('node:path'), fs=require('node:fs'), assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const sha=f=>require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
run(async(open,qa)=>{
 const movie=process.argv.includes('--record');
 const log=[];
 for(const h of [844,694,910]){
  const {p,f,errors}=await open(390,h,2);
  const result=await f.evaluate(()=>{
    const {b,component,cc}=inspectM2;
    component.ready=false;
    const v=b.ready;
    const check=()=>JSON.stringify([b.frame.phase,b.engine.battle,b.local.profile.snapshot(),b.engine.market.snapshot()]);
    const initial=check();
    v.hide();b.refresh();
    const demo=v.demo;
    if(!demo)throw Error('Missing lobby animation');
    const active=list=>list.filter(s=>s.node.active).length;
    let waves=0,visible=false,missiles=0,contacts=0,stars=0,was=[false,false,false];
    const movement=[],shots=[],types=new Set();
    for(let i=0;i<16*60;i++){
        b.update(1/60);
        if(demo.enemy.node.active){
            if(!visible){waves++;movement.push([]);shots.push(0)}
            movement[waves-1].push(-demo.enemy.node.position.y);
        }
        visible=demo.enemy.node.active;
        for(let j=0;j<3;j++){
            const shot=demo.shots[j],yes=shot.node.active;
            if(yes&&!was[j]){shots[waves-1]++;types.add(Object.keys(b.art.sheets).find(k=>b.art.sheets[k]===shot.sheet))}
            was[j]=yes;
        }
        missiles=Math.max(missiles,active(demo.shots));
        contacts+=active(demo.impacts)>0?1:0;
        stars+=active(demo.motes)>0?1:0;
    }
    const unchanged=initial===check();
    const at=v.demoTime;
    b.suspend(true);b.update(8);b.suspend(false);
    const frozen=at===v.demoTime;
    b.prefs.quiet=true;b.refresh();b.update(.1);
    const q=v.demo,quiet=!q.enemy.node.active&&!active(q.shots)&&!active(q.motes)&&v.demoTime===at;
    b.prefs.quiet=false;
    v.hide();b.refresh();
    return {waves,shots,types:[...types],missiles,contacts,stars,travel:movement.map(a=>Math.round(Math.max(...a)-Math.min(...a))),unchanged,frozen,quiet};
  });
  console.log(h,result);
  assert.ok(result.waves>=3&&result.shots.slice(0,3).every(n=>n===3));
  assert.ok(result.travel.slice(0,3).every(d=>d>25)&&result.missiles===3&&result.contacts&&result.stars);
  assert.ok(result.unchanged&&result.frozen&&result.quiet);
  const shot=async(name,t)=>{
    await f.evaluate(time=>inspectM2.b.ready.demo.draw(time,false),t);
    await p.waitForTimeout(115);await p.screenshot({path:path.join(qa,'idle-'+name+'-'+h+'.png')});
  };
  await shot('in',.75);await shot('volley',1.31);await shot('hit',1.69);await shot('stars',2.01);
  await shot('arc',6.59);await shot('middle',11.23);
  const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(110)};
  await tap(342,h-154);
  assert.ok(await f.evaluate(()=>{const v=inspectM2.b.ready,at=v.demoTime;v.animate(.05,false);return v.modal==='chest'&&at===v.demoTime&&!v.demo.enemy.node.active}));
  await tap(195,h/2+186);await tap(293,h-42);
  assert.equal(await f.evaluate(()=>!!inspectM2.b.ready.demo),false);
  await tap(95,h-42);
  await f.evaluate(()=>{const v=inspectM2.b.ready;v.demoTime=1.31;v.animate(0,false)});
  await tap(190,h-154);
  assert.equal(await f.evaluate(()=>inspectM2.b.frame.phase),'battle');
  await f.evaluate(()=>{const {b}=inspectM2;b.engine.battle.advanceTo(600);b.refresh();b.send('home')});
  assert.equal(await f.evaluate(()=>!!inspectM2.b.ready.demo?.pending),true);
  await shot('pending',1.25);
  await tap(195,h-337);
  assert.equal(await f.evaluate(()=>inspectM2.b.frame.phase),'result');
  assert.deepEqual(errors,[]);
  log.push({h,...result,errors});
  await p.close();
 }
 fs.writeFileSync(path.join(qa,'home-motion.json'),JSON.stringify({html_sha256:sha(path.join(qa,'..',require('./delivery.cjs').demo)),log},null,2));
 if(!movie)return;
 const {p,f,errors}=await open(390,844,2);
 const fps=30;
 await f.evaluate(fps=>{
    const {b,cc,component}=inspectM2;
    component.ready=false;cc.game.pause();b.ready.hide();b.refresh();
    // Sample from a quiet point between volleys, one second before the next scout.
    for(let i=0;i<Math.round(4.35*fps);i++)b.update(1/fps);
    window.nextFrame=()=>{
       cc.game.step();
       const image=cc.game.canvas.toDataURL('image/jpeg',.96);
       b.update(1/fps);
       return image.split(',')[1];
    };
 },fps);
 const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-pix_fmt','yuv420p','-c:v','libx264','-threads','3','-preset','veryfast','-crf','16','-movflags','+faststart',path.join(qa,'../首页-五神迎敌.mp4')],{windowsHide:true,stdio:['pipe','ignore','inherit']});
 const done=once(ff,'exit');
 try{
    for(let i=0;i<16*fps;i++){
        const buf=Buffer.from(await f.evaluate(()=>nextFrame()),'base64');
        if(!ff.stdin.write(buf))await once(ff.stdin,'drain');
    }
 }finally{ff.stdin.end()}
 assert.equal((await done)[0],0);assert.deepEqual(errors,[]);
 await p.close();
}).catch(e=>{console.error(e);process.exitCode=1});
