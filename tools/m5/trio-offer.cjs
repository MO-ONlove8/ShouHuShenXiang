// Live, offline interaction. Reach the first offer with normal summons. Record only the
// game canvas and its Web Audio destination, with the normal UI clock and no injected cards.
process.env.M2_DELIVERY='m5trio';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,'../../production/technical/trio-check');
const source=fs.readFileSync(path.resolve(__dirname,'../../tests/m3/campaign-smoke.mjs'),'utf8');
const policy=source.slice(source.indexOf('const priority='),source.indexOf('if(import.meta.main)'))
  .replace('export function','function');
run(async open=>{
  fs.mkdirSync(out,{recursive:true});
  const {p,f,errors}=await open(390,844,1,true,{script:()=>{
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(target,...args){
      const result=connect.call(this,target,...args);
      if(target===this.context.destination){
        const stream=window.gameMix??(window.gameMix=this.context.createMediaStreamDestination());
        if(stream.context===this.context)connect.call(this,stream,...args);
      }
      return result;
    };
  }});
  const tap=(x,y)=>p.touchscreen.tap(x,y);
  try{
    await tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(()=>{
      const {b,component}=inspectM2;
      component.ready=false;b.local.seed=37;
      if(!b.send('favor',{god:'thunder'})?.accepted)throw Error('favor');
    });
    await tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle'&&inspectM2.b.sound.music.playing);
    await f.evaluate('(()=>{const assert={ok(v,m){if(!v)throw Error(m)}};'+policy+';window.play=play;})()');
    const then=await f.evaluate(()=>{
      const {b}=inspectM2,e=b.engine;
      for(let n=0;n<90&&!e.frame().pendingChoices;n++){
        play({frame:()=>e.frame(),handle:(op,args)=>b.local.handle(op,args)});
        e.advance(.75);
      }
      b.refresh();b.damage.clear();
      if(!b.frame.pendingChoices)throw Error('no choices');
      const stream=document.getElementById('GameCanvas').captureStream(30);
      stream.addTrack(gameMix.stream.getAudioTracks()[0]);
      const recorder=window.recordOffer=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:3500000});
      const parts=[];
      window.movie=new Promise(resolve=>{
        recorder.ondataavailable=e=>parts.push(e.data);
        recorder.onstop=()=>{
          const r=new FileReader();
          r.onload=()=>resolve(r.result.split(',')[1]);
          r.readAsDataURL(new Blob(parts));
        };
      });
      recorder.start();return b.frame.now;
    });
    await p.waitForTimeout(400);await tap(195,792);
    await f.evaluate(()=>{inspectM2.component.ready=true;});
    await f.waitForFunction(()=>inspectM2.b.sound.sources.reel_offer_open.playing);
    await p.waitForTimeout(1850);
    const slot=await f.evaluate(()=>inspectM2.b.frame.choice.candidates.findIndex(x=>x.id==='water_core_1'));
    assert.ok(slot>=0);
    await tap(69+slot*126,409);
    await f.waitForFunction(()=>inspectM2.b.sound.sources.reel_offer_pick.playing);
    await p.waitForTimeout(1000);
    assert.equal(await f.evaluate(()=>inspectM2.b.frame.now),then);
    await tap(195,602);
    await f.waitForFunction(()=>inspectM2.b.sound.sources.reel_offer_confirm.playing);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    await f.waitForFunction(()=>inspectM2.b.frame.pets.length>0,null,{timeout:4000});
    await f.waitForFunction(t=>inspectM2.b.frame.now>=t+4.3,then);
    const data=await f.evaluate(async()=>{recordOffer.stop();return await movie;});
    fs.writeFileSync(path.join(out,'first-offer.webm'),Buffer.from(data,'base64'));
    assert.deepEqual(errors,[]);
    console.log('PASS real card, three cues, paused battle clock, live water pet',then);
  }finally{await p.context().close();}
},true).catch(e=>{console.error(e);process.exitCode=1;});
