// Integration / Visual | BLOCKING | production/technical/reel-check/combat-*
// Precondition: exported m5reel HTML in fresh, offline Chromium contexts.
// Steps: earn upgrades at seeds 7 (fire) and 37 (thunder), pause and resume mid-dragon.
// Expected result: five distinct flying attacks, impacts, fire dragon and three ground strikes.
// Pass criteria: displayed sprites and playing clips observed, no external requests or page errors.
// Regression control: --previous targets the original game and must fail on the first windup.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const previous=process.argv.includes('--previous');
process.env.M2_DELIVERY=previous?'m5pocket':'m5reel';
const {run}=require('../m2/play.cjs');
const qa=path.resolve(__dirname,'../../production/technical/reel-check');
const source=fs.readFileSync(path.resolve(__dirname,'../../tests/m3/campaign-smoke.mjs'),'utf8');
const policy=source.slice(source.indexOf('const priority='),source.indexOf('if(import.meta.main)'))
  .replace('export function','function');
assert.match(policy,/function play\(engine\)/);
const captures=[
  // Game time, screenshot name, required live sprite.
  [2.25,'windup','hand_wind'],[2.65,'wind','head_wind'],[3,'impact','hit_wind'],
  [3.45,'fire','head_fire'],[4.3,'water','head_water'],[40.25,'thunder','arc'],
  [63.7,'dragons','dragon'],[66.55,'ice','head_ice'],[128.95,'dragon','dragon']
];
const lightning=[[134.2,'storm-1','bolt'],[134.7,'storm-2','bolt'],[135.2,'storm-3','bolt']];

async function inspect(open,seed,god,shots,windows){
  const {p,f,errors}=await open(390,844,2);
  try{
    await p.touchscreen.tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(({seed,god})=>{
      const {b,component}=inspectM2;
      component.ready=false; // Drive updates explicitly, preserving all original AI, combat and card rules.
      b.local.seed=seed;
      if(!b.send('favor',{god})?.accepted)throw Error('preference not applied');
    },{seed,god});
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle'&&inspectM2.b.sound.music.playing);
    await f.evaluate('(()=>{const assert={ok(v,m){if(!v)throw Error(m)}};'+policy+';window.play=play;})()');
    await f.evaluate(()=>{
      const {b}=inspectM2;
      const data=window.audit={cost:[],steps:0,voices:[],playing:[],frames:{},draws:{},active:[],maxSprites:0};
      const pieces=b.hud.slots[0].unit.constructor.prototype,put=pieces.put;
      pieces.put=function(key,index,...args){
        put.call(this,key,index,...args);
        if(!key.startsWith('reel_')||!this.node.activeInHierarchy||!this.sprite.spriteFrame)return;
        data.draws[key]=(data.draws[key]||0)+1;
        data.active.push(key);
      };
      const sound=b.sound,playSound=sound.play;
      sound.play=function(slot,e){
        data.voices.push({slot,name:e.sound,at:e.t,now:b.frame.now});
        return playSound.call(this,slot,e);
      };
      // Verify actual audible-source starts separately from the budget admission log.
      for(const [name,s] of Object.entries(sound.sources)){
        const play=s.play.bind(s);
        s.play=()=>{
          const now=b.frame.now,result=play();
          setTimeout(()=>{if(s.playing&&s.volume>0)data.playing.push({name,now});},12);
          return result;
        };
      }
    });
    const frames={};
    for(const [start,end] of windows){
      const requested=shots.filter(([t])=>t>=start&&t<=end);
      const stops=requested.map(([t])=>t);
      for(let t=start;t<=end;t+=.5)stops.push(t);
      for(const until of [...new Set([...stops,end])].sort((a,b)=>a-b)){
        const capture=requested.find(([t])=>t===until);
        const active=await f.evaluate(({start,until,label})=>{
          const {b}=inspectM2,e=b.engine,d=window.audit;
          // Issue genuine gameplay commands only at 750 ms boundaries, even when seeking.
          const command=()=>play({frame:()=>e.frame(),handle:(op,payload)=>b.local.handle(op,payload)});
          while(e.frame().now<start-1e-6){
            if(e.battle.session.result)throw Error('Unexpected early result');
            command();e.advance(.75);
          }
          if(b.frame.now<start-1e-6){b.damage.clear();b.refresh();}
          while(b.frame.now<until-1e-6){
            if(Math.abs(b.frame.now/.75-Math.round(b.frame.now/.75))<1e-5)command();
            const at=performance.now();d.active=[];
            b.update(.05);
            d.steps++;d.cost.push(performance.now()-at);
            d.maxSprites=Math.max(d.maxSprites,d.active.length);
            if(b.frame.phase!=='battle'||d.steps>1500)throw Error('Blocked at '+b.frame.now);
          }
          const seen=[...new Set(d.active)];
          if(label)d.frames[label]={time:b.frame.now,seen};
          return seen;
        },{start,until,label:capture?.[1]});
        // Allow Creator's scheduled sound batches and renderer to drain before observing them.
        await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
        if(seed===7&&until===128.25){
          // Pausing suspends sound but does not cancel the flight or its first impact.
          await p.touchscreen.tap(29,42);
          await f.waitForFunction(()=>inspectM2.b.frame.phase==='paused',null,{timeout:2500});
          await p.touchscreen.tap(279,616);
          await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle',null,{timeout:2500});
          assert.ok(await f.evaluate(()=>inspectM2.b.frame.projectiles.some(a=>a.kind==='fire_dragon')));
        }
        if(capture){
          const [,name,key]=capture;
          assert.ok(active.includes('reel_'+key),name+' at '+until+'s missing reel_'+key+' in '+active.join(','));
          frames[name]=path.join(qa,'combat-'+name+'.png');
          await p.screenshot({path:frames[name]});
        }
      }
    }
    const result=await f.evaluate(()=>{
      const {b}=inspectM2,{cost,active,...log}=window.audit;
      cost.sort((a,b)=>a-b);
      return {...log,acquired:b.frame.progression.acquired,p95UpdateMs:cost[Math.floor(cost.length*.95)]};
    });
    fs.writeFileSync(path.join(qa,'combat-'+seed+'.json'),JSON.stringify(result,null,2)+'\n');
    assert.ok(result.p95UpdateMs<250,'CPU time for one 50ms update exceeded 250ms at p95');
    const played=result.playing.map(v=>v.name);
    const required=seed===7?['reel_lift_wind','reel_roar','reel_crush']:['reel_bolt0','reel_bolt1','reel_bolt2'];
    for(const name of required)assert.ok(played.includes(name),'not playing '+name+' in '+played);
    if(seed===7){
      for(const god of ['wind','water','fire','thunder','ice']){
        assert.ok(result.draws['reel_hit_'+god],god+' impact');
        if(god!=='thunder')assert.ok(result.draws['reel_trail_'+god],god+' trail');
      }
      assert.ok(played.some(n=>/^reel_(wind|water|fire|thunder|ice)\d$/.test(n)),'no elemental impact sound');
      assert.equal(result.voices.filter(v=>v.name==='reel_crush'&&v.at>128.25&&v.at<130.5).length,1,
        'dragon must retain one first impact after resuming');
    }else{
      const bolts=result.voices.filter(v=>v.at>=134&&v.at<135.5&&/^reel_bolt/.test(v.name));
      assert.deepEqual(bolts.map(v=>v.name),required);
      for(const v of bolts)assert.ok(Math.abs(v.now-v.at)<.051,'strike delayed');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',seed,god,result.steps,'updates, CPU p95 ms',result.p95UpdateMs,'sprites',result.maxSprites,
      'voices',result.voices.length,'playing',played.length,'shots',Object.keys(frames).length);
  }finally{await p.context().close();}
}
// Optional independent, real-time capture of the unmodified mix. Tee only the game's
// Web Audio outputs into an in-memory stream, without touching the microphone or OS.
async function record(open){
  const {p,f,errors}=await open(390,844,1,true,{script:()=>{
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(target,...args){
      const result=connect.call(this,target,...args);
      if(target===this.context.destination){
        const tap=window.mixTap??(window.mixTap=this.context.createMediaStreamDestination());
        if(tap.context===this.context)connect.call(this,tap,...args);
      }
      return result;
    };
  }});
  try{
    await p.touchscreen.tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(()=>{const {b}=inspectM2;b.local.seed=7;b.send('favor',{god:'fire'});});
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>window.mixTap&&inspectM2.b.sound.music.playing,null,{timeout:6000});
    await f.evaluate(()=>{
      const recorder=window.recorder=new MediaRecorder(mixTap.stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:128000});
      const chunks=[];
      window.soundFile=new Promise(resolve=>{
        recorder.ondataavailable=e=>chunks.push(e.data);
        recorder.onstop=()=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob(chunks));
        };
      });
      recorder.start();
    });
    for(let i=0;i<3;i++){
      await p.touchscreen.tap(338,600);
      await p.waitForTimeout(735);
    }
    await f.waitForFunction(()=>inspectM2.b.frame.now>7.6,null,{timeout:18000});
    const capture=await f.evaluate(async()=>{
      recorder.stop();
      return {encoded:await soundFile,heroes:inspectM2.b.frame.roster.units.map(u=>u.god)};
    });
    const bytes=Buffer.from(capture.encoded,'base64');
    assert.ok(bytes.length>30000,'no audible mix');assert.equal(capture.heroes.length,3);
    fs.writeFileSync(path.join(qa,previous?'combat-old.webm':'combat-live.webm'),bytes);
    assert.deepEqual(errors,[]);
    console.log('PASS',capture.heroes,bytes.length,'bytes Web Audio');
  }finally{await p.context().close();}
}
run(async open=>{
  fs.mkdirSync(qa,{recursive:true});
  if(process.argv.includes('--record'))return record(open);
  // Every start/end is a multiple of the campaign's 750 ms command period.
  await inspect(open,7,'fire',captures,[[0,6],[39,42],[61.5,67.5],[126.75,130.5]]);
  await inspect(open,37,'thunder',lightning,[[132.75,135.75]]);
},true).catch(error=>{console.error(error);process.exitCode=1;});
