// Visual + integration | BLOCKING | production/technical/trio-check/combat-*
// Precondition: the offline export, two disposable contexts and ordinary roster seeds.
// Steps: summon three heroes, assign isolated level-one upgrade fixtures, step the game.
// Expected result: all five attacks and their skills use the correct sprites and audio.
// Pass criteria: each captured sprite is active, its audio source plays and each first
// upgrade launches .6 seconds after acquisition. No network requests or browser errors.
'use strict';
const previous=process.argv.includes('--previous');
process.env.M2_DELIVERY=previous?'m5reel':'m5trio';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,'../../production/technical/trio-check');
// Timings are 50ms simulation steps. Seed 20 gets two ice heroes on distinct
// clocks and therefore exercises the phoenix and ordinary orb in one match.
const cases=[
  {seed:7,god:'fire',grant:{90:'wind',180:'water',300:'fire'},end:390,
    shots:{53:'head_wind',69:'head_fire',86:'head_water',119:'wind',198:'tide',274:'claw',337:'dragon'},
    sounds:['vortex','tide','claw','roar','crush']},
  {seed:20,god:'ice',grant:{90:'ice',240:'thunder'},end:570,
    shots:{56:'arc',88:'head_ice',143:'phoenix',212:'frost',261:'bolt',271:'bolt',281:'bolt',553:'orb'},
    sounds:['wing','frost','storm','bolt0','bolt1','bolt2']}
];
async function test(open,{seed,god,grant,end,shots,sounds}){
  const {p,f,errors}=await open(390,844,2);
  try{
    await p.touchscreen.tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(({seed,god})=>{
      const {b,component}=inspectM2;
      component.ready=false;b.local.seed=seed;
      if(!b.send('favor',{god})?.accepted)throw Error('preference');
    },{seed,god});
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle'&&inspectM2.b.sound.music.playing);
    await f.evaluate(({seed,grant,shots})=>{
      const {b}=inspectM2;
      const d=window.audit={seed,grants:[],casts:[],voices:[],playing:[],frames:{},draws:{}};
      const pieces=b.hud.slots[0].unit.constructor.prototype,put=pieces.put;
      let active=new Set(),step=0;
      pieces.put=function(key,...args){
        put.call(this,key,...args);
        if(!key.startsWith('reel_')||!this.node.activeInHierarchy||!this.sprite.spriteFrame)return;
        d.draws[key]=(d.draws[key]||0)+1;active.add(key);
      };
      const sound=b.sound,play=sound.play,launch=sound.launch;
      sound.launch=function(god,role,t,...args){
        if(role==='core')d.casts.push({god,t});
        return launch.call(this,god,role,t,...args);
      };
      sound.play=function(slot,cue){
        d.voices.push({slot,name:cue.sound,t:cue.t});
        return play.call(this,slot,cue);
      };
      for(const [name,s] of Object.entries(sound.sources)){
        const start=s.play.bind(s);
        s.play=()=>{
          const now=b.frame.now,result=start();
          setTimeout(()=>{if(s.playing&&s.volume>0)d.playing.push({name,now});},12);
          return result;
        };
      }
      window.advanceCombat=until=>{
        for(;step<until;step++){
          if([0,15,30].includes(step)&&!b.send('summon')?.accepted)throw Error('summon');
          const god=grant[step];
          if(god){
            // Only supply the chosen upgrade in memory. Use the actual progression event,
            // clocks, hero AI, real projectiles, collisions, actors and mixer unchanged.
            const battle=b.engine.battle,session=battle.session,p=session.progression;
            p.core[god]=1;p.acquired.push(god+'_core_1');
            Object.defineProperty(session,'progression',{value:p,configurable:true});
            d.grants.push({god,t:session.now});battle.onProgression(session.now);
          }
          active.clear();b.update(.05);
          if(b.frame.phase!=='battle')throw Error('early stop '+b.frame.phase);
        }
        if(shots[until])d.frames[until]={now:b.frame.now,seen:[...active]};
        return [...active];
      };
    },{seed,grant,shots});
    const stops=new Set(Object.keys(shots).map(Number));
    for(let step=5;step<=end;step+=5)stops.add(step);
    for(const stop of [...stops].sort((a,b)=>a-b)){
      const active=await f.evaluate(t=>window.advanceCombat(t),stop);
      const key=shots[stop];
      if(key){
        assert.ok(active.includes('reel_'+key),key+' missing at '+stop+'/20 in '+active);
        await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
        if(!previous)await p.screenshot({path:path.join(out,'combat-'+key+(key==='bolt'?'-'+stop:'')+'.png')});
      }else await p.waitForTimeout(19);
    }
    const d=await f.evaluate(()=>window.audit);
    if(!previous)fs.writeFileSync(path.join(out,'combat-'+seed+'.json'),JSON.stringify(d,null,2)+'\n');
    const playing=[...new Set(d.playing.map(t=>t.name))];
    for(const key of sounds)assert.ok(playing.includes('reel_'+key),'missing '+key+' in '+playing);
    for(const {god,t} of d.grants){
      const first=d.casts.find(c=>c.god===god);
      assert.ok(first&&Math.abs(first.t-t-.6)<.051,'first cast '+JSON.stringify({god,t,first}));
      assert.ok(d.draws['reel_hit_'+god],god+' impact');
      const variants=playing.filter(key=>key.startsWith('reel_'+god)&&/\d$/.test(key));
      assert.ok(variants.length>=2, god+' hit did not vary: '+variants);
      if(god!=='water')assert.ok(playing.includes('reel_lift_'+god),god+' lead-in sound');
    }
    if(god==='ice'){
      const strikes=d.voices.filter(v=>/^reel_bolt\d$/.test(v.name));
      assert.equal(strikes.length,6,'expected two complete thunder sequences');
      for(const [i,v] of strikes.entries()){
        assert.equal(v.name,'reel_bolt'+(i%3));
        if(i%3)assert.ok(Math.abs(v.t-strikes[i-1].t-.5)<1e-6,'strike spacing');
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',seed,stepSummary(d),sounds.join(' '));
  }finally{await p.context().close();}
}
function stepSummary(d){
  return {frames:Object.keys(d.frames).length,voices:d.voices.length,playing:d.playing.length,casts:d.casts};
}
run(async open=>{
  fs.mkdirSync(out,{recursive:true});
  for(const c of cases)await test(open,c);
},true).catch(e=>{console.error(e);process.exitCode=1;});
