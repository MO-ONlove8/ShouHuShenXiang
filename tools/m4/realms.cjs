// Inspect real SpriteFrames in the offline Creator scene, isolated browser and save per realm.
const {run}=require('../m2/play.cjs'),delivery=require('../m2/delivery.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {stages}=require('../../data/m3_campaign.json');
const folder=path.resolve(__dirname,'../../production/qa/evidence',delivery.folder,'realms');
assert.ok(delivery.compact);
run(async open=>{
    fs.mkdirSync(folder,{recursive:true});
    const results=[];
    for(let realm=0;realm<5;realm++){
        const {p,f,errors}=await open(390,844);
        const stage=realm*10+1;
        const snap=async name=>{
            await p.waitForTimeout(200);
            await p.screenshot({path:path.join(folder,stage+'-'+name+'.png')});
        };
        const home=await f.evaluate(stage=>{
            const {b}=inspectM2,profile=b.local.profile,sheets=b.art.sheets;
            profile.passed=50;
            const bosses=[];
            for(let i=stage+9;i>=stage;i--){
                profile.select(i);b.refresh();
                b.ready.demo.draw(1.16,false);
                const boss=b.ready.demo.boss;
                if(!boss.node.activeInHierarchy)throw Error('Hidden boss at '+i);
                bosses.unshift(Object.keys(sheets).find(key=>sheets[key].frames.includes(boss.sprite.spriteFrame)));
            }
            let frames=0;
            for(const [key,s] of Object.entries(sheets)){
                if(!s.packed||key.startsWith('guide_'))continue;
                const {width,height,rects}=s.packed;
                for(const [i,frame] of s.frames.entries()){
                    const [x,y,w,h,l,t]=rects[i],r=frame.rect,size=frame.originalSize,o=frame.offset;
                    if(size.width!==width||size.height!==height||r.x!==x||r.y!==y||r.width!==w||r.height!==h||
                        o.x!==l+(w-width)/2||o.y!==(height-h)/2-t||!frame.texture)throw Error('Frame mismatch '+key+' '+i);
                    frames++;
                }
            }
            return {stage:profile.stage,bosses,frames,energy:profile.energy};
        },stage);
        assert.deepEqual(home,{stage,bosses:stages.slice(stage-1,stage+9).map(s=>'boss_'+s.waves.at(-1).boss),frames:1082,energy:30});
        await snap('home');
        await p.touchscreen.tap(190,690);
        await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
        await p.touchscreen.tap(334,580);
        await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===1);
        await snap('battle');
        const fight=await f.evaluate(()=>{
            const {b}=inspectM2;
            const frame=b.combat.valley.sprite.spriteFrame;
            return {realm:b.frame.realmIndex,energy:b.local.profile.energy,
                valley:Object.keys(b.art.sheets).find(key=>b.art.sheets[key].frames.includes(frame))};
        });
        assert.deepEqual(fight,{realm,energy:25,valley:'valley'+(realm||'')});
        assert.deepEqual(errors,[]);
        results.push({home,fight});
        await p.close();
        console.log('PASS',stage,fight);
    }
    fs.writeFileSync(path.join(folder,'report.json'),JSON.stringify(results,null,2)+'\n');
});
