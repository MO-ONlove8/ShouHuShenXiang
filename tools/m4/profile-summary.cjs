// Validate M4-07 evidence, pool actual intervals by wave and plot the two independent heap samples.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const delivery=require('../m2/delivery.cjs');
assert.ok(['m406','m408','m409','m410','m411','m412','m414'].includes(delivery.version));
const dir=path.resolve(__dirname,'../../production/qa/evidence',delivery.compact?delivery.folder:'m407-2026-12-19');
const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
const digest=crypto.createHash('sha256').update(fs.readFileSync(path.join(delivery.directory,delivery.demo))).digest('hex');
function rounded(v){return Math.round(v*1000)/1000;}
function metric(values){
    assert.ok(values.length>0&&values.every(Number.isFinite));
    const a=values.slice().sort((x,y)=>x-y);
    const q=p=>rounded(a[Math.ceil(a.length*p)-1]);
    return {n:a.length,mean:rounded(a.reduce((n,x)=>n+x,0)/a.length),p50:q(.5),p90:q(.9),p95:q(.95),p99:q(.99),max:q(1)};
}
const result={sha256:digest,mode:'Desktop Web. Pooled callback intervals and update wall time, not panel/GPU timing.',
    budgetMode:'warn; screening references only, no mobile verdict'};
for(const phase of ['startup','dense']){
    const s=read(phase);
    assert.equal(s.sha256,digest);
    assert.equal(s.runs.length,s.planned);assert.ok(s.finished);assert.deepEqual(s.failed,[]);
    if(phase==='startup'){
        assert.equal(s.runs.length,10);
        result.loading={ready:metric(s.runs.map(r=>r.env.gameReadyMs)),start:metric(s.runs.map(r=>r.startMs)),summon:metric(s.runs.map(r=>r.summonMs))};
        assert.deepEqual(result.loading,s.stats);
    }
    const batches=s.runs.filter(r=>r.combat);
    assert.equal(batches.length,3);
    const rows=batches.flatMap(r=>{
        const frames=read(phase+'-'+r.id+'-frames');
        assert.deepEqual(metric(frames.map(f=>f.gap)),r.combat.gap);
        assert.deepEqual(metric(frames.map(f=>f.draws)),r.combat.draws);
        assert.ok(frames.every(f=>f.wave===(phase==='startup'?1:5)&&f.draws>0&&f.gap>0));
        assert.ok(r.combat.durationMs>=8000);
        return frames;
    });
    const out=result[phase]={};
    for(const name of ['gap','draws','update','enemies','units'])out[name]=metric(rows.map(r=>r[name]));
    const active=rows.filter(r=>r.advanced>0);
    for(const name of ['advance','projection','refresh','update'])out[name+'WithTick']=metric(active.map(r=>r[name]));
    out.fps=rounded(rows.length*1000/rows.reduce((sum,r)=>sum+r.gap,0));
    out.gapsOver100=rows.filter(r=>r.gap>100).length;
    out.gapsOver50=rows.filter(r=>r.gap>50).length;
    out.screenFlags={callbackP95Over18:out.gap.p95>18,callbackP99Over33_4:out.gap.p99>33.4,drawP95Over100:out.draws.p95>100};
}
for(const [id,file] of [['natural','retention/samples'],['collected','retention/samples-gc']]){
    const s=read(file);
    assert.equal(s.htmlSha256,digest);assert.equal(s.status,'OBSERVED');assert.equal(s.rounds.length,5);
    assert.deepEqual(s.errors,[]);
    const points=s.rounds.map((r,i)=>{
        const seconds=s.rows.filter(x=>x.round===i+1&&x.point==='home');
        assert.equal(seconds.length,30);
        const v=id==='natural'?r.lastFiveMedian:r.afterGc.values;
        if(id==='natural')assert.equal(v.heapUsed,seconds.slice(-5).map(x=>x.heapUsed).sort((a,b)=>a-b)[2]);
        return {round:r.round,used:rounded(v.heapUsed/2**20),texture:rounded(v.textureSize/2**20),
            buffers:rounded(v.bufferSize/2**20),nodes:v.nodes,active:v.activeNodes,assets:v.assets};
    });
    result[id]={points,deltaMiB:rounded((id==='natural'?s.lastMinusFirst:s.afterGcLastMinusFirst).heapUsed/2**20)};
}
const compat=['compat/report','compat/rotate'].flatMap(name=>{
    const c=read(delivery.compact?name.replace('compat/','compat/'+delivery.version+'/'):name);
    assert.equal(c.sha256,digest);assert.ok(c.cases.every(x=>x.result==='PASS'&&!x.errors.length));
    return c.cases;
});
result.compat={n:compat.length,sizes:new Set(compat.map(c=>c.profile.w+'x'+c.profile.h)).size};
assert.equal(result.compat.n,10);
const replay=read('cadence').runs;
assert.equal(replay.length,8);
for(const row of replay){
    assert.equal(row.checks.length,12);
    assert.deepEqual(row.checks,replay[0].checks);
}
function emit(name,data){
    const file=path.join(dir,name);
    if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8'),data);
    else fs.writeFileSync(file,data);
}
emit('summary.json',JSON.stringify(result,null,2)+'\n');
const chart=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 435" width="880" height="435" role="img" aria-label="离线 Web 五局后 JS 堆使用量对照">',
    '<rect width="880" height="435" fill="#fbfaf5"/><g font-family="Microsoft YaHei, sans-serif" fill="#183645">',
    '<text x="42" y="47" font-size="25" font-weight="bold">每局回首页静置 30 秒后的 JS 堆占用</text>',
    '<text x="42" y="79" font-size="15">电脑离线版 · 两次独立运行 · 单位 MiB</text>'];
const ceil=Math.ceil((Math.max(...[...result.natural.points,...result.collected.points].map(v=>v.used))+6)/10)*10;
const x=i=>102+130*i,y=n=>353-232*n/ceil;
for(let m=0;m<=ceil;m+=20)chart.push('<path stroke="#d6dfdd" d="M80 '+y(m)+'H825"/><text text-anchor="end" x="68" y="'+(y(m)+5)+'">'+m+'</text>');
for(let i=0;i<5;i++)chart.push('<text text-anchor="middle" x="'+x(i)+'" y="381">第 '+(i+1)+' 局</text>');
for(const [id,c,sign,label] of [['natural','#a14b14',-1,'自然回收'],['collected','#006d74',1,'主动回收后']]){
    const points=result[id].points;
    chart.push('<g fill="'+c+'"><polyline points="'+points.map((p,i)=>x(i)+','+y(p.used)).join(' ')+'" fill="none" stroke="'+c+'" stroke-width="3" '+(sign===1?'stroke-dasharray="8 5"':'')+'/>');
    points.forEach((p,i)=>chart.push('<circle cx="'+x(i)+'" cy="'+y(p.used)+'" r="5"/><text text-anchor="middle" x="'+x(i)+'" y="'+(y(p.used)+(sign===1?24:-13))+'">'+p.used.toFixed(2)+'</text>'));
    chart.push('<text font-size="17" x="653" y="'+(y(points[4].used)+6)+'">'+label+'</text></g>');
}
chart.push('<text x="42" y="417" font-size="14">实线取最后 5 秒中位数。虚线在另一次测试中主动回收后取样。两者均不含完整进程内存。</text></g></svg>');
emit('heap.svg',chart.join('\n')+'\n');
console.log('PASS summary',result.compat,result.startup.fps,result.dense.fps);
