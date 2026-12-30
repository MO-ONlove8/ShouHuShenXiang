// M4-14: real offline Chromium input, one isolated profile per size. Fixed starting seed.
// The separate final targeting guard injects an aim only, without awarding or using a prop.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const delivery=require('../m2/delivery.cjs'),{run}=require('../m2/play.cjs');
assert.ok(delivery.localOnly);
const out=path.resolve(__dirname,'../../production/qa/evidence/m414-2026-12-19/access',delivery.version);
fs.mkdirSync(out,{recursive:true});
const report={build:delivery.folder,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(delivery.directory,delivery.demo))).digest('hex'),
    seed:1,profiles:[]};
function state(){
    const {b,cc}=inspectM2;
    const label=l=>{
        l.updateRenderData(true);
        const t=l.node.getComponent(cc.UITransform);
        const scale=l.node.scale;
        return {text:l.string,active:l.node.activeInHierarchy,font:l.fontSize*scale.y,width:t.width*scale.x,height:t.height*scale.y,
            x:l.node.position.x,y:-l.node.position.y};
    };
    return {phase:b.frame.phase,energy:b.local.profile.energy,warning:b.local.warning,run:b.frame.runId,
        time:b.frame.now,prefs:{...b.prefs},music:!!b.sound.music.playing,effects:b.sound.enabled,
        reduced:b.damage.reduced,contrast:b.damage.contrast,selected:b.selected,hint:b.hud.hint.string,
        units:b.frame.roster.units.map(({god,id,slot,tier})=>({god,id,slot,tier})),
        focus:b.panels.focus,hud:[b.hud.title,b.hud.wave,b.hud.clock].map(label),
        guide:b.guide.labels.filter(l=>l.node.activeInHierarchy).map(label),
        panel:b.panels.labels.filter(l=>l.node.activeInHierarchy).map(label)};
}
async function exercise(open,w,h){
    const {p,f,errors}=await open(w,h,1,true);
    const row={w,h,errors};report.profiles.push(row);
    const box=await p.locator('iframe').boundingBox();
    const H=await f.evaluate(()=>{inspectM2.b.local.seed=1;return inspectM2.b.height;});
    const scale=Math.min(box.width/390,box.height/H);
    const tap=async(x,y)=>{
        await p.touchscreen.tap(w/2+(x-195)*scale,h/2+(y-H/2)*scale);
        await p.waitForTimeout(155);
    };
    const press=async key=>{await p.keyboard.press(key);await p.waitForTimeout(145);};
    const shot=name=>p.screenshot({path:path.join(out,w+'-'+name+'.png')});
    const phase=x=>f.waitForFunction(x=>inspectM2.b.frame.phase===x,x,{timeout:4200});
    const read=()=>f.evaluate(state);
    const save=()=>fs.writeFileSync(path.join(out,'access.json'),JSON.stringify(report,null,2)+'\n');
    try{
        await tap(190,H-154);await phase('battle');
        await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip,null,{timeout:12000});
        row.normal=await read();await shot('battle');
        const client=await p.context().newCDPSession(p);
        const tree=await client.send('Page.getFrameTree');
        const frameId=tree.frameTree.childFrames[0].frame.id;
        const {nodes}=await client.send('Accessibility.getFullAXTree',{frameId});
        row.ax=nodes.filter(n=>!n.ignored).map(n=>({role:n.role.value,name:n.name?.value}));
        row.targets=await f.evaluate(scale=>{
            const {b}=inspectM2;
            const inset=b.hud.headerOffset;
            const pause=(x,y)=>b.leftControl(x,y+inset)==='pause';
            let w=0,h=0;
            while(w<390&&pause(w,42))w++;
            while(h<694&&pause(29,h))h++;
            return {pause:[w*scale,h*scale],scale,canvas:document.querySelector('canvas')?.getAttribute('aria-label')};
        },scale);
        assert.ok(row.targets.pause.every(n=>n>=44));
        if(delivery.version==='m414'){
            await press('m');
            assert.ok(await f.evaluate(()=>inspectM2.b.guide.opened));
            assert.equal(await f.getByRole('button',{name:/召唤/}).count(),0);
            await press('Escape');
            await f.waitForFunction(()=>inspectM2.b.hud.title.node.activeInHierarchy,null,{timeout:9000});
            row.visibleDefault=await read();
            assert.ok(row.visibleDefault.hud.every(x=>x.active));
            await shot('default');
        }
        await tap(29,42);await phase('paused');
        row.before=await read();
        for(let i=0;i<4;i++)await tap(311,H/2-68+i*50);
        row.after=await read();
        assert.deepEqual(row.after.prefs,{audio:false,quiet:true,contrast:true,large:true});
        assert.equal(row.after.time,row.before.time);
        assert.equal(row.after.music,false);assert.equal(row.after.effects,false);
        assert.ok(row.after.reduced&&row.after.contrast);
        await shot('options');
        await tap(279,H/2+194);await phase('battle');
        row.resumed=await read();assert.ok(row.resumed.time>row.before.time);
        assert.equal(row.resumed.music,false);assert.equal(row.resumed.effects,false);
        if(delivery.version==='m414'){
            assert.ok(row.resumed.hud.every(x=>x.active));
            assert.deepEqual(row.resumed.hud.map((l,i)=>l.font/row.visibleDefault.hud[i].font),[1.25,1.25,1.25]);
            const summon=f.getByRole('button',{name:/召唤/});
            row.activation=[];
            for(const key of ['Enter','Space']){
                const cost=await f.evaluate(()=>inspectM2.b.frame.roster.nextCost);
                const label=await summon.getAttribute('aria-label',{timeout:2000});
                assert.ok(label.includes(String(cost)));
                const count=(await read()).units.length;
                await summon.focus();
                if(key==='Enter')await shot('focus');
                await press(key);
                const next=await read();
                const coins=await f.evaluate(()=>inspectM2.b.frame.coins);row.activation.push({key,cost,coins,label,count,after:next.units.length,phase:next.phase});
                assert.equal(next.phase,'battle');
                assert.equal(next.units.length,count+1);
            }
        }
        else {await tap(334,H-260);await tap(334,H-260);}
        await tap(334,H-260);
        const roster=(await read()).units;
        assert.equal(roster.length,3);
        const pair=roster.filter(a=>roster.some(b=>a.id!==b.id&&a.god===b.god&&a.tier===b.tier));
        assert.equal(pair.length,2);
        const seat=slot=>tap(37.5+52.5*(slot%7),H-176+54*Math.floor(slot/7));
        await seat(pair[0].slot);
        row.picked=await read();
        assert.equal(row.picked.selected,pair[0].id);
        await shot('pair');
        await seat(pair[1].slot);
        row.merged=await read();
        assert.equal(row.merged.units.length,2);
        assert.ok(row.merged.units.some(u=>u.tier===2));
        assert.equal(row.merged.run,row.before.run);assert.equal(row.merged.energy,25);
        await press('Space');await phase('paused');
        if(delivery.version==='m414')assert.equal(await f.getByRole('button',{name:/召唤/}).count(),0);
        await press('ArrowDown');
        row.keyboard=await read();assert.ok(row.keyboard.focus>=0);
        await press('Enter');row.audio=await read();
        assert.equal(row.audio.prefs.audio,true);
        await press('Escape');await phase('battle');
        row.final=await read();assert.equal(row.final.energy,25);
        assert.equal(row.final.warning,'');assert.ok(row.final.effects);
        if(delivery.version==='m414'){
            await f.evaluate(()=>inspectM2.b.arm({id:'A01',implemented:true,remaining:0}));
            await f.waitForFunction(()=>inspectM2.b.assist.hidden,null,{timeout:2000});
            row.guards=await f.evaluate(()=>{
                const {b}=inspectM2;
                b.assist.click();
                return {aim:b.aim?.item,count:b.frame.roster.units.length,hidden:b.assist.hidden};
            });
            assert.deepEqual(row.guards,{aim:'A01',count:row.final.units.length,hidden:true});
            await press('Escape');
            assert.equal(await f.getByRole('button',{name:/召唤/}).count(),1);
        }
        assert.deepEqual(errors,[]);
        row.fontRatios=row.resumed.hud.map((l,i)=>l.font/row.normal.hud[i].font);
        row.criteria={
            hud125:row.fontRatios.every(n=>Math.abs(n-1.25)<.001),
            canvasNamed:row.ax.some(n=>n.role==='Canvas'&&!!n.name?.trim()),
            summonWithCost:row.ax.some(n=>n.role==='button'&&n.name?.includes('召唤')&&/\b10\b/.test(n.name))
        };
        if(delivery.version==='m412'){
            assert.deepEqual(row.criteria,{hud125:false,canvasNamed:false,summonWithCost:false});
            console.log('M4-12 recorded gaps',row.criteria);
        }else{
            assert.deepEqual(row.criteria,{hud125:true,canvasNamed:true,summonWithCost:true});
        }
        row.completed=true;
        console.log('PASS',w,h,'pause, options, tap-merge, keys, resume',row.fontRatios,row.ax.length);
    }catch(e){
        row.error=String(e);await shot('failure');throw e;
    }finally{save();await p.close();}
}
run(async open=>{
    for(const [w,h] of [[390,844],[360,640],[430,932],[320,568]])await exercise(open,w,h);
}).catch(e=>{console.error(e);process.exitCode=1;});
