// Visual + integration | BLOCKING | production/technical/crest-check
// Precondition: exported offline client. Steps: summon three, grant one
// upgrade in memory, record normal-speed canvas + game mix. In a separate
// pass sample the same encounters at 2x resolution, without touching the movie.
// Pass: wind opens along its lock, two wave layers straddle the pet on its
// first attack only, and the actual phoenix plays its own voice once.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const args=new Set(process.argv.slice(2));
const previous=args.has('--previous');
process.env.M2_DELIVERY=previous?'m5frost':'m5crest';
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,'../../production/technical/crest-check',previous?'previous':'.');
const cases=[
  {name:'wind-tide',seed:7,god:'fire',upgrade:'water',start:9,end:16.4},
  {name:'phoenix',seed:20,god:'ice',upgrade:'ice',start:4.5,end:10.2}
];
function audioInit(){
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(target,...args){
    const result=connect.call(this,target,...args);
    if(target===this.context.destination){
      const stream=window.crestMix??(window.crestMix=this.context.createMediaStreamDestination());
      if(stream.context===this.context)connect.call(this,stream,...args);
    }
    return result;
  };
}
function prepare({seed,upgrade,start,end}){
  const {b}=inspectM2,battle=b.engine.battle,session=battle.session;
  const d=window.crest={seed,start,end,draws:[],sounds:[],playing:[],shots:[]};
  const proto=b.hud.slots[0].unit.constructor.prototype,put=proto.put;
  const tracked=new Set(['reel_gust','reel_burst','reel_surge_back','reel_surge_front','reel_wave',
    'reel_tide','reel_claw','reel_phoenix','reel_orb','reel_dragon','reel_wind']);
  proto.put=function(k,...args){
    put.call(this,k,...args);
    if(!tracked.has(k)||!this.node.activeInHierarchy||!this.sprite.spriteFrame)return;
    const [frame,x,y,sx,sy]=args;
    d.draws.push({k,frame,x,y,sx,sy,layer:this.node.parent.name,t:session.now});
  };
  const sound=b.sound,play=sound.play;
  sound.play=function(slot,cue){
    d.sounds.push({name:cue.sound,t:cue.t});return play.call(this,slot,cue);
  };
  for(const name of ['reel_tide','reel_gust','reel_wing','reel_roar','reel_orb']){
    const src=sound.sources[name],trigger=src.play.bind(src);
    src.play=()=>{
      const result=trigger();
      setTimeout(()=>{if(src.playing&&src.volume>0)d.playing.push(name);},38);
      return result;
    };
  }
  for(let step=0;step<Math.round(start*20);step++){
    if([0,15,30].includes(step)&&!b.send('summon')?.accepted)throw Error('summon');
    b.update(.05);
  }
  const p=session.progression;
  p.core[upgrade]=1;p.acquired.push(upgrade+'_core_1');
  Object.defineProperty(session,'progression',{value:p,configurable:true});
  battle.onProgression(session.now);
  window.crestReport=()=>{
    const log=session.traceSince(0).entries;
    d.casts=log.filter(e=>e.kind==='ability-start'&&e.role!=='body');
    d.hits=log.filter(e=>e.kind==='resolved-hit'&&d.casts.some(c=>c.id===e.attackId));
    d.tides=log.filter(e=>e.kind==='pet-tide');
    d.claws=log.filter(e=>e.event?.kind==='pet-attack').map(e=>[e.at,e.event.petId]);
    d.pets=b.frame.pets.map(p=>[p.id,p.bornAt]);
    return d;
  };
}
async function record(f,spec){
  const data=await f.evaluate(async end=>{
    const {component,b}=inspectM2;
    const stream=document.getElementById('GameCanvas').captureStream(30);
    const track=crestMix.stream.getAudioTracks()[0];
    if(track.readyState!=='live')throw Error('game audio missing');
    stream.addTrack(track);
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:4000000});
    const parts=[],movie=new Promise(resolve=>{
      recorder.ondataavailable=e=>parts.push(e.data);
      recorder.onstop=()=>{
        const r=new FileReader();
        r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(new Blob(parts));
      };
    });
    // Let normal game timing drive the scene. Never stall it to take screenshots.
    const begin=performance.now();
    recorder.start();component.ready=true;
    while(b.frame.now<end-1e-7){
      await new Promise(requestAnimationFrame);
      if(b.frame.phase!=='battle'||performance.now()-begin>30000)throw Error('recording stopped early');
    }
    recorder.stop();component.ready=false;
    crest.elapsed=(performance.now()-begin)/1000;
    return await movie;
  },spec.end);
  fs.writeFileSync(path.join(out,spec.name+'.webm'),Buffer.from(data,'base64'));
}
async function stills(p,f,spec){
  // Fixed-step simulation plus interpolated flight frames, in its own pass.
  const times=spec.seed===7?
    {birth:9.84,'gust-early':10.15,gust:10.325,'gust-wide':10.45,burst:10.7,
     'surge-rise':13.30,'surge-crest':13.50,'surge-break':13.75,'surge-foam':13.95,'next-claw':15.70}:
    {'phoenix-rise':5.5,phoenix:6.85,'phoenix-exit':9.6};
  for(const [key,at] of [...Object.entries(times),[null,spec.end]]){
    await f.evaluate(({key,at})=>{
      const b=inspectM2.b;
      let from=crest.draws.length;
      for(let i=0;i<600;i++){
        const delta=at-b.frame.now-b.elapsed;
        if(delta<1e-7)break;
        from=crest.draws.length;b.update(Math.min(.025,delta));
      }
      if(Math.abs(b.frame.now+b.elapsed-at)>.001)throw Error('sample clock');
      if(key)crest.shots.push({key,at,visible:crest.draws.slice(from).map(d=>d.k)});
    },{key,at});
    if(key){
      await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      await p.screenshot({path:path.join(out,key+'.png')});
    }
  }
}
function verify(d,mode){
  const seen=k=>d.draws.filter(a=>a.k==='reel_'+k);
  const shot=(key,k)=>assert.ok(d.shots.find(s=>s.key===key)?.visible.includes('reel_'+k),key+' missing '+k);
  const cast=(god,role)=>d.casts.find(c=>c.god===god&&c.role===role);
  const heard=(name,t)=>{
    if(mode!=='video')return;
    const cue='reel_'+name;
    assert.deepEqual(d.sounds.filter(s=>s.name===cue).map(s=>s.t),[t]);
    assert.ok(d.playing.includes(cue),'no audible '+cue);
  };
  if(d.seed===20){
    const bird=cast('ice','core');
    assert.ok(bird&&seen('phoenix').length);
    assert.ok(!seen('dragon').length&&!seen('orb').length);
    assert.ok(!d.playing.includes('reel_orb')&&!d.playing.includes('reel_roar'));
    heard('wing',bird.at);
    if(mode==='stills')shot('phoenix','phoenix');
    return;
  }
  const wind=cast('wind','innate'),hit=d.hits.find(h=>h.attackId===wind.id);
  const fan=seen('gust'),burst=seen('burst');
  assert.ok(fan.length&&burst.length&&!seen('wind').length);
  assert.ok(fan[0].t>=wind.at&&fan.at(-1).t<hit.at&&burst[0].t>=hit.at);
  heard('gust',hit.at);
  assert.equal(d.tides.length,1);assert.ok(d.claws.length>=2);
  const tide=d.tides[0];
  assert.deepEqual(d.claws[0],[tide.at,tide.petId]);
  assert.ok(d.pets.some(([id,birth])=>id===tide.petId&&birth<tide.at));
  heard('tide',tide.at);
  if(previous)return;
  assert.equal(seen('wave').length+seen('tide').length,0);
  const back=seen('surge_back'),front=seen('surge_front');
  assert.ok(back.length);assert.equal(back.length,front.length);
  for(const [i,a] of back.entries()){
    const b=front[i];
    assert.equal(a.layer,'Ground');assert.equal(b.layer,'Effects');
    assert.equal(a.t,b.t);assert.equal(Math.floor(a.frame),Math.floor(b.frame));
    assert.ok(a.t>=tide.at-1e-7&&a.t<tide.at+1.05+1e-7);
    for(const s of [a,b])assert.ok(Math.abs(s.x-28-3.14*tide.center.x)<.1&&Math.abs(s.y-544+4.24*tide.center.y)<.1);
  }
  if(mode==='stills'){
    assert.ok(fan[0].sx<.55&&fan.at(-1).sx>.9&&fan.at(-1).frame>=12);
    assert.ok(fan.every((a,i)=>a.frame>=0&&a.frame<=13&&(!i||a.frame>=fan[i-1].frame)));
    assert.ok(back.length>=19&&back[0].frame<2&&back.at(-1).frame>21);
    for(const key of ['gust-early','gust','gust-wide'])shot(key,'gust');
    shot('burst','burst');shot('next-claw','claw');
    for(const key of ['surge-rise','surge-crest','surge-break','surge-foam']){
      shot(key,'surge_back');shot(key,'surge_front');
    }
  }
}
async function play(open,spec,mode){
  const {p,f,errors}=await open(390,844,mode==='video'?1:2,true,{script:audioInit});
  try{
    await p.touchscreen.tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(({seed,god})=>{
      const {b,component}=inspectM2;
      component.ready=false;b.local.seed=seed;
      if(!b.send('favor',{god})?.accepted)throw Error('preference');
    },spec);
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle'&&inspectM2.b.sound.music.playing);
    await f.evaluate(prepare,spec);
    await p.waitForTimeout(250);
    if(mode==='video')await record(f,spec);else await stills(p,f,spec);
    const report=await f.evaluate(()=>crestReport());
    fs.writeFileSync(path.join(out,spec.name+'-'+mode+'.json'),JSON.stringify(report,null,2));
    assert.deepEqual(errors,[]);verify(report,mode);
    console.log('PASS',mode,spec.name,report.elapsed??report.shots.length,report.playing);
  }finally{await p.context().close();}
}
run(async open=>{
  fs.mkdirSync(out,{recursive:true});
  const modes=args.has('--video')?['video']:args.has('--stills')?['stills']:['video','stills'];
  for(const mode of modes)for(const spec of cases)await play(open,spec,mode);
},true).catch(e=>{console.error(e);process.exitCode=1;});
