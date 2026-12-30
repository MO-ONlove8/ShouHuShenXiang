// Offline local Web benchmark. No game build changes or network. Node 24.
// node tools/m4/profile-fixture.mjs, then node tools/m4/profile.cjs [startup|dense]
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {run}=require('../m2/play.cjs'),delivery=require('../m2/delivery.cjs');
const dir=path.resolve(__dirname,'../../production/qa/evidence',delivery.compact?delivery.folder:'m407-2026-12-19');
const entry=path.join(delivery.directory,delivery.demo);
const phase=process.argv[2]||'startup';
assert.ok(delivery.localOnly&&['m406','m408','m409','m410','m411','m412','m414'].includes(delivery.version)&&['startup','dense'].includes(phase));
const dense=phase==='dense';
const fixture=dense?JSON.parse(fs.readFileSync(path.join(dir,'fixture.json'))):null;
const n=dense?3:10;
const round=v=>Math.round(v*1000)/1000;
function stats(list){
    if(!list.length)return null;
    assert.ok(list.every(Number.isFinite));
    const a=[...list].sort((x,y)=>x-y),at=p=>round(a[Math.ceil(a.length*p)-1]);
    return {n:a.length,mean:round(a.reduce((x,y)=>x+y,0)/a.length),p50:at(.5),p90:at(.9),p95:at(.95),p99:at(.99),max:at(1)};
}
const report={phase,planned:n,started:new Date().toISOString(),mode:'Offline Web 390x844 DPR1, one new context per run',
    sha256:crypto.createHash('sha256').update(fs.readFileSync(entry)).digest('hex'),runs:[],failed:[]};
const write=()=>fs.writeFileSync(path.join(dir,phase+'.json'),JSON.stringify(report,null,2)+'\n');
function summarize(rows){
    const col=k=>rows.map(r=>r[k]),gaps=col('gap');
    const logic=rows.filter(r=>r.advanced>0);
    return {durationMs:round(gaps.reduce((x,y)=>x+y,0)),fpsProxy:round(1000/(gaps.reduce((x,y)=>x+y,0)/gaps.length)),
        gap:stats(gaps),over100:gaps.filter(x=>x>100).length,over50:gaps.filter(x=>x>50).length,
        update:stats(col('update')),logicUpdate:stats(logic.map(r=>r.update)),
        advance:stats(logic.map(r=>r.advance)),projection:stats(logic.map(r=>r.projection)),
        refresh:stats(logic.map(r=>r.refresh)),draws:stats(col('draws')),enemies:stats(col('enemies')),
        units:stats(col('units')),wave:stats(col('wave')),elapsedGame:round(rows.at(-1).now-rows[0].now),
        textureMiB:round(Math.max(...col('texture'))/1048576),bufferMiB:round(Math.max(...col('buffers'))/1048576)};
}
// This function runs in the original Creator game frame. Only wrap for the duration of this page.
function install({dense}){
    const {b,cc}=inspectM2,dev=cc.director.root.device,gl=dev.gl||dev._gl;
    const ext=gl?.getExtension('WEBGL_debug_renderer_info');
    const env={canvas:[cc.game.canvas.width,cc.game.canvas.height],renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable',
        targetFPS:cc.game.frameRate,gameReadyMs:window.gameReadyEpoch-parent.performance.timeOrigin};
    b.local.seed=37;
    if(dense){
        b.send('favor',{god:'thunder'});
        b.update=()=>{}; // Prevent wall-clock time from entering the accelerated pre-roll.
    }
    const t=window.metrics={env,taps:[],rows:[]};
    const now=()=>performance.now();
    window.addEventListener('touchend',()=>t.taps.push(now()),{capture:true,passive:true});
    const mark=()=>{
        if(b.frame.phase!=='battle')return;
        if(t.taps.length===1&&t.startMs==null)t.startMs=now()-t.taps[0];
        if(t.taps.length===2&&t.summonMs==null&&b.frame.roster.units.length===1)t.summonMs=now()-t.taps[1];
    };
    cc.director.on(cc.Director.EVENT_AFTER_DRAW,mark);
}
async function prepare(data){
    const {b,cc}=inspectM2;
    if(data){
        for(const ops of data.frames){
            for(const [op,args] of ops){
                const reply=b.local.handle(op,args);
                if(!reply.accepted)throw Error(op+' '+reply.reason);
            }
            b.engine.advance(data.step);
        }
        const f=b.engine.frame();
        metrics.check={wave:f.wave.index,units:f.roster.units.length,targets:f.enemies.length,seconds:f.now};
        if(JSON.stringify(metrics.check)!==JSON.stringify(data.check))throw Error('Divergence: '+JSON.stringify(metrics.check));
        b.refresh(f);
        // Discard the single large dt caused by fixture construction; do not modify live dt.
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        delete b.update;
    }
    const dev=cc.director.root.device,now=()=>performance.now();
    let row,last,begin,from;
    function wrap(obj,method,key){
        const previous=obj[method];
        obj[method]=function(...args){
            if(!row)return previous.apply(this,args);
            const before=now();
            try{return previous.apply(this,args);}
            finally{row[key]+=now()-before;if(key==='advance')row.advanced+=args[0];}
        };
    }
    wrap(b.engine,'advance','advance');wrap(b.engine,'frame','projection');wrap(b,'refresh','refresh');
    const update=b.update;
    b.update=function(dt){
        if(!begin)begin=now();
        row={dt,advanced:0,advance:0,projection:0,refresh:0};
        const before=now();
        update.call(this,dt);
        row.update=now()-before;
    };
    return new Promise((resolve,reject)=>{
        const guard=setTimeout(()=>reject(Error('No active battle samples')),35000);
        const sample=()=>{
            if(!row)return;
            const t=now(),f=b.frame;
            if(f.phase!=='battle'||b.suspended){clearTimeout(guard);reject(Error('Unexpected '+f.phase));return;}
            if(t-begin>=500){
                if(last!==undefined){
                    Object.assign(row,{gap:t-last,draws:dev.numDrawCalls,texture:dev.memoryStatus.textureSize,
                        buffers:dev.memoryStatus.bufferSize,now:f.now,wave:f.wave.index,
                        enemies:f.enemies.length,units:f.roster.units.length});
                    metrics.rows.push(row);
                }else from=t;
                last=t;
            }
            row=null;
            if(from!==undefined&&t-from>=8000){
                clearTimeout(guard);cc.director.off(cc.Director.EVENT_AFTER_DRAW,sample);
                resolve({phase:f.phase,energy:b.local.profile.energy,rows:metrics.rows});
            }
        };
        cc.director.on(cc.Director.EVENT_AFTER_DRAW,sample);
    });
}
run(async open=>{
    for(let i=1;i<=n;i++){
        let p;
        try{
            const session=await open(390,844,1,true,{script:()=>{
                const log=console.log;
                console.log=function(...args){
                    if(args[0]==='M2_SCENE_READY')window.gameReadyEpoch=performance.timeOrigin+performance.now();
                    return log.apply(this,args);
                };
            }});
            p=session.p;
            const {f,errors}=session;
            report.browser=p.context().browser().version();
            await f.evaluate(install,{dense});
            await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip,null,{timeout:15000});
            await p.touchscreen.tap(190,690);
            await f.waitForFunction(()=>window.metrics.startMs!=null,null,{timeout:8000});
            if(!dense){
                await p.touchscreen.tap(334,580);
                await f.waitForFunction(()=>window.metrics.summonMs!=null,null,{timeout:8000});
            }
            const r=await f.evaluate(()=>({env:metrics.env,startMs:metrics.startMs,summonMs:metrics.summonMs}));
            r.id=i;
            assert.ok(r.env.gameReadyMs>0 && r.startMs>=0 && (dense||r.summonMs>=0));
            if(dense||i>7){
                const sample=await f.evaluate(prepare,fixture);
                assert.equal(sample.phase,'battle');assert.equal(sample.energy,25);
                assert.ok(sample.rows.length>10);
                r.combat=summarize(sample.rows);
                assert.ok(r.combat.draws.mean>0 && r.combat.textureMiB>0);
                assert.equal(r.combat.wave.p50,dense?5:1);
                fs.writeFileSync(path.join(dir,phase+'-'+i+'-frames.json'),JSON.stringify(sample.rows)+'\n');
                if(i===(dense?1:8))await p.screenshot({path:path.join(dir,phase+'.png')});
            }
            assert.deepEqual(errors,[]);
            report.runs.push(r);
            console.log(phase,i,'ready/start/summon',round(r.env.gameReadyMs),round(r.startMs),r.summonMs==null?'-':round(r.summonMs),
                'fps / draw P95',r.combat?.fpsProxy,r.combat?.draws.p95);
        }catch(e){
            report.failed.push({id:i,error:String(e)});console.error(e);
            if(i===1)throw e;
        }finally{write();if(p)await p.close();}
    }
    if(!dense){
        report.stats={ready:stats(report.runs.map(x=>x.env.gameReadyMs)),start:stats(report.runs.map(x=>x.startMs)),
            summon:stats(report.runs.map(x=>x.summonMs))};
    }
    report.finished=new Date().toISOString();write();
    assert.equal(report.failed.length,0);
}).catch(e=>{console.error(e);process.exitCode=1;});
