// Same dense command sequence as profile.cjs, with the clock held for gesture checks only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {run}=require('../m2/play.cjs'),delivery=require('../m2/delivery.cjs');
assert.ok(['m409','m410','m411','m412','m414'].includes(delivery.version));
const dir=path.resolve(__dirname,'../../production/qa/evidence',delivery.folder);
const fixture=require(path.join(dir,'fixture.json'));
run(async open=>{
    const {p,f,errors}=await open(390,844);
    await f.evaluate(({seed,preference})=>{
        const {b}=inspectM2;
        b.local.seed=seed;b.send('favor',{god:preference});b.update=()=>{};
    },fixture);
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    const result=await f.evaluate(data=>{
        const {b}=inspectM2;
        for(const ops of data.frames){
            for(const [op,args] of ops)if(!b.local.handle(op,args).accepted)throw Error(op);
            b.engine.advance(data.step);
        }
        b.refresh(b.engine.frame());
        const {hud,frame}=b;
        const layers=hud.slots.map(s=>[s.base.node,s.unit.node,s.star.node,s.tier.node].map(n=>n.getSiblingIndex()));
        const units=frame.roster.units.map(u=>{
            const s=hud.slots[u.slot];
            if(!s.unit.node.activeInHierarchy||!s.star.node.activeInHierarchy||s.tier.string!==String(u.tier))throw Error('hidden '+u.slot);
            return {slot:u.slot,tier:u.tier,god:u.god};
        });
        const badges=hud.visible.map(i=>{
            const expected=hud.catalogue.filter(c=>c.unit_type===['wind','thunder','water','fire','ice'][i]&&frame.progression.acquired.includes(c.id)).length;
            const label=hud.badge[i];
            if(!label.node.activeInHierarchy||!hud.portrait[i].node.activeInHierarchy||label.string!==String(expected))throw Error('badge '+i);
            return {i,expected,y:-label.node.position.y-14};
        });
        return {layers,units,badges,wave:frame.wave.index};
    },fixture);
    assert.equal(result.wave,5);assert.equal(result.units.length,11);assert.ok(result.badges.length>0);
    const order=[];
    for(const start of [0,7])for(let k=0;k<4;k++)for(let i=start;i<start+7;i++)order.push(result.layers[i][k]);
    assert.deepEqual(order,[...new Set(order)].sort((a,b)=>a-b));
    const shot=async name=>{await p.waitForTimeout(125);await p.screenshot({path:path.join(dir,'hud-'+name+'.png')});};
    await shot('roster');
    // Change only the sibling order in this frozen QA scene. Measure actual engine
    // submissions and compare the full output of the two passes before continuing.
    const sample=async grouped=>f.evaluate(async grouped=>{
        const {b,cc}=inspectM2,{slots}=b.hud;
        const nodes=slots.map(s=>[s.base.node,s.unit.node,s.star.node,s.tier.node]);
        const interleaved=nodes.flat();
        const ordered=[];
        for(const start of [0,7])for(let k=0;k<4;k++)for(let i=start;i<start+7;i++)ordered.push(nodes[i][k]);
        const index=Math.min(...ordered.map(n=>n.getSiblingIndex()));
        (grouped?ordered:interleaved).forEach((n,i)=>n.setSiblingIndex(index+i));
        const draws=[];
        for(let i=0;i<8;i++){
            await new Promise(resolve=>cc.director.once(cc.Director.EVENT_AFTER_DRAW,resolve));
            if(i>=3)draws.push(cc.director.root.device.numDrawCalls);
        }
        return draws;
    },grouped);
    const sharp=require(require.resolve('sharp',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,
        '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
    // Check three renders of each frozen order. Isolate occasional +/-1 raster noise from
    // repeatable ordering differences, retaining the original spatial and magnitude limits.
    async function capture(grouped){
        const draws=await sample(grouped),frames=[];
        // Let the compositor finish swapping buffers before sampling the frozen scene.
        await p.waitForTimeout(600);
        for(let i=0;i<3;i++)frames.push(await sharp(await p.screenshot()).raw().toBuffer({resolveWithObject:true}));
        const [{info,data:a},{data:b},{data:c}]=frames;
        assert.equal(a.length,b.length);assert.equal(a.length,c.length);
        const data=Buffer.alloc(a.length),unstable=new Map();
        let jitterChannels=0,maxJitter=0;
        for(let i=0;i<a.length;i++){
            const lo=Math.min(a[i],b[i],c[i]),hi=Math.max(a[i],b[i],c[i]);
            if(hi!==lo){jitterChannels++;unstable.set(i,lo);}
            maxJitter=Math.max(maxJitter,hi-lo);
            data[i]=a[i]+b[i]+c[i]-lo-hi;
        }
        console.log({grouped,jitterChannels,maxJitter});
        assert.ok(maxJitter<=1&&jitterChannels<=Math.floor(info.width*info.height/10000));
        return {draws,info,data,unstable,noise:{jitterChannels,maxJitter}};
    }
    const before=await capture(false),after=await capture(true);
    const {data:a1,draws:old}=before,{data:a2,draws:current}=after;
    assert.equal(a1.length,a2.length);
    const {width,channels}=before.info;
    let differingChannels=0,maxDelta=0,matchingRanges=0;
    const pixels=new Set();
    for(let i=0;i<a1.length;i++)if(a1[i]!==a2[i]){
        // A fluctuating channel counts as equivalent only when both orders produced
        // exactly the same two 8-bit values for that channel at that pixel.
        if(before.unstable.has(i)&&before.unstable.get(i)===after.unstable.get(i)){matchingRanges++;continue;}
        differingChannels++;
        maxDelta=Math.max(maxDelta,Math.abs(a1[i]-a2[i]));
        pixels.add(Math.floor(i/channels));
    }
    const changed=[...pixels].map(i=>[i%width,Math.floor(i/width)]);
    result.comparison={old,current,differingChannels,maxDelta,changed,noise:[before.noise,after.noise],matchingRanges};
    console.log(result.comparison);
    assert.ok(Math.min(...old)>Math.max(...current));
    // Allow a single 8-bit rounding step at sparse antialiased roster edges only.
    // Keep exact pixels elsewhere, including enemies, card badges and damage labels.
    assert.ok(maxDelta<=1&&changed.length<=Math.floor(width*844/10000));
    assert.ok(changed.every(([,y])=>y>=844-225&&y<844-92));
    const cdp=await p.context().newCDPSession(p);
    const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y,id:1}]:[]});
    const at=i=>[Math.round(37.5+52.5*(i%7)),844-176+54*Math.floor(i/7)];
    const first=result.units[0];
    await touch('touchStart',...at(first.slot));await touch('touchMove',190,425);await shot('drag');
    assert.ok(await f.evaluate(()=>{const {b}=inspectM2;return b.hud.ghost.node.activeInHierarchy&&!b.guide.root.activeInHierarchy;}));
    await touch('touchEnd');
    assert.equal(await f.evaluate(()=>inspectM2.b.frame.roster.units.length),11);
    for(const badge of result.badges){
        await p.touchscreen.tap(360,Math.round(badge.y));
        assert.ok(await f.evaluate(()=>!!inspectM2.b.showing));
        await p.touchscreen.tap(360,Math.round(badge.y));
        assert.ok(await f.evaluate(()=>!inspectM2.b.showing));
    }
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(dir,'hud.json'),JSON.stringify(result,null,2)+'\n');
    console.log('PASS',result.badges.length,'badges');
}).catch(e=>{console.error(e);process.exitCode=1});
