// Normal (non-practice) offline path. Only the battle clock is accelerated.
const {runMock:run}=require('./play.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844);
 const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(120);};
 const results=[];
 for(const id of ['A01','A03']){
    await tap(190,690);
    await f.evaluate(()=>{const b=inspectM2.b;b.engine.battle.advanceTo(600);b.refresh()});
    await tap(131,721);await tap(195,416);
    await tap(id==='A01'?69:237,424);await tap(299,721);
    const s=await f.evaluate(()=>inspectM2.b.frame.shop);
    assert.equal(s.received,id);assert.equal(s.pending,0);
    results.push({received:id,inventory:s.inventory});
    await tap(195,593);
 }
 await tap(190,690);
 for(let i=0;i<3;i++)await tap(340,582);
 const items=await f.evaluate(()=>inspectM2.b.frame.daily.active);
 assert.deepEqual(items.map(i=>i.id),['A01','A03']);assert(items.every(i=>i.implemented));
 const slot=await f.evaluate(()=>inspectM2.b.frame.roster.units[2].slot);
 console.log('slot',slot,items.map(i=>[i.id,i.implemented,i.remaining]));
 await tap(78,792);await tap(38+52.5*(slot%7),668+54*Math.floor(slot/7));
 console.log(await f.evaluate(()=>[inspectM2.b.frame.daily.active[0].remaining,inspectM2.b.hud.hint.string]));
 assert.equal(await f.evaluate(()=>inspectM2.b.frame.roster.units[2].tier),2);
 assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(qa,'target-shop.json'),JSON.stringify({results,items,slot,errors},null,2)+'\n');
 console.log('PASS normal shop',items.map(i=>i.name));
}).catch(e=>{console.error(e);process.exitCode=1;});
