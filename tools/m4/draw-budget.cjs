// Desktop regression. --baseline applies the candidate limits to the previous delivery.
// Run after profile.cjs dense. The local P95 check does not set the project's release policy.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const production=path.resolve(__dirname,'../../production');
const evidence=version=>path.join(production,'qa/evidence',version+'-2026-12-19');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const round=n=>Math.round(n*1000)/1000;
const {version:candidate}=require('../m2/delivery.cjs');
assert.ok(['m409','m410','m411','m412','m414'].includes(candidate));
const pace=candidate!=='m409',prior=candidate==='m414'?'m412':candidate==='m412'?'m411':candidate==='m411'?'m410':pace?'m409':'m408',gapLimit=pace?25:null;
const limit=100,baseline=process.argv.includes('--baseline');
assert.deepEqual(process.argv.slice(2),baseline?['--baseline']:[]);

function stats(values){
    const a=values.sort((a,b)=>a-b);
    const at=p=>round(a[Math.ceil(a.length*p)-1]);
    return {n:a.length,mean:round(a.reduce((s,v)=>s+v,0)/a.length),
        p50:at(.5),p90:at(.9),p95:at(.95),p99:at(.99),max:at(1)};
}
function measure(rows){
    const draws=stats(rows.map(r=>r.draws)),gap=stats(rows.map(r=>r.gap));
    const advances=rows.filter(r=>r.advanced>0);
    const advance=stats(advances.map(r=>r.advance)),logicUpdate=stats(advances.map(r=>r.update));
    return {draws,gap,advance,logicUpdate,over50:rows.filter(r=>r.gap>50).length,over100:rows.filter(r=>r.gap>100).length,
        enemiesPeak:Math.max(...rows.map(r=>r.enemies)),units:rows[0].units,withinBudget:draws.p95<=limit&&(!pace||(['m411','m412','m414'].includes(candidate)?gap.p95<gapLimit:gap.p95<=gapLimit))};
}

// Compare enemy counts at common simulation ticks, independent of how many callbacks render a tick.
const reference=new Map();
function load(version){
    const dir=evidence(version),manifest=read(path.join(dir,'dense.json'));
    const fixture=path.join(dir,'fixture.json'),fixtureSha256=hash(fixture);
    assert.equal(fixtureSha256,'64e1e05518f2626761a82365dbbcdca05c00b64d72dcace95059501fa06f2ca0');
    const {seed,preference,check,step,frames}=read(fixture);
    assert.deepEqual([seed,preference,step,frames.length],[37,'thunder',.75,318]);
    assert.deepEqual(check,{wave:5,units:11,targets:28,seconds:238.5});
    const build=path.join(production,'technical',path.basename(dir));
    assert.ok(fs.readdirSync(build).some(name=>name.endsWith('.html')&&hash(path.join(build,name))===manifest.sha256),
        version+' exported HTML does not match the measured build');
    assert.ok(manifest.finished&&manifest.phase==='dense'&&manifest.planned===3);
    assert.deepEqual(manifest.failed,[]);
    assert.deepEqual(manifest.runs.map(r=>r.id),[1,2,3]);
    const environment={browser:manifest.browser,mode:manifest.mode,renderer:manifest.runs[0].env.renderer};
    const all=[],runs=[];
    for(const {env,id,combat} of manifest.runs){
        assert.deepEqual(env.canvas,[390,844]);
        assert.equal(env.targetFPS,60);
        assert.equal(env.renderer,environment.renderer);
        const file=path.join(dir,'dense-'+id+'-frames.json'),rows=read(file);
        assert.ok(rows.length>0);
        let duration=0,previous=rows[0].now;
        const ticks=new Set();
        for(const row of rows){
            assert.ok(row.wave===5&&row.units===11&&Number.isInteger(row.enemies)&&row.enemies>0);
            assert.ok(Number.isInteger(row.draws)&&row.draws>0&&Number.isFinite(row.gap)&&row.gap>0);
            assert.ok(Number.isFinite(row.now)&&row.now>=previous);
            duration+=row.gap;
            previous=row.now;
            const tick=Math.round(row.now*20);
            if(version===prior&&!reference.has(tick))reference.set(tick,row.enemies);
            if(reference.has(tick)){
                assert.equal(row.enemies,reference.get(tick),version+' enemy drift at '+tick/20+'s');
                ticks.add(tick);
            }
        }
        assert.ok(duration>=8000&&ticks.size>=150,'Insufficient overlap with the 8 s dense window');
        assert.equal(round(duration),combat.durationMs);
        const result=measure(rows);
        assert.equal(result.enemiesPeak,31);
        for(const key of ['draws','gap','advance','logicUpdate','over50','over100'])assert.deepEqual(result[key],combat[key]);
        runs.push({id,sha256:hash(file),matchedTicks:ticks.size,...result});
        all.push(...rows);
    }
    const pooled=measure(all);
    return {version,htmlSha256:manifest.sha256,fixtureSha256,environment,runs,pooled,
        pass:pooled.withinBudget&&runs.every(r=>r.withinBudget)};
}
const before=load(prior);
const tested=baseline?before:load(candidate);
assert.deepEqual(tested.environment,before.environment);
if(!baseline)assert.notEqual(tested.htmlSha256,before.htmlSha256);
const report={scope:'Desktop Web, wave 5, nearest-rank P95 for each run and pooled frames. Callback gaps in ms.',gapP95Limit:gapLimit,
    drawP95Limit:limit,before,...(baseline?{}:{after:tested,
        gapReductionPercent:round(100*(1-tested.pooled.gap.p95/before.pooled.gap.p95)),
        reductionPercent:round(100*(1-tested.pooled.draws.p95/before.pooled.draws.p95))}),
    status:tested.pass?'PASS':'FAIL'};
const dest=evidence(candidate);
fs.mkdirSync(dest,{recursive:true});
fs.writeFileSync(path.join(dest,baseline?'draw-budget-baseline.json':'draw-budget.json'),JSON.stringify(report,null,2)+'\n');
console.log(report.status,tested.version,'draw P95',tested.runs.map(r=>r.draws.p95),'pooled',tested.pooled.draws.p95,
    'gap P95 (ms)',tested.runs.map(r=>r.gap.p95),'pooled',tested.pooled.gap.p95,'gaps >50 ms',tested.pooled.over50);
if(!tested.pass)process.exitCode=1;
