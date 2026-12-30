// Visual + integration | BLOCKING | production/technical/tide-check
// Precondition: offline Creator export, clean profile, temporary upgrade fixtures.
// Steps: play two deterministic starts, step the real game clocks and sample active nodes.
// Expected: skills signal their targets, only the first actual pet attack emits the wave.
// Pass: trace, sprite timing and recipients agree, sounds play and browser stays offline.
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const previous=process.argv.includes('--previous');
const arc=process.env.M2_DELIVERY==='m5arc';
const mist=arc||process.env.M2_DELIVERY==='m5mist';
const crest=mist||process.env.M2_DELIVERY==='m5crest';
const frost=crest||process.env.M2_DELIVERY==='m5frost';
process.env.M2_DELIVERY=arc?'m5arc':mist?'m5mist':crest?'m5crest':frost?'m5frost':previous?'m5trio':'m5tide';
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,arc?'../../production/technical/arc-check':mist?'../../production/technical/mist-check':crest?'../../production/technical/crest-check':frost?'../../production/technical/frost-check':'../../production/technical/tide-check');
const cases=[
  {seed:7,god:'fire',grant:{90:'wind',180:'water'},end:380},
  {seed:20,god:'ice',grant:{},end:200}
];
async function play(open,spec){
  const {p,f,errors}=await open(390,844,2);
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
    await f.evaluate(({seed,grant,end,frost,crest})=>{
      const {b}=inspectM2,battle=b.engine.battle,session=battle.session;
      const d=window.audit={seed,shots:{},sounds:[],plays:[],boosts:[],attacks:[],tides:[],waves:[],oldWaves:0,
        innate:[],hits:[],boostMismatch:[]};
      const pieces=b.hud.slots[0].unit.constructor.prototype,put=pieces.put;
      const observed=new Set(['reel_gust','reel_burst','reel_focus','reel_bless','reel_wave','reel_surge_front','reel_surge_back','reel_claw','reel_wind','reel_tide']);
      const active=[];
      pieces.put=function(k,...args){
        put.call(this,k,...args);
        if(!observed.has(k)||!this.node.activeInHierarchy||!this.sprite.spriteFrame)return;
        const [frame,x,y,sx,sy]=args;
        active.push({k,frame,x,y,sx,sy});
      };
      const sound=b.sound,play=sound.play;
      sound.play=function(slot,cue){
        d.sounds.push({k:cue.sound,t:cue.t});return play.call(this,slot,cue);
      };
      for(const [k,a] of Object.entries(sound.sources)){
        const start=a.play.bind(a);
        a.play=()=>{
          const result=start();
          setTimeout(()=>{if(a.playing&&a.volume>0)d.plays.push(k);},10);
          return result;
        };
      }
      let step=0,cursor=0;
      window.advanceTide=()=>{
        const until=Math.min(step+4,end);
        while(step<until){
          if([0,15,30].includes(step)&&!b.send('summon')?.accepted)throw Error('summon');
          const god=grant[step];
          if(god){
            // Only grant access to the core. Never schedule a hit or fake a draw.
            const progress=session.progression;
            progress.core[god]=1;progress.acquired.push(god+'_core_1');
            Object.defineProperty(session,'progression',{value:progress,configurable:true});
            battle.onProgression(session.now);
          }
          step++;active.length=0;b.update(.05);
          if(b.frame.phase!=='battle')throw Error('early stop '+b.frame.phase);
          const now=b.frame.now,trace=session.traceSince(cursor);
          cursor=trace.nextCursor;
          for(const e of trace.entries){
            if(e.kind==='ability-start'&&e.role==='innate')d.innate.push({id:e.id,god:e.god,t:e.at});
            if(e.kind==='resolved-hit'&&d.innate.some(a=>a.id===e.attackId))
              d.hits.push({id:e.attackId,t:e.at,target:e.targetId});
            if(e.kind==='water-boost'){
              const target=b.frame.roster.units.find(u=>u.id===e.targetId);
              d.boosts.push({t:e.at,slot:target.slot,id:target.id,expires:e.expiresAt});
            }
            if(e.kind==='actor-event'&&e.event.kind==='pet-attack')
              d.attacks.push({pet:e.event.petId,t:e.at,target:e.event.targetId});
            if(e.kind==='pet-tide')d.tides.push(e);
          }
          const pet=b.frame.pets[0];
          if(pet&&!d.pet)d.pet={id:pet.id,t:pet.bornAt};
          const shot=(name)=>{if(d.shots[name])return;d.shots[name]={now,active:[...active]};return name;};
          const visible=k=>active.find(v=>v.k==='reel_'+(crest&&k==='wave'?'surge_front':k));
          for(const badge of active.filter(v=>v.k==='reel_bless')){
            const target=d.boosts.find(b=>Math.abs(badge.x-(frost?21.5:37.5)-52.5*(b.slot%7))<1&&
              Math.abs(badge.y-((frost?676:685)+46*Math.floor(b.slot/7)))<1&&b.t<=now+1e-7&&b.expires>=now-1e-7);
            if(!target)d.boostMismatch.push({now,badge});
          }
          if(visible('tide'))d.oldWaves++;
          if(visible('wave'))d.waves.push({now,...visible('wave')});
          const focus=visible('focus');
          const key=(seed===7&&step===119&&shot('vortex'))||(seed===7&&step===198&&shot('birth'))||
            (step===207&&shot('gust'))||(visible('burst')?.frame>=3&&shot('burst'))||
            (step===252&&shot('bless'))||(focus?.frame>=2&&focus.frame<5&&shot('warning'))||
            (focus?.frame>=7&&shot('strike'))||(visible('wave')?.frame>=6&&shot('wave'))||
            (d.attacks.length>1&&visible('claw')?.frame>=3&&shot('next-claw'));
          if(key)return {key,step};
        }
        return {step};
      };
    },{...spec,frost,crest});
    for(let step=0;step<spec.end;){
      const stop=await f.evaluate(()=>window.advanceTide());
      step=stop.step;
      if(stop.key&&!previous){
        await f.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        await p.screenshot({path:path.join(out,stop.key+'.png')});
      }else await p.waitForTimeout(22);
    }
    await p.waitForTimeout(80);
    const d=await f.evaluate(()=>window.audit);
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(out,(previous?'previous-':'events-')+spec.seed+'.json'),JSON.stringify(d,null,2)+'\n');
    return d;
  }finally{await p.context().close();}
}
function verify(d){
  const seen=(shot,k)=>d.shots[shot]?.active.filter(a=>a.k==='reel_'+k)??[];
  const heard=k=>assert.ok(d.plays.includes(k),'no audible '+k+' in '+d.plays);
  if(d.seed===7){
    assert.ok(d.pet&&d.attacks.length>=2,'need a pet that landed two hits');
    assert.equal(d.oldWaves,0,'old birth tide is still visible');
    assert.ok(d.pet.t<=d.shots.birth.now&&d.shots.birth.now<d.attacks[0].t);
    assert.ok(!seen('birth',crest?'surge_front':'wave').length);
    assert.equal(d.tides.length,1,'one tide for this pet');
    const t=d.tides[0];
    assert.equal(t.petId,d.pet.id);assert.equal(t.at,d.attacks[0].t);assert.equal(t.radius,12);
    assert.ok(Array.isArray(t.targetIds)&&new Set(t.targetIds).size===t.targetIds.length);
    assert.ok(d.waves.length>1&&d.shots.wave);
    for(const w of d.waves){
      assert.ok(w.now>=t.at-1e-7&&w.now<t.at+(crest?1.05:1),'wave outside first contact');
      assert.ok(Math.abs(w.x-28-3.14*t.center.x)<.1&&Math.abs(w.y-544+4.24*t.center.y)<.1,'wave drift');
      // Compare the projected footprint, not the old sheet's circular UV radius.
      const rx=crest?38:75,ry=crest?51:75;
      assert.ok(Math.abs(rx*w.sx-3.14*t.radius)<.1&&Math.abs(ry*w.sy-4.24*t.radius)<.1,'radius mismatch');
    }
    const audible=k=>d.sounds.filter(a=>a.k===k).map(a=>a.t);
    assert.deepEqual(audible('reel_tide'),[t.at]);
    assert.ok(audible('reel_claw').some(at=>at>t.at)&&seen('next-claw','claw').length);
    assert.ok(seen('vortex','wind').length&&seen('gust','gust').length&&seen('burst','burst').length);
    const launch=d.innate.find(a=>a.god==='wind'),contact=d.hits.find(h=>h.id===launch.id);
    assert.ok(launch.t<=d.shots.gust.now&&d.shots.gust.now<contact.t&&contact.t<=d.shots.burst.now);
    assert.deepEqual(d.boostMismatch,[]);
    const recipients=d.boosts.filter(b=>b.t<=d.shots.bless.now&&d.shots.bless.now<b.expires);
    assert.equal(recipients.length,2);
    const marks=seen('bless','bless');
    assert.equal(marks.length,2);
    for(const {slot} of recipients)assert.ok(marks.some(m=>Math.abs(m.x-((frost?21.5:37.5)+52.5*(slot%7)))<1));
    for(const k of ['reel_tide','reel_claw','reel_gust','bless'])heard(k);
  }else{
    assert.ok(seen('warning','focus').length&&seen('strike','focus').length,'missing warning or strike');
    const lock=d.innate.find(a=>a.god==='thunder'),hits=d.hits.filter(h=>h.id===lock.id);
    assert.equal(hits.length,1);assert.ok(Math.abs(hits[0].t-lock.t-.25)<1e-6);
    assert.ok(lock.t<=d.shots.warning.now&&d.shots.warning.now<hits[0].t&&hits[0].t<=d.shots.strike.now);
    heard('reel_focus');
  }
  console.log('PASS',d.seed,Object.keys(d.shots).join(' '),d.tides);
}
run(async open=>{
  fs.mkdirSync(out,{recursive:true});
  const runs=[];
  for(const spec of cases)runs.push(await play(open,spec));
  const failed=[];
  for(const d of runs)try{verify(d);}catch(e){failed.push(e.message);}
  assert.deepEqual(failed,[]);
},true).catch(error=>{console.error(error);process.exitCode=1;});
