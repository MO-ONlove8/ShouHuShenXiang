// M4-06. Crash only the renderer created for this test, inside an offline, disposable context.
// The browser's storage process survives. No game data is imported or re-created by the test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const delivery = require('../m2/delivery.cjs');
const {pathToFileURL}=require('node:url');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,
    path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const output = path.resolve(__dirname,'../../production/qa/evidence/'+(delivery.compact?delivery.folder:'m406-2026-12-19'),delivery.version==='m404'?'':'fixed');
assert.ok(delivery.localOnly);

async function exercise(context) {
    fs.mkdirSync(output,{recursive:true});
    await context.addInitScript(()=>{
        Date.now=()=>Date.parse('2026-12-19T14:00:00+08:00');
    });
    const entry=pathToFileURL(path.join(delivery.directory,delivery.demo)).href;
    let p,f;
    const errors=[];
    context.on('request',req=>{ if(/^https?:/.test(req.url()))errors.push(req.url()); });
    context.on('weberror',e=>errors.push(e.error().message));
    context.on('console',m=>{ if(m.type()==='error')errors.push(m.text().slice(0,160)); });
    const log=[];
    const key='tide.campaign.m3.v1';
    const inspect=async label=>{
        const snapshot=await f.evaluate(key=>{
            const {b}=inspectM2;
            const profile=b.local.profile;
            const pointer=localStorage.getItem(key);
            const committed=JSON.parse(localStorage.getItem(key+'.'+pointer)).profile;
            return {phase:b.frame.phase,run:profile.active?.runId??null,energy:profile.energy,
                stage:profile.stage,passed:profile.passed,balance:profile.balance,
                chests:profile.pendingCount,offers:b.engine.market.frame(b.local.now()).pending,warning:b.local.warning,
                storageRun:committed.active?.runId??null,storageEnergy:committed.energy,
                units:b.frame.roster?.units?.length??0,offline:!b.local.online};
        },key);
        log.push({label,...snapshot});
        console.log(label,snapshot.phase,snapshot.energy,snapshot.warning);
        return snapshot;
    };
    const screenshot=async name=>{
        await p.waitForTimeout(200);
        await p.screenshot({path:path.join(output,name+'.png')});
    };
    async function reload(){
        if(p)await p.close({runBeforeUnload:false});
        p=await context.newPage();
        await Promise.all([
            p.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:25000}),
            p.goto(entry,{timeout:25000})
        ]);
        f=p.frames().at(-1);
        await f.evaluate(async()=>{
            const cc=await System.import('cc');
            const b=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle;
            window.inspectM2={cc,b};
        });
    }
    async function start(){
        await p.touchscreen.tap(190,690);
        await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
        await p.touchscreen.tap(334,580);
        await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===1);
    }
    await reload();
    const initial=await inspect('new');
    assert.deepEqual(initial,{phase:'lobby',run:null,energy:30,stage:1,passed:0,balance:0,
        chests:0,offers:0,warning:'',storageRun:null,storageEnergy:30,units:0,offline:true});
    await start();
    const first=await inspect('inProgress');
    assert.ok(first.run);
    assert.deepEqual(first,{...initial,phase:'battle',run:first.run,energy:25,storageRun:first.run,storageEnergy:25,units:1});
    await screenshot('before-crash');
    assert.equal(p.url(),entry);
    assert.ok(entry.startsWith('file:'));
    const cdp=await p.context().newCDPSession(p);
    const crashed=p.waitForEvent('crash',{timeout:10000});
    // The command itself may never reply after the renderer dies. Require the crash event.
    void cdp.send('Page.crash').catch(()=>{});
    await crashed;
    await reload();
    const after={...initial,energy:25,storageEnergy:25};
    assert.deepEqual(await inspect('afterCrash'),after);
    await screenshot('after-crash');
    await reload();
    assert.deepEqual(await inspect('secondEntry'),after);

    // Deny pointer commits after writing the other slot. Recovery must not debit twice.
    await f.evaluate(key=>{
        const set=Storage.prototype.setItem;
        window.denials=0;
        Storage.prototype.setItem=function(k,v){
            if(k===key){
                window.denials++;
                throw new DOMException('simulated write failure','QuotaExceededError');
            }
            return set.call(this,k,v);
        };
        window.restoreWrites=()=>{Storage.prototype.setItem=set;};
    },key);
    await start();
    const blocked=await inspect('pointerWriteDenied');
    assert.ok(blocked.run&&blocked.run!==first.run);
    assert.match(blocked.warning,/本机保存失败/);
    assert.deepEqual(blocked,{...after,phase:'battle',energy:20,units:1,run:blocked.run,warning:blocked.warning});
    await screenshot('write-blocked');
    const denied=await f.evaluate(()=>{
        const {cc}=inspectM2;
        cc.game.emit(cc.Game.EVENT_HIDE);
        window.restoreWrites();
        cc.game.emit(cc.Game.EVENT_SHOW);
        return window.denials;
    });
    assert.ok(denied>=2);
    assert.deepEqual(await inspect('afterRetry'),{...blocked,storageRun:blocked.run,storageEnergy:20,warning:''});
    await reload();
    assert.deepEqual(await inspect('afterRetryReload'),{...after,energy:20,storageEnergy:20});
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(output,'crash-reentry.json'),JSON.stringify({
        build:delivery.folder,mode:'Chromium offline, isolated storage, fixed clock',rendererCrashObserved:true,
        pointerWritesDenied:denied,log,errors
    },null,2)+'\n');
    console.log('PASS renderer crash, two reentries, pointer failure and foreground retry');
}
async function run(){
    const cached=path.join(process.env.LOCALAPPDATA||'','ms-playwright/chromium-1254/chrome-win64/chrome.exe');
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined),
        args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
    try{
        const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,offline:true});
        await exercise(context);
    }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
