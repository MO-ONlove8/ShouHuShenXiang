// Read-only verification of the evidence, except for the final aggregate.
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const prod=path.resolve(import.meta.dirname,'../../production');
const ev=path.join(prod,'qa/evidence/m416-2026-12-20');
const rc=path.join(prod,'technical/m416-2026-12-20');
const read=f=>JSON.parse(fs.readFileSync(path.join(ev,f+'.json')));
const log=f=>fs.readFileSync(path.join(ev,f+'.log'),'utf8');
const digest=file=>createHash('sha256').update(fs.readFileSync(path.join(rc,file))).digest('hex');
const manifest=JSON.parse(fs.readFileSync(path.join(rc,'manifest.json')));
for(const row of manifest.artifacts)assert.equal(digest(row.path),row.sha256);
const html=digest('守护神像-M4-RC1.html');
const result={candidate:manifest.candidate,html,manifestSha256:digest('manifest.json'),automated:{},groups:{}};
for(const name of ['tests','legacy']){
 const txt=log(name),count=Number(txt.match(/tests (\d+)/)?.[1]);
 assert.ok(count>0&&txt.includes('pass '+count)&&/fail 0\s/.test(txt)&&/skipped 0\s/.test(txt));
 result.automated[name]=count;
}
assert.ok(log('typecheck').includes('PASS 35 files'));
assert.ok(log('archive').includes(result.manifestSha256));
const required={
 platform:['m4/commit-interruption.mjs','m4/host-visibility.mjs','m4/cadence.mjs','m4/package-faults.mjs','m2/export-replay.cjs','m4/privacy-check.mjs','m4/calendar.mjs','m4/upgrade-faults.mjs','m4/direct-upgrade.mjs','m4/m4-local-restart.mjs'],
 series:['m4/series.mjs'],loss:['m4/rc-loss.mjs'],
 web:['m4/crash-reentry.cjs','m4/stability-smoke.cjs','m4/reward-reentry.mjs','m4/home-boss.cjs','m4/realms.cjs','m4/access-check.cjs','m4/safe-touch.cjs --rotate'],
 startup:['m2/startup.cjs'],
 audio:['m4/scene-series.mjs --audio=burst','m4/scene-series.mjs --audio=single','m4/scene-series.mjs --audio=mute'],
 timing:['m4/profile.cjs dense','m4/draw-budget.cjs','m4/fourth-wave.mjs --isolated']
};
for(const [group,expected] of Object.entries(required)){
 const rows=read(group+'/run-all');
 assert.deepEqual(rows.map(r=>r.test),expected,group);
 for(const row of rows)assert.equal(row.exit,0,row.test);
 result.groups[group]=expected;
}
const priv=read('platform/results/privacy/checks-m414'),screen=read('web/results/access/m414/access');
assert.equal(priv.web.sha256,html);assert.equal(screen.sha256,html);
assert.ok(screen.profiles.length===4&&screen.profiles.every(r=>r.completed));
assert.ok(read('web/results/fixed/crash-reentry').rendererCrashObserved);
assert.equal(read('web/results/realms/report').length,5);
assert.equal(read('startup/integration/startup').length,8);
const series=read('series/series/series');
assert.ok(series.complete&&series.build===manifest.source);
result.targets={};
const loadPair=f=>read('platform/'+f).targets;
let prior;
for(const target of ['wechatgame','bytedance-mini-game']){
 const fileMap=new Map(manifest.projects[target+'.zip'].files.map(x=>[x.path,x.sha256]));
 const select=rows=>rows.find(x=>x.target===target);
 const campaign=read('series/series/'+target);
 const calendar=select(loadPair('calendar/calendar')),interrupt=select(loadPair('results/fixed/commit-interruption'));
 const visibility=select(loadPair('results/fixed/host-visibility'));
 const faults=select(loadPair('results/package-faults'));
 const loss=select(read('loss/results/loss'));
 assert.ok(loss.reloaded&&loss.outcome==='defeat'&&loss.amount>0);
 const verified=[campaign,loss,calendar,interrupt,visibility,faults,select(priv.targets),select(loadPair('restart/m414-2026-12-19'))];
 for(const [file,ver] of [['direct-upgrade','m404'],['upgrade-faults','m412']]){
    const report=read('platform/results/fixed/'+file),row=select(report.targets);
    assert.ok(report.source.includes('/'+ver+'-')&&row.pass&&row.pending_claimed_once&&row.stale_writer_blocked&&row.duplicate_claims_blocked&&row.rejected.length===11);
    verified.push(row.destination);
 }
 for(const t of verified){
    assert.ok(Object.keys(t.hashes).length>0);
    for(const [f,sha] of Object.entries(t.hashes))assert.equal(fileMap.get(f),sha,target+' '+f);
 }
 assert.ok(visibility.pass&&campaign.restored&&campaign.rounds.length===15);
 assert.deepEqual(campaign.rounds.filter(r=>r.outcome==='defeat').map(r=>r.round),[5]);
 assert.deepEqual(campaign.rounds.filter(r=>r.replay).map(r=>r.round),[4]);
 assert.equal(campaign.rounds.filter(r=>r.outcome==='victory').length,14);
 assert.equal(campaign.final.profile.passed,13);assert.equal(campaign.final.profile.balance,1525);
 if(prior){assert.deepEqual(prior.rounds,campaign.rounds);assert.deepEqual(prior.final,campaign.final);}
 prior=campaign;
 result.targets[target]={rounds:campaign.rounds.length,wins:campaign.rounds.filter(x=>x.outcome==='victory').length,
    passed:campaign.final.profile.passed,launchCases:faults.cases.length+faults.extensions.length+faults.chapter_cases.length,
    calendar:calendar.cases.length,interruptions:interrupt.cases.length,cycles:read('platform/results/fixed/host-visibility').cycles};
}
const dense=read('timing/results/draw-budget'),heavy=read('timing/results/fourth-m414-isolated/timing');
assert.equal(dense.after.htmlSha256,html);assert.equal(heavy.hash,html);assert.equal(heavy.runs.length,3);
const all=heavy.runs.flatMap(r=>r.rows);
const quant=(col,p)=>all.map(x=>x[col]).sort((a,b)=>a-b)[Math.ceil(all.length*p)-1];
result.timing={dense:dense.after.pooled,fourth:{n:all.length,gapP95:quant(0,.95),gapP99:quant(0,.99),max:quant(0,1),drawP95:quant(1,.95),enemiesPeak:quant(2,1)}};
result.audio={};
for(const mode of ['burst','single','mute']){
 const data=read('audio/results/audio-m414-'+mode+'/control');
 assert.ok(data.rounds.length===3&&data.rounds.every(r=>r.channels===0&&r.audio.length===45&&r.audio.every(x=>x.queue===0)));
 result.audio[mode]=data.rounds.map(r=>r.audio.reduce((s,x)=>s+x.pending,0));
 if(mode!=='burst')assert.deepEqual(result.audio[mode],[0,0,0]);
}
const real=read('realtime/audio');
assert.ok(real.complete&&real.hash===html&&!real.errors.length);
assert.deepEqual([real.home.phase,real.home.pending,real.home.queue,real.home.channels,real.home.playing],['lobby',0,0,0,0]);
result.audio.normal={samples:real.observations.length,peakPending:Math.max(...real.observations.map(s=>s.pending)),home:real.home,wallSeconds:real.wallSeconds,outcome:real.end};
fs.writeFileSync(path.join(ev,'summary.json'),JSON.stringify(result,null,2)+'\n');
console.log('Verified',result.automated,result.targets,result.timing.fourth,result.audio.normal);

