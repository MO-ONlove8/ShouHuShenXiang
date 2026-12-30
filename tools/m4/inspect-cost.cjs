// Additional diagnostic run. Instrument named combat methods without changing any saved data.
// Measures exclusive wall time among the selected methods only, not the actual framerate.
const {run}=require('../m2/play.cjs'),delivery=require('../m2/delivery.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
assert.ok(['m406','m408','m409','m410','m411'].includes(delivery.version));
const dir=path.resolve(__dirname,'../../production/qa/evidence',delivery.compact?delivery.folder:'m407-2026-12-19');
const detail=process.argv.includes('--detail');
const before=process.argv.includes('--before-m410');
if(before)assert.equal(delivery.version,'m409');
const fixture=JSON.parse(fs.readFileSync(path.join(dir,'fixture.json'),'utf8'));
run(async open=>{
    const {p,f,errors}=await open(390,844,1,true);
    await f.evaluate(({seed,preference})=>{
        const {b}=inspectM2;
        b.local.seed=seed;
        b.send('favor',{god:preference});
        b.update=()=>{};
    },fixture);
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    const result=await f.evaluate(data=>{
        const {b}=inspectM2;
        for(const ops of data.frames){
            for(const [op,args] of ops){
                const r=b.local.handle(op,args);
                if(!r.accepted)throw Error(op+' '+r.reason);
            }
            b.engine.advance(data.step);
        }
        const snapshot=()=>{
            const f=b.engine.frame();
            return {wave:f.wave.index,units:f.roster.units.length,targets:f.enemies.length,seconds:f.now};
        };
        const begin=snapshot(),a=b.engine.battle;
        const skipped=[],metrics=[],clock=()=>performance.now();
        let parent=null;
        function probe(obj,name,keys){
            for(const key of keys.split(' ')){
                let owner=obj,descriptor;
                while(owner && !(descriptor=Object.getOwnPropertyDescriptor(owner,key)))owner=Object.getPrototypeOf(owner);
                const fn=descriptor?.get||descriptor?.value;
                if(typeof fn!=='function'){skipped.push(name+'.'+key);continue;}
                const record={method:name+'.'+key,calls:0,exclusiveMs:0,inclusiveMs:0};
                const next=function(...args){
                    const prev=parent,start=clock(),entry={children:0};
                    parent=entry;
                    try{return fn.apply(this,args);}
                    finally{
                        const dt=clock()-start;
                        parent=prev;
                        if(prev)prev.children+=dt;
                        record.calls++;
                        record.inclusiveMs+=dt;
                        record.exclusiveMs+=dt-entry.children;
                    }
                };
                Object.defineProperty(obj,key,descriptor.get?{get:next,configurable:true}:{value:next,configurable:true});
                metrics.push(record);
            }
        }
        probe(b.engine,'engine','advance frame');
        probe(a,'battle','targets activeTargets afterEvent handleEvent nearWall advanceTo');
        probe(a.session,'session','targets activeTargets nextPendingTime units runUntil');
        probe(a.field,'projectiles','instances predictContacts advanceTo');
        if('visibleInstances' in a.field)probe(a.field,'projectiles','visibleInstances');
        probe(a.book,'synergies','instances resolveFireContacts');
        probe(a.actors,'actors','advanceTo collectEvents nextEventTime');
        probe(a.abilities,'abilities','autoStart handleEvent onProjectileContact');
        if(data.detail){
            probe(a.elements,'elements','nextExpiry advanceTo');
            probe(a.actors,'actors','_sync _context _endpoints _motions _claim _needsClaim');
            probe(a.abilities,'abilities','nextReadyTime advanceTo');
            probe(a.book,'synergies','findFireContacts');
        }
        const t=clock();
        for(let i=0;i<160;i++){
            b.engine.advance(.05);
            const f=b.engine.frame();
            if(f.phase!=='battle'||f.wave.index!==5)throw Error('Invalid sample phase');
        }
        const elapsedMs=clock()-t;
        const frozen=metrics.map(v=>({...v,percent:Math.round(v.exclusiveMs/elapsedMs*1000)/10})).sort((a,b)=>b.exclusiveMs-a.exclusiveMs);
        return {begin,end:snapshot(),elapsedMs,skipped,methods:frozen};
    },{...fixture,detail});
    assert.deepEqual(result.begin,fixture.check);
    assert.ok(Math.abs(result.end.seconds-result.begin.seconds-8)<1e-5);
    assert.ok(result.methods.filter(x=>x.method.startsWith('engine.')).every(x=>x.calls===160));
    assert.deepEqual(errors,[]);
    const report={mode:'Separate instrumented fifth wave. 160 synchronous 50ms logic steps plus projections. No rendering in timed section. Exclusive only among listed functions.',...result};
    fs.writeFileSync(path.join(dir,detail?'../m411-2026-12-19/hot-'+delivery.version+'.json':before?'../m410-2026-12-19/cost-before.json':'cost.json'),JSON.stringify(report,null,2)+'\n');
    console.table(report.methods.slice(0,8));console.log('Unavailable names',report.skipped);
    await p.close();
}).catch(e=>{console.error(e);process.exitCode=1;});
