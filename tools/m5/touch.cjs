// Render the Cocos Web export. Simulate the host only inside a disposable page.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {run}=require('../m2/play.cjs'),delivery=require('../m2/delivery.cjs');
assert.equal(delivery.version,'m502');
const out=path.resolve(__dirname,'../../production/qa/evidence',delivery.folder,'touch');
fs.mkdirSync(out,{recursive:true});
const rows=[];
run(async open=>{
    for(const [w,h] of [[320,568],[430,932]]){
        const {p,f,errors}=await open(w,h);
        const rect=await p.locator('iframe').boundingBox();
        const H=await f.evaluate(()=>{
            const b=inspectM2.b;
            if(b.local.sidebar()||b.ready.sidebarButton)throw Error('Unexpected Web sidebar');
            return b.height;
        });
        const scale=Math.min(rect.width/390,rect.height/H);
        const tap=async(x,y)=>{
            await p.touchscreen.tap(w/2+(x-195)*scale,h/2+(y-H/2)*scale);
            await p.waitForTimeout(160);
        };
        const state=()=>f.evaluate(()=>{
            const {ready:r,local:g,frame}=inspectM2.b;
            return {phase:frame.phase,modal:r.modal,energy:g.profile.energy,state:r.sidebar?.state,
                failed:r.jumpFailed,buttons:r.controls.map(({x,y,w,h})=>({x,y,w,h}))};
        });
        await tap(41,H-154);
        assert.equal((await state()).modal,'');
        const redraws=await f.evaluate(()=>{
            window.jumps=0;
            window.__m5Sidebar={supported:true,amount:5,visitAt:0,open(fail){window.jumps++;fail();}};
            const b=inspectM2.b,r=b.ready;
            b.local.profile.maintenance=true;
            b.refresh();
            let count=0;
            const draw=r.render;
            r.render=()=>{count++;draw.call(r);};
            for(let i=0;i<60;i++)r.animate(1/60,true);
            r.render=draw;
            b.local.profile.maintenance=false;
            b.refresh();
            return count;
        });
        assert.equal(redraws,0,'maintenance must not rebuild the page');
        await f.waitForFunction(()=>inspectM2.b.ready.sidebarButton);
        for(const large of [false,true]){
            const id=w+(large?'-large':'-normal');
            const shot=name=>p.screenshot({path:path.join(out,id+'-'+name+'.png')});
            await f.evaluate(large=>{
                const b=inspectM2.b;
                b.prefs.large=large;
                b.refresh();
            },large);
            await p.waitForTimeout(160);
            const start=await state();
            assert.equal(start.phase,'lobby');
            const entry=start.buttons.find(t=>t.x===41);
            assert.ok(entry.w*scale>=44&&entry.h*scale>=44);
            await shot('home');
            const startAt=performance.now();
            await p.touchscreen.tap(w/2+((large?73:41)-195)*scale,h/2+(H/2-154)*scale);
            await f.waitForFunction(()=>inspectM2.b.ready.modal==='sidebar');
            const openMs=Math.round(performance.now()-startAt);
            assert.ok(openMs<=200,'modal took '+openMs+' ms');
            const modal=await state();
            assert.equal(modal.modal,'sidebar');
            for(const t of modal.buttons)assert.ok(t.w*scale>=44&&t.h*scale>=44);
            await shot('steps');
            await tap(195,H/2+83);
            assert.equal((await state()).failed,true);
            await shot('retry');
            await tap(195,H/2+83);
            assert.equal(await f.evaluate(()=>window.jumps),large?4:2);
            await f.evaluate(()=>{
                const b=inspectM2.b;
                b.suspend(true);
                b.suspend(false);
            });
            assert.equal((await state()).state,'go');
            assert.equal((await state()).energy,30);
            await tap(335,H/2-114);
            assert.equal((await state()).modal,'');
            rows.push({id,scale,entry,buttons:modal.buttons,openMs,redraws});
        }
        await f.evaluate(()=>{
            const b=inspectM2.b;
            b.prefs.large=b.width<400;
            b.local.profile.energy=46;
            window.__m5Sidebar.visitAt=Date.now();
            b.refresh();
        });
        await tap(41,H-154);
        assert.equal((await state()).state,'full');
        await p.screenshot({path:path.join(out,w+'-full.png')});
        await tap(195,H/2+83);
        assert.equal((await state()).energy,46);
        await f.evaluate(()=>{
            const b=inspectM2.b;
            b.local.profile.energy=30;
            b.local.warning='storage test';
            b.refresh();
        });
        await p.waitForTimeout(155);
        assert.equal((await state()).state,'blocked');
        await p.screenshot({path:path.join(out,w+'-blocked.png')});
        await tap(335,H/2-114);
        await f.evaluate(w=>{
            const b=inspectM2.b;
            b.local.warning='';
            b.prefs.large=w===320;
        },w);
        await f.evaluate(()=>{
            const b=inspectM2.b;
            b.suspend(true);
            window.__m5Sidebar.visitAt=Date.now();
            b.suspend(false);
        });
        await p.waitForTimeout(200);
        await p.screenshot({path:path.join(out,w+'-ready.png')});
        await tap(41,H-154);
        assert.equal((await state()).state,'ready');
        await p.screenshot({path:path.join(out,w+'-take.png')});
        await tap(195,H/2+83);
        await tap(195,H/2+83);
        assert.equal((await state()).energy,35);
        assert.equal((await state()).state,'claimed');
        await p.screenshot({path:path.join(out,w+'-claimed.png')});
        await tap(195,H/2+186);
        assert.equal((await state()).modal,'');
        assert.equal((await state()).phase,'lobby');
        await tap(195,H-154);
        await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
        assert.equal((await state()).energy,30);
        assert.deepEqual(errors,[]);
        console.log('PASS touch',w,h);
        await p.close();
    }
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({scope:'Web export, simulated bridge',rows},null,2)+'\n');
}).catch(e=>{console.error(e);process.exitCode=1;});
