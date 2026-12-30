// Exercise the actual exported Cocos player with and without sound at the same simulation cadence.
const {run}=require('./play.cjs'),{prepare,track}=require('./revised-run.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
run(async(open,qa)=>{
 const runs=[];
 for(const enabled of [true,false]){
    const {p,f,errors}=await open(390,844);
    await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip);
    await f.evaluate(enabled=>{
        const {b}=inspectM2;
        b.prefs.audio=enabled;
    },enabled);
    await f.evaluate(prepare,track);
    const result=await f.evaluate(()=>{
        window.advanceTrack(234);
        const {b}=inspectM2;
        const played=[],hits=[],candidates={},steps=[];
        const play=b.sound.play.bind(b.sound),trigger=b.sound.trigger.bind(b.sound);
        b.sound.play=(slot,e)=>{steps.push(b.frame.now);played.push([e.sound,e.kind,e.t]);play(slot,e)};
        b.sound.trigger=(e,age)=>{
            const key=e.kind+':'+e.sound;
            candidates[key]=(candidates[key]||0)+1;trigger(e,age);
        };
        const show=b.damage.show.bind(b.damage);
        b.damage.show=(...args)=>{hits.push(args);show(...args)};
        for(let i=0;i<200;i++)b.update(.05);
        const state=b.frame;
        return {played,steps,candidates,hits,frame:{at:state.now,kills:state.kills,wall:state.wall.hp,coins:state.coins}};
    });
    assert.deepEqual(errors,[]);
    if(enabled){
        const selected=await f.evaluate(()=>{
            // Separate synthetic arbitration probes, after the real scene's snapshot was copied out.
            const {b}=inspectM2, sound=b.sound, log=[];
            sound.play=(_,e)=>log.push(e.sound);
            const batch=(...names)=>{
                sound.budget.reset();
                for(const name of names)sound.trigger({sound:name,t:250,kind:name},0);
                sound.flush(250);sound.flush(250);
            };
            batch('hit_fire','critical');
            batch('critical','hit_fire');
            batch('critical','storm','rock');
            batch('rock','storm','open','hit_water');
            sound.trigger({sound:'storm',t:260,kind:'core'},0);
            sound.sync(true,false);sound.sync(true,true);sound.flush(260);
            return log;
        });
        assert.deepEqual(selected,['critical','critical','rock','open']);
    }
    runs.push(result);
    await p.close();
 }
 const [on,off]=runs;
 assert.ok(on.hits.length>0);assert.ok(on.played.length>0);
 assert.equal(off.played.length,0);
 assert.equal(new Set(on.steps).size,on.steps.length,'only one sound per update');
 assert.deepEqual(on.frame,off.frame);assert.deepEqual(on.hits,off.hits);
 assert.deepEqual(on.candidates,off.candidates);
 assert.ok(on.played.every(([name,kind])=>!['down','slap','toss'].includes(name)&&(!name.startsWith('cast_')||kind==='core')));
 const ordinary=on.played.filter(([name])=>name.startsWith('hit_'));
 for(let i=1;i<ordinary.length;i++)assert.ok(ordinary[i][2]-ordinary[i-1][2]>=.7-1e-7);
 const report={...on.frame,candidates:on.candidates,played:on.played,muted:off.played.length,identicalHits:on.hits.length};
 console.log(report);
 fs.writeFileSync(path.join(qa,'sparse-audio.json'),JSON.stringify(report,null,2));
}).catch(e=>{console.error(e);process.exitCode=1});
