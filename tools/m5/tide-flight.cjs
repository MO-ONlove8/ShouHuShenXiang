// Visual + integration. Launch two real level-one skills at three controlled
// bearings in separate temporary offline sessions. Only the aim and cards
// are fixtures. The actual controller, field, timeline and renderer advance.
'use strict';
const arc=process.env.M2_DELIVERY==='m5arc';
const mist=arc||process.env.M2_DELIVERY==='m5mist';
const crest=mist||process.env.M2_DELIVERY==='m5crest';
const frost=crest||process.env.M2_DELIVERY==='m5frost';
process.env.M2_DELIVERY=arc?'m5arc':mist?'m5mist':crest?'m5crest':frost?'m5frost':'m5tide';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,arc?'../../production/technical/arc-check':mist?'../../production/technical/mist-check':crest?'../../production/technical/crest-check':frost?'../../production/technical/frost-check':'../../production/technical/tide-check');
async function check(open,edge){
  const {p,f,errors}=await open(390,844,1);
  try{
    await p.touchscreen.tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(()=>{
      const {b,component}=inspectM2;
      component.ready=false;b.local.seed=1;
      if(!b.send('favor',{god:'ice'})?.accepted)throw Error('favor');
    });
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    const ends=await f.evaluate(edge=>{
      const {b}=inspectM2,battle=b.engine.battle,session=battle.session,abilities=battle.abilities;
      for(let i=0;i<3;i++)if(!b.send('summon')?.accepted)throw Error('summon');
      const progress=session.progression;
      for(const god of ['fire','ice']){
        progress.core[god]=1;progress.acquired.push(god+'_core_1');
      }
      Object.defineProperty(session,'progression',{value:progress,configurable:true});
      battle.onProgression(session.now);
      const proto=b.hud.slots[0].unit.constructor.prototype,put=proto.put;
      const sprites=window.active=[];
      proto.put=function(k,...args){
        put.call(this,k,...args);
        if((k==='reel_dragon'||k==='reel_phoenix')&&this.node.activeInHierarchy&&this.sprite.spriteFrame)
          sprites.push({k,x:args[1],y:args[2]});
      };
      const aim=abilities._first;
      abilities._first=unit=>{
        const target=aim.call(abilities,unit);
        if(!target||!unit)return target;
        const origin=battle.origin(unit);
        const x=edge==='top'?origin.x:edge==='left'?0:100;
        return {...target,position:{x,y:edge==='top'?100:Math.min(72,Math.abs(x-origin.x)*.78)}};
      };
      for(let s=0;s<13;s++)b.update(.05);
      abilities._first=aim;
      return battle.field.instances.filter(q=>q.kind==='fire_dragon'||q.kind==='phoenix')
        .map(({id,kind,endAt})=>({id,key:kind==='phoenix'?'reel_phoenix':'reel_dragon',endAt}));
    },edge);
    assert.equal(ends.length,2);
    const samples=ends.flatMap(q=>[.1,1.15].map(dt=>({...q,dt,at:q.endAt+dt}))).sort((a,b)=>a.at-b.at);
    for(const s of samples){
      const snapshot=await f.evaluate(({at,id})=>{
        const {b}=inspectM2;
        while(b.frame.now<at-1e-7){active.length=0;b.update(.05);}
        const ray=b.engine.battle.field.get(id);
        return {time:b.frame.now,active,ended:ray.endReason,damageClosed:!b.frame.projectiles.some(q=>q.id===id)};
      },s);
      assert.equal(snapshot.ended,'boundary');assert.ok(snapshot.damageClosed);
      const a=snapshot.active.find(x=>x.k===s.key);
      assert.ok(a,s.key+' missing at '+edge+' '+s.dt);
      if(s.dt>1){
        assert.ok(edge==='top'?a.y<0:edge==='left'?a.x<0:a.x>390,JSON.stringify({edge,a}));
        await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
        await p.screenshot({path:path.join(out,edge+'-'+s.key+'.png')});
      }
    }
    const left=await f.evaluate(()=>{
      const {b}=inspectM2;
      while(b.frame.now<11){active.length=0;b.update(.05);}
      return active.length;
    });
    assert.equal(left,0);assert.deepEqual(errors,[]);
    console.log('PASS',edge,'dragon + phoenix continued past closed hit windows and cleared');
  }finally{await p.context().close();}
}
run(async open=>{
  fs.mkdirSync(out,{recursive:true});
  for(const edge of ['top','left','right'])await check(open,edge);
},true).catch(e=>{console.error(e);process.exitCode=1;});
