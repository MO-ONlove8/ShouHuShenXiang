// Test exported Cocos audio (real player starts first, then a deterministic review mix).
const {run}=require('./preview.cjs'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844);
 await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip);
 const detail=await f.evaluate(async()=>{
    const {b,component}=inspectM2;
    component.ready=false;
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const sound=b.sound,sources=Object.values(sound.sources);
    const playing=()=>sources.filter(s=>s.playing).map(s=>s.node.name);
    const run=t=>{b.skip=false;b.update(t-b.timeline.time)};
    const detail={loaded:sources.length};
    const starts=[];
    const original=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
       starts.push(this.buffer?.duration);return original.apply(this,args);
    };
    b.pause(true);run(.44);await wait(40);
    detail.mute=starts.length;
    b.prefs.audio=true;b.pause(true);run(.44);
    await wait(60);
    detail.first=playing();
    detail.webAudio=starts.slice();
    b.pause(false);await wait(64);
    detail.paused=[b.timeline.time,sound.music.playing,...playing()];
    b.update(1);
    detail.frozen=b.timeline.time;
    component.hide();component.show();
    detail.stillPaused=b.timeline.paused;
    b.pause(false);run(.78);await wait(35);
    detail.afterResume=playing();
    component.hide();await wait(60);
    detail.hidden=[sound.music.playing,...playing()];
    b.update(5);
    detail.hiddenTime=b.timeline.time;
    component.show();await wait(35);
    detail.foreground=[sound.music.playing,...playing()];
    b.pause(true);await wait(30);
    detail.replay=[b.timeline.time,...playing()];
    run(15.38);await wait(45);
    detail.trunk=playing();
    b.pause(false);await wait(60);
    detail.quiet=playing();
    b.pause(false);run(15.76);await wait(35);
    detail.rock=playing();
    run(15.85);await wait(45);
    detail.storm=playing();
    b.prefs.audio=false;b.syncAudio();await wait(60);
    detail.mutedAgain=[sound.music.playing,...playing()];
    // A visibility change can arrive while the scene component is disabled.
    const {cc}=inspectM2;
    component.hide();
    component.enabled=false;
    cc.game.emit(cc.Game.EVENT_SHOW);
    detail.disabled=[component.hidden,b.suspended];
    component.enabled=true;
    detail.reenabled=[component.hidden,b.suspended];
    b.prefs.audio=true;b.pause(true);run(21.60);await wait(90);
    b.update(1.2);await wait(90);
    detail.overlap={music:sound.music.currentTime,clock:b.timeline.time,
        hits:b.damage.motion.slots.filter(s=>s.active).map(s=>s.text),voices:playing()};
    b.prefs.audio=false;b.syncAudio();
    AudioBufferSourceNode.prototype.start=original;
    return detail;
 });
 console.log(detail);
 assert.equal(detail.loaded,26);
 assert.equal(detail.mute,0);
 assert.ok(detail.first.includes('cast_wind')&&detail.webAudio.length>=2);
 assert.deepEqual(detail.paused,[.44,false]);assert.equal(detail.frozen,.44);
 assert.equal(detail.stillPaused,true);
 assert.ok(!detail.afterResume.includes('cast_wind'));
 assert.deepEqual(detail.hidden,[false]);assert.equal(detail.hiddenTime,.78);
 assert.deepEqual(detail.foreground,[true]);assert.deepEqual(detail.replay,[0]);
 assert.ok(detail.trunk.includes('trunk'));assert.deepEqual(detail.quiet,[]);
 assert.ok(detail.rock.includes('rock')&&!detail.rock.includes('trunk'));
 assert.ok(detail.storm.includes('storm'));assert.deepEqual(detail.mutedAgain,[false]);
 assert.deepEqual(detail.disabled,[false,true]);
 assert.deepEqual(detail.reenabled,[false,false]);
 assert.deepEqual(detail.overlap.hits,[String(require('../../src/creator/assets/resources/ensemble.json').numbers[0].value)]);
 assert.ok(!detail.overlap.voices.includes('down'));
 assert.ok(Math.abs(detail.overlap.music-detail.overlap.clock)<.32,'nonzero music seek after loop');
 const record=await f.evaluate(()=>{
    const {b}=inspectM2;
    const sound=b.sound;
    const log=[],seen=[];
    // Keep all scheduling, age/priority decisions and pool choices in the actual
    // exported code. Replace only the device sink during fixed-time stepping.
    sound.play=(slot,e)=>log.push({at:e.t,name:e.sound,id:e.id,slot});
    const observe=b.onCue;
    b.onCue=(e,age)=>{seen.push(e.id);observe(e,age)};
    b.prefs.audio=true;b.pause(true);b.skip=false;
    for(let frame=0;frame<1320;frame++)b.update(1/60);
    const expected=b.timeline.data.events.length;
    b.prefs.audio=false;b.syncAudio();
    return {log,seen,expected};
 });
 assert.deepEqual(record.seen,Array.from({length:record.expected},(_,i)=>i));
 assert.equal(record.log.length,214);
 assert.equal(new Set(record.log.map(e=>e.id)).size,record.log.length);
 for(const [name,count] of Object.entries({storm:6,bless:3,rock:5,trunk:2,slap:8,critical:9,toss:5})){
    assert.equal(record.log.filter(e=>e.name===name).length,count,name);
 }
 assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(qa,'lifecycle.json'),JSON.stringify({detail,events:record.expected,errors},null,2)+'\n');
 require('./mix.cjs').render(qa,record.log);
 await p.close();
}).catch(e=>{console.error(e);process.exitCode=1});
