// Browser gestures against the real exported player, with the two daily slots pre-equipped.
const {run}=require('./play.cjs'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const practice=pathToFileURL(path.join(require('./delivery.cjs').directory,'升星与集火-练习.html')).href;
run(async(open,qa)=>{
 const rows=[];
 for(const h of [844,694,910]){
  const {p,f,errors}=await open(390,h);
  const cdp=await p.context().newCDPSession(p);
  const read=()=>f.evaluate(()=>{
   const {b}=inspectM2;
   return {phase:b.frame.phase,now:b.frame.now,enemy:b.frame.enemies?.[0],units:b.frame.roster?.units,
    items:b.frame.daily?.active,aim:b.aim,hover:b.hud.hover.active,marker:b.hud.marker.active,
    tier:b.hud.slots[0].tier.string,side:b.hud.sideControls.active};
  });
  const snap=async key=>{await p.waitForTimeout(105);await p.screenshot({path:path.join(qa,'target-'+key+'-'+h+'.png')});};
  const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(55);};
  const fire=async(type,x,y)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y,id:1}]});await p.waitForTimeout(45);};
  const press=(x,y)=>fire('touchStart',x,y),move=(x,y)=>fire('touchMove',x,y),release=()=>fire('touchEnd');
  const foe=r=>[28+3.14*r.enemy.position.x,h-320-r.enemy.position.y*(h-420)/100];
  const advance=t=>f.evaluate(t=>{const b=inspectM2.b;b.engine.advance(t);b.refresh();},t);
  const god=[38,h-176],left=[78,h-52],right=[312,h-52];
  await f.evaluate(()=>{inspectM2.b.engine.seed=()=>1});
  await tap(195,h-154);await advance(1.5);
  const first=await read();assert.equal(first.phase,'battle');
  assert.deepEqual(first.items.map(i=>i.id),['A01','A03']);assert(first.items.every(i=>i.implemented));
  // Tap then cancel at the same button. Moving off the board and cancel must not spend.
  await tap(...left);assert.equal((await read()).aim.item,'A01');
  await tap(...left);assert(!(await read()).aim);
  await press(...left);await move(...god);await release();
  assert.equal((await read()).items[0].remaining,0);
  await press(...right);await move(...foe(await read()));await fire('touchCancel');
  assert.equal((await read()).items[1].remaining,0);
  await press(...right);await move(...foe(await read()));
  await f.evaluate(()=>{const b=inspectM2.b;b.suspend(true);b.suspend(false);});
  await release();assert.equal((await read()).items[1].remaining,0);
  await press(...right);await move(...foe(await read()));
  await p.keyboard.press('Space');await release();
  assert.equal((await read()).phase,'paused');
  await p.keyboard.press('Space');assert.equal((await read()).items[1].remaining,0);
  await press(...right);await move(...foe(await read()));
  assert((await read()).hover);
  await advance(4);assert(!(await read()).hover);await release();
  assert.equal((await read()).items[1].remaining,0);
  const before=await read();await press(...right);
  if(h===844)await p.waitForTimeout(2100);
  const after=await read();
  assert(after.now>before.now&&before.enemy.position.y>after.enemy.position.y);
  if(h===694){await release();await tap(...foe(await read()));}
  else {
   await move(...foe(after));await snap('aim');
   const aim=await read();assert(aim.hover&&!aim.side);
   await release();
  }
  await snap('focus');
  const marked=await read();
  assert.equal(marked.items[1].targetId,after.enemy.originalId);
  assert(marked.marker&&marked.side&&marked.items[1].remaining>53);
  await advance(8);assert(!(await read()).marker);
  await tap(341,h-262);const u=(await read()).units[0];
  assert.equal(u.slot,0);
  if(h===694){await tap(...left);await tap(...god);}
  else if(h===910){await p.keyboard.press('q');await p.keyboard.press('Enter');}
  else {await press(...left);await move(...god);await snap('promote');assert((await read()).hover);await release();}
  await snap('upgraded');
  const up=await read();assert.equal(up.units[0].id,u.id);assert.equal(up.units[0].tier,u.tier+1);
  assert.equal(up.tier,String(u.tier+1));assert(up.items[0].remaining>118);
  await press(...left);await move(...god);await release();assert.equal((await read()).units[0].tier,u.tier+1);
  // Chromium logs this when Cocos calls preventDefault on CDP's noncancelable touchCancel.
  const cancelDiagnostics=errors.filter(s=>s.startsWith('Ignored attempt to cancel a touchcancel event with cancelable=false'));
  assert(cancelDiagnostics.length<=1);
  assert.equal(await p.evaluate(()=>localStorage.getItem('tide.first-stage.m26.v1')),null);
  assert.deepEqual(errors.filter(s=>!cancelDiagnostics.includes(s)),[]);
  rows.push({h,clock:[before.now,after.now],enemyY:[before.enemy.position.y,after.enemy.position.y],
    target:marked.items[1],promoted:up.units[0],tierLabel:up.tier,cooldown:up.items[0].remaining,cancelDiagnostics,errors});
  console.log('PASS',h,before.now,after.now,up.tier);await p.close();
 }
 fs.writeFileSync(path.join(qa,'targets.json'),JSON.stringify(rows,null,2)+'\n');
},true,practice).catch(error=>{console.error(error);process.exitCode=1});
