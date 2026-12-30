// Creator offline integration. Temporary encounters use the real simulator,
// renderer, combat clocks and four-channel Web Audio mix. No production hooks.
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const gated=process.env.M2_DELIVERY==='m5ice';
process.env.M2_DELIVERY=gated?'m5ice':'m5frost';
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,gated?'../../production/technical/ice-check':'../../production/technical/frost-check');
const audioInit=()=>{
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(target,...args){
    const result=connect.call(this,target,...args);
    if(target===this.context.destination){
      const s=window.mix??(window.mix=this.context.createMediaStreamDestination());
      if(s.context===this.context)connect.call(this,s,...args);
    }
    return result;
  };
};
async function play(open,seed){
  const {p,f,errors}=await open(390,844,1,true,{script:audioInit});
  try{
    await p.touchscreen.tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(seed=>{
      const {b,component}=inspectM2;
      component.ready=false;b.local.seed=seed;
      if(!b.send('favor',{god:seed===5?'water':'ice'})?.accepted)throw Error('favor');
      if(seed===80){
        const make=b.local.make;
        b.local.make=function(...args){
          const e=make.apply(this,args);
          e.data.config.waves[0].batches[0].entries=[60,65,70].map(x=>({time:0,x}));
          return e;
        };
      }
    },seed);
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle'&&inspectM2.b.sound.music.playing);
    const report=await f.evaluate(async seed=>{
      const {b}=inspectM2,battle=b.engine.battle,session=battle.session,a=battle.abilities;
      const voices=[],heads=[],buffs=[],playing=[],d=window.evidence={voices,heads,buffs,playing};
      const sound=b.sound,play=sound.play;
      sound.play=function(slot,cue){
        voices.push([cue.sound,cue.t,slot]);
        return play.call(this,slot,cue);
      };
      for(const k of ['reel_wing','reel_orb','reel_roar']){
        const s=sound.sources[k],start=s.play.bind(s);
        s.play=()=>{
          const r=start();setTimeout(()=>{if(s.playing&&s.volume>0)playing.push(k);},50);return r;
        };
      }
      const proto=b.hud.slots[0].unit.constructor.prototype,put=proto.put;
      let marks=[];
      proto.put=function(k,...args){
        put.call(this,k,...args);
        if(!this.node.activeInHierarchy||!this.sprite.spriteFrame)return;
        if(k==='reel_head_ice')heads.push([session.now,args[1],args[2],args[5]]);
        if(k==='reel_bless')marks.push([args[1],args[2]]);
      };
      for(let i=0;i<(seed===80?1:3);i++)if(!b.send('summon')?.accepted)throw Error('summon');
      const grant=god=>{
        const progress=session.progression;
        progress.core[god]=1;progress.acquired.push(god+'_core_1');
        Object.defineProperty(session,'progression',{value:progress,configurable:true});
        battle.onProgression(session.now);
      };
      const step=()=>{
        marks=[];b.update(.05);
        if(b.frame.phase!=='battle')throw Error('unexpected '+b.frame.phase);
      };
      if(seed===5){
        for(let n=0;n<255;n++){
          if(n===204){
            const [to,,from]=a.units;
            if(!b.send('merge',{sourceId:from.id,sourceSlot:from.slot,targetId:to.id,targetSlot:to.slot})?.accepted)
              throw Error('merge');
          }
          step();
          if([202,206,215,253].includes(n))buffs.push({time:session.now,marks,
            active:b.frame.roster.units.filter(u=>u.buff?.expiresAt>session.now).map(u=>u.slot)});
        }
        return d;
      }
      if(seed===80){
        // Set up three moving targets in a diagonal lane. The second cast
        // learns the card; no simulation contacts or hit results are injected.
        const targets=battle.activeTargets;
        d.targets=targets.map(t=>t.originalId);
        const align=()=>{
          for(const [i,t] of targets.entries()){
            const position={x:60+5*i,y:40+20*i};
            battle.actors.enemies.get(t.originalId).position=position;
            battle.session.updateCombatTarget(t.originalId,{position});
          }
          battle.invalidateMotion();
        };
        align();b.refresh();
        // Make the training targets identical at both releases.
        window.align=align;
      }else grant('ice');
      await new Promise(r=>setTimeout(r,300));
      const stream=document.getElementById('GameCanvas').captureStream(30);
      stream.addTrack(mix.stream.getAudioTracks()[0]);
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:3600000});
      const parts=[];
      const movie=new Promise(resolve=>{
        recorder.ondataavailable=e=>parts.push(e.data);
        recorder.onstop=()=>{
          const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(new Blob(parts));
        };
      });
      recorder.start();
      const begin=performance.now(),end=seed===80?72:164;
      let n=0;
      while(n<end){
        await new Promise(requestAnimationFrame);
        const stop=Math.min(end,Math.floor((performance.now()-begin)/50));
        while(n<stop){
          if(seed===80){
            if(n===9)a._body(a.units[0],a.now);
            if(n===52){
              window.align();
              const p=a.progression;
              Object.defineProperty(a,'progression',{value:{...p,normal:{...p.normal,ice_pierce:true}}});
            }
          }else{
            if(n===50)a._core(a.units[2],a.now);
            if(n===85)grant('fire');
          }
          step();n++;
        }
      }
      recorder.stop();d.video=await movie;
      const log=session.traceSince(0).entries;
      d.hits=log.filter(e=>e.kind==='resolved-hit'&&e.element==='ice').map(e=>[e.attackId,e.at,e.targetId,e.segmentId]);
      d.rays=battle.field.instances.filter(q=>['phoenix','ice_ball','fire_dragon'].includes(q.kind)).map(q=>q.kind);
      return d;
    },seed);
    if(report.video){
      fs.writeFileSync(path.join(out,'combat-'+seed+'.webm'),Buffer.from(report.video,'base64'));
      delete report.video;
    }
    fs.writeFileSync(path.join(out,'combat-'+seed+'.json'),JSON.stringify(report,null,2));
    assert.deepEqual(errors,[]);
    if(seed===80){
      const groups=Object.values(Object.groupBy(report.hits,h=>h[0]));
      const expected=gated?[1,2]:[2,3];
      assert.deepEqual(groups.map(hits=>hits.map(h=>h[2])),expected.map(n=>report.targets.slice(0,n)));
      if(gated){
        assert.deepEqual(groups.map(hits=>hits.map(h=>h[3])),[['direct'],['direct','pierce']]);
        // The unupgraded bolt must disappear on screen, too.
        const first=groups[0][0][1];
        assert.ok(!report.heads.some(([t])=>t>first+.05&&t<first+1));
      }
      for(const hits of groups){
        const points=report.heads.filter(([t])=>t>=hits[0][1]-.2&&t<hits.at(-1)[1]);
        assert.ok(points.length>=(hits.length===1?3:4));
        for(let i=1;i<points.length;i++)assert.ok(points[i][2]<=points[i-1][2],'ice reversed');
      }
      console.log('PASS diagonal shots',groups.map(a=>a.length));
    }else if(seed===5){
      assert.deepEqual(report.buffs.map(b=>b.marks.length),[2,1,1,0]);
      for(const b of report.buffs)assert.deepEqual(b.marks,b.active.map(i=>[21.5+52.5*(i%7),676+46*Math.floor(i/7)]));
      console.log('PASS active buff survives merging and expires');
    }else{
      assert.deepEqual(report.rays,['phoenix','ice_ball','fire_dragon']);
      assert.deepEqual(report.playing,['reel_wing','reel_orb','reel_roar']);
      console.log('PASS distinct audible casts',report.playing);
    }
  }finally{await p.context().close();}
}
run(async open=>{
  fs.mkdirSync(out,{recursive:true});
  for(const seed of [5,80,89])if(!process.argv[2]||Number(process.argv[2])===seed)await play(open,seed);
},true).catch(e=>{console.error(e);process.exitCode=1;});
