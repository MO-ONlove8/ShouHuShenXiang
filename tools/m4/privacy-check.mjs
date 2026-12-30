// M4-14. Local package/config, simulated host and isolated Web storage checks.
// Read only the exported packages and our test evidence, never the IDE or player profiles.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import delivery from '../m2/delivery.cjs';
import browser from '../m2/play.cjs';
import {device} from './m4-local-restart.mjs';

assert.ok(['m412','m414','m502'].includes(delivery.version));
const baseline=delivery.version==='m412';
assert.ok(delivery.localOnly);
assert.equal(process.argv.length,2,'This check only accepts the selected local delivery');
const root=path.resolve(import.meta.dirname,'../..');
const packages=path.join(delivery.directory,'packages');
const out=path.join(root,'production/qa/evidence',baseline?'m414-2026-12-19':delivery.folder,'privacy');
const read=(...parts)=>fs.readFileSync(path.join(...parts),'utf8');
const json=(...parts)=>JSON.parse(read(...parts));
const sha=(...parts)=>createHash('sha256').update(fs.readFileSync(path.join(...parts))).digest('hex');
const report=json(packages,'report.json');
const slot='tide.campaign.m3.v1',guide='tide.encounters.v1.'+slot;
const fingerprint=sha(import.meta.dirname,'local-account.ts');
const scopes=['energy','choice','expand','shop'];
const localFiles=['assets/main/index.js','game.js','src/chunks/bundle.js'];
const schema={};
function fields(obj,keys,name){
    const actual=Object.keys(obj).sort();
    assert.deepEqual(actual,keys.split(' ').sort(),name+' unexpected fields');
    schema[name]=actual;
}
function validate(obj){
    fields(obj,'market profile','payload');
    fields(obj.profile,'schema_version version season energy recoveryAt balance counts passed inherited stage serial preference through claimed records archive active','profile');
    const {profile:p,market:m}=obj;
    fields(p.counts,'fire wind water ice thunder','training');
    if(p.active)fields(p.active,'runId stage base season passed version counts preference','active');
    fields(m,'version shop history verifyDue','market');
    fields(m.shop,'version day inventory queue settlements attempts rng','shop');
    fields(m.shop.inventory,'active passive','inventory');
    fields(m.shop.rng,'version algorithm seed state draws','rng');
    assert.ok(!/(?:open_?id|union_?id|session_?key|token|access_?key|authCode|phone|mobile|email|nick_?name|avatar|latitude|longitude|device_?id|adUnitId|secret|password|user_?id|address)/i.test(JSON.stringify(obj)));
}
function storage(disk){
    const head=disk.get(slot);
    assert.ok(['a','b'].includes(head));
    for(const [k,raw] of disk){
        if(k===slot)continue;
        if(k===guide){
            const record=JSON.parse(raw);
            fields(record,'version seen','guide');
            assert.ok(record.version===1&&record.seen.every(id=>/^[a-z0-9_\-]+$/i.test(id)));
            continue;
        }
        assert.ok([slot+'.a',slot+'.b'].includes(k),'unknown storage key');
        const {version,...obj}=JSON.parse(raw);
        assert.equal(version,1);
        validate(obj);
    }
    assert.ok(disk.has(slot+'.'+head));
    return [...disk.keys()].sort();
}
function build(target){
    const manifest=json(delivery.directory,'build',target+'.json');
    assert.equal(manifest.localAccountSha256,fingerprint);
    const settings=json(delivery.directory,'build',target,'src/settings.json');
    assert.equal(settings.assets.server,'');
    assert.deepEqual(settings.assets.remoteBundles,[]);
    const main=read(delivery.directory,'build',target,'assets/main/index.js');
    assert.ok(main.includes('LOCAL_ONLY_BUILD')&&!main.includes('__m3Service'));
    return {localStubSha256:fingerprint,remoteBundles:[],resourceServer:false};
}
async function platform(target,api){
    const dir=path.join(packages,target),cfg=json(dir,'game.json'),prj=json(dir,'project.config.json');
    const pack=report.targets.find(r=>r.target===target),subs=api==='wx'?'subpackages':'subPackages';
    assert.deepEqual(Object.keys(cfg).sort(),['deviceOrientation','networkTimeout',subs,...(api==='tt'?['showStatusBar']:[])].sort());
    assert.deepEqual(cfg[subs].map(x=>x.name),['homeResources','arena','foes','chapters']);
    assert.ok(new RegExp('^'+api+'0+$').test(prj.appid));
    assert.notEqual(prj.setting?.urlCheck,false);
    assert.equal(pack.accountService,null);assert.equal(pack.choiceAdConfigured,false);
    assert.deepEqual(pack.rewardedPlacements,[]);
    const config=build(target);
    const assets=json(dir,'src/settings.json').assets;
    assert.equal(assets.server,'');assert.deepEqual(assets.remoteBundles,[]);
    const entry=read(dir,'game.js'),main=read(dir,'assets/main/index.js');
    assert.ok(entry.includes('})('+api+',"'+api+'","");'));
    assert.ok(main.includes('LOCAL_ONLY_BUILD')&&main.includes('getWindowInfo'));
    // Inspect game-owned scripts separately from generic engine/SDK adapters.
    const forbidden=/__m3Service|__tideTestAds\s*=(?!=)|https?:\/\/|(?:\.|\[['"])(?:authorize|getPrivacySetting|requirePrivacyAuthorize|getUserInfo|getUserProfile|getPhoneNumber|getLocation|getClipboardData|getRecorderManager|chooseImage|chooseMedia|createCameraContext|subscribeMessage|requestSubscribeMessage|reportAnalytics|reportEvent|shareAppMessage|uploadFile|downloadFile|connectSocket|callFunction|sendBeacon)(?:['"]\])?\s*\(/;
    // LocalGame.account.login and the loader's this.request are internal, not host APIs.
    const transport=/\b(?:fetch|XMLHttpRequest|WebSocket)\b|\b(?:wx|tt|host)\s*(?:\.|\[['"])(?:login|request|cloud)\b/;
    for(const f of localFiles){
        const source=read(dir,f);
        assert.ok(!forbidden.test(source)&&!transport.test(source),target+' inspect '+f);
    }
    // SDK stubs throw on login, request, socket, cloud, video, upload, download, fetch and XHR.
    const host=device(target,api),clock='2026-12-19T08:00:00+08:00';
    let g=await host.boot(clock);
    const blocked=[['energyAd'],['openExpansion'],['expandAd'],['beginChoiceAd'],['shop',{op:'beginAd'}]];
    assert.equal(g.online,false);
    for(const [op,args] of blocked)assert.equal(g.handle(op,args).accepted,false,op);
    assert.ok(g.handle('favor',{god:'thunder'}).accepted);
    assert.ok(g.handle('start').accepted);
    assert.ok(g.handle('summon').accepted);
    g.engine.advance(1);
    assert.ok(g.handle('pause').accepted);
    assert.ok(g.handle('resume').accepted);
    const activeKeys=storage(host.disk);
    g=await host.boot(clock);
    assert.equal(g.profile.preference,'thunder');assert.equal(g.profile.active,null);
    assert.equal(g.profile.energy,25);assert.equal(g.warning,'');
    const keys=storage(host.disk);
    const result=host.results();
    const prior=json(root,'production/qa/evidence/m413-2026-12-19',target+'.json');
    if(baseline)assert.deepEqual(prior.hashes,result.hashes);
    assert.ok(prior.restored&&prior.rounds.length===15);assert.deepEqual(prior.calls,[]);
    validate(prior.final);
    return {target,...config,manifestKeys:Object.keys(cfg),manifestSha256:sha(dir,'game.json'),
        projectIsPlaceholder:true,subpackages:cfg[subs].map(x=>x.name),scanned:localFiles,adScopesDisabled:scopes,
        activeKeys,keys,simulatedBoots:result.launches,blocked:blocked.map(a=>a[0]),unexpectedCalls:result.calls,
        hashes:result.hashes,verifiedPriorRounds:baseline?prior.rounds.length:0};
}

const targets=[];
for(const target of [['wechatgame','wx'],['bytedance-mini-game','tt']]){
    targets.push(await platform(...target));console.log('PASS',target[0]);
}
const web={...build('web-mobile'),sha256:sha(delivery.directory,delivery.demo)};
if(baseline)assert.equal(web.sha256,json(root,'production/qa/evidence/m413-2026-12-19/web/session.json').hash);
await browser.run(async open=>{
    const {p,f,errors}=await open(390,844,1,true,{script:()=>{
        // Only in a fresh offline browser context. Block permission prompts and beacon/socket traffic.
        const attempts=window.privacyAttempts=[];
        function block(obj,key){
            if(typeof obj?.[key]==='function')Object.defineProperty(obj,key,{value:function(){
                attempts.push(key);throw Error('Unexpected browser capability '+key);
            }});
        }
        for(const name of ['WebSocket','EventSource'])block(window,name);
        block(navigator,'sendBeacon');block(navigator.mediaDevices,'getUserMedia');
        block(navigator.geolocation,'getCurrentPosition');block(navigator.geolocation,'watchPosition');
        block(navigator.clipboard,'readText');block(window.Notification,'requestPermission');
    }});
    const initial=await f.evaluate(()=>{
        const {b}=inspectM2;
        return {online:b.local.online,ads:['energy','choice','expand','shop'].map(k=>b.video.enabled(k)),
            simulated:!!window.__tideTestAds,account:!!window.__m3Service};
    });
    assert.deepEqual(initial,{online:false,ads:[false,false,false,false],simulated:false,account:false});
    await p.touchscreen.tap(190,690);
    await f.waitForFunction(()=>inspectM2.b.frame.phase==='battle',null,{timeout:12000});
    await p.touchscreen.tap(334,580);
    await f.waitForFunction(()=>inspectM2.b.frame.roster.units.length===1);
    await f.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('tide.encounters.')),null,{timeout:25000});
    const local=await f.evaluate(()=>Object.entries(localStorage));
    const keys=storage(new Map(local));
    assert.ok(keys.includes(guide));
    const attempts=(await Promise.all(p.frames().map(frame=>frame.evaluate(()=>window.privacyAttempts)))).flat();
    // The shared harness records each HTTP(S) request in errors from before navigation.
    const httpRequests=errors.filter(message=>/^https?:/.test(message)).length;
    const cookies=(await p.context().cookies()).length;
    assert.deepEqual(attempts,[]);assert.deepEqual(errors,[]);assert.equal(cookies,0);
    Object.assign(web,{initial,keys,attempts,httpRequests,cookies});
    console.log('PASS web-mobile');
});
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,baseline?'checks.json':'checks-'+delivery.version+'.json'),JSON.stringify({build:delivery.folder,targets,web,schema},null,2)+'\n');
