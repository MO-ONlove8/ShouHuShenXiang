// Compare actual Creator sprite frames with the final wave. All saves live in temporary browsers.
const {run}=require('../m2/play.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {stages,repeat_stages}=require('../../data/m3_campaign.json');
const folder=path.resolve(__dirname,'../../production/qa/evidence/m4-home-boss');
const layout=i=>stages[i-1]??repeat_stages[(i-1)%repeat_stages.length];
run(async open=>{
    fs.mkdirSync(folder,{recursive:true});
    const observations=[];
    for(const h of [844,694,910]){
        const {p,f,errors}=await open(390,h);
        await f.evaluate(()=>{
            const {component,b}=inspectM2;
            component.ready=false;
            // Unlock navigation only. Real progress through the first victory runs in m3/smoke.cjs.
            b.local.profile.passed=60;
            b.refresh();
        });
        const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(100);};
        const check=async(stage,tag,time=1.16,quiet=false)=>{
            const row=await f.evaluate(({time,quiet})=>{
                const {b}=inspectM2;
                const demo=b.ready.demo,p=b.local.profile;
                const before=JSON.stringify(p.snapshot());
                demo.draw(time,quiet);
                const boss=demo.boss;
                const key=Object.keys(b.art.sheets).find(k=>b.art.sheets[k].frames.includes(boss.sprite.spriteFrame));
                return {stage:p.stage,key,visible:boss.node.activeInHierarchy,energy:p.energy,
                    unchanged:before===JSON.stringify(p.snapshot()),scout:demo.enemy.node.active};
            },{time,quiet});
            const expected=layout(stage).waves.at(-1).boss;
            assert.equal(row.stage,stage,tag);
            assert.equal(row.key,'boss_'+expected,tag);
            assert.ok(row.visible&&row.unchanged&&row.energy===30,tag);
            if(quiet)assert.equal(row.scout,false);
            observations.push({h,tag,expected,...row});
            if(tag){
                await p.waitForTimeout(175);
                await p.screenshot({path:path.join(folder,tag+'-'+h+'.png')});
            }
        };
        const select=stage=>f.evaluate(stage=>{inspectM2.b.send('selectStage',{stage});},stage);
        await check(1,'stage-1');
        await tap(306,h*.135);await check(2,'stage-2');
        await tap(306,h*.135);await check(3,'stage-3');
        await tap(84,h*.135);await check(2,'middle',10.68);
        await tap(342,h-154);await tap(195,h/2+186);await check(2,null);
        await tap(293,h-42);await tap(95,h-42);await check(2,null);
        await select(3);await check(3,'quiet',1.16,true);
        await check(3,'middle-3',10.68);
        await f.evaluate(()=>{const {b}=inspectM2;b.ready.show({...b.frame,shop:{...b.frame.shop,pending:true}},b.height,false);});
        await check(3,'pending');
        if(h===844){
            for(const stage of [10,11,12,20,21,31,41,50,51,52,53,60,61]){
                await select(stage);
                await check(stage,[11,52].includes(stage)?'stage-'+stage:null);
            }
        }
        assert.deepEqual(errors,[]);
        await p.close();
        console.log('home boss OK',h);
    }
    fs.writeFileSync(path.join(folder,'observed.json'),JSON.stringify(observations,null,2)+'\n');
}).catch(error=>{console.error(error);process.exitCode=1;});
