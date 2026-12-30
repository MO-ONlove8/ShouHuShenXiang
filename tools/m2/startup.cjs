// Offline Creator integration. Replay each export's actual path table, simulate only host I/O.
const {run}=require('./play.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {split,campaign,version,localOnly}=require('./delivery.cjs');
// The campaign adds four home backgrounds, frontHome and five enemy atlases.
const {compact,mobile,wechatOnly:titleBuild}=require('./delivery.cjs');
const homeCount=titleBuild?29:campaign?28:23,foeCount=compact?8:campaign?11:6;

if(compact)require('../m4/mobile-textures.cjs').check();
const unused=['zone','barricade','boltline','bolt','bless','hit5','shot5','spark5'];
const excluded=['wall.png','hud.png',...(titleBuild?[]:['title.jpg']),...(split?unused.map(key=>key+'.png'):[])];
// Check each original or verified mobile derivative once across all subpackages.
function nativeFiles(folder,source=false){
 const crypto=require('node:crypto');
 const list=fs.readdirSync(folder,{recursive:true,withFileTypes:true})
   .filter(entry=>entry.isFile()&&(!source||(/\.(png|jpg|mp3|ogg|wav)$/i.test(entry.name)&&!excluded.includes(entry.name))));
 return list.map(entry=>{
    const derivative=path.join(mobile,entry.name);
    const file=source&&compact&&entry.parentPath===folder&&fs.existsSync(derivative)?derivative:path.join(entry.parentPath,entry.name);
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 }).sort();
}
run(async(open,qa)=>{
 const results=[];
 for(const target of titleBuild?['wechatgame']:['wechatgame','bytedance-mini-game']){
  const dir=path.join(qa,'../packages',target,'assets');
  const originals=nativeFiles(path.resolve(__dirname,'../../src/creator/assets/resources'),true);
  const lobbyFiles=nativeFiles(path.join(dir,'resources/native'));
  const arenaFiles=nativeFiles(path.join(dir,'arena/native'));
  assert.equal(lobbyFiles.length,homeCount);
  assert(!lobbyFiles.some(digest=>arenaFiles.includes(digest)));
  const foeFiles=split?nativeFiles(path.join(dir,'foes/native')):[];
  assert.equal(foeFiles.length,split?foeCount:0);
  assert(!foeFiles.some(hash=>lobbyFiles.includes(hash)||arenaFiles.includes(hash)));
  const laterFiles=compact?nativeFiles(path.join(dir,'chapters/native')):[];
  assert.equal(laterFiles.length,compact?7:0);
  assert.deepEqual([...lobbyFiles,...arenaFiles,...foeFiles,...laterFiles].sort(),originals);
  const paths=name=>Object.values(JSON.parse(fs.readFileSync(path.join(dir,name,'config.json'))).paths).map(row=>row[0]);
  const home=paths('resources'),arena=paths('arena'),foes=split?paths('foes'):[];
  const chapters=compact?paths('chapters'):[];
  assert(!home.includes('valley/texture')&&!home.includes('soundtrack'));
  assert(arena.includes('valley/texture')&&arena.includes('soundtrack'));
  assert.equal(home.filter(k=>k.endsWith('/texture')).length,homeCount);
  const root=path.join(dir,'resources/import');
  const docs=fs.readdirSync(root,{recursive:true}).filter(file=>file.endsWith('.json')).map(file=>fs.readFileSync(path.join(root,file),'utf8'));
  const atlas=JSON.parse(docs.find(body=>body.includes('"homeStrips"'))).flat(Infinity).find(obj=>obj?.homeStrips);
  assert.equal(atlas.homeStrips.length,campaign?22:21);
  assert(atlas.homeStrips.every(key=>home.includes(key+'/texture')));
  if(split){
    assert.equal(atlas.foeStrips.length,foeCount);
    assert(atlas.foeStrips.every(key=>foes.includes(key+'/texture')));
    assert(unused.every(key=>!(key in atlas.strips)));
  }
  assert(Object.keys(atlas.strips).every(key=>[home,arena,foes,chapters].filter(keys=>keys.includes(key+'/texture')).length===1));
  if(compact){
    assert.deepEqual(atlas.laterStrips,['frontLeaders','castLeaders','castField']);
    for(const key of [...atlas.laterStrips,'valley1','valley2','valley3','valley4'])assert(chapters.includes(key+'/texture'));
  }
  const modes=split?['clean','recover']:['legacy'];
  if(compact)modes.push('later');
  if(version==='m406'||compact)modes.push('creator-timeout');
  for(const mode of modes){
  const {p,f,errors}=await open(390,844);
  if(titleBuild){
    assert(home.includes('title/texture'));
    await f.waitForFunction(()=>!!inspectM2.b.title);
    await p.touchscreen.tap(195,726);
    await f.waitForFunction(()=>!inspectM2.b.title);
  }
  // Let the original single-file scene finish its independent audio reads before instrumenting.
  await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip,null,{timeout:9000});
  await f.evaluate(async({home,arena,foes,chapters,atlas,hold})=>{
   const {cc,b,component}=inspectM2;
   component.ready=false;
   b.dispose();
   const next=new b.constructor(component.node);
   component.battle=inspectM2.b=next;
   const trace=window.trace={requests:0,home:[],arena:[],foes:[],chapters:[],order:[],bad:[],spends:0};
   const original=cc.resources.load.bind(cc.resources);
   const loader=(name,table)=>(key,type,done)=>{
    trace[name].push(key);
    if(!table.includes(key)){trace.bad.push(key);done(Error(key));return;}
    original(key,type,(err,obj)=>{
     if(key==='play_ui')obj.json=atlas;
     if(hold==='texture'&&key==='valley/texture'&&!window.releaseDelayed){
       window.releaseDelayed=()=>done(err,obj);
       return;
     }
     done(err,obj);
    });
   };
   cc.resources.load=loader('home',home);
   cc.assetManager.loadBundle=(name,done)=>{
     if(!['arena','foes','chapters'].includes(name))return done(Error(name));
     const finish=()=>done(null,{load:loader(name,{arena,foes,chapters}[name])});
     if(hold==='bundle'&&name==='arena'&&!window.releaseDelayed)window.releaseDelayed=finish;
     else finish();
   };
   window.jobs=[];
   window.__loadArena=(ok,fail,name='arena')=>{
     trace.requests++;trace.order.push(name);jobs.push({ok,fail});window.ok=ok;window.fail=fail;
   };
   await next.start();
   component.ready=true;
   const profile=next.local.profile,spend=profile.spend.bind(profile);
   profile.spend=(...args)=>{trace.spends++;return spend(...args);};
  },{home,arena,foes,chapters,atlas,hold:mode==='creator-timeout'?(target==='wechatgame'?'bundle':'texture'):null});
  const status=()=>f.evaluate(()=>{const {b}=inspectM2;return [b.frame.phase,trace.requests,trace.spends,b.local.profile.energy]});
  const start=()=>target==='wechatgame'?p.touchscreen.tap(168,687):p.keyboard.press('Enter');
  const snap=async name=>{await p.waitForTimeout(180);await p.screenshot({path:path.join(qa,name+'.png')});};
  const energy=(await status())[3];
  assert.deepEqual(await status(),['lobby',0,0,energy]);
  assert.equal(await f.evaluate(()=>trace.arena.length),0);
  if(version==='m4-home-boss'||version==='m402'||localOnly){
    // Only the home bundle is mounted. Check every portrait before the first battle.
    const portraits=await f.evaluate(()=>{
      const {b}=inspectM2,profile=b.local.profile,passed=profile.passed;
      const frames=[];
      profile.passed=2;
      for(const stage of [2,3,1]){
        profile.select(stage);
        b.refresh();
        const boss=b.ready.demo.boss;
        frames.push(Object.keys(b.art.sheets).find(k=>b.art.sheets[k].frames.includes(boss.sprite.spriteFrame)));
      }
      profile.passed=passed;b.refresh();
      return {frames,requests:trace.requests,bad:trace.bad};
    });
    assert.deepEqual(portraits,{frames:['boss_tide_thunder','boss_magma_frost','boss_tempest'],requests:0,bad:[]});
    console.log(target,mode,'pre-battle',portraits);
  }
  if(mode==='later'){
    // Simulate a returning player in the fifth realm. Only select a stage in the isolated scene.
    await f.evaluate(()=>{
      const b=inspectM2.b;
      b.local.profile.passed=40;
      b.local.profile.select(41);
      b.refresh();
    });
    await snap('realm5-home-'+target);
    await p.touchscreen.tap(190,690);
    assert.deepEqual(await f.evaluate(()=>trace.order),['arena','foes','chapters']);
    await f.evaluate(()=>{jobs[0].ok();jobs[1].ok();jobs[2].fail(Error('offline'));});
    await f.waitForFunction(()=>!inspectM2.b.preparing);
    assert.deepEqual(await status(),['lobby',3,0,energy]);
    await p.touchscreen.tap(190,690);
    assert.deepEqual(await f.evaluate(()=>trace.order),['arena','foes','chapters','chapters']);
    await f.evaluate(()=>{jobs[2].ok();jobs[3].ok();});
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle');
    await p.touchscreen.tap(334,580);
    await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===1);
    await snap('realm5-battle-'+target);
    const after=await status(),trace=await f.evaluate(()=>window.trace);
    assert.equal(await f.evaluate(()=>inspectM2.b.frame.realmIndex),4);
    assert.deepEqual(after,['battle',4,1,energy-5]);
    assert.equal(trace.chapters.length,7);assert.deepEqual(trace.bad,[]);assert.deepEqual(errors,[]);
    results.push({target,mode,trace,after});
    await p.close();
    continue;
  }
  if(mode==='creator-timeout'){
    // Use real time here. The VM cases check the exact 29,999 / 30,000 ms boundary.
    const tap=()=>p.touchscreen.tap(190,690);
    await tap();
    await f.evaluate(()=>{
      trace.begin=performance.now();
      for(const job of jobs)job.ok();
    });
    await f.waitForFunction(()=>!!window.releaseDelayed);
    assert.deepEqual(await status(),['lobby',2,0,energy]);
    await f.waitForFunction(expected=>inspectM2.b.ready.notice?.string===expected,version==='m506wx'?'战场加载失败，未扣体力。点上方按钮重试':'战场加载失败，请再点一次开战',{timeout:42000});
    const elapsed=await f.evaluate(()=>performance.now()-trace.begin);
    assert.ok(elapsed>=29900&&elapsed<42000,'Unexpected real timer delay: '+elapsed);
    assert.deepEqual(await status(),['lobby',2,0,energy]);
    await snap('creator-timeout-'+target);
    await tap();
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle',null,{timeout:12000});
    await f.evaluate(()=>{releaseDelayed();releaseDelayed();});
    await p.touchscreen.tap(334,580);
    await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===1);
    const after=await status(),trace=await f.evaluate(()=>window.trace);
    assert.deepEqual(after,['battle',2,1,energy-5]);
    assert.deepEqual(trace.bad,[]);assert.deepEqual(errors,[]);
    await snap('creator-recovered-'+target);
    results.push({target,mode,elapsed,trace,after});
    await p.close();
    continue;
  }
  if(split){
    const failed=target==='wechatgame'?0:1;
    await f.evaluate(()=>{
      const timer=window.setTimeout;
      window.timers=[];
      window.setTimeout=(callback,ms,...args)=>{
        if(ms===30000)timers.push(callback);
        return timer.call(window,callback,ms,...args);
      };
    });
    const tap=()=>p.touchscreen.tap(190,690);
    await tap();
    assert.deepEqual(await status(),['lobby',2,0,energy]);
    assert.deepEqual(await f.evaluate(()=>trace.order),['arena','foes']);
    await tap();
    assert.deepEqual(await status(),['lobby',2,0,energy]);
    const interrupt=mode==='recover'&&failed===1;
    if(mode==='recover'){
      await snap('startup-pending');
      await f.evaluate(i=>{if(i)timers[i]();else jobs[i].fail(Error('simulated failure'));},failed);
      await snap('startup-retry');
      assert.deepEqual(await status(),['lobby',2,0,energy]);
      if(interrupt)await p.keyboard.press('Enter');else await tap();
      assert.deepEqual(await f.evaluate(()=>trace.order),['arena','foes',failed?'foes':'arena']);
      await f.evaluate(i=>{jobs[i].ok();jobs[i].fail('late');},failed);
      assert.deepEqual(await status(),['lobby',3,0,energy]);
    }
    const count=mode==='clean'?2:3;
    await f.evaluate(i=>jobs[1-i].ok(),failed);
    await f.waitForFunction(i=>trace[i?'arena':'foes'].length>0,failed);
    assert.deepEqual(await status(),['lobby',count,0,energy]);
    await f.evaluate(({interrupt,index})=>{
       const {b}=inspectM2;
       if(interrupt){b.suspend(true);b.suspend(false);}
       jobs[index].ok();jobs[index].ok();jobs[index].fail('late');
    },{interrupt,index:mode==='clean'?failed:2});
    await f.waitForFunction(()=>!!(inspectM2.b.arenaReady&&inspectM2.b.sound.music.clip),null,{timeout:15000});
    if(interrupt){
      assert.deepEqual(await status(),['lobby',count,0,energy]);
      await tap();
    }
    const cost=await f.evaluate(()=>inspectM2.b.engine.data.profileRules.entry_cost);
    assert.deepEqual(await status(),['battle',count,1,energy-cost]);
    await p.touchscreen.tap(334,580);
    assert.equal(await f.evaluate(()=>inspectM2.b.frame.roster.units.length),1);
    await snap('startup-enter');
    const trace=await f.evaluate(()=>window.trace);
    for(const keys of [trace.arena,trace.foes])assert.equal(keys.length,new Set(keys).size);
    assert.equal(trace.foes.length,foeCount);
    assert.deepEqual(trace.bad,[]);assert.deepEqual(errors,[]);
    results.push({target,mode,interrupt,identicalNativeFiles:originals.length,trace,after:await status()});
    await p.close();
    continue;
  }
  if(target==='bytedance-mini-game')await f.evaluate(()=>{
   const timer=window.setTimeout;
   window.setTimeout=(callback,ms,...args)=>{
    if(ms===30000){window.timeoutArena=callback;window.setTimeout=timer;}
    return timer.call(window,callback,ms,...args);
   };
  });
  await start();await start();
  assert.deepEqual(await status(),['lobby',1,0,energy]);
  await snap('startup-pending');
  await f.evaluate(()=>{
   if(window.timeoutArena)window.timeoutArena();
   else window.fail(Error('simulated failure'));
   window.ok(); // A late success may neither start a fight nor fetch the bundle.
  });
  await snap('startup-retry');
  assert.equal(await f.evaluate(()=>trace.arena.length),0);
  assert.deepEqual(await status(),['lobby',1,0,energy]);
  await start();
  const interrupt=target==='bytedance-mini-game';
  await f.evaluate(interrupt=>{
   if(interrupt){inspectM2.b.suspend(true);inspectM2.b.suspend(false);}
   window.ok();
  },interrupt);
  await f.waitForFunction(()=>!!(inspectM2.b.arenaReady&&inspectM2.b.sound.music.clip),null,{timeout:9000});
  if(interrupt){
   assert.deepEqual(await status(),['lobby',2,0,energy]);
   await start();
  }
  const cost=await f.evaluate(()=>inspectM2.b.engine.data.profileRules.entry_cost);
  assert.deepEqual(await status(),['battle',2,1,energy-cost]);
  await snap('startup-enter');
  const trace=await f.evaluate(()=>window.trace);
  assert.deepEqual(trace.bad,[]);assert.deepEqual(errors,[]);
  results.push({target,identicalNativeFiles:originals.length,firstAttempt:interrupt?'timeout':'failure',interrupt,trace,after:await status()});
  await p.close();
 }
 }
 fs.writeFileSync(path.join(qa,'startup.json'),JSON.stringify(results,null,2)+'\n');
 console.log('PASS',results.map(({target,after})=>[target,...after]));
}).catch(e=>{console.error(e);process.exitCode=1});
