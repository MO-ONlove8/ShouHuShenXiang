// Visual + integration | BLOCKING | production/technical/arc-check
// Precondition: Creator offline export and clean profiles. Steps: summon one god,
// capture normal game time with the Web Audio mix, then replay separately at 2x
// scale for frame inspection. Pass: the leader reaches three distinct victims,
// the arc overlaps the next link, dual heads diverge, pause holds and the
// restored phoenix triggers one cue. --previous must reject the older timing
// and frame layout. --hd also records the video at the screenshots' 2x scale.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const flags=new Set(process.argv.slice(2));
const previous=flags.has('--previous');
process.env.M2_DELIVERY=previous?'m5mist':'m5arc';
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,'../../production/technical/arc-check');
const expected=require('../../src/creator/assets/resources/audio_bank.json').clips;
const cases=[
  {name:'thunder',seed:18,god:'thunder',start:1.3,end:8},
  {name:'phoenix',seed:80,god:'ice',start:4.5,end:10.2}
];
function audioInit(){
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(target,...args){
    const result=connect.call(this,target,...args);
    if(target===this.context.destination){
      const mix=window.arcMix??(window.arcMix=this.context.createMediaStreamDestination());
      if(mix.context===this.context)connect.call(this,mix,...args);
    }
    return result;
  };
}
function prepare({seed,start,end,god}){
  const {b}=inspectM2,battle=b.engine.battle,session=battle.session;
  const d=window.arc={seed,start,end,draws:[],sounds:[],playing:[],shots:[]};
  const proto=b.hud.slots[0].unit.constructor.prototype,put=proto.put;
  const tracked=new Set(['reel_arc','reel_leader','reel_contact','reel_hit_thunder','reel_focus',
    'reel_bolt','reel_phoenix','reel_orb','reel_dragon']);
  proto.put=function(k,...args){
    put.call(this,k,...args);
    if(!tracked.has(k)||!this.node.activeInHierarchy||!this.sprite.spriteFrame)return;
    const [frame,x,y,sx,sy,angle,alpha]=args;
    d.draws.push({k,frame,x,y,sx,sy,angle,alpha,t:session.now});
  };
  const sound=b.sound,play=sound.play,clips=sound.budget.bank.clips;
  d.audio={wing:clips.reel_wing.duration,thunder:clips.reel_thunder0.group};
  const bird=b.art.sheets.reel_phoenix;
  d.bird=[bird.cols,bird.w,bird.h,bird.ox,bird.oy,bird.frames[0].rect.y];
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
  window.arcReport=()=>{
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
    const track=arcMix.stream.getAudioTracks()[0];
    if(track.readyState!=='live')throw Error('no game audio');
    stream.addTrack(track);
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:stream.getVideoTracks()[0].getSettings().width>600?9800000:4600000});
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
    arc.elapsed=(performance.now()-begin)/1000;
    return await movie;
  },spec.end);
  if(!previous)fs.writeFileSync(path.join(out,spec.name+'.webm'),Buffer.from(data,'base64'));
}
async function stills(p,f,spec){
  const times=spec.god==='thunder'?
    {launch:2.50,leader:2.55,approach:2.6,lock:2.675,hold:2.70,contact:2.75,hop:2.80,
      linger:2.9,cross:3.00,last:3.25,clear:3.70,pause:4.55,upgrade:5.45,
      dual:6.425,'dual-hop':6.525,'dual-clear':7.45}:
    {'phoenix-rise':5.5,phoenix:6.85,'phoenix-spread':7.38,'phoenix-exit':9.60};
  for(const [key,at] of [...Object.entries(times),[null,spec.end]]){
    await f.evaluate(({key,at})=>{
      const b=inspectM2.b;
      let from=arc.draws.length;
      for(let i=0;i<600;i++){
        const delta=at-b.frame.now-b.elapsed;
        if(delta<1e-7)break;
        from=arc.draws.length;b.update(Math.min(.025,delta));
      }
      if(Math.abs(b.frame.now+b.elapsed-at)>.001)throw Error('sample clock');
      if(key)arc.shots.push({key,at,visible:arc.draws.slice(from)});
      if(key==='pause'){
        const now=b.frame.now,count=arc.sounds.length;
        if(!b.send('pause')?.accepted)throw Error('pause rejected');
        for(let n=0;n<6;n++)b.update(.1);
        if(b.frame.phase!=='paused'||b.frame.now!==now||arc.sounds.length!==count)throw Error('pause advanced');
        if(!b.send('resume')?.accepted||b.frame.now!==now)throw Error('resume rejected');
        arc.pausedAt=now;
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
    const restored=()=>assert.deepEqual(d.sheets.reel_phoenix,[256,264,16]);
    if(previous){assert.throws(restored,assert.AssertionError);return;}
    restored();
    assert.deepEqual(d.bird,[8,244,251,122,77,1006]);
    assert.ok([1.88,2.47].includes(d.audio.wing));
    assert.equal(d.audio.wing,expected.reel_wing.duration);
    return;
  }
  assert.equal(d.casts.length,still?4:3);
  const cadence=()=>{
    for(const c of d.casts){
      const hits=d.hits.filter(h=>h.attackId===c.id);
      assert.equal(hits.length,3);
      for(let n=0;n<3;n++)assert.ok(Math.abs(hits[n].at-c.at-(n+1)*.25)<1e-6,
        'unexpected chain pulse '+(hits[n].at-c.at));
    }
  };
  if(previous){assert.throws(cadence,assert.AssertionError);return;}
  cadence();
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
  assert.ok(seen('leader').length&&seen('contact').length);
  assert.equal(d.audio.thunder,expected.reel_thunder0.group);
  if(d.audio.thunder==='discharge'){
    // Coincident first contacts of a split attack share a single transient.
    const starts=[...new Set(d.hits.filter(h=>h.segmentId==='chain:0').map(h=>h.at))];
    const cues=d.sounds.filter(c=>/thunder/.test(c.name));
    assert.deepEqual(cues,starts.map(t=>({name:'reel_thunder0',t})));
    if(!still)assert.deepEqual(d.playing,cues.map(c=>c.name));
  }
  assert.equal(seen('hit_thunder').length,0);
  assert.ok(seen('contact')[0].t>=d.hits[0].at-1e-7);
  if(still){
    const heads=['launch','leader','approach'].map(key=>shot(key,'leader')[0]);
    assert.ok(heads.every(Boolean));
    assert.ok(heads[0].y>heads[1].y&&heads[1].y>heads[2].y);
    const lock=shot('lock','leader')[0],hold=shot('hold','leader')[0],impact=shot('contact','contact')[0];
    assert.ok(lock&&hold&&impact);
    assert.ok(Math.hypot(lock.x-impact.x,lock.y-impact.y)<10,'leader did not settle at the target');
    assert.ok(Math.hypot(hold.x-impact.x,hold.y-impact.y)<10,'leader left before contact');
    assert.equal(shot('hold','contact').length,0);
    assert.equal(shot('hop','arc').length,2,'previous arc should linger into the second link');
    assert.equal(shot('linger','arc').length,1,'previous arc outlived its overlap');
    for(const k of ['contact','hop','cross','last'])assert.ok(shot(k,'contact').length>=1);
    const dual=shot('dual','leader');
    assert.equal(dual.length,2);assert.ok(Math.abs(dual[0].x-dual[1].x)>20);
    assert.equal(shot('dual-hop','contact').length,2);
    for(const k of ['clear','dual-clear'])assert.equal(d.shots.find(s=>s.key===k).visible.length,0);
  }
}
async function play(open,spec,mode){
  const {p,f,errors}=await open(390,844,mode==='video'&&!flags.has('--hd')?1:2,true,{script:audioInit});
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
    const report=await f.evaluate(()=>arcReport());
    if(!previous)fs.writeFileSync(path.join(out,spec.name+'-'+mode+'.json'),JSON.stringify(report,null,2));
    assert.deepEqual(errors,[]);verify(report,spec,mode);
    console.log(previous?'PASS previous version rejected':'PASS',mode,spec.name,report.elapsed??report.shots.length,report.playing,report.sheets.reel_phoenix);
  }finally{await p.context().close();}
}
run(async open=>{
  if(!previous)fs.mkdirSync(out,{recursive:true});
  const modes=flags.has('--video')?['video']:(previous||flags.has('--stills'))?['stills']:['video','stills'];
  for(const mode of modes)for(const spec of cases)await play(open,spec,mode);
},true).catch(e=>{console.error(e);process.exitCode=1;});
