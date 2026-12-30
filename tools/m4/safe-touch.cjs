// M4-08: exercise the offline Web scene with simulated touch events in Chromium.
// No game state injection. Host fixtures expose window metrics only, after the engine starts.
// node tools/m4/safe-touch.cjs [--rotate]. M2_DELIVERY=m406 reproduces the original cutout issue.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const delivery=require('../m2/delivery.cjs');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,'../../production/qa/evidence',delivery.compact?delivery.folder:'m408-2026-12-19','compat',delivery.version);
assert.ok(['m406','m408','m409','m410','m411','m412','m414'].includes(delivery.version));
const rotate=process.argv.includes('--rotate');
const profiles=delivery.version==='m406'?[{id:'baseline',w:393,h:852,dpr:3,host:'tt',safe:59,bar:47,legacy:true}]:rotate?[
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
    const {w,h,safe=0}=row.profile;
    const rects=await f.evaluate(({w,h})=>{
        const {cc,b}=inspectM2;
        const scale=Math.min(innerWidth/390,innerHeight/b.height);
        const X=x=>w/2+(x-195)*scale;
        const Y=y=>h/2+(y-b.height/2)*scale;
        const label=l=>{
            const t=l.node.getComponent(cc.UITransform),r=l.node.position;
            const dx=t.width*l.node.scale.x/2,dy=t.height*l.node.scale.y/2;
            return {text:l.string,rect:[X(r.x-dx),Y(-r.y-dy),X(r.x+dx),Y(-r.y+dy)]};
        };
        if(b.frame.phase==='lobby'){
            const lines=b.ready.page.getComponentsInChildren(cc.Label);
            return lines.filter(l=>l.node.position.y===-(b.ready.resourceY??44)).map(label);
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
    assert.ok(check.every(l=>!l.intersectsCutout),'label intersects simulated cutout');
    assert.ok(check.every(l=>!l.intersectsSample),'label intersects simulated capsule');
    assert.ok(check.every(l=>!l.aboveSafetyLine),'label extends above simulated safe line');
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
        const offset=b.hud.headerOffset;
        return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,canvas:[canvas.width,canvas.height],
            stageH:b.height,large:b.prefs.large,inset:b.hud.headerOffset,heading:-b.hud.title.node.position.y,
            wave:-b.hud.wave.node.position.y,clock:-b.hud.clock.node.position.y,
            stats:-b.hud.sideControls.getChildByName('Stats').position.y,
            resourceY:b.ready.resourceY??44,chapter:b.ready.recordButton?.y,
            pauseWidth:b.leftControl?Array.from({length:100},(_,i)=>i)
                .find(x=>b.leftControl(x,offset+42)!=='pause'):56,
            leftHits:b.leftControl?[offset-1,offset,offset+84.99,offset+85,offset+133]
              .map(y=>b.leftControl(29,y)??null):null,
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
        const enlarged=delivery.version==='m414'&&s.large;
        assert.equal(s.heading,(enlarged?29:35)+s.inset);
        assert.equal(s.wave,(enlarged?59:58)+s.inset);
        const project=(x,y)=>[Math.round(w/2+(x-195)*scale),Math.round(margin+y*scale)];
        const Y=y=>project(0,y)[1];
        const pos={
            headingCenter:Y(s.heading),waveCenter:Y(s.wave),clockCenter:Y(s.clock),
            homeBalanceCenter:Y(s.resourceY),pauseIcon:[Y(s.clock-36),Y(s.clock-15)],
            pauseHitSize:[Math.floor(s.pauseWidth*scale),Y(s.inset+85)-Y(s.inset)],
            pauseHeightBelowTop:Math.max(0,Y(s.inset+85)-Math.max(top,Y(s.inset)))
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
        await geometry(f,row,'homeLabels');
        const {resourceY,chapter,inset}=initial;
        assert.equal(resourceY,Math.max(44,inset+28));
        assert.ok(chapter-resourceY>=50);
        row.bossClearance=await f.evaluate(chapter=>{
            const piece=inspectM2.b.ready.demo.boss;
            const rect=piece.node.getComponent(inspectM2.cc.UITransform);
            return -piece.node.position.y-(1-rect.anchorY)*rect.height*piece.node.scale.y-(chapter+48+29);
        },chapter);
        assert.ok(row.bossClearance>=0,'boss bounds overlap the stage banner');
        const closeInfo=async()=>{
            await tap(335,H/2-114);
            await expect('dismiss info',()=>!inspectM2.b.ready.modal);
        };
        await tap(225,resourceY);
        await expect('currency help',()=>inspectM2.b.ready.modal==='help');
        await closeInfo();
        await tap(86,resourceY);
        await expect('energy info',()=>inspectM2.b.ready.modal==='energy');
        await closeInfo();
        await tap(240,chapter);
        await expect('open stage records',()=>inspectM2.b.ready.modal==='records');
        await tap(338,H/2-205);
        await expect('dismiss records',()=>!inspectM2.b.ready.modal);
        await tap(290,H-45);
        await expect('training',()=>inspectM2.b.ready.training);
        await snap('training');
        await geometry(f,row,'trainingLabels');
        row.trainingTargets=await f.evaluate(()=>inspectM2.b.ready.controls.filter(t=>t.x===235).map(t=>t.y));
        assert.equal(row.trainingTargets.length,5);
        assert.ok(row.trainingTargets[0]>resourceY+100&&row.trainingTargets[4]+23<H-80);
        await tap(347,resourceY+51);
        await expect('training help',()=>inspectM2.b.ready.modal==='help');
        await closeInfo();
        await tap(98,H-45);
        await expect('back to stage',()=>!inspectM2.b.ready.training);
        await tap(190,H-154);
        await expect('battle',()=>inspectM2.b.frame.phase==='battle');
        await tap(334,H-260);
        await expect('summon',()=>inspectM2.b.frame.roster.units.length===1);
        row.start=await read();
        assert.ok(row.start.run);
        assert.equal(row.start.energy,25);
        assert.equal(row.start.clock,68+inset);
        assert.equal(row.start.stats,133+inset);
        assert.deepEqual(row.start.leftHits,[null,'pause','pause',null,'stats']);
        const hit=row.layouts[0].cssPixels;
        assert.ok(hit.pauseHitSize[0]>=44&&hit.pauseHeightBelowTop>=44);
        assert.ok(hit.pauseIcon[0]>=(profile.safe||0));
        await snap('battle');
        if(rotate)await geometry(f,row,'battleLabels');
        if(inset>4){
            await tap(29,inset-4);
            assert.equal((await read()).phase,'battle','unexpected pause above safe line');
        }
        await tap(29,133+inset);
        await expect('stats',()=>inspectM2.b.hud.hint.string.includes('击败'));
        await tap(29,42+inset);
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
        if(rotate){
            await tap(310,H/2+32);
            await expect('reduced motion',()=>inspectM2.b.prefs.quiet);
            await tap(310,H/2+82);
            await expect('assisted colors',()=>inspectM2.b.prefs.contrast);
        }
        await snap('pause');
        await tap(279,H/2+194);
        await expect('resume',()=>inspectM2.b.frame.phase==='battle');
        const resized=row.layouts[1];
        assert.ok(resized.cssPixels.pauseHitSize[0]>=44&&resized.cssPixels.pauseHeightBelowTop>=44);
        await tap(62,resized.state.inset+42);
        await expect('resized pause at edge',()=>inspectM2.b.frame.phase==='paused');
        await tap(279,H/2+194);
        await expect('resized resume',()=>inspectM2.b.frame.phase==='battle');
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
            row.safeTapY=profile.safe+8;
            assert.ok(row.safeTapY>profile.safe);
            await p.touchscreen.tap(Math.round(w*29/390),row.safeTapY);
            await expect('pause below safe top',()=>inspectM2.b.frame.phase==='paused');
            await tap(279,H/2+194);
            await expect('resume after second pause',()=>inspectM2.b.frame.phase==='battle');
            const resumed=await read();
            assert.deepEqual([resumed.run,resumed.energy,resumed.units],[row.start.run,25,2]);
            await p.keyboard.press('Space');
            await expect('keyboard pause',()=>inspectM2.b.frame.phase==='paused');
            await p.keyboard.press('Escape');
            await expect('keyboard resume',()=>inspectM2.b.frame.phase==='battle');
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
