// M4-05. Replay an earned first clear in the offline Web export, then use only taps and reload.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {play} from '../../tests/m3/campaign-smoke.mjs';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';
import delivery from '../m2/delivery.cjs';
import browser from '../m2/play.cjs';

assert.ok(delivery.localOnly);
const calendar=process.argv.find(arg=>['--midnight','--daily','--counter'].includes(arg));
const small=process.argv.includes('--small');
if(small)assert.equal(calendar,'--counter');
const destination=path.resolve(import.meta.dirname,'../../production/qa/evidence',calendar?
    'm412-2026-12-19/'+delivery.version+calendar.slice(1)+(small?'-320':''):delivery.version==='m404'?'m405-2026-12-19':delivery.folder+'/fixed');
const seed=37;
const step=.75;
const preference='thunder';

// Record inputs, never inject the result, items or a saved profile into the browser.
function record(){
    let serial=0;
    const e=createEngine(seed,'live',{
        stage:1,identity:()=>String(++serial),clock:()=>Date.parse('2026-12-19T13:00:00+08:00'),
        training:()=>({fire:0,wind:0,water:0,thunder:0,ice:0})
    });
    assert.ok(e.handle('start',{preference}).accepted);
    const frames=[];
    while(!e.battle.session.result&&frames.length<800){
        const commands=[];
        play({frame:()=>e.frame(),handle(op,args){
            commands.push([op,args]);
            return e.handle(op,args);
        }});
        frames.push(commands);
        e.advance(step);
    }
    assert.equal(e.frame().result.outcome,'victory');
    return frames;
}

await browser.run(async open=>{
    fs.mkdirSync(destination,{recursive:true});
    const frames=record();
    const scale=small?320/390:1;
    const session=await open(small?320:390,Math.round(844*scale),1,true,{arg:calendar,script:mode=>{
        // Stay inside the same game day even when running this test near 06:00.
        window.testDate=Date.parse((mode?(mode==='--daily'?'2026-12-31T05:59:59':'2026-12-31T23:59:59'):'2026-12-19T13:00:00')+'+08:00');
        Date.now=()=>window.testDate;
    }});
    const {p,errors}=session;
    let f=session.f;
    const tap=async (x,y)=>{await p.touchscreen.tap(x*scale,y*scale);await p.waitForTimeout(120);};
    const shot=name=>p.screenshot({path:path.join(destination,name+'.png')});
    const state=()=>f.evaluate(()=>{
        const {b}=inspectM2;
        const {stage,passed,energy,balance,pendingCount}=b.local.profile;
        const inventory=b.engine.market.snapshot().shop.inventory;
        return {phase:b.frame.phase,stage,passed,energy,balance,pendingCount,
            items:Object.values(inventory).flat(),warning:b.local.warning};
    });
    const start=await state();
    assert.deepEqual(start,{phase:'lobby',stage:1,passed:0,energy:30,balance:0,pendingCount:0,items:[],warning:''});
    await f.evaluate(({seed,preference})=>{
        const {b}=inspectM2;
        b.local.seed=seed;
        b.send('favor',{god:preference});
        b.update=()=>{}; // The test owns the clock until victory.
    },{seed,preference});
    await tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    const result=await f.evaluate(({frames,step})=>{
        const {b}=inspectM2;
        for(const ops of frames){
            for(const [op,args] of ops){
                const reply=b.local.handle(op,args);
                if(!reply.accepted)throw Error(op+' '+reply.reason);
            }
            b.engine.advance(step);
        }
        const frame=b.engine.frame();
        if(frame.result?.outcome!=='victory')throw Error('replay diverged');
        b.local.complete(frame);
        delete b.update;
        b.refresh(frame);
        return {outcome:frame.result.outcome,seconds:b.engine.battle.session.now,item:frame.shop.offer.counter[0]};
    },{frames,step});
    const views=[];
    async function capture(name,at){
        if(at){
            await f.evaluate(stamp=>{window.testDate=Date.parse(stamp+'+08:00');},at);
            // Wait for the game's natural poll and repaint, never call refresh from the test.
            await f.waitForFunction(()=>window.inspectM2.b.local.profile.maintenance===
                (window.testDate===Date.parse('2027-01-01T00:00:00+08:00'))&&
                (window.inspectM2.b.local.profile.maintenance||!Object.values(window.inspectM2.b.frame.shop.inventory).flat().length));
        }
        const labels=await f.evaluate(()=>inspectM2.b.shop.labels.filter(l=>l.node.activeInHierarchy).map(l=>l.string));
        views.push({name,at,labels,state:await state()});
        console.log(name,labels.join(' | '));
        await shot(name);
        return labels.join(' ');
    }
    const fixed=delivery.version!=='m411';
    if(calendar==='--counter')await f.evaluate(()=>inspectM2.b.send('pref',{key:'large'}));
    await tap(85,262);
    await shot('counter');
    if(calendar==='--counter'){
        const detail=await capture('maintenance-detail','2027-01-01T00:00:00');
        assert.match(detail,/6点清空/);
        assert.doesNotMatch(detail,/下局生效|回首页领取/);
        // Layout sweep changes only the inspected shop selection, never inventory or offers.
        const sizes=await f.evaluate(async()=>{
            const {b,cc}=inspectM2,shop=b.shop,selected=shop.selected,sizes=[];
            const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            for(const large of [true,false]){
                if(b.prefs.large!==large)b.send('pref',{key:'large'});
                for(const item of b.frame.shop.items){
                    shop.selected=item.id;shop.paint();
                    await frame();
                    const labels=shop.labels.filter(l=>l.node.activeInHierarchy);
                    const head=labels.findIndex(l=>l.string.startsWith(item.name+' · '));
                    if(head<0)throw Error('missing details '+item.id);
                    const end=labels.findIndex(l=>['确认收下','请从柜台选择'].includes(l.string));
                    if(end<=head)throw Error('missing action '+item.id);
                    const lines=labels.slice(head,end);
                    for(const l of lines)l.updateRenderData(true);
                    const widths=lines.map(l=>l.node.getComponent(cc.UITransform).width*l.node.scale.x);
                    sizes.push({large,id:item.id,text:item.description,lines:lines.map(l=>l.string),widths});
                }
            }
            b.send('pref',{key:'large'});
            shop.selected=selected;shop.paint();
            await frame();
            return sizes;
        });
        fs.writeFileSync(path.join(destination,'sizes.json'),JSON.stringify(sizes,null,2)+'\n');
        assert.equal(sizes.length,40);
        for(const row of sizes){
            assert.ok(row.widths.every(w=>w>0&&w<=336),JSON.stringify(row));
            assert.ok(row.lines.length>=2&&row.lines.length<=3);
            assert.equal(row.lines.slice(1).join('').replaceAll(' ',''),row.text.replaceAll(' ',''));
        }
    }
    await tap(195,721);
    assert.equal(await f.evaluate(()=>inspectM2.b.frame.shop.received),result.item);
    if(calendar){
        if(calendar!=='--counter'){
            assert.match(await capture('receipt'),/回首页领取.*下局生效/);
        }
        if(calendar!=='--daily'){
            const text=await capture('maintenance','2027-01-01T00:00:00');
            assert.match(text,fixed?/上季战果.*维护至 06:00/:/回首页领取.*下局生效/);
            if(fixed)assert.doesNotMatch(text,/下局生效|回首页领取/);
        }
        const after=await capture('cleared',calendar==='--daily'?'2026-12-31T06:00:00':'2027-01-01T06:00:00');
        assert.match(after,fixed?/已于北京时间 06:00 清空/:/下局生效/);
        if(fixed)assert.doesNotMatch(after,/下局生效|将在/);
        if(calendar==='--daily')assert.match(after,/回首页领取/);
        await tap(195,593);
        const lobby=await state();
        assert.equal(lobby.phase,'lobby');
        assert.equal(lobby.pendingCount,calendar==='--daily'?1:0);
        assert.deepEqual(lobby.items,[]);
        assert.deepEqual(errors,[]);
        fs.writeFileSync(path.join(destination,'labels.json'),JSON.stringify({calendar,views,lobby,errors},null,2)+'\n');
        console.log('PASS',calendar,delivery.version);
        return;
    }
    await tap(195,593);
    const earned=await state();
    assert.deepEqual(earned,{...start,passed:1,stage:2,energy:25,pendingCount:1,items:[result.item]});
    await tap(240,114);
    await tap(311,295);
    const paid=await state();
    assert.deepEqual(paid,{...earned,balance:50,pendingCount:0});
    const ready=p.waitForEvent('console',{predicate:m=>m.text().includes('M2_SCENE_READY'),timeout:20000});
    await p.reload();
    await ready;
    f=p.frames().at(-1);
    await f.evaluate(async()=>{
        const cc=await System.import('cc');
        const b=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle;
        window.inspectM2={cc,b};
    });
    const restored=await state();
    assert.deepEqual(restored,paid);
    await shot('reentry');
    await tap(240,114);
    assert.equal(await f.evaluate(()=>inspectM2.b.ready.modal),'records');
    assert.equal(await f.evaluate(()=>inspectM2.b.local.profile.chestState(1)),'claimed');
    await tap(311,295);
    assert.deepEqual(await state(),paid);
    await shot('claimed');
    await tap(338,217);
    await tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    await tap(27,42);
    await tap(195,558);
    const bag=await f.evaluate(()=>{
        const {b}=inspectM2;
        const {active,passive}=b.frame.daily;
        return {overlay:b.panels.overlay,items:[...active,...passive].map(({id,name})=>({id,name}))};
    });
    assert.equal(bag.overlay,'bag');
    assert.deepEqual(bag.items.map(row=>row.id),[result.item]);
    assert.deepEqual(await state(),{...paid,phase:'paused',energy:20});
    await shot('bag');
    await tap(195,611);
    assert.equal(await f.evaluate(()=>inspectM2.b.panels.overlay),'');
    await tap(279,616);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    await tap(334,580);
    await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===1);
    const continued=await state();
    assert.deepEqual(continued,{...paid,phase:'battle',energy:20});
    assert.deepEqual(errors,[]);
    const report={build:delivery.folder,mode:'Web replay, fixed clock and seed, then taps',seed,step,preference,
        start,result,earned,paid,restored,bag,continued,errors};
    fs.writeFileSync(path.join(destination,'rewards.json'),JSON.stringify(report,null,2)+'\n');
    console.log('PASS first victory, counter, chest, reload, duplicate tap, next battle bag',bag);
});
