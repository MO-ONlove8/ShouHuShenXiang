// Dense-layout QA only. A disposable frame tests all 14 cells, including corners of
// row 2. It is drawn in memory without changing roster/economy/ads or save data.
const arc=process.env.M2_DELIVERY==='m5arc';
const mist=arc||process.env.M2_DELIVERY==='m5mist';
const crest=mist||process.env.M2_DELIVERY==='m5crest';
const frost=crest||process.env.M2_DELIVERY==='m5frost';
const tide=frost||process.env.M2_DELIVERY==='m5tide';
const trio=tide||process.env.M2_DELIVERY==='m5trio';
const reel=trio||process.env.M2_DELIVERY==='m5reel';
process.env.M2_DELIVERY=arc?'m5arc':mist?'m5mist':crest?'m5crest':frost?'m5frost':tide?'m5tide':trio?'m5trio':reel?'m5reel':'m5pocket';
const path=require('node:path'),assert=require('node:assert/strict');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,arc?'../../production/technical/arc-check':mist?'../../production/technical/mist-check':crest?'../../production/technical/crest-check':frost?'../../production/technical/frost-check':tide?'../../production/technical/tide-check':trio?'../../production/technical/trio-check':reel?'../../production/technical/reel-check':'../../production/ui/pocket-court-2026-12-30/check');
require('node:fs').mkdirSync(out,{recursive:true});
run(async open=>{
  for(const [w,h] of [[390,844],[360,640]]){
    const {p,f,errors}=await open(w,h,2);
    const H=await f.evaluate(()=>inspectM2.b.height),s=Math.min(w/390,h/H);
    const tap=async(x,y)=>{await p.touchscreen.tap(w/2+(x-195)*s,h/2+(y-H/2)*s);await p.waitForTimeout(135);};
    await tap(195,H*.86);await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(()=>{
      const {b}=inspectM2;b.local.seed=37;
      const make=b.local.make.bind(b.local);
      b.local.make=(...args)=>{
        const e=make(...args);
        e.market.shop.inventory=()=>({active:['A02','A08'],passive:[]});
        return e;
      };
    });
    await f.evaluate(()=>{inspectM2.b.update=()=>{};});
    await tap(190,H-154);await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    for(let j=0;j<3;j++)await tap(338,H-244);
    const shots=await f.evaluate(reel=>{
      const {b}=inspectM2;
      b.engine.advance(2.34);b.refresh();
      const projectiles=b.frame.projectiles.filter(a=>a.metadata?.role==='body'&&a.kind!=='thunder');
      const snapshots=projectiles.map((a,i)=>{
        const l=reel?b.combat.flight.flying.get(a.id):b.combat.launches.get(a.id);
        const pieces=reel?b.combat.flight.shots.list:b.combat.rising.list;
        const p=pieces[i].node;
        const [dx,dy]=reel?{wind:[16,2],water:[-8,4],fire:[16,-3],ice:[17,-5]}[a.kind]:[0,-15];
        const expectedX=37.5+52.5*(l.slot%7)+dx,expectedY=b.height-155+46*Math.floor(l.slot/7)+dy;
        return [a.kind,p.active,Math.hypot(p.position.x-expectedX,-p.position.y-expectedY)];
      });
      b.engine.advance(.18);b.refresh();
      if(reel){
        if(!b.combat.flight.shots.list.some(p=>p.node.active&&p.node.position.y>170-b.height))throw Error('no visible flight');
      }else if(b.combat.rising.list.some(p=>p.node.active))throw Error('launch sprites did not retire');
      return snapshots;
    },reel);
    assert.ok(shots.length>0&&shots.every(([,active,distance])=>active&&distance<1),JSON.stringify(shots));
    console.log('Launch origin error in design pixels',shots);
    await f.evaluate(()=>{delete inspectM2.b.update;});
    const cdp=await p.context().newCDPSession(p);
    const fire=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:w/2+(x-195)*s,y:h/2+(y-H/2)*s,id:1}]});
    await fire('touchStart',78,H-52);await fire('touchMove',155,224);
    await p.waitForTimeout(220);await fire('touchEnd');await p.waitForTimeout(240);
    assert.ok(await f.evaluate(()=>inspectM2.b.frame.daily.active[0]?.remaining>0),'left active skill');
    await fire('touchStart',312,H-52);await fire('touchMove',155,230);
    await p.waitForTimeout(220);await fire('touchEnd');await p.waitForTimeout(240);
    assert.ok(await f.evaluate(()=>inspectM2.b.frame.daily.active[1]?.remaining>0),'right active skill');
    await f.evaluate(()=>{
      const {b}=inspectM2;
      b.update=()=>{};
      b.engine.advance(18);b.refresh();
      const frame=b.frame,roster=frame.roster;
      const ids=['wind','fire','water','thunder','ice'];
      const units=Array.from({length:14},(_,slot)=>({...roster.units[0],slot,id:'layout'+slot,
        god:ids[(slot*3+Math.floor(slot/7))%ids.length],tier:1+slot%3}));
      b.frame={...frame,roster:{...roster,units,capacity:14},pendingChoices:2};
      b.guide.hide();b.hud.showHeading(true);b.hud.toast('',0,0);b.hud.show(b.frame,null,14,5,false,true);
      for(let i=0;i<14;i++){
        const x=37.5+52.5*(i%7),y=b.height-155+46*Math.floor(i/7);
        for(const dx of [-21,0,21])for(const dy of [-21,0,21]){
          if(b.unitAt(x+dx,y+dy)?.slot!==i||b.itemAt(x+dx,y+dy))throw Error('wrong touch for '+i);
        }
      }
    });
    await p.waitForTimeout(350);await p.screenshot({path:path.join(out,w+'-board-fixture.png')});
    assert.deepEqual(errors,[]);console.log('PASS',w,h,'14 cells x 9 positions and 2 active drags');
    await p.close();
  }
},true).catch(e=>{console.error(e);process.exitCode=1;});
