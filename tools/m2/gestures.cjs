// Offline Creator integration. Real touch injection, deterministic seed, fast-forward between gestures.
const {runMock:run}=require('./play.cjs'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
run(async(open,qa)=>{
 const rows=[];
 for(const h of [844,694,910]){
  const {p,f,errors}=await open(390,h);
  const snap=async n=>{await p.waitForTimeout(170);await p.screenshot({path:path.join(qa,n+(h===844?'':'-'+h)+'.png')})};
  const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(55)};
  const read=()=>f.evaluate(()=>inspectM2.b.frame);
  const phase=async s=>assert.equal((await read()).phase,s);
  const fast=sec=>f.evaluate(sec=>{const b=inspectM2.b;b.engine.advance(sec);b.refresh()},sec);
  const cdp=await p.context().newCDPSession(p);
  const drag=async(x,y,X,Y,hold=0)=>{
    const fire=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]});
    await fire('touchStart',x,y);await fire('touchMove',X,Y);
    if(hold)await p.waitForTimeout(hold);
    if(x===38){
        await snap('lift');
        const tint=await f.evaluate(()=>[0,3,4].map(i=>inspectM2.b.hud.slots[i].unit.sprite.color.r));
        assert.deepEqual(tint,[255,255,178]);
    }
    await fire('touchEnd');await p.waitForTimeout(80);
  };
  await f.evaluate(()=>{const b=inspectM2.b;b.engine.seed=()=>1;
    // Deterministic equipment fixture for this gesture test only. Journey covers real acquisition.
    b.engine.market.shop.inventory=()=>({active:['A02','A08'],passive:[]});});
  await phase('lobby');await snap('prepare');
  await tap(195,h-154);await phase('battle');
  assert.equal((await read()).daily.active.length,2);
  await snap('open');
  assert.deepEqual(await f.evaluate(()=>inspectM2.b.hud.visible),[]);
  for(let i=0;i<3;i++)await tap(341,h-262);
  let r=await read();
  assert.equal(r.coins,0);assert.equal(r.roster.units.length,3);
  const now=r.now;
  await drag(312,h-52,382,h-145);assert.equal((await read()).daily.active[1].remaining,0);
  await drag(78,h-52,156,227,470);
  r=await read();
  assert.ok(r.now>now&&r.daily.active[0].remaining>0);
  await p.waitForTimeout(1100);
  await snap('first');
  await tap(27,42);await phase('paused');await snap('pause');
  await tap(195,h/2-18);
  await f.evaluate(()=>{const b=inspectM2.b;b.suspend(true);b.update(.25);b.suspend(false)});
  await phase('paused');
  await tap(279,h/2+194);await phase('battle');
  await drag(38,h-179,150,334);
  assert.equal(await f.evaluate(()=>inspectM2.b.hud.slots[4].unit.sprite.color.r),255);
  if(h===844)await drag(38,h-179,195,h-178);
  else {await tap(38,h-179);await tap(195,h-179);}
  r=await read();
  assert.equal(r.roster.units.length,2);
  assert.ok(r.roster.units.some(u=>u.tier===2&&u.slot===3));
  await fast(36);
  for(let i=0;i<3;i++)await tap(339,h-261);
  await snap('summon');
  r=await read();
  for(let i=0;i<15&&r.roster.units.length<r.roster.capacity;i++){
    if(r.coins<r.roster.nextCost)await fast(5);
    else await tap(339,h-261);
    r=await read();
  }
  assert.equal(r.roster.units.length,r.roster.capacity);
  if(r.roster.units.length===r.roster.capacity){
    await tap(339,h-261);await phase('expansion');await snap('expand');
    await tap(111,h/2+70);await phase('battle');
    assert.equal((await read()).roster.capacity,r.roster.capacity);
    await tap(339,h-261);await tap(279,h/2+70);await phase('battle');
    assert.equal((await read()).roster.capacity,r.roster.capacity+2);
  }
  for(let i=0;i<12&&!(await read()).pendingChoices;i++)await fast(5);
  await tap(195,h-52);await phase('choices');await snap('cards');
  const time=(await read()).now, ad=()=>tap(195,h/2+148);
  await ad();await tap(111,h/2+70);assert.equal((await read()).choice.doubleEntitled,false);
  await ad();await tap(195,h/2+122);assert.equal((await read()).choice.doubleEntitled,false);
  await ad();await tap(279,h/2+70);assert.equal((await read()).choice.doubleEntitled,true);
  await tap(322,h/2-152);const locked=(await read()).choice.locked[0];assert.ok(locked);
  for(let i=0;i<4;i++)await ad();
  assert.equal((await read()).choice.refreshCount,4);
  assert.ok((await read()).choice.candidates.some(c=>c.id===locked));
  await tap(150,h/2-152);await tap(150,h/2-42);await snap('double');
  assert.equal((await read()).choice.selected.length,2);
  assert.equal((await read()).now,time);
  await tap(111,h/2+255);await phase('battle');await tap(195,h-52);
  assert.equal((await read()).choice.selected.length,2);
  await tap(279,h/2+255);await phase('battle');r=await read();
  assert.equal(r.progression.acquired.length,2);
  const side=await f.evaluate(()=>inspectM2.b.hud.side);
  await tap(360,side);await snap('owned');
  const first=await f.evaluate(()=>inspectM2.b.showing);
  assert.ok(first);
  const frozen=(await read()).now;
  await p.waitForTimeout(400);assert.equal((await read()).now,frozen);
  await tap(150,315);assert.equal(await f.evaluate(()=>inspectM2.b.showing),'');
  await fast(400);await phase('result');await snap('loss');
  await p.keyboard.press('Escape');await phase('lobby');await tap(195,h-154);await phase('battle');
  assert.equal((await read()).roster.summonCount,0);
  await tap(27,42);await tap(111,h/2+194);await tap(279,h/2+70);await phase('lobby');
  assert.deepEqual(errors,[]);
  rows.push({height:h,merge:h===844?'drag':'tap',fixture:['A02','A08'],acquired:r.progression.acquired,capacity:r.roster.capacity,refresh:4,errors});
  console.log(rows.at(-1));await p.close();
 }
 fs.writeFileSync(path.join(qa,'gestures.json'),JSON.stringify(rows,null,2)+'\n');
},true).catch(e=>{console.error(e);process.exitCode=1});
