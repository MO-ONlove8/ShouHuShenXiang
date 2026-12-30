const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {run}=require('./preview.cjs');
run(async(open,qa)=>{
 const checks=[];
 const {p,f,errors}=await open(390,844,2);
 const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(110)};
 const read=()=>f.evaluate(()=>{
    const {b}=inspectM2;
    return {paused:b.timeline.paused,time:b.timeline.time,menu:b.hud.menu.active,prefs:b.prefs,
        meters:b.timeline.hud,playing:b.sound.music.playing,number:b.damage.motion.slots.filter(s=>s.active).map(s=>[s.text,s.critical])};
 });
 await f.waitForFunction(()=>inspectM2.b.sound.music.clip!==null);
 await tap(28,45);
 let a=await read();
 assert.ok(a.paused&&a.menu);
 await p.waitForTimeout(470);
 assert.equal((await read()).time,a.time);
 checks.push('Pause freezes clock and blocks the underlying formation');
 for(const y of [357,407,457,507])await tap(280,y);
 assert.ok(Object.values((await read()).prefs).every(Boolean));
 await tap(265,570);
 await f.waitForFunction(()=>inspectM2.b.sound.music.playing);
 a=await read();
 assert.ok(!a.paused && !a.menu && a.playing);
 checks.push('Four presentation preferences, audio and resume');
 await tap(28,44);
 assert.ok((await read()).paused);
 for(const y of [357,407,457,507])await tap(280,y);
 await tap(120,570);
 a=await read();
 assert.ok(a.time<1&&!a.paused&&!a.playing);
 checks.push('Replay clears the previous timeline');
 await f.evaluate(()=>{const {component,b}=inspectM2;component.ready=false;b.pause(true);b.skip=false;b.update(0.02);});
 a=await read();
 for (const critical of [true,false]) {
    await tap(195,320);
    const after=await read();
    assert.equal(after.number.at(-1)[0],'126');
    assert.equal(after.number.at(-1)[1],critical);
    assert.deepEqual(a.meters,after.meters);
    assert.equal(after.time,a.time);
    await f.evaluate(()=>inspectM2.b.update(.07));
    a=await read();
 }
 assert.equal(a.number.length,2);
 await p.screenshot({path:path.join(qa,'compare.png')});
 checks.push('Two taps on the armored leader show the same 126 with independent flags and no ledger mutation');
 const summary=await f.evaluate(()=>{
    const {b}=inspectM2;
    const counts={seen:0,critical:0,shown:0,peak:0,icons:0,errors:[]};
    b.pause(true);b.skip=false;
    const emit=b.onHit;
    b.onHit=e=>{counts.seen++;if(e.critical)counts.critical++;emit(e)};
    const show=b.damage.show.bind(b.damage);
    b.damage.show=(x,y,n,c)=>{
        show(x,y,n,c);
        const slots=b.damage.motion.slots;
        const fresh=slots.find(s=>s.active&&s.age===0&&s.text===String(n)&&s.critical===c);
        if(fresh)counts.shown++;
    };
    for(let frame=0;frame<1321;frame++){
       b.update(1/60);
       const motion=b.damage.motion;
       const active=motion.slots.filter(s=>s.active);
       counts.peak=Math.max(counts.peak,active.length);
       for(const [i,s] of motion.slots.entries()) {
         const v=b.damage.views[i];
         if(v.root.active!==s.active)counts.errors.push(frame);
         if(!s.active)continue;
         if(v.icon.node.active!==s.critical || !/^[0-9]+$/.test(v.label.string))counts.errors.push(frame);
         if(v.icon.node.active)counts.icons++;
       }
    }
    counts.looped=b.timeline.time<.1;
    return counts;
 });
 console.log(summary);
 assert.equal(summary.seen,104);
 assert.ok(summary.looped&&summary.critical>0&&summary.icons>0&&summary.peak<=6);
 assert.deepEqual(summary.errors,[]);
 assert.deepEqual(errors,[]);
 checks.push('22 s timeline across loop, numeric labels only, icon iff critical, six-slot cap');
 const html=fs.readFileSync(path.join(qa,'..','守护神像-M24音画.html'));
 fs.writeFileSync(path.join(qa,'verification.json'),JSON.stringify({sha256:crypto.createHash('sha256').update(html).digest('hex'),checks,summary,errors},null,2)+'\n');
 await p.close();
}).catch(e=>{console.error(e);process.exitCode=1});
