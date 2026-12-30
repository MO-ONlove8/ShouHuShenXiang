// Node 24 + Chromium. Run after the M35 offline export. All fixtures stay in
// a fresh browser context. SpriteFrame identity is read back from Cocos itself.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {directory,demo}=require('../m2/delivery.cjs');
const {enemies}=require('../../data/m3_campaign.json');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,
    path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const qa=path.join(directory,'qa');
const home=['marcher','tide_film','runner'];
const types=Object.keys(enemies);
const bosses=types.filter(id=>enemies[id].kind==='boss');
const field=types.filter(id=>!bosses.includes(id));

function checkWalk(id,samples,frontFrames,alternate=false){
    const legacy=id==='bulwark'?{sheet:'armored',start:0,count:16}:
        id==='tempest'?{sheet:'peng',start:0,count:12}:null;
    const bank=legacy||frontFrames[id];
    const sheet=legacy?.sheet||(home.includes(id)?'frontHome':bosses.includes(id)?'frontLeaders':'frontField');
    assert.equal(bank?.sheet,sheet,id+' expected atlas');
    if(!legacy)assert.equal(bank.count,16,id+' stride length');
    const start=alternate?bank.alt:bank.start;
    assert.ok(Number.isInteger(start),id+' missing frame range');
    assert.ok(samples.length>=2,id+' missing motion');
    for(const {frame,sheet:actual,mirrored} of samples){
        if(id!=='weaver')assert.equal(mirrored,false,id+' reflected on advance');
        assert.equal(actual,sheet,id+' drew '+actual+' #'+frame);
        assert.ok(frame>=start&&frame<start+bank.count,id+' out-of-range '+actual+' #'+frame);
    }
    assert.ok(samples.at(-1).y>samples[0].y,id+' did not approach the wall');
    if(id==='weaver'){
        const dx=samples.slice(1).map((p,i)=>p.x-samples[i].x);
        assert.ok(Math.min(...dx)<0&&Math.max(...dx)>0,'sample weaver on both sides of a turn');
        assert.ok(samples.some(s=>s.grounded)&&samples.some(s=>s.lift>14.8),'load and take off');
        assert.ok(samples.some((s,i)=>i&&s.grounded&&samples[i-1].grounded&&s.x===samples[i-1].x&&s.y===samples[i-1].y));
        let incoming=0,last=0,landings=0;
        for(const v of samples){
            const arc=v.grounded?0:4*v.phase*(1-v.phase);
            assert.ok(Math.abs(v.lift-15*arc)<.04,'character height follows collision phase');
            assert.ok(Math.abs(v.shade-(1-.36*arc))<.002,'shadow contracts on lift');
            const step=Math.min(7,Math.floor(v.phase*8));
            if(!v.grounded)incoming=v.side;
            const heading=v.grounded&&step<3?incoming:v.grounded&&step===3?0:v.side;
            assert.equal(v.frame-start,heading?(v.grounded?step:step+8):3);
            assert.equal(v.mirrored,heading<0,'face the landing and only turn while grounded');
            assert.equal(v.lean,0,'profile pose contains the pitch');
            if(v.grounded&&last&&!last.grounded){
                assert.equal(v.side,-last.side);
                landings++;
            }
            last=v;
        }
        assert.equal(landings,4,'four complete hops in 176 samples at 30 Hz');
    }
    const steps=new Set(samples.map(s=>s.frame));
    assert.ok(steps.size>=2,id+' has only one walking pose');
    console.log(id+(alternate?' alternate':''),sheet,[...steps].join(','));
}

async function run(){
    const cached=path.join(process.env.LOCALAPPDATA||'','ms-playwright/chromium-1254/chrome-win64/chrome.exe');
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined),
        args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
    const issues=[];
    try{
        const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:390,height:844}});
        page.on('pageerror',e=>issues.push(e.message.slice(0,300)));
        page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,300))});
        const shot=async name=>{
            await page.waitForTimeout(300);
            await page.screenshot({path:path.join(qa,'front-'+name+'.png')});
        };
        const ready=page.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:45000});
        await page.goto(pathToFileURL(path.join(directory,demo)).href);
        await ready;
        const f=page.frames().at(-1);
        await f.evaluate(async()=>{
            const cc=await System.import('cc');
            const entry=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry');
            // Stop only the automatic display clock. Keep the real input and rendering paths.
            entry.ready=false;
            window.b=entry.battle;
            const frames=new Map();
            for(const [sheet,s] of Object.entries(b.art.sheets))
                s.frames.forEach((sf,frame)=>frames.set(sf,{sheet,frame}));
            window.readFront=piece=>{
                if(!piece?.node.activeInHierarchy)throw Error('Missing visible actor');
                const found=frames.get(piece.sprite.spriteFrame);
                if(!found)throw Error('Unregistered sprite frame');
                const {x,y}=piece.node.position;
                return {...found,x:+x.toFixed(2),y:+(-y).toFixed(2),mirrored:piece.node.scale.x<0};
            };
        });
        // Fails on the old side-facing lobby even without the new mapping file.
        const lobby=await f.evaluate(ids=>ids.map((id,wave)=>{
            const d=b.ready.demo,samples=[];
            for(let i=0;i<16;i++){
                d.draw(wave*5+.55+i*.05,false);
                samples.push(readFront(d.enemy));
            }
            return {id,samples};
        }),home);
        assert.equal(lobby[0].samples[0].sheet,'frontHome','lobby must use the frontal sprite strip');
        const {frontFrames}=require('../../src/creator/assets/FrontFrames.ts');
        assert.equal(Object.keys(frontFrames).length,22);
        assert.equal(types.length,24);
        fs.mkdirSync(qa,{recursive:true});
        for(const [i,{id,samples}] of lobby.entries()){
            checkWalk(id,samples,frontFrames);
            await f.evaluate(t=>b.ready.demo.draw(t,false),i*5+1.16);
            await shot('home-'+id);
        }

        // Untouched first stage. Start by touch, advance the ordinary battle clock,
        // and capture before any changes to the wave tables or display formation.
        await page.touchscreen.tap(190,690);
        await f.waitForFunction(()=>b.frame.phase==='battle'&&!b.local.waiting);
        const first=await f.evaluate(()=>{
            b.engine.advance(13);
            b.refresh();
            const sorted=[...b.frame.enemies].sort((a,c)=>c.position.y-a.position.y);
            return {stage:b.frame.stage,now:b.frame.now,actors:sorted.map((u,i)=>({
                type:u.type,...readFront(b.combat.army.list[i])
            }))};
        });
        assert.equal(first.stage,1);
        assert.ok(first.actors.length>0);
        await shot('stage-1');

        // Isolated real simulations. Replace only the species at first spawn
        // (move each boss to wave one). No manual poses or forced movement.
        const probes=await f.evaluate(({types,bosses})=>{
            const runs={};
            for(const type of types){
                const e=b.local.make(),waves=e.data.config.waves;
                if(bosses.includes(type)){
                    waves.find(w=>w.boss).boss=null;
                    waves[0].boss=type;
                }else waves[0].batches[0].enemies[0]=type;
                if(!e.handle('start',{preference:'thunder'}).accepted)throw Error('Start '+type);
                b.combat.reset();
                const first=e.frame(),actor=first.enemies.find(u=>u.type===type);
                if(!actor)throw Error('Spawn '+type);
                b.combat.show(first,e,false);
                const sample=()=>{
                    e.advance(1/30);
                    const frame=e.frame();
                    b.combat.show(frame,e,false);
                    // Match by original identity in the same back-to-front order
                    // used to allocate the pooled army sprites, even after overtakes.
                    const sorted=[...frame.enemies,...frame.pets].sort((a,c)=>c.position.y-a.position.y);
                    const index=sorted.findIndex(u=>u.originalId===actor.originalId);
                    const u=sorted[index];
                    if(!u||u.type!==type)throw Error('Lost actor '+type);
                    const sprite=readFront(b.combat.army.list[index]);
                    if(type==='bulwark'||type==='weaver'||type==='marcher'){
                        b.combat.show(frame,e,false);
                        const again=readFront(b.combat.army.list[index]);
                        if(JSON.stringify(again)!==JSON.stringify(sprite))throw Error('Unstable redraw '+type);
                    }
                    if(Math.abs(sprite.x-(28+3.14*u.position.x))>.02)throw Error('Wrong slot '+type);
                    const row={t:+frame.now.toFixed(4),...sprite,alt:!!(u.shifted||u.iceArmor)};
                    if(type==='weaver'){
                        const shadow=b.combat.ground.list[index].node;
                        const h=e.battle.actors.enemies.get(actor.originalId).hop;
                        Object.assign(row,{grounded:h.grounded,side:h.side,phase:h.phase,lean:b.combat.army.list[index].node.angle,shade:shadow.scale.x/.52,
                            lift:+(-shadow.position.y-sprite.y).toFixed(3),groundY:-shadow.position.y});
                    }
                    return row;
                };
                const run=runs[type]={samples:Array.from({length:type==='weaver'?176:96},sample)};
                const spec=e.data.actorConfig.enemies[type];
                if(type==='shifter'||type==='magma_frost'){
                    const end=type==='shifter'?spec.shift_time:spec.armor_duration+spec.armor_turn;
                    // Show the transition itself. Teleporting the clock from 3.2 to
                    // end+.55 would only start the animation at end+.55.
                    e.advance(end-.15-e.frame().now);
                    b.combat.show(e.frame(),e,false);
                    run.transition=Array.from({length:21},sample);
                    let resumed=false;
                    for(let i=1;i<run.transition.length;i++){
                        const a=run.transition[i-1],c=run.transition[i];
                        if(c.y>a.y+.05&&c.alt)resumed=true;
                        if(resumed&&!c.sheet.startsWith('front'))throw Error('Interrupted stride after '+type+' transition');
                    }
                    if(!resumed)throw Error('No movement after '+type+' transition');
                    run.alternate=Array.from({length:48},sample);
                }
            }
            return runs;
        },{types,bosses});
        const report={demo,lobby,first,
            probeSetup:'First spawn species changed in each run. Bosses moved to first wave. Natural movement.',
            probes,visualSetup:'6 actors per page, display-only formation, not a campaign wave.',pages:[]};
        for(const id of types){
            const {samples,alternate}=probes[id];
            checkWalk(id,samples,frontFrames);
            if(alternate){
                assert.ok(alternate.every(s=>s.alt),id+' failed to switch phase');
                checkWalk(id,alternate,frontFrames,true);
            }
        }
        const stance=require('../../production/art/m35-2026-12-18/stance.json').after.observations;
        const summary=report.stance={};
        for(const [key,measure] of Object.entries(stance)){
            const type=key.replace(/_alt$/,''),bank=frontFrames[type],alt=type!==key;
            const start=alt?bank.alt:bank.start;
            const samples=probes[type][alt?'alternate':'samples'];
            let prev=-1,cycle=0;
            const spans={};
            for(const s of samples){
                const k=s.frame-start;
                if(k<prev)cycle++;
                const half=k>=8?'right':'left',index=k%8;
                const sole=measure[half].world_y[index]-index*bank.stride/bank.count;
                (spans[cycle+half]??=[]).push(s.y+sole);
                prev=k;
            }
            const slip=Object.values(spans).filter(v=>v.length>1).map(v=>Math.max(...v)-Math.min(...v));
            summary[key]={n:samples.length,contacts:slip.length,maxSpan:+Math.max(...slip).toFixed(3)};
            assert.ok(summary[key].maxSpan<1.5&&slip.length,key+' foot drift '+summary[key].maxSpan);
        }
        console.log('Measured screen contact spans',Object.keys(summary).length,
            'peak',Math.max(...Object.values(summary).map(o=>o.maxSpan)));
        // A separate speed-change run uses real status effects and AI.
        // Compress only the charger's approach to reach its ordinary dash.
        report.effects=await f.evaluate(()=>{
            const output={};
            for(const mode of ['slow','freeze','dash']){
                const e=b.local.make(),type=mode==='dash'?'charger':'marcher';
                e.data.config.waves[0].batches[0].enemies[0]=type;
                e.handle('start',{preference:'water'});
                const first=e.battle.activeTargets[0],id=first.originalId,live=e.battle.actors.enemies.get(id);
                if(mode==='dash')live.position.y=e.data.actorConfig.enemies[type].dash_max;
                else e.battle.elements.applyStatus({...first,kind:mode,strength:.5,duration:1.2,at:e.battle.now});
                b.combat.reset();
                const rows=output[mode]=[];
                for(let j=0;j<40;j++){
                    e.advance(.05);
                    const frame=e.frame();
                    b.combat.show(frame,e,false);
                    const actors=frame.enemies.slice().sort((a,c)=>c.position.y-a.position.y);
                    const i=actors.findIndex(u=>u.originalId===id);
                    rows.push({...readFront(b.combat.army.list[i]),dashing:!!actors[i].dashing,t:frame.now});
                }
            }
            return output;
        });
        const {slow,freeze,dash}=report.effects;
        const travel=(a,i,j)=>a[j].y-a[i].y;
        assert.ok(travel(slow,0,10)<travel(slow,26,36)*.7&&travel(slow,0,10)>0);
        assert.ok(freeze.slice(0,18).every(s=>s.y===freeze[0].y&&s.frame===freeze[0].frame));
        assert.ok(travel(freeze,26,36)>0);
        const sprint=dash.filter(v=>v.dashing);
        assert.ok(sprint.length>8&&sprint.every(v=>v.sheet==='frontField'));
        for(const [name,arr] of [['marcher',slow],['charger',sprint]]){
            const gait=frontFrames[name];
            for(let i=1;i<arr.length;i++){
                const actual=(arr[i].frame-arr[i-1].frame+gait.count)%gait.count;
                const expected=travel(arr,i-1,i)*gait.count/gait.stride;
                assert.ok(Math.abs(actual-expected)<1.04,name+' step mismatch '+[i,actual,expected]);
            }
        }
        console.log('Slow, freeze, resume and sprint validated');
        // Lineup screenshots use the same renderer, real stage and scale. Only
        // these display fixtures replace the positions for side-by-side review.
        for(const [i,ids] of [field.slice(0,6),field.slice(6,12),field.slice(12),bosses].entries()){
            const pageName='fixture-'+['basic','elemental','elite','boss'][i];
            const sprites=await f.evaluate(({ids,boss})=>{
                b.guide.hide();b.hud.showHeading(true);b.combat.reset();
                for(let tick=0;tick<=10;tick++){
                    const enemies=ids.map((type,j)=>({...b.frame.enemies[0],type,originalId:'fixture-'+type,boss,
                        position:{x:20+58*(j%2),y:79-32*Math.floor(j/2)-tick*.3},
                        guarding:type==='bulwark',frozen:false,downed:false,windup:null,curtainLayers:type==='shield'?3:0}));
                    b.combat.show({...b.frame,now:b.frame.now+tick*.1,enemies,pets:[],zones:[],projectiles:[]},b.engine,false);
                }
                return ids.map((type,j)=>({type,...readFront(b.combat.army.list[j])}));
            },{ids,boss:i===3});
            report.pages.push({pageName,sprites});
            await shot(pageName);
        }
        assert.deepEqual(issues,[]);
        fs.writeFileSync(path.join(qa,'front-motion.json'),JSON.stringify(report,null,2)+'\n');
        if(process.argv.includes('--clip'))await require('./front-clip.cjs')(page,f,directory,[field.slice(0,6),field.slice(6,12),field.slice(12),bosses]);
        assert.deepEqual(issues,[]);
        console.log('PASS: lobby 3, stage 1, moving 24, alternate 2, display-only lineups 4');
    }finally{await browser.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1});
