// Visual + integration | BLOCKING | production/technical/mist-check
// Precondition: Creator offline export and clean profiles. Steps: summon one god,
// capture normal game time with the Web Audio mix, then replay separately at 2x
// scale for frame inspection. Pass: the leader reaches three distinct victims,
// dual heads diverge, pause holds and the single phoenix triggers one cue.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const flags=new Set(process.argv.slice(2));
const previous=flags.has('--previous');
process.env.M2_DELIVERY=previous?'m5crest':'m5mist';
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,'../../production/technical/mist-check');
const cases=[
  {name:'thunder',seed:18,god:'thunder',start:1.3,end:8},
  {name:'phoenix',seed:80,god:'ice',start:4.5,end:10.2}
];
function audioInit(){
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(target,...args){
    const result=connect.call(this,target,...args);
    if(target===this.context.destination){
      const mix=window.mistMix??(window.mistMix=this.context.createMediaStreamDestination());
      if(mix.context===this.context)connect.call(this,mix,...args);
    }
    return result;
  };
}
function prepare({seed,start,end,god}){
  const {b}=inspectM2,battle=b.engine.battle,session=battle.session;
  const d=window.mist={seed,start,end,draws:[],sounds:[],playing:[],shots:[]};
  const proto=b.hud.slots[0].unit.constructor.prototype,put=proto.put;
  const tracked=new Set(['reel_arc','reel_leader','reel_contact','reel_hit_thunder','reel_focus',
    'reel_bolt','reel_phoenix','reel_orb','reel_dragon']);
  proto.put=function(k,...args){
    put.call(this,k,...args);
    if(!tracked.has(k)||!this.node.activeInHierarchy||!this.sprite.spriteFrame)return;
    const [frame,x,y,sx,sy,angle,alpha]=args;
    d.draws.push({k,frame,x,y,sx,sy,angle,alpha,t:session.now});
  };
  const sound=b.sound,play=sound.play;
  sound.play=function(slot,cue){
    d.sounds.push({name:cue.sound,t:cue.t});return play.call(this,slot,cue);
  };
  for(const [name,src] of Object.entries(sound.sources)){
    if(!/^reel_(wing|orb|roar|thunder\d|crit_thunder)$/.test(name))continue;
    const trigger=src.play.bind(src);
    src.play=()=>{
      const result=trigger();
      setTimeout(()=>{if(src.playing&&src.volume>0)d.playing.push(name);},32);
      return result;
    };
  }
  // Summon at 0.60 s so the third enemy has already arrived on the first cast.
  for(let step=0;step<Math.round(start*20);step++){
    if(step===12&&!b.send('summon')?.accepted)throw Error('summon');
    b.update(.05);
  }
  const [unit]=b.frame.roster.units;
  if(unit.god!==god||unit.slot!==3||b.frame.roster.units.length!==1)throw Error('unexpected lineup');
  if(god==='ice'){
    // Grant only the first core upgrade. The actual clock controls its cast.
    const p=session.progression;
    p.core.ice=1;p.acquired.push('ice_core_1');
    Object.defineProperty(session,'progression',{value:p,configurable:true});
    battle.onProgression(session.now);
  }
  window.mistReport=()=>{
    const log=session.traceSince(0).entries;
    d.casts=log.filter(e=>e.kind==='ability-start');
    d.hits=log.filter(e=>e.kind==='resolved-hit');
    d.sheets=Object.fromEntries([...tracked].filter(k=>b.art.sheets[k]).map(k=>{
      const s=b.art.sheets[k];return [k,[s.cw,s.ch,s.frames.length]];
    }));
    return d;
  };
}
async function record(f,spec){
  const data=await f.evaluate(async end=>{
    const {component,b}=inspectM2;
    const stream=document.getElementById('GameCanvas').captureStream(30);
    const track=mistMix.stream.getAudioTracks()[0];
    if(track.readyState!=='live')throw Error('no game audio');
    stream.addTrack(track);
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:4600000});
    const parts=[],movie=new Promise(resolve=>{
      recorder.ondataavailable=e=>parts.push(e.data);
      recorder.onstop=()=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(parts));
      };
    });
    const begin=performance.now();
    recorder.start();component.ready=true;
    while(b.frame.now<end-1e-7){
      await new Promise(requestAnimationFrame);
      if(b.frame.phase!=='battle'||performance.now()-begin>30000)throw Error('recording interrupted');
    }
    recorder.stop();component.ready=false;
    mist.elapsed=(performance.now()-begin)/1000;
    return await movie;
  },spec.end);
  if(!previous)fs.writeFileSync(path.join(out,spec.name+'.webm'),Buffer.from(data,'base64'));
}
async function stills(p,f,spec){
  const times=spec.god==='thunder'?
    {launch:2.55,leader:2.725,approach:2.825,contact:2.90,hop:3.00,cross:3.10,last:3.25,clear:3.55,
      pause:4.55,upgrade:5.45,dual:6.425,'dual-hop':6.62,'dual-clear':7.25}:
    {'phoenix-rise':5.5,phoenix:6.85,'phoenix-spread':7.38,'phoenix-exit':9.60};
  for(const [key,at] of [...Object.entries(times),[null,spec.end]]){
    await f.evaluate(({key,at})=>{
      const b=inspectM2.b;
      let from=mist.draws.length;
      for(let i=0;i<600;i++){
        const delta=at-b.frame.now-b.elapsed;
        if(delta<1e-7)break;
        from=mist.draws.length;b.update(Math.min(.025,delta));
      }
      if(Math.abs(b.frame.now+b.elapsed-at)>.001)throw Error('sample clock');
      if(key)mist.shots.push({key,at,visible:mist.draws.slice(from)});
      if(key==='pause'){
        const now=b.frame.now,count=mist.sounds.length;
        if(!b.send('pause')?.accepted)throw Error('pause rejected');
        for(let n=0;n<6;n++)b.update(.1);
        if(b.frame.phase!=='paused'||b.frame.now!==now||mist.sounds.length!==count)throw Error('pause advanced');
        if(!b.send('resume')?.accepted||b.frame.now!==now)throw Error('resume rejected');
        mist.pausedAt=now;
      }
      if(key==='upgrade'){
        const a=b.engine.battle.abilities,p=a.progression;
        Object.defineProperty(a,'progression',{value:{...p,normal:{...p.normal,thunder_dual:true}},configurable:true});
      }
    },{key,at});
    if(key&&!previous&&key!=='upgrade'){
      await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      await p.screenshot({path:path.join(out,key+'.png')});
    }
  }
}
function verify(d,spec,mode){
  const seen=k=>d.draws.filter(a=>a.k==='reel_'+k);
  const shot=(key,k)=>d.shots.find(s=>s.key===key).visible.filter(a=>a.k==='reel_'+k);
  const still=mode==='stills';
  assert.ok(d.casts.every(c=>c.god===spec.god&&c.role!=='innate'));
  assert.equal(seen('dragon').length+seen('orb').length+seen('focus').length+seen('bolt').length,0);
  if(spec.god==='ice'){
    const core=d.casts.filter(c=>c.role==='core');
    assert.equal(core.length,1);
    assert.ok(seen('phoenix').length>0);
    assert.ok(!d.playing.includes('reel_roar')&&!d.playing.includes('reel_orb'));
    if(still){
      for(const k of ['phoenix-rise','phoenix','phoenix-spread','phoenix-exit'])assert.equal(shot(k,'phoenix').length,1);
    }else{
      assert.deepEqual(d.sounds.filter(c=>c.name==='reel_wing').map(c=>c.t),[core[0].at]);
      assert.deepEqual(d.playing,['reel_wing']);
    }
    const sharp=()=>assert.deepEqual(d.sheets.reel_phoenix,[340,300,16]);
    if(previous)assert.throws(sharp,assert.AssertionError);else sharp();
    return;
  }
  assert.equal(d.casts.length,still?4:3);
  const firstTargets=[];
  for(const c of d.casts){
    assert.equal(c.role,'body');
    const hits=d.hits.filter(h=>h.attackId===c.id);
    assert.deepEqual(hits.map(h=>h.segmentId),['chain:0','chain:1','chain:2']);
    assert.equal(new Set(hits.map(h=>h.targetId)).size,3);
    firstTargets.push(hits[0].targetId);
  }
  if(still){
    assert.ok(d.pausedAt>4.5);
    assert.notEqual(firstTargets[2],firstTargets[3]);
  }else assert.ok(d.playing.some(n=>/^reel_(thunder\d|crit_thunder)$/.test(n)));
  assert.ok(seen('arc').length);
  const newEffect=()=>assert.ok(seen('leader').length&&seen('contact').length);
  if(previous){assert.throws(newEffect,assert.AssertionError);return;}
  newEffect();
  assert.equal(seen('hit_thunder').length,0);
  assert.ok(seen('contact')[0].t>=d.hits[0].at-1e-7);
  if(still){
    const heads=['launch','leader','approach'].map(key=>shot(key,'leader')[0]);
    assert.ok(heads.every(Boolean));
    assert.ok(heads[0].y>heads[1].y&&heads[1].y>heads[2].y);
    for(const k of ['contact','hop','cross','last'])assert.ok(shot(k,'contact').length>=1);
    const dual=shot('dual','leader');
    assert.equal(dual.length,2);assert.ok(Math.abs(dual[0].x-dual[1].x)>20);
    for(const k of ['clear','dual-clear'])assert.equal(d.shots.find(s=>s.key===k).visible.length,0);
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
    const report=await f.evaluate(()=>mistReport());
    if(!previous)fs.writeFileSync(path.join(out,spec.name+'-'+mode+'.json'),JSON.stringify(report,null,2));
    assert.deepEqual(errors,[]);verify(report,spec,mode);
    console.log('PASS',mode,spec.name,report.elapsed??report.shots.length,report.playing,report.sheets.reel_phoenix);
  }finally{await p.context().close();}
}
run(async open=>{
  if(!previous)fs.mkdirSync(out,{recursive:true});
  const modes=flags.has('--video')?['video']:flags.has('--stills')?['stills']:['video','stills'];
  for(const mode of modes)for(const spec of cases)await play(open,spec,mode);
},true).catch(e=>{console.error(e);process.exitCode=1;});
