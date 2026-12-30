// Compare two exported Cocos builds with the same seed, three spawn slots and camera.
const {directory,demo,version}=require('../m2/delivery.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,
    path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const qa=path.join(directory,'qa');
const rabbit=version==='m35'||version.startsWith('m4'),fps=rabbit?30:20,seed=81;
const reference=rabbit?'m34':'m33';
async function take(browser,file,key){
    const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:390,height:844}});
    const ready=page.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:45000});
    await page.goto(pathToFileURL(file).href);await ready;
    const f=page.frames().at(-1);
    await f.evaluate(async()=>{
        const cc=await System.import('cc');
        const entry=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry');
        entry.ready=false;window.b=entry.battle;
    });
    await page.touchscreen.tap(190,690);
    await f.waitForFunction(()=>b.frame.phase==='battle'&&!b.local.waiting);
    await f.evaluate(seed=>{
        b.guide.hide();b.combat.reset();b.local.seed=seed;
        const e=window.e=b.local.make(),batch=e.data.config.waves[0].batches[0];
        batch.enemies=['weaver','weaver','weaver'];
        batch.entries=batch.enemies.map((_,i)=>({x:18+32*i,time:i*.22}));
        if(!e.handle('start',{preference:'thunder'}).accepted)throw Error('Start');
        e.advance(.45);
        window.ids=e.frame().enemies.map(u=>u.originalId);
        if(ids.length!==3)throw Error('Spawn');
    },seed);
    const movie=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),
        '-vcodec','png','-i','pipe:0','-an','-vcodec','libx264','-pix_fmt','yuv420p','-crf','12',
        path.join(qa,key+'.mp4')],{windowsHide:true,stdio:['pipe','ignore','inherit']});
    const close=once(movie,'close'),rows=[];
    try{
        for(let i=0;i<fps*(rabbit?8:7);i++){
            const row=await f.evaluate(async dt=>{
                if(dt)e.advance(dt);
                const frame=e.frame(),enemies=ids.map(id=>frame.enemies.find(v=>v.originalId===id));
                for(const u of enemies)u.position={...u.position,y:u.position.y-35};
                b.combat.show({...frame,enemies,pets:[],zones:[],projectiles:[]},e,false);
                await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
                return ids.map((id,j)=>{
                    const a=e.battle.actors.enemies.get(id),m=b.combat.motions.get(id);
                    return {x:a.position.x,y:a.position.y,ground:a.hop.grounded,lift:m.lift,side:a.hop.side,
                        facing:m.facing,pose:m.frame,step:a.waypoint};
                });
            },i?1/fps:0);
            rows.push(row);
            const png=await page.screenshot({clip:{x:0,y:190,width:390,height:208}});
            if([0,10,20,30,40,71,119].includes(i)||rabbit&&i>=22&&i<=64&&i%2===0)
                fs.writeFileSync(path.join(qa,key+'-'+i+'.png'),png);
            if(!movie.stdin.write(png))await once(movie.stdin,'drain');
        }
    }finally{movie.stdin.end();await page.close()}
    assert.equal((await close)[0],0);
    return rows;
}
async function run(){
    assert.ok(rabbit||version==='m34');fs.mkdirSync(qa,{recursive:true});
    const cached=path.join(process.env.LOCALAPPDATA||'','ms-playwright/chromium-1254/chrome-win64/chrome.exe');
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined),
        args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
    try{
        const oldFile=rabbit?'../m34-2026-12-16/守护神像-M3游移者横跳.html':'../m33-2026-12-16/守护神像-M3步态与跳跃.html';
        const before=await take(browser,path.join(directory,oldFile),reference);
        const after=await take(browser,path.join(directory,demo),version);
        fs.writeFileSync(path.join(qa,'hop-comparison.json'),JSON.stringify({seed,fps,before,after})+'\n');
        for(let i=0;i<after.length;i++)for(let j=0;j<3;j++){
            const a=before[i][j],c=after[i][j],x=18+32*j;
            if(rabbit){
                assert.equal(c.side,before[0][j].side*(c.step%2?-1:1));
                if(!c.ground)assert.equal(c.facing,c.side);
                if(c.ground){
                    assert.ok(Math.abs(c.x-x-(c.step%2?6*after[0][j].side:0))<1e-6);
                    assert.ok(Math.abs(c.y-100+c.step*4)<1e-6);
                }
                continue;
            }
            assert.equal(a.side,c.side);
            assert.equal(a.ground,c.ground);
            assert.ok(Math.abs(a.y-c.y)<1e-6&&Math.abs(a.lift-c.lift)<1e-6);
            assert.ok(Math.abs((a.x-x)*4-(c.x-x))<1e-6);
        }
        if(rabbit)for(let j=0;j<3;j++){
            const counts=[before.at(-1)[j].step,after.at(-1)[j].step];
            assert.deepEqual(counts,j===0?[9,6]:[8,6]);
            console.log('Actor',j,'completed hops before and after',counts);
        }
        console.log('Verified',after.length*3,rabbit?'seeded poses, alternating landings, facing and cadence':
            'seeded actor samples, 4x lateral displacement, equal height, forward position and timings');
        const panel=(index,label)=>'['+index+':v]scale=780:416:flags=lanczos,pad=780:480:0:64:color=0x123C3C,'+
            "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='"+label+"':fontcolor=0xFFF5DB:fontsize=29:x=(w-text_w)/2:y=11[p"+index+'];';
        execFileSync('ffmpeg',['-loglevel','error','-y','-i',path.join(qa,reference+'.mp4'),'-i',path.join(qa,version+'.mp4'),
            '-filter_complex',panel(0,rabbit?'上一版    正面跳跃    0.93 秒一跳':'上一版    每跳横移 4.7 像素')+
                panel(1,rabbit?'新版    侧身交替跳    1.24 秒一跳':'新版    每跳横移 18.8 像素')+'[p0][p1]vstack=inputs=2',
            '-an','-vcodec','libx264','-pix_fmt','yuv420p','-crf','15','-movflags','+faststart',
            path.join(directory,rabbit?'游移者侧身跳对比.mp4':'游移者横跳对比.mp4')],{windowsHide:true});
    }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
