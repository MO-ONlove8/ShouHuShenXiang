// M4-01. Isolated browser storage, no hooks or synthetic records in the distributed game.
const {directory,demo}=require('../m2/delivery.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,
    '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const qa=path.join(directory,'qa'),url=pathToFileURL(path.join(directory,demo)).href;
const cached=path.join(process.env.LOCALAPPDATA||'','ms-playwright/chromium-1254/chrome-win64/chrome.exe');
const key='tide.campaign.m3.v1';

async function run(){
    fs.mkdirSync(qa,{recursive:true});
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined),
        args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
    try{
        const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:390,height:844}});
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,180));});
        let f;
        async function load(){
            const ready=page.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:45000});
            if(f)await page.reload();else await page.goto(url);
            await ready;
            f=page.frames().at(-1);
            await f.evaluate(async()=>{
                const cc=await System.import('cc');
                window.b=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle;
            });
        }
        const shot=async name=>{
            await page.waitForTimeout(320);
            await page.screenshot({path:path.join(qa,'save-'+name+'.png')});
        };
        const state=()=>f.evaluate(()=>({energy:b.local.profile.energy,passed:b.local.profile.passed,stage:b.local.profile.stage,
            preference:b.local.profile.preference,warning:b.local.warning,phase:b.frame.phase}));
        const disk=()=>f.evaluate(k=>[k,k+'.a',k+'.b'].map(name=>localStorage.getItem(name)),key);
        await load();
        await f.evaluate(k=>{
            b.local.seed=37;
            b.send('favor',{god:'thunder'});
            b.send('pref',{key:'large'});
            b.update=()=>{};
            const write=Storage.prototype.setItem;
            window.allow=()=>{Storage.prototype.setItem=write;};
            Storage.prototype.setItem=function(name,value){
                if(name.startsWith(k))throw Error('simulated quota');
                write.call(this,name,value);
            };
        },key);
        const before=await disk();
        assert.ok(['a','b'].includes(before[0]));
        await page.touchscreen.tap(190,690);
        await f.waitForFunction(()=>b.frame.phase==='battle');
        const battle=await state();
        assert.equal(battle.energy,25);
        assert.match(battle.warning,/保存失败/);
        assert.deepEqual(await disk(),before);
        await shot('battle');
        const source=fs.readFileSync(path.join(__dirname,'../../tests/m3/campaign-smoke.mjs'),'utf8');
        const policy=source.slice(source.indexOf('const priority='),source.indexOf('if(import.meta.main)')).replace('export function','function');
        await f.evaluate('(()=>{const assert={ok(v,m){if(!v)throw Error(m)}};'+policy+';window.play=play;})()');
        for(let i=0;i<24;i++){
            const outcome=await f.evaluate(()=>{
                const e=b.engine;
                for(let n=0;n<30&&!e.battle.session.result;n++){
                    play({frame:()=>e.frame(),handle:(op,args)=>b.local.handle(op,args)});
                    e.advance(.75);
                }
                const frame=e.frame();
                b.local.complete(frame);
                b.refresh(frame);
                return frame.result?.outcome;
            });
            if(outcome){assert.equal(outcome,'victory');break;}
        }
        const result=await state();
        assert.equal(result.phase,'result');
        assert.equal(result.passed,1);
        assert.match(result.warning,/保存失败/);
        assert.deepEqual(await disk(),before);
        await shot('result');
        await f.evaluate(()=>{b.suspend(true);allow();b.suspend(false);});
        assert.equal((await state()).warning,'');
        const committed=await disk();
        assert.notEqual(committed[0],before[0]);
        await load();
        const restored=await state();
        assert.deepEqual(restored,{energy:25,passed:1,stage:2,preference:'thunder',warning:'',phase:'lobby'});
        await shot('recovered');

        // Corrupt only the selector in this temporary browser context. Both payloads must survive.
        const prior=await disk();
        assert.equal(JSON.parse(prior[prior[0]==='a'?1:2]).profile.energy,25);
        await f.evaluate(k=>localStorage.setItem(k,'?'),key);
        await load();
        const corrupt=await state();
        assert.match(corrupt.warning,/临时试玩/);
        await f.evaluate(()=>b.send('favor',{god:'fire'}));
        const after=await disk();
        assert.equal(after[0],'?');
        for(const i of [1,2])assert.ok(after[i]===prior[i],'changed saved slot '+i);
        await shot('blocked');
        await f.evaluate(([k,p])=>localStorage.setItem(k,p),[key,prior[0]]);
        await load();
        assert.deepEqual(await state(),restored);
        assert.deepEqual(errors,[]);
        const summary={battle,result,restored,corruptWarning:corrupt.warning,errors};
        fs.writeFileSync(path.join(qa,'save-smoke.json'),JSON.stringify(summary,null,2)+'\n');
        console.log('PASS',summary);
    }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
