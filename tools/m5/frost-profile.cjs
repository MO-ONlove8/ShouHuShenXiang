// UI + integration | BLOCKING | production/technical/frost-check/
// Precondition: local Creator export, two fresh offline browser contexts.
// Steps: open each portrait by touch, test the controls beneath the modal,
// dismiss, reopen by keyboard and check the read-only and low-balance paths.
// Expected: only the matching hero, all three skills and the current stats.
// Pass criteria: every assertion holds, ten portraits retained, no web traffic.
'use strict';
const previous=process.argv.includes('--previous');
const ice=process.env.M2_DELIVERY==='m5ice';
const arc=ice||process.env.M2_DELIVERY==='m5arc';
const mist=arc||process.env.M2_DELIVERY==='m5mist';
const crest=mist||process.env.M2_DELIVERY==='m5crest';
process.env.M2_DELIVERY=ice?'m5ice':arc?'m5arc':mist?'m5mist':crest?'m5crest':previous?'m5tide':'m5frost';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {run}=require('../m2/play.cjs');
const out=path.resolve(__dirname,ice?'../../production/technical/ice-check':arc?'../../production/technical/arc-check':mist?'../../production/technical/mist-check':crest?'../../production/technical/crest-check':'../../production/technical/frost-check');
const heroes=[
  ['wind','风神','风刃',crest?'疾风横扫':'突风弹','持续龙卷'],
  ['thunder','雷神','连锁闪电','集中雷击','天雷三击'],
  ['water','水神','水弹','水之祝福','潮汐灵宠'],
  ['fire','火神','火种','穿透火束','火龙穿行'],
  ['ice','冰神','冰锥','霜环冰爆','冰球与凤凰']
];
async function check(open,w,h,large){
  const {p,f,errors}=await open(w,h);
  try{
    const box=await p.locator('iframe').boundingBox();
    const H=await f.evaluate(()=>inspectM2.b.height);
    const scale=Math.min(box.width/390,box.height/H);
    const settle=()=>f.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const tap=async(x,y)=>{
      await p.touchscreen.tap(box.x+box.width/2+(x-195)*scale,box.y+box.height/2+(y-H/2)*scale);
      await settle();
    };
    const press=async key=>{await p.keyboard.press(key);await settle();};
    const shot=async name=>{
      if(!previous)await p.screenshot({path:path.join(out,w+'-profile-'+name+'.png')});
    };
    const state=()=>f.evaluate(()=>{
      const {b}=inspectM2,r=b.ready,profile=b.local.profile,focused=r.controls[r.focus];
      return {modal:r.modal,index:r.deityIndex,training:r.training,buttons:r.controls.length,
        focus:focused&&[focused.x,focused.y],large:r.large,viewOnly:b.local.viewOnly,
        saved:{counts:profile.counts,balance:profile.balance,preference:profile.preference,energy:profile.energy}};
    });
    const details=key=>f.evaluate(key=>{
      const {b,cc}=inspectM2,children=b.ready.page.children;
      const dialog=children.findIndex(n=>n.name==='Dialog');
      if(dialog<0)throw Error('missing dialog');
      const nodes=children.slice(dialog+1).filter(n=>n.activeInHierarchy);
      const labels=nodes.filter(n=>n.getComponent(cc.Label)).map(n=>{
        const l=n.getComponent(cc.Label),ui=n.getComponent(cc.UITransform);
        const width=ui.width*n.scale.x,left=n.position.x-ui.anchorX*width;
        return {text:l.string,x:n.position.x,y:-n.position.y,left,right:left+width};
      });
      const {config,playerConfig}=b.engine.data,c=playerConfig.critical,t=b.local.profile.counts[key];
      const attack=String(config.rules.base_attack+config.training.attack_step*t);
      const crit=(Math.min(c.training_cap_bp,c.base_bp+c.training_step_bp*t)/100).toFixed(2)+'%';
      return {labels,attack,crit,heroes:nodes.filter(n=>n.name.startsWith('hero_')&&n.getComponent(cc.Sprite)?.spriteFrame).map(n=>n.name)};
    },key);
    await tap(195,H*.86);
    await f.waitForFunction(()=>!inspectM2.b.title&&!inspectM2.b.enterGuard);
    await f.evaluate(large=>{
      const {b}=inspectM2;b.prefs.large=large;b.configure();b.refresh();
    },large);
    await tap(295,H-42);
    const initial=await state();
    assert.equal(initial.training,true);assert.equal(initial.large,large);
    const shift=await f.evaluate(()=>inspectM2.b.ready.resourceY-44);
    const row=i=>184+shift+i*(H-232-shift)/5;
    await shot('list');
    const restored=async(i,before)=>{
      const s=await state();
      assert.equal(s.modal,'');assert.ok(s.training);
      assert.deepEqual(s.saved,before.saved);
      assert.ok(s.focus&&s.focus[0]===50&&Math.abs(s.focus[1]-row(i))<1,'focus must return to portrait '+i);
    };
    const summary=[];
    for(const [i,[key,...titles]] of heroes.entries()){
      const before=await state();
      await tap(50,row(i));
      const opened=await state();
      assert.equal(opened.modal,'deity',key+' portrait did not open');
      assert.equal(opened.index,i);assert.equal(opened.buttons,2);
      await shot(key);
      const {labels,attack,crit,heroes:images}=await details(key);
      const words=labels.map(l=>l.text);
      assert.deepEqual(images,['hero_'+key]);
      if(ice&&key==='ice'){
        const text=words.join('');
        assert.match(text,/初始只打单体/);
        assert.match(text,/冰锥穿透/);
        assert.match(text,/后方 1 人/);
        assert.match(text,/75%/);
      }
      for(const word of ['神灵详情','攻击力','暴击率',attack,crit,'普攻','小技','核心技能',...titles])
        assert.ok(words.includes(word),key+' missing '+word+' in '+words.join(' '));
      assert.ok(!words.some(s=>/NaN|undefined|null|Infinity/.test(s)));
      const lines=labels.filter(l=>l.x===43);
      assert.equal(lines.length,6,key+' should have two lines per skill');
      for(const line of lines)assert.ok(line.text&&line.left>=27&&line.right<=363,key+' clipped '+JSON.stringify(line));
      summary.push({key,words,widest:Math.max(...lines.map(l=>l.right-l.left))});
      // Probe an actual background row away from the two visible close
      // controls. On tall phones the bottom row overlaps the return button.
      const covered=row(i===0||i===4?2:i);
      await tap(320,covered);await tap(235,covered);
      const guarded=await state();
      assert.equal(guarded.modal,'deity');assert.equal(guarded.index,i);assert.deepEqual(guarded.saved,before.saved);
      if(i%2)await tap(345,H/2-263);else await tap(195,H/2+253);
      await restored(i,before);
    }
    // Escape returns the focus to the same portrait, not to the training button.
    await press('Enter');
    assert.equal((await state()).modal,'deity');assert.equal((await state()).index,4);
    await press('Escape');await restored(4,initial);
    // Fixtures are limited to this throw-away context. Never save or upload them.
    for(const mode of ['funded','empty','readonly']){
      await f.evaluate(mode=>{
        const {b}=inspectM2;
        b.local.readOnly=mode==='readonly';
        b.local.profile.balance=mode==='empty'?0:b.engine.data.config.training.cost;
        b.refresh();
      },mode);
      const before=await state();
      assert.equal(before.viewOnly,mode==='readonly');
      await tap(50,row(2));assert.equal((await state()).modal,'deity');
      await tap(320,row(2));await tap(235,row(2));
      assert.equal((await state()).modal,'deity');
      await tap(195,H/2+253);await restored(2,before);
    }
    assert.deepEqual(errors,[]);
    if(!previous)fs.writeFileSync(path.join(out,w+'-profile.json'),JSON.stringify(summary,null,2)+'\n');
    console.log('PASS',w,h,large?'large':'normal','5 deities, stats, 15 skills, modal isolation, keyboard + read-only');
  }finally{await p.context().close();}
}
run(async open=>{
  if(!previous)fs.mkdirSync(out,{recursive:true});
  await check(open,360,640,true);
  await check(open,430,932,false);
},true).catch(e=>{console.error(e);process.exitCode=1;});
