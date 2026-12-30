// Node 24. Run from the project root with an optional exported packages/ directory.
// --upgrade loads actual M4-02 local save bytes in isolated maps.
// For historical packages, add --first-write to exercise the lost-first-acknowledgement gate too.
// Real Creator 3.8.8 gameplay and storage modules. The SDK, clock and renderer are simulated.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {isMainThread,Worker,workerData,parentPort} from 'node:worker_threads';
import {play} from '../../tests/m3/campaign-smoke.mjs';
import delivery from '../m2/delivery.cjs';

const root=path.resolve(import.meta.dirname,'../..');
const selected=process.argv.slice(2).find(arg=>!arg.startsWith('--'));
const packages=path.resolve(selected??path.join(delivery.directory,'packages'));
const current=delivery.localOnly&&packages===path.join(delivery.directory,'packages');
const upgrading=process.argv.includes('--upgrade');
const previous=path.join(root,'production/technical/m402-2026-12-19/packages');
const evidence=path.join(root,'production/qa/evidence/m4-local-restart');
const saveKey='tide.campaign.m3.v1';
const beforeReset='2026-12-19T05:59:59+08:00';
const afterReset='2026-12-19T06:00:00+08:00';

// As in tools/m2/export-replay.cjs, execute only the gameplay subset of the SystemJS graph.
function registerGame(cc){
    const registry=new Map(),cache=new Map();
    const System={register(id,deps,declare){
        if(Array.isArray(id)){assert.equal(id.length,0);deps(()=>{},{}).execute();return;}
        registry.set(id,{deps,declare});
    }};
    function load(name){
        if(name==='cc')return cc??{cclegacy:{_RF:{push(){},pop(){}}}};
        const id='chunks:///_virtual/'+name.replace(/^\.\//,'');
        if(cache.has(id))return cache.get(id);
        const exports={};
        cache.set(id,exports);
        const {deps,declare}=registry.get(id);
        const body=declare((key,value)=>typeof key==='string'?(exports[key]=value):Object.assign(exports,key),{id});
        deps.forEach((dep,i)=>body.setters[i](load(dep)));
        body.execute();
        return exports;
    }
    return {System,load};
}

function readScripts(target,folder){
    const hashes={};
    function read(file){
        const bytes=fs.readFileSync(path.join(folder,target,file));
        hashes[file]=createHash('sha256').update(bytes).digest('hex');
        return bytes.toString();
    }
    const script=file=>new vm.Script(read(file),{filename:file});
    const adapter=read('web-adapter.js');
    // Only mount Creator's emitted localStorage factory. Fail if the adapter shape changes.
    const getter=adapter.indexOf('getStorageInfoSync');
    const start=adapter.lastIndexOf('[function(',getter)+1;
    const end=adapter.indexOf(',{}]',getter);
    assert.ok(start>0&&end>getter&&end-start<2048,'Missing Creator storage adapter');
    const storage=new vm.Script('('+adapter.slice(start,end)+')(null,null,adapterExports)',{filename:'storage.js'});
    return {storage,entry:script('game.js'),bundle:script('src/chunks/bundle.js'),main:script('assets/main/index.js'),hashes};
}

// Pass a simulated Creator namespace to boot(time,{cc}) to access the same scene modules as the game.
export function device(target,api,folder=packages){
    const scripts=readScripts(target,folder);
    const disk=new Map(),calls=[];
    let launches=0,denyWrites=false;
    const deny=name=>function(){calls.push(name);throw Error('Unexpected '+name);};
    async function boot(time=beforeReset,{damaged=false,loseFirstAck=false,cc,clock,sceneHost}={}){
        // Only serialized disk bytes outlive the VM. Never persist the previous Game instance.
        launches++;
        const testingFirstWrite=loseFirstAck;
        const {System,load}=registerGame(cc);
        const loads=[];
        const host={
            ...sceneHost,
            getSystemInfoSync:()=>({platform:'ios',SDKVersion:'3.18.2'}),
            loadSubpackage:request=>loads.push(request),
            getStorageSync:key=>disk.get(key)??'',
            getStorageInfoSync:()=>({keys:[...disk.keys()]}),
            setStorageSync(key,value){
                if(denyWrites)throw Error('quota');
                disk.set(key,value);
                if(loseFirstAck&&key===saveKey+'.a'){
                    loseFirstAck=false;
                    throw Error('lost first acknowledgement');
                }
            },
            login:deny('login'),request:deny('request'),connectSocket:deny('connectSocket'),
            uploadFile:deny('uploadFile'),downloadFile:deny('downloadFile'),createRewardedVideoAd:deny('ad'),
            cloud:{init:deny('cloud.init'),callFunction:deny('cloud.callFunction')}
        };
        const reached=new Error('Creator starts');
        const scope=vm.createContext({
            [api]:host,GameGlobal:{},System,adapterExports:{},setTimeout:()=>1,clearTimeout(){},
            require(id){assert.equal(id,'./web-adapter');throw reached;},
            fetch:deny('fetch'),XMLHttpRequest:deny('xhr'),WebSocket:deny('websocket')
        });
        const run=script=>script.runInContext(scope,{timeout:5000});
        // Optional clock belongs to this VM only. Never touch the host or system clock.
        if(clock){
            assert.equal(typeof clock,'function');
            assert.ok(Number.isSafeInteger(clock()));
            scope.testClock=clock;
            vm.runInContext('Date.now=()=>testClock()',scope);
        }else vm.runInContext('Date.now=()=>'+Date.parse(time),scope);
        run(scripts.entry);
        assert.equal(loads.length,1);
        assert.equal(loads[0].name,'homeResources');
        assert.throws(()=>loads[0].success(),e=>e===reached);
        assert.ok(!scope.__m3Service&&!scope.GameGlobal.__m3Service,'Unexpected account entry');
        run(scripts.storage);
        run(scripts.bundle);
        run(scripts.main);
        const {ChoiceVideo}=load('ChoiceVideo.ts'),{LocalGame}=load('LocalGame.ts');
        const video=new ChoiceVideo(true);
        for(const key of ['energy','shop','choice','expand'])assert.equal(video.enabled(key),false);
        const game=new LocalGame(scope.adapterExports.default,37,video);
        assert.equal(game.online,false);
        await game.connect();
        assert.equal(game.engine.frame().phase,'lobby');
        if(loseFirstAck)assert.fail('First write fault not exercised');
        if(testingFirstWrite)return game;
        game.sync(true);
        game.poll();
        if(damaged)assert.match(game.warning,/临时试玩/);
        else assert.equal(game.warning,'');
        return cc?{game,video,load}:game;
    }
    return {boot,disk,refuseWrites:value=>{denyWrites=value;},results(){
        assert.deepEqual(calls,[]);
        return {target,hashes:scripts.hashes,launches,calls};
    }};
}

function send(game,op,args){
    const result=game.handle(op,args);
    assert.ok(result.accepted,op+' '+result.reason);
    return result.frame;
}
function clearStage(game){
    send(game,'start');
    const engine=game.engine;
    for(let step=0;step<800&&!engine.battle.session.result;step++){
        play({frame:()=>engine.frame(),handle:(op,args)=>game.handle(op,args)});
        engine.advance(.75);
    }
    const end=engine.frame();
    assert.equal(end.result?.outcome,'victory');
    game.complete(end);
    return engine.market.frame(game.now()).offer;
}
function progress(game){
    const {passed,stage,energy,balance,preference,pendingCount,active}=game.profile;
    const {inventory}=game.engine.market.snapshot().shop;
    return {passed,stage,energy,balance,preference,pendingCount,active:!!active,items:Object.values(inventory).flat()};
}

async function check(target,api){
    const {boot,disk,refuseWrites,results}=device(target,api);
    let game=await boot();
    assert.equal(game.profile.energy,30);
    send(game,'favor',{god:'thunder'});
    const offer=clearStage(game),itemId=offer.counter[0];
    send(game,'shop',{op:'claim',offerId:offer.id,itemId});
    const first={passed:1,stage:2,energy:25,balance:0,preference:'thunder',pendingCount:1,active:false,items:[itemId]};
    game=await boot();
    assert.deepEqual(progress(game),first);
    send(game,'claimChest',{stage:1});
    game=await boot();
    assert.equal(game.handle('claimChest',{stage:1}).accepted,false);
    const paid={...first,balance:50,pendingCount:0};
    assert.deepEqual(progress(game),paid);
    const stageTwo=new Map(disk);

    // Kill mid-battle, without a visibility event. Abandon once and retain the debit.
    send(game,'start');
    assert.equal(game.profile.energy,20);
    game=await boot();
    const abandoned={...paid,energy:20};
    assert.deepEqual(progress(game),abandoned);
    assert.deepEqual(progress(await boot()),abandoned);

    // A failed write must preserve the committed bytes. Foregrounding retries it.
    const prior=new Map(disk);
    refuseWrites(true);
    send(game,'favor',{god:'fire'});
    assert.match(game.warning,/保存失败/);
    assert.deepEqual(disk,prior);
    refuseWrites(false);
    game.sync(true);
    assert.equal(game.warning,'');
    assert.deepEqual(progress(await boot()),{...abandoned,preference:'fire'});
    const valid=new Map(disk);
    for(const badKey of [saveKey,saveKey+'.'+disk.get(saveKey)]){
        disk.set(badKey,'?');
        const corrupt=new Map(disk);
        const temporary=await boot(beforeReset,{damaged:true});
        temporary.handle('favor',{god:'ice'});
        assert.deepEqual(disk,corrupt);
        disk.set(badKey,valid.get(badKey));
    }

    // Beijing 06:00 clears daily inventory only. A recharge tick still needs six full minutes.
    const reset={...abandoned,preference:'fire',items:[]};
    assert.deepEqual(progress(await boot(afterReset)),reset);
    assert.deepEqual(progress(await boot('2026-12-19T06:05:59+08:00')),{...reset,energy:21});
    game=await boot('2027-01-01T00:00:00+08:00');
    assert.equal(game.profile.maintenance,true);
    assert.equal(game.handle('start').accepted,false);
    const newSeason=await boot('2027-01-01T06:00:00+08:00');
    assert.equal(newSeason.profile.maintenance,false);
    const saved=newSeason.profile.snapshot();
    assert.equal(saved.season,'2027-01');
    assert.equal(saved.archive.length,1);
    assert.equal(saved.archive[0].balance,50);
    assert.equal(saved.balance,0);
    const replay=(await boot('2027-01-01T06:00:00+08:00')).profile.snapshot();
    // Objects from different VMs have different prototypes, compare persisted values.
    assert.deepEqual(structuredClone(replay),structuredClone(saved));

    // Separate branch from the real first clear. No balance, damage, or progression edits.
    // Enter on the next daily reset so the first reward item does not affect the second fight.
    const branch=device(target,api);
    for(const [key,value] of stageTwo)branch.disk.set(key,value);
    const second=await branch.boot(afterReset);
    assert.deepEqual(progress(second),{...paid,items:[]});
    assert.equal(second.handle('train',{god:'thunder'}).accepted,false);
    clearStage(second);
    const lobby=await branch.boot(afterReset);
    send(lobby,'claimChest',{stage:2});
    assert.equal(lobby.profile.balance,100);
    send(lobby,'train',{god:'thunder'});
    const restored=await branch.boot(afterReset);
    assert.equal(restored.handle('claimChest',{stage:2}).accepted,false);
    assert.equal(restored.handle('train',{god:'thunder'}).accepted,false);
    assert.deepEqual(progress(restored),{...paid,passed:2,stage:3,energy:20,balance:0,items:[]});
    assert.equal(restored.profile.counts.thunder,1);
    const training={...progress(restored),thunder:restored.profile.counts.thunder,launches:branch.results().launches};
    return {...results(),first,paid,abandoned,quotaRetry:true,corruptRecordsProtected:2,reset,season:saved.season,training};
}

async function firstWrite(target,api){
    const {boot,disk,results}=device(target,api);
    const game=await boot(beforeReset,{loseFirstAck:true});
    assert.match(game.warning,/保存失败/);
    assert.equal(disk.has(saveKey),false);
    const candidate=disk.get(saveKey+'.a');
    assert.ok(candidate);
    game.sync(true);
    assert.equal(game.warning,'','Foreground should confirm the original first write');
    assert.equal(disk.get(saveKey),'a');
    assert.equal(disk.get(saveKey+'.a'),candidate);
    send(game,'favor',{god:'ice'});
    assert.equal((await boot()).profile.preference,'ice');
    return results();
}

async function preflight(targets,report,name){
    const gate=[];
    for(const [target,api] of targets){
        try{
            const result=await firstWrite(target,api);
            gate.push({...result,pass:true});
            console.log('PASS',target,'lost first acknowledgement');
        }catch(error){
            gate.push({target,pass:false,reason:error.message});
            console.error('FAIL',target,error.message);
        }
    }
    const details={packages:report.packages,targets:gate};
    fs.writeFileSync(path.join(evidence,name+'-first-write.json'),JSON.stringify(details,null,2)+'\n');
    return gate.every(test=>test.pass);
}

// Keep long-running first and second clears isolated by target, including the storage maps.
async function upgrade(target,api){
    assert.notEqual(packages,previous);
    const old=device(target,api,previous),next=device(target,api);
    const first=await old.boot();
    send(first,'favor',{god:'thunder'});
    const offer=clearStage(first);
    send(first,'shop',{op:'claim',offerId:offer.id,itemId:offer.counter[0]});
    // Chests are claimed in the lobby, never directly from the shop.
    const lobby=await old.boot();
    send(lobby,'claimChest',{stage:1});
    const earned=progress(lobby);
    assert.equal(earned.balance,50);
    assert.equal(earned.stage,2);
    assert.deepEqual(earned.items,[offer.counter[0]]);
    for(const [key,value] of old.disk)next.disk.set(key,value);
    const simulated=saveKey+'.simulation';
    next.disk.set(simulated,'a');
    next.disk.set(simulated+'.a','unrelated simulation');
    const upgraded=await next.boot();
    assert.deepEqual(progress(upgraded),earned);
    assert.equal(upgraded.handle('claimChest',{stage:1}).accepted,false);
    send(upgraded,'favor',{god:'fire'});
    const restored=await next.boot();
    assert.deepEqual(progress(restored),{...earned,preference:'fire'});
    assert.equal(next.disk.get(simulated+'.a'),'unrelated simulation');
    assert.equal(next.disk.get(simulated),'a');
    // An older build must leave a future schema intact, including the backup.
    const active=saveKey+'.'+next.disk.get(saveKey);
    const future=JSON.parse(next.disk.get(active));
    future.version++;
    next.disk.set(active,JSON.stringify(future));
    const before=new Map(next.disk);
    const blocked=await next.boot(beforeReset,{damaged:true});
    blocked.handle('favor',{god:'ice'});
    assert.deepEqual(next.disk,before);
    return {...next.results(),prior:old.results(),earned,restored:progress(restored),futureProtected:true};
}

function runTarget(target){
    return new Promise((resolve,reject)=>{
        const worker=new Worker(new URL(import.meta.url),{workerData:target,argv:upgrading?[packages,'--upgrade']:[packages]});
        worker.once('message',resolve);
        worker.once('error',reject);
        worker.once('exit',code=>reject(Error(target[0]+' exited without evidence, status '+code)));
    });
}
if(import.meta.main&&isMainThread){
    const targets=[['wechatgame','wx'],['bytedance-mini-game','tt']];
    const report={packages:path.relative(root,packages).replaceAll('\\','/'),targets:[]};
    const name=path.basename(path.dirname(packages));
    fs.mkdirSync(evidence,{recursive:true});
    if(!upgrading&&(current||process.argv.includes('--first-write'))){
        if(!await preflight(targets,report,name))process.exit(1);
    }
    report.targets=await Promise.all(targets.map(runTarget));
    fs.writeFileSync(path.join(evidence,name+(upgrading?'-upgrade':'')+'.json'),JSON.stringify(report,null,2)+'\n');
}else if(import.meta.main){
    const result=await (upgrading?upgrade:check)(...workerData);
    if(upgrading)console.log('PASS',result.target,'M4-02 local save upgrade and future version preservation');
    else console.log('PASS',result.target,result.launches+result.training.launches,'simulated boots, no account calls');
    parentPort.postMessage(result);
}
