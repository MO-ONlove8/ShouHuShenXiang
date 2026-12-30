// Node 24, Playwright Chromium. No test hooks ship in the game.
const {directory,demo}=require('../m2/delivery.cjs');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const qa=path.join(directory,'qa');
const cached=path.join(process.env.LOCALAPPDATA||'', 'ms-playwright/chromium-1254/chrome-win64/chrome.exe');
const offline=pathToFileURL(path.join(directory,demo)).href;
async function run(){
 fs.mkdirSync(qa,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined),
    args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
 const errors=[];
 const online=process.argv.includes('--service'),paced=process.argv.includes('--paced');
 let http,db,sim=Date.parse('2026-12-12T12:00:00+08:00');
 const page=async(url=offline)=>{
    const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,offline:url===offline});
    p.on('response',r=>{if(r.status()>=400)console.error(r.status(),r.url().slice(0,240));});
    p.on('console',msg=>{if(msg.type()==='error'){console.error(msg.text().slice(0,240));errors.push(msg.text().slice(0,240));}});
    p.on('pageerror',err=>{console.error(err.message.slice(0,240));errors.push(err.message.slice(0,240));});
    let f;
    async function load(){
       const ready=p.waitForEvent('console',{predicate:msg=>msg.text().includes('M2_SCENE_READY'),timeout:45000});
       if(p.url()===url)await p.reload();else await p.goto(url);
       await ready;
       f=p.frames().at(-1);
       await f.evaluate(async()=>{
         const cc=await System.import('cc');
         const entry=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry');
         window.b=entry.battle;
       });
    }
    await load();
    const shot=async name=>{
        await p.waitForTimeout(330);
        await p.screenshot({path:path.join(qa,(paced?'paced-':online?'service-':'')+name+'.png')});
    };
    const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(220);};
    const state=()=>f.evaluate(()=>({phase:b.frame.phase,stage:b.local.profile.stage,energy:b.local.profile.energy,
        balance:b.local.profile.balance,passed:b.local.profile.passed,online:b.local.online,modal:b.ready.modal,
        inventory:b.engine.market.shop.inventory(b.local.now()),warning:b.local.warning}));
    const wait=async(phase)=>f.waitForFunction(s=>b.frame.phase===s&&!b.local.waiting,phase,{timeout:175000});
    const checkHomeBoss=async()=>{
        await wait('lobby');
        const [stage,expected,shown]=await f.evaluate(()=>{
            const boss=b.ready.demo.boss;
            const expected=b.local.make().data.config.waves.at(-1).boss;
            const shown=boss.node.activeInHierarchy&&Object.keys(b.art.sheets)
                .find(key=>b.art.sheets[key].frames.includes(boss.sprite.spriteFrame));
            return [b.local.profile.stage,expected,shown];
        });
        assert.equal(shown==='hero_peng'?'tempest':shown?.replace(/^boss_/,''),expected,'Home boss at stage '+stage);
        console.log('home',stage,shown);
    };
    return {p,shot,tap,state,load,wait,checkHomeBoss,eval:(...args)=>f.evaluate(...args)};
 };
 try{
   if(!online&&!process.argv.includes('--play')){
    const a=await page();
    await a.shot('home');
    console.log('home',await a.state());
    assert.equal((await a.state()).energy,30);
    // Explicit fixture for navigation, historical claims and art, isolated in a clean context.
    await a.eval(()=>{b.local.profile.passed=51;b.send('selectStage',{stage:21});});
    await a.shot('fixture-21');
    await a.tap(84,114);assert.equal((await a.state()).stage,20);
    await a.tap(306,114);assert.equal((await a.state()).stage,21);
    await a.tap(195,114);await a.shot('fixture-records');
    assert.equal((await a.state()).modal,'records');
    await a.tap(303,561);
    assert.equal(await a.eval(()=>b.ready.historyPage),1);
    await a.tap(149,619);assert.equal((await a.state()).balance,50*10+340*41);
    await a.tap(338,217);
    await a.tap(190,690);await a.wait('battle');
    await a.eval(()=>{b.send('summon');b.engine.advance(8);b.refresh();});
    await a.shot('fixture-battle-21');
    console.log('fixture navigation, claim all, start',await a.state());
    assert.equal((await a.state()).energy,25);
    await a.p.close();
    const {makeServer}=await import('../../src/server/http.mjs');
    const {Store}=await import('../../src/server/store.mjs');
    const store=new Store(':memory:');
    const server=makeServer(store,{sandbox:true});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    try{
     const w=await page('http://127.0.0.1:'+server.address().port+'/');
     assert.ok((await w.state()).online);
     await w.tap(190,690);await w.wait('battle');
     await w.eval(()=>{b.send('summon');b.send('pause');b.send('abandon');});
     await w.wait('lobby');await w.load();
     const result=await w.state();
     assert.equal(result.energy,25);assert.equal(result.phase,'lobby');
     console.log('sandbox re-entry',result);
     if(process.argv.includes('--retry')){
        const seen=errors.length;
        await w.p.route('**/m3',r=>r.fulfill({status:200,json:{error:'LOGIN_REQUIRED'}}),{times:1});
        const failed=w.p.waitForEvent('console',{predicate:msg=>msg.text().includes('Scene loading failed')});
        await w.p.reload();
        await failed;
        await w.shot('retry');
        assert.ok(errors.at(-1)?.includes('Scene loading failed'));
        assert.equal(errors.length,seen+1);
        errors.pop();
        const opened=w.p.waitForEvent('console',{predicate:msg=>msg.text().includes('M2_SCENE_READY')});
        await w.tap(195,422);
        await opened;
        await w.shot('retried');
        const energy=await w.p.evaluate(async()=>{
            const cc=await System.import('cc');
            return cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle.local.profile.energy;
        });
        assert.equal(energy,25);
        console.log('Injected login error, tap to retry preserved energy',energy);
     }
     await w.p.close();
    }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));store.close();}
   }
   if(!process.argv.includes('--short')){
    if(online){
       const {makeServer}=await import('../../src/server/http.mjs');
       const {Store}=await import('../../src/server/store.mjs');
       db=new Store(':memory:',()=>sim,()=>37);
       http=makeServer(db,{sandbox:true});
       await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
    }
    const a=await page(online?'http://127.0.0.1:'+http.address().port+'/':offline);
    await a.checkHomeBoss();
    await a.eval(()=>{b.local.seed=37;b.send('favor',{god:'thunder'});b.update=()=>{};});
    await a.wait('lobby');
    await a.tap(190,690);await a.wait('battle');
    sim+=275000;
    const source=fs.readFileSync(path.resolve(__dirname,'../../tests/m3/campaign-smoke.mjs'),'utf8');
    const policy=source.slice(source.indexOf('const priority='),source.indexOf('if(import.meta.main)')).replace('export function','function');
    await a.eval('(()=>{const assert={ok(v,m){if(!v)throw Error(m)}};'+policy+';window.play=play;})()');
    const step=paced?20:30;
    for(let i=0;i<24;i++){
        const began=Date.now();
        const time=await a.eval(step=>{
            const e=b.engine;
            for(let n=0;n<step&&!e.battle.session.result;n++){
               play({frame:()=>e.frame(),handle:(op,args)=>b.local.handle(op,args)});
               e.advance(.75);
            }
            const frame=e.frame();
            b.local.complete(frame);b.refresh(frame);
            return {now:frame.now,outcome:frame.result?.outcome};
        },step);
        if(online&&!time.outcome){
            if(paced)await a.p.waitForTimeout(Math.max(0,6000-(Date.now()-began)));
            await a.eval(async()=>{
                b.local.sync();
                while(b.local.syncing)await new Promise(resolve=>setTimeout(resolve,30));
            });
            console.log('submitted through',db.cache.runs.values().next().value?.last);
        }
        if(i===2)await a.shot('battle');
        if(time.outcome){console.log('run',time);assert.equal(time.outcome,'victory');break;}
    }
    const submitted=Date.now();
    await a.wait('result');
    console.log('settlementWaitMs',Date.now()-submitted);
    await a.shot('won');
    assert.equal((await a.state()).passed,1);
    await a.tap(85,262);await a.tap(195,721);
    await a.wait('result');
    await a.shot('item');
    await a.tap(195,593);
    await a.checkHomeBoss();
    assert.equal((await a.state()).stage,2);
    await a.tap(195,114);await a.shot('records');await a.tap(311,295);
    await a.wait('lobby');await a.tap(294,619);assert.equal((await a.state()).phase,'lobby');await a.load();await a.shot('reloaded');
    const saved=await a.state();
    await a.checkHomeBoss();
    console.log('reloaded',saved);
    assert.equal(saved.stage,2);assert.equal(saved.energy,25);assert.equal(saved.balance,50);
    assert.equal(saved.inventory.active.length+saved.inventory.passive.length,1);
    await a.tap(190,690);await a.wait('battle');
    assert.equal((await a.state()).energy,20);assert.equal(await a.eval(()=>b.frame.stage),2);
    await a.shot('continued');
    console.log('continued stage 2',await a.state());
    await a.p.close();
   }
   assert.deepEqual(errors,[]);
   console.log('PASS');
 }finally{
    await browser.close();
    if(http){http.closeAllConnections();await new Promise(resolve=>http.close(resolve));}
    db?.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
