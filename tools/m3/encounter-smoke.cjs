// Offline, isolated Chromium context. No QA hooks in the delivered game.
const {directory,demo}=require('../m2/delivery.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const {frontFrames}=require('../../src/creator/assets/FrontFrames.ts');
const {enemyFrames}=require('../../src/creator/assets/EnemyFrames.ts');
const qa=path.join(directory,'qa');
async function run(){
 fs.mkdirSync(qa,{recursive:true});
 const cached=path.join(process.env.LOCALAPPDATA||'', 'ms-playwright/chromium-1254/chrome-win64/chrome.exe');
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined),
    args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
 const issues=[];
 const page=await browser.newPage({hasTouch:true,offline:true,viewport:{width:1140,height:870}});
 page.on('pageerror',e=>issues.push(e.message.slice(0,280)));
 page.on('console',m=>{if(m.type()==='error'||/Missing sound/.test(m.text()))issues.push(m.text().slice(0,200))});
 const shot=async name=>{await page.waitForTimeout(280);await page.screenshot({path:path.join(qa,name+'.png')});};
 const tap=async(x,y)=>{await page.touchscreen.tap(x,y);await page.waitForTimeout(150)};
 let f;
 const load=async(reload=false)=>{
    const ready=page.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:45000});
    if(reload)await page.reload();else await page.goto(pathToFileURL(path.join(directory,demo)).href);
    await ready;f=page.frames().at(-1);
    await f.evaluate(async()=>{
        const cc=await System.import('cc');
        window.b=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle;
        // Stage fixture: only unlock progress. Starts and births use real game commands.
        b.local.profile.passed=51;b.send('selectStage',{stage:21});
    });
    await tap(190,690);
    await f.waitForFunction(()=>b.frame.phase==='battle'&&!b.local.waiting);
    await f.evaluate(()=>{b.send('summon');b.engine.advance(9);b.refresh()});
 };
 const status=()=>f.evaluate(()=>({open:b.guide.opened,which:b.guide.selected,now:b.frame.now,
    list:b.encounter.list,first:b.encounter.current,focus:b.encounter.focus,y:b.hud.encounterY,
    prompt:b.guide.bannerY,top:b.guide.top,energy:b.local.profile.energy}));
 try{
    await page.goto(pathToFileURL(path.join(directory,'18种怪物动作图鉴.html')).href);
    await page.waitForFunction(()=>document.querySelector('.state')?.textContent);
    const count=()=>page.locator('article:visible').count();
    assert.equal(await count(),18);await shot('gallery');
    // Check both faces over a complete turn cycle using the review controls.
    if(await page.locator('#pause').textContent()==='暂停')await page.locator('#pause').click();
    await page.locator('select').selectOption('walk');
    const cycle=await page.evaluate(()=>{
        const u=data.find(d=>d.id==='weaver'),frames=[];
        for(let i=0;i<32;i++){
            const p=u.walk[u.index];
            frames.push([p.index,p.hop.facing,p.ms,p.hop.x,p.hop.dx]);
            document.querySelector('#step').click();
        }
        if(u.index!==0)throw Error('Loop seam');
        return frames;
    });
    for(const [i,[pose,face,ms,x,dx]] of cycle.entries()){
        const n=i%16,dir=i<16?-1:1;
        assert.equal(pose,frontFrames.weaver.start+n);
        assert.equal(face,n<3?-dir:n===3?1:dir);
        assert.ok(Math.abs(x+.5*dx)<.001&&Math.sign(dx)===dir);
        assert.ok(Math.abs(ms-(n<8?71.43:83.85))<.1);
    }
    console.log('Gallery: 32 poses, left and right, stable loop seam');
    await page.getByRole('button',{name:'首领'}).click();assert.equal(await count(),4);
    await page.locator('select').selectOption('sequence');
    await page.locator('#step').click();await shot('gallery-leaders');
    await page.locator('article:visible h2 button').first().click();
    await page.waitForFunction(()=>sound.readyState>=2);
    await page.setViewportSize({width:390,height:844});
    await load();
    const first=await status();console.log('Spawn',first);
    assert.ok(first.first&&first.list.length>1);
    await shot('guide-first');
    await tap(180,first.prompt);
    let s=await status();
    assert.ok(s.open);assert.equal(s.which,first.first);
    await shot('guide-page');
    const next=first.list.indexOf(first.first)+1;
    await tap(294,s.top+354);assert.equal((await status()).which,first.list[next]);
    await shot('guide-next');
    await tap(194,s.top+227);assert.equal((await status()).now,s.now);
    await page.keyboard.press('ArrowLeft');assert.equal((await status()).which,first.first);
    for(const height of [694,910,844]){
        await page.setViewportSize({width:390,height});await page.waitForTimeout(460);
        await f.evaluate(()=>{b.prefs.large=true;b.prefs.contrast=true;b.guide.show(b.height,b.guide.selected,b.encounter.list,b.prefs)});
        await shot('guide-'+height);
        assert.equal((await status()).now,s.now);
    }
    s=await status();await tap(195,s.top+412);assert.equal((await status()).open,false);
    await page.waitForTimeout(400);assert.ok((await status()).now>s.now);
    await tap(360,s.y);assert.ok((await status()).open);
    await page.keyboard.press('Escape');assert.equal((await status()).open,false);
    await page.keyboard.press('m');assert.ok((await status()).open);
    const check=await f.evaluate(()=>({
        seen:JSON.parse(localStorage.getItem('tide.encounters.v1.'+b.local.teachingKey)).seen,
        audio:Object.keys(b.sound.sources).filter(k=>k.startsWith('foe_')).length,
        icons:Object.keys(b.art.sheets).filter(k=>k.startsWith('guide_')).length
    }));
    console.log('Modal, persistence, sources',check);
    assert.ok(check.seen.includes(first.first));assert.equal(check.audio,18);assert.equal(check.icons,24);
    await load(true);const again=await status();
    console.log('Reload',again);assert.ok(!check.seen.includes(again.first));assert.equal(again.energy,20);
    // Display-only lineup on the live Creator stage. This is not a campaign wave.
    const ids=Object.keys(enemyFrames);
    await f.evaluate(()=>{
        b.update=()=>{};b.prefs.large=true;b.prefs.contrast=true;
        b.hud.showHeading(false);
        b.guide.hud(b.height,b.hud.encounterY,'shifter','shifter',b.prefs,0,'1/5 波');
    });
    await shot('fixture-shifter-heading');
    await f.evaluate(()=>{b.hud.showHeading(true);b.guide.hide();b.combat.reset()});
    for(const [name,subset] of [['field',ids.slice(0,14)],['leaders',ids.slice(14)]]){
        await f.evaluate(({ids,boss})=>{
            const frame=b.frame;
            const enemies=ids.map((type,i)=>({...frame.enemies[0],type,originalId:'proof-'+type,boss,
                position:boss?{x:21+56*(i%2),y:70-Math.floor(i/2)*52}:{x:6+28*(i%4),y:83-Math.floor(i/4)*22},
                curtainLayers:type==='shield'?3:0,windup:null,frozen:false,downed:false}));
            b.combat.show({...frame,enemies,pets:[],zones:[],projectiles:[]},b.engine,true);
        },{ids:subset,boss:name==='leaders'});
        await shot('fixture-cast-'+name);
    }
    // Start 18 isolated core runs. Replace just the first spawn and shorten
    // its approach. Check the actual battle view against the live event trace.
    const samples=await f.evaluate(ids=>{
        const out={},sounds=[],trigger=b.sound.trigger.bind(b.sound);
        b.sound.trigger=(cue,age)=>{sounds.push(cue.sound);trigger(cue,age)};
        for(const type of ids){
            const e=b.local.make();
            e.data.config.enemies[type].boss=false;
            e.data.config.waves[0].batches[0].enemies[0]=type;
            if(!e.handle('start',{preference:'water'}).accepted)throw Error(type);
            const actor=e.battle.actors.enemies.values().next().value;
            actor.position.y=type==='tide_thunder'?46:1;
            if(actor.path){actor.waypoint=actor.path.length;actor.hop=null;}
            b.combat.reset();sounds.length=0;
            const frames=new Set();
            for(let i=0;i<80;i++){
                e.advance(.05);
                const f=e.frame();
                b.combat.show(f,e,true);
                const m=b.combat.motions.get(actor.id);
                if(!m)throw Error(type+' missing');
                frames.add(m.sheet+'#'+m.frame);
                if(b.combat.poses.has(actor.id)&&f.now-b.combat.poses.get(actor.id)>.25)break;
            }
            const hit=e.battle.session.traceSince(0).entries.find(s=>s.event?.enemyId===actor.id&&
                ['wall-damage','wall-projectile'].includes(s.event.kind));
            out[type]={frames:[...frames],event:hit?.event.kind,at:hit?.at,sounds:[...sounds]};
        }
        return out;
    },ids);
    fs.writeFileSync(path.join(qa,'motions.json'),JSON.stringify(samples,null,2));
    for(const id of ids){
        const record=samples[id],frames=enemyFrames[id];
        if(id!=='healer')assert.ok(record.sounds.includes('foe_'+id),id+' cue '+record.sounds);
        assert.ok(record.event&&record.frames.includes(frames.sheet+'#'+frames.attack[2])&&record.frames.includes(frames.sheet+'#'+frames.attack[3]),
            id+' '+JSON.stringify(record));
    }
    console.log('18 live windups, wall contacts or launches and recovery poses');
    const phase=await f.evaluate(()=>{
        const e=b.local.make();
        const wave=e.data.config.waves[0].batches[0];wave.enemies[0]='shifter';
        e.handle('start',{preference:'ice'});const actor=e.battle.actors.enemies.values().next().value;
        const sounds=[];b.sound.trigger=cue=>sounds.push(cue.sound);b.combat.reset();
        e.advance(5.9);b.combat.show(e.frame(),e,true);e.advance(.2);
        const frame=e.frame();b.combat.show(frame,e,true);
        const motion=b.combat.motions.get(actor.id);
        return {shifted:frame.enemies[0].shifted,pose:motion.frame,sheet:motion.sheet,sounds};
    });
    const bank=frontFrames.shifter;
    assert.ok(phase.shifted&&phase.sheet===bank.sheet&&phase.pose>=bank.alt&&phase.pose<bank.alt+bank.count);
    assert.ok(!phase.sounds.includes('open'));console.log('shift at 6.1',phase);
    const care=await f.evaluate(()=>{
        const e=b.local.make(),wave=e.data.config.waves[0].batches[0];
        wave.enemies[0]='healer';wave.enemies[1]='marcher';
        wave.entries[1]={...wave.entries[0],x:wave.entries[0].x+1};
        e.handle('start',{preference:'water'});
        const ally=e.battle.activeTargets[1],healer=e.battle.activeTargets[0],sounds=[];
        e.battle.hit({target:ally,attackId:'probe',element:'fire',rawDamage:60,dailyDamage:true});
        b.sound.trigger=cue=>sounds.push(cue.sound);
        b.combat.reset();e.advance(6.2);b.combat.show(e.frame(),e,true);
        const pose=b.combat.motions.get(healer.originalId).frame;
        const hp=e.battle.activeTargets[1].hp;
        e.advance(.61);b.combat.show(e.frame(),e,true);
        return {pose,restored:e.battle.activeTargets[1].hp-hp,sounds};
    });
    console.log('healer',care);
    assert.ok(care.pose===enemyFrames.healer.special[0]&&care.restored>0&&care.sounds.includes('foe_healer'));
    assert.deepEqual(issues,[]);console.log('PASS');
 }finally{if(issues.length)console.error(issues);await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
