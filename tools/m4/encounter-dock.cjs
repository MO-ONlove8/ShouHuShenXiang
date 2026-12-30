// Open the offline game in a disposable Chromium profile. Keep the old build as a negative control.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {run}=require('../m2/play.cjs'),{version}=require('../m2/delivery.cjs');
const {enemyGuide}=require('../../src/creator/assets/EnemyGuide.ts');
const dir=path.resolve(__dirname,'../../production/qa/evidence',version==='m414'?'m414-2026-12-19':version==='m412'?'m412-2026-12-19':version==='m411'?'m411-2026-12-19':version==='m410'?'m410-2026-12-19':'m409-2026-12-19','encounter',version);
const data=[];
run(async open=>{
    fs.mkdirSync(dir,{recursive:true});
    for(const [height,top,stage] of [[844,59,1],[694,24,21],[910,47,41]]){
        const {p,f,errors}=await open(390,height);
        const snap=async name=>{
            await p.waitForTimeout(120);
            await p.screenshot({path:path.join(dir,stage+'-'+name+'.png')});
        };
        await f.evaluate(({top,stage})=>{
            const b=inspectM2.b;
            window.tt={getWindowInfo:()=>({windowWidth:innerWidth,windowHeight:innerHeight,safeArea:{top}})};
            b.hud.layout(b.height);
            b.local.seed=1;
            b.send('favor',{god:'thunder'});
            b.local.profile.passed=50;b.send('selectStage',{stage});
            const make=b.local.make.bind(b.local);
            b.local.make=(...args)=>{
                const e=make(...args);
                e.market.shop.inventory=()=>({active:['A02','A08'],passive:[]});
                return e;
            };
        },{top,stage});
        await p.touchscreen.tap(190,height-154);
        await f.waitForFunction(()=>!!inspectM2.b.guide.current);
        await snap('start');
        const initial=await f.evaluate(()=>{
            const {b}=inspectM2,g=b.guide;
            return {stage:b.frame.stage,first:g.current,center:g.bannerY,y1:g.bannerY-g.bannerH/2,
                y2:g.bannerY+g.bannerH/2,limit:b.height-300,energy:b.local.profile.energy,
                items:b.frame.daily.active.length,safe:b.hud.headerOffset};
        });
        data.push(initial);
        fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(data,null,2)+'\n');
        assert.equal(initial.safe,top);
        assert.ok(initial.y1>initial.limit,'hint overlaps enemy lane: '+JSON.stringify(initial));
        assert.ok(initial.y2<=height-247);
        assert.equal(initial.stage,stage);assert.equal(initial.items,2);
        const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(90);};
        await tap(334,height-260);
        assert.equal(await f.evaluate(()=>inspectM2.b.frame.roster.units.length),1);
        if(stage===1){
            await tap(334,height-260);await tap(334,height-260);
            const cdp=await p.context().newCDPSession(p);
            const move=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:height-176,id:1}]:[]});
            await move('touchStart',38);await move('touchMove',195);
            assert.ok(await f.evaluate(()=>!inspectM2.b.guide.root.activeInHierarchy));
            await move('touchEnd');
            await f.waitForFunction(()=>inspectM2.b.guide.current&&inspectM2.b.hud.slots[3].tier.string==='2',null,{timeout:3500});
            await snap('merge');
            initial.merge=true;
        }
        await tap(190,initial.center);
        assert.equal(await f.evaluate(()=>inspectM2.b.guide.selected),initial.first);
        await snap('page');
        await p.keyboard.press('Escape');
        await f.waitForFunction(()=>!inspectM2.b.guide.opened);
        await p.keyboard.press('m');
        await f.waitForFunction(()=>inspectM2.b.guide.opened);
        await p.keyboard.press('m');
        await f.waitForFunction(()=>!inspectM2.b.guide.opened);
        await tap(360,await f.evaluate(()=>inspectM2.b.hud.encounterY));
        assert.ok(await f.evaluate(()=>inspectM2.b.guide.opened));
        await p.keyboard.press('Escape');
        await f.waitForFunction(()=>!inspectM2.b.guide.opened);
        // Check all translations, even the species that cannot spawn in these stages.
        const checked=await f.evaluate(ids=>{
            const {b,cc,component}=inspectM2,g=b.guide;
            component.ready=false;
            b.hud.showHeading(false);
            let n=0;
            for(const large of [false,true])for(const id of ids){
                g.hud(b.height,b.hud.encounterY,id,id,{...b.prefs,large,contrast:large},b.hud.headerOffset,'5/5 波');
                if(g.hit(195,g.bannerY)!==id||g.hit(295,g.bannerY)||g.hit(195,45+b.hud.headerOffset))throw Error(id+' hit');
                const dock=g.labels.filter(l=>l.node.active&&-l.node.position.y>b.height-300);
                if(dock.length!==3)throw Error('missing label '+id);
                for(const l of dock){
                    l.updateRenderData(true);
                    const t=l.node.getComponent(cc.UITransform),x=l.node.position.x,y=-l.node.position.y;
                    if(x-t.width/4<104||x+t.width/4>288||y-t.height/4<g.bannerY-24||y+t.height/4>g.bannerY+24)
                        throw Error(JSON.stringify({id,text:l.string,x,y,width:t.width/2,height:t.height/2}));
                }
                n++;
            }
            return n;
        },Object.keys(enemyGuide));
        await snap('large');
        initial.checked=checked;
        assert.equal(checked,48);assert.deepEqual(errors,[]);
        await p.close();console.log('PASS',stage,checked);
    }
    fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(data,null,2)+'\n');
}).catch(e=>{console.error(e);process.exitCode=1});
