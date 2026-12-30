// Inspect the exported Cocos labels at actual small portrait sizes, using only a disposable scene.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {version}=require('../m2/delivery.cjs'),{run}=require('../m2/play.cjs');
const ids=Object.keys(require('../../src/creator/assets/EnemyGuide.ts').enemyGuide);
assert.equal(ids.length,24);
const restored=version==='m414'||version==='m412'||version==='m411'||process.argv.includes('--restored');
const dir=path.resolve(__dirname,'../../production/qa/evidence',version==='m414'?'m414-2026-12-19':version==='m412'?'m412-2026-12-19':restored?'m411-2026-12-19':'m410-2026-12-19','hints',version);
const results=[];
run(async open=>{
    fs.mkdirSync(dir,{recursive:true});
    for(const [w,h] of [[320,568],[360,640],[390,844]]){
        const {p,f,errors}=await open(w,h,2);
        const tap=(x,y)=>p.touchscreen.tap(Math.round(x*w/390),Math.round(h+y*w/390));
        await tap(190,-154);
        await f.waitForFunction(()=>!!inspectM2.b.guide.current);
        const shot=async name=>{
            await p.waitForTimeout(150);
            await p.screenshot({path:path.join(dir,w+'-'+name+'.png'),scale:'css'});
        };
        await shot('start');
        const rows=await f.evaluate(ids=>{
            const {b,cc,component}=inspectM2,g=b.guide,rows=[];
            component.ready=false;
            b.hud.showHeading(false);
            const scale=Math.min(innerWidth/390,innerHeight/b.height);
            for(const large of [false,true])for(const id of ids){
                g.hud(b.height,b.hud.encounterY,id,id,{...b.prefs,large},b.hud.headerOffset,'1/5 波');
                const labels=g.labels.filter(l=>l.node.active&&-l.node.position.y>b.height-300).map(l=>{
                    l.updateRenderData(true);
                    const t=l.node.getComponent(cc.UITransform),x=l.node.position.x,y=-l.node.position.y-g.bannerY;
                    const dx=t.width*l.node.scale.x/2,dy=t.height*l.node.scale.y/2,size=l.fontSize*l.node.scale.y;
                    return {text:l.string,size,css:size*scale,left:x-dx,right:x+dx,top:y-dy,bottom:y+dy};
                });
                rows.push({id,large,labels,hit:g.hit(196,g.bannerY)});
            }
            return rows;
        },ids);
        for(const large of [false,true]){
            const longest=rows.filter(r=>r.large===large).sort((a,b)=>b.labels[2].text.length-a.labels[2].text.length)[0];
            await f.evaluate(({id,large})=>{
                const b=inspectM2.b;
                b.guide.hud(b.height,b.hud.encounterY,id,id,{...b.prefs,large},b.hud.headerOffset,'1/5 波');
            },longest);
            await shot(large?'large':'ordinary');
        }
        results.push({w,h,rows});
        fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(results,null,2)+'\n');
        assert.equal(rows.length,48);
        for(const {id,large,labels,hit} of rows){
            const [title,link,body]=labels;
            assert.equal(hit,id);assert.equal(labels.length,3);
            if(restored){
                // M4-09 uses padded Cocos line boxes. Measure the actual label anchors
                // and type sizes, and inspect the exported longest strings in both modes.
                const size=large?16:14;
                assert.deepEqual(labels.map(l=>l.size),[size,large?14:13,size]);
                assert.ok(body.text.length<=9 && title.right<link.left);
                for(const [i,l] of labels.entries()){
                    assert.ok(Math.abs((l.left+l.right)/2-[159,249,196][i])<.05);
                    assert.ok(Math.abs((l.top+l.bottom)/2-(i===2?9:-9))<.05);
                    assert.ok(l.left>=104&&l.right<=288&&l.top>=-24&&l.bottom<=24,JSON.stringify(l));
                }
                continue;
            }
            assert.ok(body.size>=(large?19:17)&&body.text.length<=9,JSON.stringify(body));
            assert.ok(title.right<link.left&&Math.max(title.bottom,link.bottom)<=body.top+.1,JSON.stringify(labels));
            for(const l of labels)assert.ok(l.left>=105&&l.right<=287&&l.top>=-22&&l.bottom<=22,JSON.stringify(l));
        }
        assert.deepEqual(errors,[]);
        console.log('PASS',w,h,rows.length);
        await p.close();
    }
}).catch(e=>{console.error(e);process.exitCode=1;});
