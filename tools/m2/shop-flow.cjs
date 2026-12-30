// Additional offline Creator exercise. Natural defeats with zero summons, then browser input.
const {runMock:run}=require('./play.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844,2);
 const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(125)};
 const state=()=>f.evaluate(()=>inspectM2.b.frame.shop);
 const shot=n=>p.screenshot({path:path.join(qa,'shop-'+n+'.png')});
 const log=[];
 for(const id of ['A02','A08','A06','P01','P02','P04','P05','P08',null]){
    if(id==='P05'||!id){await tap(85,44);await tap(195,497);await tap(195,392)}
    await tap(190,690);
    await f.evaluate(()=>{const b=inspectM2.b;b.engine.battle.advanceTo(600);b.refresh()});
    assert.ok((await state()).offer);
    if(!id){
        await tap(110,773);await tap(110,495);assert.ok((await state()).offer);
        await tap(110,773);await tap(280,495);
        assert.equal((await state()).closed,'skipped');break;
    }
    await tap(131,721);await tap(195,416);
    assert.ok((await state()).offer.unlocked);
    const passive=id.startsWith('P'),i=Number(id.slice(1))-1;
    if(passive)await tap(193,346);
    const x=69+i%4*84,y=passive?408+72*Math.floor(i/4):424+108*Math.floor(i/4);
    await tap(x,y);await tap(299,721);
    if(id==='A06'||id==='P08'){
        await tap(118,336);await shot(id);
        await tap(110,612);assert.ok((await state()).offer);
        await tap(x,y);await tap(299,721);await tap(118,336);await tap(280,612);
    }
    const s=await state();assert.equal(s.received,id);assert.equal(s.pending,0);
    log.push(s.inventory);console.log(id,s.inventory);
    await tap(195,593);
 }
 const inv=(await state()).inventory;
 assert.deepEqual([...inv.active].sort(),['A06','A08']);
 assert.deepEqual([...inv.passive].sort(),['P02','P04','P05','P08']);
 await tap(195,593);await tap(190,690);await tap(28,43);await tap(195,558);
 assert.equal(await f.evaluate(()=>inspectM2.b.panels.overlay),'bag');
 await shot('bag');await tap(195,611);await tap(279,616);
 assert.equal(await f.evaluate(()=>inspectM2.b.frame.phase),'battle');
 assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(qa,'shop-flow.json'),JSON.stringify({log,skipped:true,errors},null,2));
}).catch(e=>{console.error(e);process.exitCode=1});
