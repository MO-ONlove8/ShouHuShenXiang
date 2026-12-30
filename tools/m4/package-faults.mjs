// Node 24, from project root: node tools/m4/package-faults.mjs
// Defaults to M4-09. M2_DELIVERY=m406 runs the original 20 cases, --baseline reproduces M4-04 stalls.
// Load unmodified game.js and SystemJS gameplay modules in one VM per case.
// All time, platform callbacks, Cocos I/O, storage and presentation are simulated.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {setImmediate as flush} from 'node:timers/promises';
import delivery from '../m2/delivery.cjs';

const root=path.resolve(import.meta.dirname,'../..');
const formal=process.argv.includes('--formal');
const version=process.argv.includes('--baseline')?'m404':formal?'m506wx':delivery.version;
if(formal)assert.equal(version,'m506wx','Use --formal without --baseline');
assert.ok(['m404','m406','m408','m409','m410','m411','m412','m414','m502',...(formal?['m506wx']:[])].includes(version),'Unsupported fault-test build '+version);
const baseline=version==='m404',chapters=formal||(!baseline&&delivery.compact);
const trial=formal||process.argv.includes('--preload');
if(trial&&!formal)assert.equal(version,'m502','Use default compact harness for M505WX-preload');
const packages=formal?'production/local/m506wx':trial?'production/local/m505wx-preload':'production/technical/'+(baseline?'m404-2026-12-19':delivery.folder)+'/packages';
const trialEvidence = formal?'m506wx':process.env.M505WX_RECHECK==='1' ? 'm505wx-local-recheck' : 'm505wx-preload';
const file=path.join(root,'production/qa/evidence',trial?trialEvidence:chapters&&version!=='m408'?delivery.folder:'m408-2026-12-19',
    baseline?'package-faults-baseline.json':chapters?'package-faults.json':'package-faults-m406.json');
const clockStart=Date.parse('2026-12-19T09:00:00+08:00');
const pending='正在准备战场…',failed=trial?'战场加载失败，未扣体力。点上方按钮重试':'战场加载失败，请再点一次开战';
const slot='tide.campaign.m3.v1';

function readBuild(target,legacy=false){
    const dir=path.join(root,legacy?'production/technical/m406-2026-12-19/packages':packages,target),hashes={},scripts={};
    function read(name){
        const bytes=fs.readFileSync(path.join(dir,name));
        hashes[name]=createHash('sha256').update(bytes).digest('hex');
        return bytes.toString();
    }
    for(const name of ['game.js','src/system.bundle.js','src/import-map.js','src/chunks/bundle.js','assets/main/index.js'])
        scripts[name]=new vm.Script(read(name),{filename:name});
    if(legacy)return {scripts,hashes};
    const paths={};
    for(const name of ['resources','arena','foes',...(chapters?['chapters']:[])]){
        const rows=Object.values(JSON.parse(read('assets/'+name+'/config.json')).paths);
        paths[name]=new Set(rows.map(row=>row[0]));
    }
    function imported(bundle,key){
        const folder='assets/'+bundle+'/import/';
        const json=fs.readdirSync(path.join(dir,folder),{recursive:true}).filter(name=>name.endsWith('.json'));
        const filename=json.find(name=>fs.readFileSync(path.join(dir,folder,name),'utf8').includes(JSON.stringify(key)));
        assert.ok(filename,'Missing '+key+' in '+bundle);
        return JSON.parse(read(folder+filename.replaceAll('\\','/'))).flat(Infinity).find(item=>item?.[key]);
    }
    const atlas=imported('resources','homeStrips');
    assert.ok(atlas.foeStrips.length);
    if(chapters){
        const strips=['frontLeaders','castLeaders','castField'];
        assert.deepEqual(new Set(atlas.laterStrips),new Set(strips));
        const textures=[...strips,'valley1','valley2','valley3','valley4'].map(name=>name+'/texture');
        assert.deepEqual(new Set([...paths.chapters].filter(key=>key.endsWith('/texture'))),new Set(textures));
        for(const key of textures)for(const name of ['resources','arena','foes'])
            assert.ok(!paths[name].has(key),'Duplicate '+key+' in '+name);
    }
    return {scripts,hashes,paths,atlas,bank:chapters?imported('arena','clips'):null};
}

function sandbox(build,api,trace){
    let time=0,next=0,loading=0,boots=0,throwOnce;
    const timers=new Map(),requests=[],dialogs=[],frames=[];
    const host={
        getSystemInfoSync:()=>({platform:'android',SDKVersion:'3.18.2'}),
        showLoading:()=>loading++,hideLoading:()=>loading--,
        showModal:dialog=>dialogs.push(dialog),
        loadSubpackage(request){
            requests.push(request);
            if(throwOnce===request.name){throwOnce=undefined;throw Error('simulated SDK exception');}
        }
    };
    const stop=new Error('Stop before native environment setup');
    const scope=vm.createContext({
        [api]:host,GameGlobal:{requestAnimationFrame:fn=>frames.push(fn)},exports:{},
        Date:class extends Date{static now(){return clockStart+time;}},
        console:{error:message=>trace.errors.push(String(message)),warn:message=>trace.warnings.push(String(message))},
        setTimeout(fn,ms){const id=++next;timers.set(id,{at:time+ms,fn});return id;},
        clearTimeout:id=>timers.delete(id),
        require(id){assert.equal(id,'./web-adapter');boots++;throw stop;}
    });
    scope.self=scope;
    const run=name=>build.scripts[name].runInContext(scope,{timeout:5000});
    async function advance(ms){
        // Run promise continuations from SDK callbacks before advancing their timers.
        await flush();
        const end=time+ms;
        for(;;){
            const first=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
            if(!first||first[1].at>end)break;
            const [id,job]=first;
            time=job.at;timers.delete(id);job.fn();await flush();
        }
        time=end;await flush();
    }
    async function launch(retry){
        run('game.js');
        if(api==='wx'){assert.equal(requests.length,0);frames.shift()();}
        assert.equal(requests.length,1);
        assert.equal(requests[0].name,'homeResources');
        if(retry){
            await advance(500);
            requests[0].fail('offline');
            assert.equal(loading,0);
            for(let i=0;i<2;i++){
                const dialog=dialogs[i];
                assert.equal(dialog.title,'首页资源加载失败');
                if(trial)assert.equal(dialog.content,'首页资源还没加载好。请检查网络连接，再点“重试”。');
                assert.equal(dialog.confirmText,'重试');
                dialog.success({confirm:true});dialog.success({confirm:true});
                assert.equal(requests.length,i+2);
                requests[i].success();requests[i].fail('late');
                await advance(59999);
                assert.equal(boots,0);assert.equal(loading,1);assert.equal(dialogs.length,i+1);
                if(!i)await advance(1);
            }
        }
        const last=requests.at(-1);
        assert.throws(()=>last.success(),e=>e===stop);
        last.success();last.fail('late');
        assert.equal(boots,1);assert.equal(loading,0);assert.equal(timers.size,0);
        assert.equal(dialogs.length,retry?2:0);
        assert.ok(requests.every(r=>r.name==='homeResources'));
        trace.home={requests:requests.length,dialogs:dialogs.length,creator_starts:boots,elapsed_ms:time};
        requests.length=0;
        assert.equal(typeof scope.__loadArena,'function');
        assert.equal(scope.GameGlobal.__loadArena,scope.__loadArena);
    }
    async function modules(cc){
        run('src/system.bundle.js');run('src/import-map.js');
        const {System}=scope;
        System.warmup({importMap:scope.exports.default,importMapUrl:'src/import-map.js',defaultHandler(url){
            assert.equal(url,'/src/chunks/bundle.js');
            run('src/chunks/bundle.js');
        }});
        System.set(System.resolve('cc'),cc);
        await System.import('./src/chunks/bundle.js');
        run('assets/main/index.js');
        return Promise.all(['Battle','Landing','ChoiceVideo','LocalGame',...(chapters?['BattleSound']:[])].map(name=>
            System.import('chunks:///_virtual/'+name+'.ts')));
    }
    return {launch,modules,advance,requests,timers,hasTitle:build.paths?.resources.has('title/texture'),throwNext:name=>{throwOnce=name;}};
}

// Deliver only resources in the actual export tables. Track retained references
// and retried texture keys without decoding images or invoking the renderer.
function assets(build,trace){
    const reads=new Map(),added=new Map(),faults=[],delayed=[];
    let released=0;
    function deliver(key,done,value){
        if(faults[0]?.key!==key)return done(null,value);
        const fault=faults.shift();
        if(fault.shared){
            // Model one underlying job retaining each callback for the same key.
            // All waiters later receive the identical asset or bundle instance.
            fault.shared.value??=value;
            fault.shared.callbacks.push(done);
        }else if(fault.hold){
            delayed.push({success:()=>done(null,value),fail:()=>done(Error('late '+key))});
        }else done(Error('simulated failure '+key));
    }
    const bundle=name=>({load(key,type,done){
        assert.ok(build.paths[name].has(key),name+' missing '+key);
        reads.set(key,(reads.get(key)??0)+1);
        let refs=0;
        deliver(key,done,{json:structuredClone(key==='play_ui'?build.atlas:key==='audio_bank'?build.bank:null),width:390,height:844,
            addRef(){refs++;added.set(key,(added.get(key)??0)+1);},
            decRef(){assert.ok(refs>0,'Unbalanced release '+key);refs--;released++;}});
    }});
    const cc={
        cclegacy:{_RF:{push(){},pop(){}}},Color:class{},Rect:class{},Size:class{},Vec2:class{},
        Node:class{addChild(){} destroy(){} addComponent(Type){return new Type();}},
        AudioSource:class{stop(){}},SpriteFrame:class{reset({texture}){this.texture=texture;} destroy(){}},
        input:{off(){}},Input:{EventType:{}},resources:bundle('resources'),
        assetManager:{loadBundle(name,done){
            trace.bundles.push(name);
            deliver(name,done,bundle(name));
        }}
    };
    const sum=map=>[...map.values()].reduce((a,b)=>a+b,0);
    function counters(){
        return {reads:sum(reads),bundles:trace.bundles.length,adds:sum(added),releases:released};
    }
    function assertLoaded(includeChapters=false){
        for(const [name,paths] of Object.entries(build.paths))
            for(const key of paths)if(key.endsWith('/texture'))
                assert.equal(reads.has(key),name!=='chapters'||includeChapters,'Unexpected texture state '+name+'/'+key);
        if(chapters){
            assert.equal(trace.bundles.includes('chapters'),includeChapters);
            const audio=['audio_bank','soundtrack',...Object.keys(build.bank.clips).map(name=>'sfx/'+name)];
            for(const key of audio)assert.equal(reads.get(key),1,'Audio must load exactly once '+key);
            trace.audio_assets_once=audio.length;
            trace.chapter_reads=Object.fromEntries([...reads].filter(([key])=>build.paths.chapters.has(key)));
        }
        for(const key of reads.keys())assert.equal(added.get(key),1,'Unexpected retain count '+key);
        trace.repeat_reads=Object.fromEntries([...reads].filter(([,n])=>n>1));
    }
    function checkDisposed(){
        trace.resources=counters();
        assert.equal(trace.resources.adds,released,'All retained resources must be released');
    }
    return {cc,faults,assertLoaded,delayed,counters,checkDisposed};
}

function storageFor(disk){
    return {get length(){return disk.size;},key:i=>[...disk.keys()][i]??null,
        getItem:key=>disk.get(key)??null,setItem:(key,value)=>disk.set(key,value)};
}

async function scene(host,cc,trace,initialDisk){
    const [{Battle},{Landing},{ChoiceVideo},{LocalGame},audio]=await host.modules(cc);
    const disk=new Map(initialDisk),storage=storageFor(disk);
    const video=new ChoiceVideo(true),game=new LocalGame(storage,37,video);
    await game.connect();
    assert.ok(!game.online&&!game.warning);
    const b=new Battle(new cc.Node());
    const withTitle=trial && !!host.hasTitle;
    await b.art.open(withTitle);
    if(withTitle){
        assert.ok(b.art.sheets.title);
        b.art.releaseTitle();
        assert.ok(!b.art.sheets.title);
    }
    assert.ok(b.art.deferred);
    const ready=new Landing(null,b.art,game,(op,payload)=>b.send(op,payload),video);
    ready.notice={};ready.render=()=>{ready.notice={};};
    Object.assign(b,{
        ready,local:game,video,frame:game.engine.frame(),width:390,screenH:844,
        guide:{hide(){}},hud:{drag(){},show(){},focus(){},toast(){}},
        shop:{hide(){}},shelf:{hide(){}},panels:{show(){}},
        combat:{layout(){},reset(){},show(){}},syncGuide(){},syncAudio(){},
        ...(audio?{sound:new audio.BattleSound(new cc.Node())}:{loadAudio(){}})
    });
    const spend=game.profile.spend.bind(game.profile),handle=game.handle.bind(game);
    game.profile.spend=(...args)=>{trace.debits++;return spend(...args);};
    game.handle=(op,...args)=>{if(op==='start')trace.starts++;return handle(op,...args);};
    function status(){
        const saved=JSON.parse(disk.get(slot+'.'+disk.get(slot))).profile;
        assert.equal(saved.energy,game.profile.energy);
        assert.equal(saved.active?.runId,game.profile.active?.runId);
        assert.equal(saved.stage,game.profile.stage);
        assert.equal(saved.active?.stage,game.profile.active?.stage);
        return [b.frame.phase,trace.starts,trace.debits,saved.energy];
    }
    function lobby(message,expected=['lobby',0,0,30]){
        assert.deepEqual(status(),expected);
        if(message){
            assert.equal(ready.notice.string,message);
            assert.equal(b.startRequested,message===pending);
            trace.notices.push(message);
        }
    }
    function start(expected){
        assert.equal(b.frame.phase,'lobby');
        b.send('start');
        if(b.frame.phase==='lobby'){
            b.send('start');b.send('start');
            lobby(pending,expected);
        }
    }
    return {b,status,lobby,start};
}

// Send a stale success twice, then a stale failure, and check that neither
// retained assets nor reads nor the current watchdog changed.
async function ignoreLate(host,io,callbacks){
    const before=io.counters(),timers=[...host.timers.keys()];
    for(const cb of callbacks){
        cb.success();cb.success();cb.fail();
        await flush();
        assert.deepEqual(io.counters(),before,'Stale callback changed resource ownership or read counts');
        assert.deepEqual([...host.timers.keys()],timers,'Stale callback affected active timeout');
    }
}

async function creatorTimeout(host,io,game,trace,key){
    const {b,lobby,status,start}=game;
    trace.held_callback=key;
    trace.deadline_checks=[];
    // Move off the SDK start time. The Creator deadline begins after download.
    await host.advance(500);
    for(const req of host.requests)req.success();
    await flush();
    for(let attempt=1;attempt<=3;attempt++){
        if(attempt>1){
            io.faults.push({key,hold:true});
            start();await flush();
        }
        assert.equal(io.delayed.length,attempt,'A new Creator request must be made on retry');
        assert.deepEqual(host.requests.map(req=>req.name),['arena','foes'],'Mounted SDK packs must be reused');
        assert.equal(trace.bundles.filter(name=>name==='foes').length,1,'Completed sibling must be reused');
        const previous=io.delayed.slice(0,-1);
        await host.advance(1000);
        await ignoreLate(host,io,previous);
        await host.advance(28999);
        lobby(pending);
        assert.ok(b.preparing);
        if(attempt===3){
            // Complete the genuine retry one millisecond before expiry.
            io.delayed.at(-1).success();
            await flush();
            assert.deepEqual(status(),['battle',1,1,25]);
            assert.equal(host.timers.size,0,'Success must cancel the active Creator watchdog');
            await ignoreLate(host,io,io.delayed);
            trace.late_callbacks_ignored=true;
            return true;
        }
        await host.advance(1);
        trace.deadline_checks.push({attempt,pending_at_29999:true,notice_at_30000:b.ready.notice?.string,
            state:status(),preparing:b.preparing});
        if(b.preparing&&b.startRequested){
            // Preserve the failing state, without a background cancellation that
            // could clear the message and make a missing watchdog appear to work.
            await host.advance(150000);
            lobby(pending);
            trace.state=status();
            trace.pending_after_180s=!!(b.startRequested&&b.preparing);
            trace.timers=host.timers.size;
            trace.outcome='STALLED';
            process.exitCode=1;
            return false;
        }
        lobby(failed);
        assert.equal(b.preparing,false);
        assert.equal(host.timers.size,0);
    }
}

async function exercise(build,api,kind,trace){
    const host=sandbox(build,api,trace),io=assets(build,trace);
    await host.launch(kind==='staggered');
    const game=await scene(host,io.cc,trace);
    const {b,start,status,lobby}=game;
    const {advance,requests:r}=host;
    const names=()=>r.map(req=>req.name);
    const late=req=>{req.success();req.success();req.fail('late');};
    const texture='valley/texture';
    lobby();assert.equal(r.length,0);
    if(kind==='engine-retry'){
        host.throwNext('arena');
        io.faults.push({key:'arena'},{key:texture});
    }
    const slow=kind==='bundle-silence'?'arena':kind==='texture-silence'?texture:null;
    if(slow)io.faults.push({key:slow,hold:true});
    start();
    assert.deepEqual(names(),['arena','foes']);
    if(kind==='staggered'){
        // The first retry must not reset the independent 30 s deadline of the other request.
        await advance(1000);r[0].fail('offline');await flush();lobby(failed);
        start();late(r[0]);await advance(28999);lobby(pending);
        await advance(1);lobby(failed);
        start();late(r[1]);await advance(999);lobby(pending);
        assert.deepEqual(names(),['arena','foes','arena','foes']);
        assert.deepEqual(trace.bundles,[]);
        late(r[2]);await advance(29000);lobby(pending);
        assert.deepEqual(trace.bundles,['arena']);
        late(r[3]);
    }else if(kind==='both-timeout'){
        await advance(29999);lobby(pending);
        await advance(1);lobby(failed);
        start();late(r[1]);late(r[0]);
        assert.deepEqual(names(),['arena','foes','arena','foes']);
        b.suspend(true);late(r[3]);late(r[2]);await flush();
        b.suspend(false);lobby();assert.ok(b.arenaReady);
        start();
    }else if(kind==='engine-retry'){
        // First SDK call throws. The sibling finishes, then fail a bundle and one texture.
        late(r[1]);await flush();lobby(failed);
        start();late(r[2]);await flush();lobby(failed);
        start();await flush();lobby(failed);
        start();await flush();
        assert.deepEqual(names(),['arena','foes','arena']);
        assert.deepEqual(trace.bundles,['foes','arena','arena','arena']);
    }else{
        if(!await creatorTimeout(host,io,game,trace,slow)){
            trace.requests=names();
            b.dispose();io.checkDisposed();
            return;
        }
    }
    await flush();
    assert.deepEqual(status(),['battle',1,1,25]);
    assert.equal(host.timers.size,0,'A completed attempt left a timer behind');
    for(const req of r)late(req);
    await advance(60000);
    trace.requests=names();
    assert.deepEqual(status(),['battle',1,1,25]);
    assert.equal(host.timers.size,0);
    assert.equal(io.faults.length,0);
    io.assertLoaded();
    assert.deepEqual(trace.repeat_reads,kind==='engine-retry'?{[texture]:2}:slow===texture?{[texture]:3}:{});
    assert.ok(b.send('summon').accepted);
    assert.equal(b.frame.roster.units.length,1);
    trace.state=status();
    b.dispose();
    await ignoreLate(host,io,io.delayed);
    io.checkDisposed();
    trace.outcome='PASS';
}

async function exerciseExtension(build,api,kind,trace){
    const host=sandbox(build,api,trace),io=assets(build,trace);
    await host.launch(false);
    const {b,start,lobby,status}=await scene(host,io.cc,trace);
    const key=kind.endsWith('bundle')?'arena':'valley/texture';
    const shared={callbacks:[]},coalesced=kind.startsWith('coalesced-');
    const sdk=kind==='dispose-sdk';
    if(!sdk)io.faults.push(coalesced?{key,shared}:{key,hold:true});
    start();
    trace.requests=host.requests.map(req=>req.name);
    assert.deepEqual(trace.requests,['arena','foes']);
    if(!sdk)for(const req of host.requests)req.success();
    await flush();
    assert.equal(io.faults.length,0);
    if(coalesced){
        trace.shared_key=key;
        trace.deadline_checks=[];
        for(let attempt=1;attempt<=3;attempt++){
            if(attempt>1){
                io.faults.push({key,shared});
                start();await flush();
            }
            assert.equal(shared.callbacks.length,attempt,'Retry must attach a new callback');
            assert.equal(host.requests.length,2);
            assert.equal(trace.bundles.filter(n=>n==='foes').length,1);
            await host.advance(29999);lobby(pending);
            if(attempt===3)break;
            await host.advance(1);lobby(failed);
            assert.equal(b.preparing,false);
            assert.equal(host.timers.size,0);
            trace.deadline_checks.push({attempt,elapsed_ms:30000,state:status(),notice:b.ready.notice.string});
        }
        // One broadcast. Inspect each synchronous delivery, including the two
        // expired waiters, before any promise continuations can run.
        const before=io.counters(),timers=[...host.timers.keys()];
        assert.equal(timers.length,1);
        for(const [index,done] of shared.callbacks.entries()){
            done(null,shared.value);
            if(index<2){
                assert.deepEqual(io.counters(),before);
                assert.deepEqual([...host.timers.keys()],timers);
            }
        }
        await flush();
        trace.broadcast_receivers=shared.callbacks.length;
        trace.state=status();
        assert.deepEqual(trace.state,['battle',1,1,25]);
        assert.equal(host.timers.size,0);
        assert.equal(host.requests.length,2);
        io.assertLoaded();
        assert.deepEqual(trace.repeat_reads,key==='arena'?{}:{[key]:3});
        b.dispose();io.checkDisposed();
    }else{
        // Destroy one millisecond before expiry. Neither a timer firing nor an
        // eventual host callback may be needed to release the scene.
        await host.advance(29999);lobby(pending);
        assert.equal(io.delayed.length,sdk?0:1);
        trace.waiting_for=sdk?'SDK downloads':key;
        trace.timers_before_dispose=host.timers.size;
        assert.equal(trace.timers_before_dispose,sdk?2:1);
        b.dispose();await flush();
        assert.equal(host.timers.size,0);
        io.checkDisposed();
        assert.equal(Object.keys(b.art.sheets).length,0);
        await ignoreLate(host,io,[...host.requests,...io.delayed]);
        await host.advance(60000);
        trace.state=status();
        assert.deepEqual(trace.state,['lobby',0,0,30]);
        assert.equal(b.arenaReady,false);
        assert.deepEqual(io.counters(),trace.resources);
        assert.equal(Object.keys(b.art.sheets).length,0);
        assert.equal(host.requests.length,2);
        trace.late_callbacks_ignored=true;
    }
    trace.timers_after_dispose=host.timers.size;
    assert.equal(trace.timers_after_dispose,0);
    trace.outcome='PASS';
}

// Seed only the unlock. Use the game's own selection and local save writer.
function selectSecondStage(game){
    game.profile.passed=1;
    assert.ok(game.handle('selectStage',{stage:2}).accepted);
    assert.equal(game.profile.stage,2);
    assert.ok(!game.warning);
}

async function legacySave(target,api){
    const build=readBuild(target,true),trace={warnings:[],errors:[],bundles:[]};
    const host=sandbox(build,api,trace),disk=new Map();
    await host.launch(false);
    const [,,{ChoiceVideo},{LocalGame}]=await host.modules(assets(build,trace).cc);
    const game=new LocalGame(storageFor(disk),37,new ChoiceVideo(true));
    await game.connect();
    assert.ok(!game.online&&!game.warning);
    selectSecondStage(game);
    game.dispose();
    assert.equal(host.timers.size,0);
    return {disk,hashes:build.hashes};
}

async function exerciseChapters(build,api,kind,trace,disk){
    const warm=kind==='stage-one-next';
    const host=sandbox(build,api,trace),io=assets(build,trace);
    await host.launch(false);
    const {b,start,lobby,status}=await scene(host,io.cc,trace,warm?undefined:disk);
    const {advance,requests:r}=host;
    const names=()=>r.map(req=>req.name);
    const packs=['arena','foes','chapters'];
    const texture='valley4/texture';
    lobby();
    assert.deepEqual(names(),[]);
    assert.deepEqual(trace.bundles,[]);
    if(warm){
        start();
        assert.deepEqual(names(),['arena','foes']);
        r[0].success();r[1].success();await flush();
        assert.deepEqual(status(),['battle',1,1,25]);
        assert.equal(b.frame.stage,1);
        io.assertLoaded(false);
        assert.deepEqual(trace.repeat_reads,{});
        trace.stage_one={state:status(),requests:names(),chapter_reads:trace.chapter_reads,audio_assets_once:trace.audio_assets_once};
        assert.ok(b.send('pause').accepted);
        assert.ok(b.send('abandon').accepted);
        selectSecondStage(b.local);
    }
    const before=warm?['lobby',1,1,25]:['lobby',0,0,30];
    const after=warm?['battle',2,2,20]:['battle',1,1,25];
    const retry=()=>start(before);
    const checkFailed=()=>{
        lobby(failed,before);
        assert.ok(!b.preparing&&b.art.needsLater(2));
        assert.equal(b.local.profile.active?.runId,undefined);
    };
    async function expire(elapsed=0){
        await advance(29999-elapsed);lobby(pending,before);
        await advance(1);checkFailed();
        assert.equal(host.timers.size,0);
        trace.deadline={pending_at_29999:true,failed_at_30000:true,state:status()};
    }
    trace.before_stage_two=status();
    assert.deepEqual(trace.before_stage_two,before);
    assert.equal(b.local.profile.stage,2);
    assert.ok(b.art.needsLater(2));
    retry();
    assert.deepEqual(names(),packs);
    if(warm){
        // A failed append must not bypass the retry gate just because arenaReady is true.
        r[2].fail('offline');await flush();checkFailed();
        retry();
        assert.deepEqual(names(),[...packs,'chapters']);
        await ignoreLate(host,io,[r[2]]);lobby(pending,before);
        r[3].success();
    }else if(kind==='stage-two-save'){
        r[2].success();r[0].success();await flush();lobby(pending,before);
        r[1].success();
    }else if(kind==='chapter-sdk-silence'){
        // Common pack fails first. An explicit retry shares the pending chapters
        // download and cannot extend its original deadline.
        await advance(500);r[0].fail('offline');r[1].success();await flush();checkFailed();
        retry();
        assert.deepEqual(names(),[...packs,'arena']);
        r[3].success();await expire(500);
        retry();
        assert.deepEqual(names(),[...packs,'arena','chapters']);
        await ignoreLate(host,io,[r[0],r[2]]);lobby(pending,before);
        r[4].success();
    }else{
        const key=kind==='chapter-bundle-silence'?'chapters':texture;
        trace.held_callback=key;
        io.faults.push({key});
        for(const req of r)req.success();
        await flush();checkFailed();
        io.faults.push({key,hold:true});
        retry();await expire();
        io.faults.push({key,hold:true});
        retry();await flush();
        assert.equal(io.delayed.length,2);
        await ignoreLate(host,io,[io.delayed[0]]);
        await advance(29999);lobby(pending,before);
        io.delayed[1].success();
        assert.deepEqual(names(),packs);
    }
    await flush();
    assert.deepEqual(status(),after);
    assert.equal(b.frame.stage,2);
    assert.equal(b.local.profile.active.stage,2);
    assert.equal(b.art.needsLater(2),false);
    assert.equal(io.faults.length,0);
    assert.equal(host.timers.size,0);
    await ignoreLate(host,io,[...r,...io.delayed]);
    await advance(60000);
    trace.requests=names();
    for(const pack of packs)assert.equal(trace.bundles.filter(n=>n===pack).length,
        pack==='chapters'&&trace.held_callback?3:1,'Unexpected loadBundle count '+pack);
    io.assertLoaded(true);
    assert.deepEqual(trace.repeat_reads,trace.held_callback===texture?{[texture]:3}:{});
    assert.ok(b.send('summon').accepted);
    assert.equal(b.frame.roster.units.length,1);
    trace.state=status();
    assert.deepEqual(trace.state,after);
    b.dispose();await ignoreLate(host,io,[...r,...io.delayed]);io.checkDisposed();
    assert.equal(host.timers.size,0);
    trace.outcome='PASS';
}

// M505WX: run the exported update, loader and debit paths together. No renderer.
async function exercisePrefetch(build,api,kind,trace){
    const host=sandbox(build,api,trace),io=assets(build,trace);
    await host.launch(false);
    const {b,start,status,lobby}=await scene(host,io.cc,trace);
    b.resize=()=>false;
    b.ready.animate=()=>{};
    const r=host.requests;
    const jobs=()=>r.map(req=>req.name);
    b.title={};b.update(1);b.title=undefined;
    b.enterGuard=.32;b.update(.16);
    b.suspended=true;b.update(1);b.suspended=false;
    b.ready.modal='records';b.update(.2);b.ready.modal='';
    b.ready.training=true;b.update(.1);b.ready.training=false;
    assert.deepEqual(jobs(),[]);
    b.update(.01);b.update(.01);lobby();
    assert.deepEqual(jobs(),['arena','foes']);
    const before=b.ready.notice.string;
    if(kind==='preload-dispose'){
        b.dispose();assert.equal(host.timers.size,0);
        await ignoreLate(host,io,r);await host.advance(30001);
        assert.deepEqual(trace.bundles,[]);
    }else{
        r[0].success();
        if(kind==='preload-offline')r[1].success();
        if(kind==='preload-retry')r[1].fail('silent');
        if(kind==='preload-timeout')await host.advance(30000);
        if(kind==='preload-stage-change')selectSecondStage(b.local);
        b.update(.01);await flush();
        assert.equal(b.ready.notice.string,before);
        assert.equal(trace.warnings.length,0);
        assert.deepEqual(trace.bundles,[]);
        assert.deepEqual(jobs(),['arena','foes']);
        lobby();
        start();await flush();
        if(kind==='preload-offline'){
            // No fresh host request can succeed. Both packs were mounted already.
            assert.deepEqual(jobs(),['arena','foes']);
        }else if(kind==='preload-stage-change'){
            assert.deepEqual(jobs(),['arena','foes','chapters']);
            r[1].success();await flush();lobby(pending);
            r[2].success();
        }else{
            assert.deepEqual(jobs(),['arena','foes','foes']);
            await ignoreLate(host,io,[r[1]]);lobby(pending);
            r[2].success();
        }
        await flush();
        assert.deepEqual(status(),['battle',1,1,25]);
        assert.equal(host.timers.size,0);
        io.assertLoaded(kind==='preload-stage-change');
        b.dispose();
    }
    io.checkDisposed();
    trace.requests=jobs();trace.state=status();trace.outcome='PASS';
}

const report={packages,simulated:['clock','SDK I/O','Cocos resource callbacks','rendering','storage'],
    deadlines_ms:{home_sdk:60000,each_battle_sdk:30000,creator:30000},
    state_fields:['phase','start_commands','debit_calls','saved_energy'],targets:[]};
const original=['staggered','both-timeout','engine-retry','bundle-silence','texture-silence'];
const extra=['coalesced-bundle','coalesced-texture','dispose-sdk','dispose-bundle','dispose-texture'];
const later=['stage-one-next','stage-two-save','chapter-sdk-silence','chapter-bundle-silence','chapter-texture-silence'];
const prefetch=trial?['preload-offline','preload-retry','preload-timeout','preload-stage-change','preload-dispose']:[];
for(const [target,api] of [['wechatgame','wx'],['bytedance-mini-game','tt']]){
    if(trial&&api!=='wx')continue;
    const build=readBuild(target),cases=[],extensions=[],chapter_cases=[];
    const legacy=chapters?await legacySave(target,api):undefined;
    report.targets.push({target,hashes:build.hashes,cases,...(baseline?{}:{extensions}),
        ...(legacy?{legacy_script_hashes:legacy.hashes,chapter_cases}:{})});
    for(const kind of baseline?original:[...original,...extra,...(chapters?later:[]),...prefetch]){
        const trace={kind,errors:[],warnings:[],notices:[],bundles:[],starts:0,debits:0};
        const extension=extra.includes(kind),chapter=later.includes(kind);
        (chapter?chapter_cases:extension?extensions:cases).push(trace);
        try{
            if(prefetch.includes(kind))await exercisePrefetch(build,api,kind,trace);
            else if(chapter)await exerciseChapters(build,api,kind,trace,legacy.disk);
            else await (extension?exerciseExtension:exercise)(build,api,kind,trace);
            console.log(target,kind,trace.outcome,trace.state);
        }catch(error){
            trace.outcome='FAIL';trace.reason=error.message;
            console.error(target,kind,error);
            process.exitCode=1;
        }
    }
}
const summarize=field=>report.targets.flatMap(t=>t[field]).reduce((counts,{outcome})=>{
    counts[outcome]=(counts[outcome]??0)+1;
    return counts;
},{});
report.outcomes=summarize('cases');
if(!baseline){
    report.extension_outcomes=summarize('extensions');
    report.extension_scope='Same-key callback coalescing is simulated. Attaching a callback does not prove a new network request.';
}
if(chapters){
    report.chapter_outcomes=summarize('chapter_cases');
    report.chapter_scope='Stage 1 unlock is synthetic. Cold stage 2 uses saves written by each M4-06 export. Audio asset reads are checked without playback.';
}
fs.mkdirSync(path.dirname(file),{recursive:true});
fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
