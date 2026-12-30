// Exercise the actual Creator-compiled pure battle module. Only module registration is stubbed.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const crypto=require('node:crypto');
const dir=require('./delivery.cjs').directory;
function replay(target){
    const manifest=JSON.parse(fs.readFileSync(path.join(dir,'build',target+'.json')));
    assert.equal(manifest.diagnostic.code,36,target+' needs a full build');
    assert.equal(manifest.diagnostic.errors,0);
    const folder=path.join(dir,target==='web-mobile'?'build':'packages',target);
    const registry=new Map();
    const System={register(name,deps,declare){
        if(Array.isArray(name)){assert.equal(name.length,0);deps(()=>{},{}).execute();return;}
        registry.set(name,{deps,declare});
    }};
    const scope=vm.createContext({System});
    const hashes={};
    for(const file of ['src/chunks/bundle.js','assets/main/index.js']){
        const bytes=fs.readFileSync(path.join(folder,file));
        const sha=crypto.createHash('sha256').update(bytes).digest('hex');
        assert.equal(sha,manifest.files.find(f=>f.path===file).sha256);
        hashes[file]=sha;
        vm.runInContext(bytes.toString(),scope,{filename:file,timeout:10000});
    }
    function resolve(name){
        if(name==='cc')return {cclegacy:{_RF:{push(){},pop(){}}}};
        const id='chunks:///_virtual/'+name.replace(/^\.\//,'');
        const {deps,declare}=registry.get(id);
        const exports={};
        const body=declare((key,value)=>typeof key==='string'?(exports[key]=value):Object.assign(exports,key),{id});
        deps.forEach((dep,i)=>body.setters[i](resolve(dep)));
        body.execute();
        return exports;
    }
    scope.core=resolve('CombatCore.ts');
    let adModes,persistence;
    if(require('./delivery.cjs').version.startsWith('m4')){
        scope.Game=resolve('LocalGame.ts').LocalGame;
        scope.mini=target!=='web-mobile';
        if(require('./delivery.cjs').localOnly){
            // A stale test host must not be able to opt the local build back into login.
            scope.__m3Service={host:'wx',url:'https://stale.invalid/m3'};
            scope.GameGlobal={__m3Service:{host:'tt',url:'https://other.invalid/m3'}};
            assert.equal(resolve('Account.ts').Account.configured(),false);
        }
        const saved=vm.runInContext('('+saveScenario.toString()+')()',scope,{timeout:10000});
        persistence=JSON.parse(JSON.stringify(saved));
        assert.deepEqual(persistence,{emptyBlocked:true,refused:true,untouched:true,energy:25,preference:'fire'});
    }
    if(require('./delivery.cjs').version==='m210'){
        scope.Video=resolve('ChoiceVideo.ts').ChoiceVideo;
        scope.Game=resolve('LocalGame.ts').LocalGame;
        scope.mini=target!=='web-mobile';
        adModes=JSON.parse(JSON.stringify(vm.runInContext('('+rewardModes.toString()+')()',scope,{timeout:10000})));
        assert.deepEqual(adModes,{off:[false,false,false,false],mixed:[true,false,false,false],
            tapAccepted:false,energy:30,simulatedOnDevice:false});
    }
    const outcome=vm.runInContext('('+scenario.toString()+')()',scope,{timeout:10000});
    return {target,hashes,adModes,persistence,outcome:JSON.parse(JSON.stringify(outcome))};
}
// Same missing-key values as Web Storage and the wx/tt adapters, with isolated fake storage.
function saveScenario(){
    Date.now=()=>Date.parse('2026-12-12T12:00:00+08:00');
    const bytes=new Map(),absent=mini?'':null;
    let empty=false,refuse=false,writes=0;
    const store={get length(){return bytes.size;},key:i=>[...bytes.keys()][i]??null,
        getItem:name=>empty?absent:bytes.get(name)??absent,
        setItem(name,value){writes++;if(!refuse)bytes.set(name,value);}};
    const game=new Game(store,37);
    if(game.online)throw Error('Unexpected login on local launch');
    game.handle('favor',{god:'fire'});
    refuse=true;
    game.handle('start');
    const refused=!!game.warning;
    refuse=false;
    game.save();
    const before=JSON.stringify([...bytes]);
    empty=true;writes=0;
    const blocked=new Game(store,37);
    blocked.handle('favor',{god:'thunder'});
    const untouched=!writes&&before===JSON.stringify([...bytes]);
    empty=false;
    const {profile}=new Game(store,37);
    return {emptyBlocked:!!blocked.warning,refused,untouched,energy:profile.energy,preference:profile.preference};
}
function rewardModes(){
    const slots=['choice','energy','shop','expand'];
    const disabled=new Video(mini);
    const selective=new Video(mini,{provider:'wx',unit:'offline-only',scopes:['choice'],
        host:{createRewardedVideoAd(){throw Error('no SDK request expected')}}});
    const game=new Game({getItem(){return null},setItem(){}},1,disabled);
    const tapAccepted=game.handle('energyAd').accepted;
    return {off:slots.map(k=>disabled.enabled(k)),mixed:slots.map(k=>selective.enabled(k)),
        tapAccepted,energy:game.profile.energy,simulatedOnDevice:new Video(true,undefined,true).enabled('energy')};
}
function scenario(){
    const e=core.createEngine(37);
    e.market.shop.inventory=()=>({active:['A01','A03'],passive:[]});
    function send(op,data){
        const r=e.handle(op,data);
        if(!r.accepted)throw Error(op+' '+r.reason);
        return r.frame;
    }
    send('start',{preference:'ice'});
    e.advance(5);
    const unit=send('summon').roster.units[0];
    const upgraded=send('useDaily',{itemId:'A01',targetId:unit.id});
    const enemy=upgraded.enemies.find(x=>x.attackable);
    const payload={itemId:'A03',targetId:enemy.originalId,targetLifeSegmentId:enemy.lifeSegmentId};
    const marked=send('useDaily',payload).daily.active[1];
    const repeat=e.handle('useDaily',payload);
    e.advance(8);
    const after=e.frame();
    return {tier:upgraded.roster.units[0].tier,identity:upgraded.roster.units[0].id===unit.id,
        focused:marked.targetId===enemy.originalId,window:marked.activeRemaining,duplicate:repeat.accepted,
        expired:after.daily.active[1].targetId===null,cooldowns:after.daily.active.map(i=>i.remaining)};
}
const results=['web-mobile','wechatgame','bytedance-mini-game'].map(replay);
for(const r of results)assert.deepEqual(r.outcome,{tier:2,identity:true,focused:true,window:8,duplicate:false,expired:true,cooldowns:[112,47]});
fs.writeFileSync(path.join(dir,'qa/export-replay.json'),JSON.stringify(results,null,2)+'\n');
console.log('PASS',results.map(r=>r.target),results[0].outcome);
