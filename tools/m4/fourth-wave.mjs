// Reconstruct the fourth run using the recorded decision times. No player save involved.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';
import {play} from '../../tests/m3/campaign-smoke.mjs';
import browser from '../m2/play.cjs';
import delivery from '../m2/delivery.cjs';
assert.ok(['m412','m414'].includes(delivery.version));
const ev=path.resolve(import.meta.dirname,'../../production/qa/evidence');
const isolated=process.argv.includes('--isolated');
const old=path.join(ev,'m413-2026-12-19/web'),out=path.join(ev,'m414-2026-12-19/fourth-'+delivery.version+(isolated?'-isolated':''));
const {profile,inventory}=JSON.parse(fs.readFileSync(path.join(old,'session.json'))).rounds[3].start;
const batches=fs.readFileSync(path.join(old,'timeline.jsonl'),'utf8').trim().split('\n').map(JSON.parse)
    .filter(x=>x.round===4&&x.tag==='frames'&&x.phase==='battle');
const first=batches[0].rows.find(row=>row[4]===1)[6]/100,seed=40;
let serial=profile.serial-1,matched=0,peak=0;
const e=createEngine(seed,'live',{stage:4,identity:()=>String(++serial),clock:()=>Date.now(),training:()=>profile.counts});
e.frozenInventory=inventory;
assert.ok(e.handle('start',{preference:profile.preference}).accepted);
const frames=[];
function add(time,tap=false){
    const ops=[],delta=Math.round((time-e.frame().now)*20);
    for(let i=0;i<delta;i++)e.advance(.05);
    const f=e.frame();
    const handle=(op,args)=>{ops.push([op,args]);return e.handle(op,args);};
    if(tap)handle('summon');else play({frame:()=>f,handle});
    frames.push({time,ops,delta});
    return f;
}
add(first,true);
for(const batch of batches){
    if(batch.now>262)break;
    const f=add(batch.now);
    const row=batch.rows.at(-1);
    if(row&&row[3]===f.enemies.length&&row[4]===f.roster.units.length)matched++;
    if(batch.now>=250)peak=Math.max(peak,f.enemies.length);
}
console.log({first,matched,total:frames.length-1,peak,ops:frames.filter(x=>x.time>=248&&x.ops.length).map(x=>[x.time,x.ops.map(a=>a[0])])});

assert.ok(peak>=30);
const pre=frames.filter(x=>x.time<=249.5);
assert.ok(!frames.some(x=>x.time>249.5&&x.time<259&&x.ops.length));
const report={build:delivery.folder,hash:createHash('sha256').update(fs.readFileSync(path.join(delivery.directory,delivery.demo))).digest('hex'),
    seed,inventory,matched,total:frames.length-1,first,runs:[]};
fs.mkdirSync(out,{recursive:true});
await browser.run(async open=>{
    for(let run=1;run<=3;run++){
        const {p,f,errors}=await open(390,844,1,true);
        try{
            await f.evaluate(({profile,seed,inventory})=>{
                const {b}=inspectM2,l=b.local;
                b.update=()=>{};
                Object.assign(l.profile,{serial:profile.serial-1,stage:4,through:3,passed:3,preference:profile.preference});
                const market=l.engine.market.snapshot();
                market.shop.inventory=inventory;
                l.seed=seed;l.engine=l.make(market);
                b.send('start');
            },{profile,seed,inventory});
            await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle',null,{timeout:12000});
            const start=await f.evaluate(frames=>{
                const {b}=inspectM2,e=b.engine;
                for(const {delta,ops} of frames){
                    for(let i=0;i<delta;i++)e.advance(.05);
                    for(const [op,args] of ops){
                        const r=e.handle(op,args);
                        if(!r.accepted)throw Error(op+' '+r.reason);
                    }
                }
                b.refresh();
                const {stage,now,wave,roster,enemies}=b.frame;
                return {stage,now,wave:wave.index,units:roster.units.length,enemies:enemies.length};
            },pre);
            console.log(start);
            assert.equal(start.stage,4);assert.equal(start.wave,5);
            await p.waitForTimeout(400);
            const rows=await f.evaluate(()=>new Promise(resolve=>{
                const {b,cc}=inspectM2,dev=cc.director.root.device,rows=[];
                let last;
                function sample(){
                    const now=performance.now(),f=b.frame;
                    if(last!==undefined)rows.push([Math.round((now-last)*100)/100,dev.numDrawCalls,f.enemies.length,f.roster.units.length,Math.round(f.now*100)/100]);
                    last=now;
                    if(f.now>=258.75||rows.length>750){
                        cc.director.off(cc.Director.EVENT_AFTER_DRAW,sample);resolve(rows);
                    }
                }
                cc.director.on(cc.Director.EVENT_AFTER_DRAW,sample);
                delete b.update;
            }));
            assert.ok(rows.length>200&&rows.at(-1)[4]>=258.75);
            assert.deepEqual(errors,[]);
            if(run===1)await p.screenshot({path:path.join(out,'wave.png')});
            const quant=(i,q)=>rows.map(r=>r[i]).sort((a,b)=>a-b)[Math.ceil(rows.length*q)-1];
            const summary={run,n:rows.length,p95:quant(0,.95),p99:quant(0,.99),max:quant(0,1),draw95:quant(1,.95),peak:quant(2,1)};
            console.log(summary);
            assert.ok(summary.peak>=30);
            report.runs.push({start,summary,rows});
            fs.writeFileSync(path.join(out,'timing.json'),JSON.stringify(report,null,2)+'\n');
        }finally{await p.close();}
    }
});
