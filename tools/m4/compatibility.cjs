// M4-07: exercise M4-06's offline Web scene with simulated touch events in Chromium.
// No game state injection. Host fixtures expose window metrics only, after the engine starts.
// node tools/m4/compatibility.cjs [--rotate]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const delivery=require('../m2/delivery.cjs');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,'../../production/qa/evidence/m407-2026-12-19/compat');
assert.equal(delivery.version,'m406');
const rotate=process.argv.includes('--rotate');
const profiles=rotate?[
    {id:'small',w:360,h:640,dpr:2,host:'wx',safe:24,bar:24},
    {id:'regular',w:390,h:844,dpr:2,host:'wx',safe:47,bar:44},
    {id:'cutout',w:393,h:852,dpr:3,host:'tt',safe:59,bar:47,legacy:true},
    {id:'large',w:430,h:932,dpr:3,host:'tt',safe:59,bar:47}
]:[
    {id:'compact',w:320,h:568,dpr:2},
    {id:'reference',w:390,h:844,dpr:1},
    {id:'narrow',w:360,h:800,dpr:3,host:'wx',safe:32,bar:24},
    {id:'inset',w:393,h:852,dpr:3,host:'tt',safe:59,bar:47,legacy:true},
    {id:'tall',w:390,h:970,dpr:2,host:'wx',safe:47,bar:44},
    {id:'tablet',w:768,h:1024,dpr:2}
];
const report={version:delivery.folder,sha256:crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(delivery.directory,delivery.demo))).digest('hex'),
    scope:'Offline Chromium, one fresh context per profile. Simulated top metrics only. No physical cutout, system capsule or SDK.',
    screenshots:'CSS pixels. Game canvas pixels recorded separately.',cases:[]};
const write=()=>fs.writeFileSync(path.join(out,rotate?'rotate.json':'report.json'),JSON.stringify(report,null,2)+'\n');

// Synthetic occlusion stress fixtures only, not dimensions attributed to any device or host.
// Compare rendered Cocos Label layout rectangles, not glyph ink.
async function geometry(f,row,name){
    const {w,h,safe}=row.profile;
    const rects=await f.evaluate(({w,h})=>{
        const {cc,b}=inspectM2;
        const scale=Math.min(w/390,h/b.height);
        const X=x=>w/2+(x-195)*scale;
        const Y=y=>h/2+(y-b.height/2)*scale;
        const label=l=>{
            const t=l.node.getComponent(cc.UITransform),r=l.node.position;
            const dx=t.width*l.node.scale.x/2,dy=t.height*l.node.scale.y/2;
            return {text:l.string,rect:[X(r.x-dx),Y(-r.y-dy),X(r.x+dx),Y(-r.y+dy)]};
        };
        if(b.frame.phase==='lobby'){
            const lines=b.ready.page.getComponentsInChildren(cc.Label);
            return lines.filter(l=>l.node.position.y===-44).map(label);
        }
        const hud=[b.hud.clock,b.hud.title,b.hud.wave,...b.guide.labels];
        return hud.filter(l=>l.node.activeInHierarchy).map(label);
    },{w,h});
    assert.ok(rects.length>=2);
    const capsule=[w-96,safe+4,w-8,safe+36];
    const cutout=safe>=47?[w/2-55,0,w/2+55,safe-5]:null;
    const check=rects.map(({text,rect})=>{
        const [x1,y1,x2,y2]=rect;
        assert.ok(x1<x2&&y1<y2);
        const overlaps=box=>x2>box[0]&&x1<box[2]&&y2>box[1]&&y1<box[3];
        return {text,rect,aboveSafetyLine:y1<safe,intersectsSample:overlaps(capsule),
            intersectsCutout:cutout?overlaps(cutout):null};
    });
    row[name]={hypotheticalCapsule:capsule,hypotheticalCutout:cutout,labels:check};
}

async function inspect(open,profile,row){
    const {id,w,h,dpr,host}=profile;
    // Force an aspect-ratio change after attaching the window metrics stub.
    // Two heights inside the shell's fixed 16:9 range keep Creator's logical size unchanged.
    const {p,f,errors}=await open(w,host?(w/h>=9/16?h+64:h-64):h,dpr);
    row.errors=errors;
    row.steps=[];
    const expect=async (name,predicate,arg)=>{
        await f.waitForFunction(predicate,arg,{timeout:4500});
        row.steps.push(name);
    };
    const snap=async name=>{
        await f.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        await p.screenshot({path:path.join(out,id+'-'+name+'.png'),scale:'css'});
    };
    const read=()=>f.evaluate(()=>{
        const {b}=inspectM2,canvas=document.querySelector('canvas');
        return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,canvas:[canvas.width,canvas.height],
            stageH:b.height,inset:b.hud.headerOffset,heading:-b.hud.title.node.position.y,
            wave:-b.hud.wave.node.position.y,clock:-b.hud.clock.node.position.y,
            stage:b.local.profile.stage,energy:b.local.profile.energy,phase:b.frame.phase,
            run:b.frame.runId,units:b.frame.roster?.units.length,warning:b.local.warning,
            hidden:b.suspended,pointers:b.pointers.size,gesture:!!b.gesture};
    });
    async function layout(height){
        const box=await p.locator('iframe').boundingBox();
        assert.ok(box.width<=w+1&&box.height<=height+1&&box.x>=-1&&box.y>=-1);
        const H=Math.max(694,Math.min(910,390*height/Math.round(box.width)));
        const scale=Math.min(box.width/390,height/H);
        const margin=(height-scale*H)/2;
        const top=profile.safe||0;
        const expected=Math.max(0,Math.min(64,Math.round((top-margin)/scale)));
        await expect('layout '+height,({height,H,expected})=>{
            const b=inspectM2.b;
            return innerHeight===height&&Math.abs(b.height-H)<2&&Math.abs(b.hud.headerOffset-expected)<=1;
        },{height,H,expected});
        const s=await read();
        assert.equal(s.dpr,dpr);
        assert.ok(s.canvas.every(n=>n>0));
        assert.equal(s.heading,35+s.inset);
        assert.equal(s.wave,58+s.inset);
        const project=(x,y)=>[Math.round(w/2+(x-195)*scale),Math.round(margin+y*scale)];
        const Y=y=>project(0,y)[1];
        const pos={
            headingCenter:Y(s.heading),waveCenter:Y(s.wave),clockCenter:Y(s.clock),
            homeBalanceCenter:Y(44),pauseIcon:[Y(32),Y(53)],
            pauseHitSize:[Math.round(56*scale),Y(85)-Y(0)],
            pauseHeightBelowTop:Math.max(0,Y(85)-Math.max(top,Y(0)))
        };
        assert.ok(pos.headingCenter>=top&&pos.waveCenter>=top);
        row.layouts.push({box,state:s,cssPixels:pos});
        return {H,tap:(x,y)=>p.touchscreen.tap(...project(x,y))};
    }
    try{
        if(host){
            await f.evaluate(({host,bar,safe,legacy})=>{
                const info=()=>({windowWidth:innerWidth,windowHeight:innerHeight,statusBarHeight:bar,safeArea:{top:safe}});
                window[host]=legacy?{getWindowInfo(){throw Error('No modern metrics');},getSystemInfoSync:info}:{getWindowInfo:info};
            },profile);
            await p.setViewportSize({width:w,height:h});
        }
        let {tap,H}=await layout(h);
        const initial=row.layouts[0].state;
        assert.deepEqual([initial.phase,initial.stage,initial.energy],['lobby',1,30]);
        await snap('home');
        if(rotate)await geometry(f,row,'homeLabels');
        await tap(240,H*.135);
        await expect('open stage records',()=>inspectM2.b.ready.modal==='records');
        await tap(338,H/2-205);
        await expect('dismiss records',()=>!inspectM2.b.ready.modal);
        await tap(290,H-45);
        await expect('training',()=>inspectM2.b.ready.training);
        await tap(98,H-45);
        await expect('back to stage',()=>!inspectM2.b.ready.training);
        await tap(190,H-154);
        await expect('battle',()=>inspectM2.b.frame.phase==='battle');
        await tap(334,H-260);
        await expect('summon',()=>inspectM2.b.frame.roster.units.length===1);
        row.start=await read();
        assert.ok(row.start.run);
        assert.equal(row.start.energy,25);
        await snap('battle');
        if(rotate)await geometry(f,row,'battleLabels');
        await tap(29,42);
        await expect('pause',()=>inspectM2.b.frame.phase==='paused');
        // An incidental landscape resize must not discard a portrait-only session.
        if(rotate){
            const before=await read();
            await p.setViewportSize({width:h,height:w});
            await expect('landscape',width=>innerHeight===width&&inspectM2.b.frame.phase==='paused',w);
            await snap('landscape');
            row.landscape=await read();
            await p.setViewportSize({width:w,height:h});
            ({tap,H}=await layout(h));
            const restored=await read();
            for(const s of [before,row.landscape,restored]){
                assert.deepEqual([s.phase,s.run,s.energy,s.units],['paused',row.start.run,25,1]);
            }
        }
        // Change the available portrait height while a modal is open.
        const height=h-74;
        await p.setViewportSize({width:w,height});
        ({tap,H}=await layout(height));
        assert.equal(row.layouts[1].state.phase,'paused');
        await tap(310,H/2-18);
        await expect('large labels',()=>inspectM2.b.prefs.large);
        await snap('pause');
        await tap(279,H/2+194);
        await expect('resume',()=>inspectM2.b.frame.phase==='battle');
        await p.setViewportSize({width:w,height:h});
        ({tap,H}=await layout(h));
        await tap(334,H-260);
        await expect('summon after restore',()=>inspectM2.b.frame.roster.units.length===2);
        row.final=await read();
        assert.deepEqual([row.final.run,row.final.phase,row.final.energy,row.final.gesture,row.final.pointers,row.final.warning],
            [row.start.run,'battle',25,false,0,'']);
        await snap('restored');
        if(rotate){
            await geometry(f,row,'largeLabels');
            // Wait for the first encounter instruction to yield to the stage and wave labels.
            await f.waitForFunction(()=>inspectM2.b.hud.title.node.activeInHierarchy,null,{timeout:12000});
            await snap('header');
            await geometry(f,row,'stageLabels');
            assert.ok(row.stageLabels.labels.some(l=>l.text.includes('潮膜来袭')));
            // Try a single touch below the reported safe line, not just on the icon center.
            row.safeTapY=Math.floor((profile.safe+row.layouts[0].cssPixels.pauseHitSize[1])/2);
            assert.ok(row.safeTapY>profile.safe);
            await p.touchscreen.tap(Math.round(w*29/390),row.safeTapY);
            await expect('pause below safe top',()=>inspectM2.b.frame.phase==='paused');
            await tap(279,H/2+194);
            await expect('resume after second pause',()=>inspectM2.b.frame.phase==='battle');
            const resumed=await read();
            assert.deepEqual([resumed.run,resumed.energy,resumed.units],[row.start.run,25,2]);
            row.afterSafeTap=resumed;
        }
        assert.deepEqual(errors,[]);
    }catch(error){
        row.failureState=await read().catch(()=>null);
        await snap('failure').catch(()=>{});
        throw error;
    }finally{await p.close();}
}
run(async open=>{
    fs.mkdirSync(out,{recursive:true});
    for(const profile of profiles){
        const row={profile,layouts:[]};
        report.cases.push(row);
        try{
            await inspect(open,profile,row);
            row.result='PASS';
            console.log(profile.id,row.result,row.layouts[0].cssPixels);
        }catch(err){
            row.result='FAIL';row.failure=err.message;
            console.error(profile.id,row.steps?.at(-1),err);
            process.exitCode=1;
        }
        write();
    }
}).catch(err=>{console.error(err);process.exitCode=1;});
