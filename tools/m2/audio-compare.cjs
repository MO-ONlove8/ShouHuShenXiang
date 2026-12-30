// Compare the same fifth-wave and ice/lightning cuts before/after D357.
// Inputs are scene-admitted cues and the two mixes from record-play.cjs.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const base=require('./delivery.cjs').directory;
const get=name=>JSON.parse(fs.readFileSync(path.join(base,name),'utf8'));
const before=get('before-audio/capture.json'),after=get('qa/capture.json');
const stats=m=>({count:m.count,peakVoices:m.polyphony,peak:m.peak,ordinary:m.log.filter(e=>e.name.startsWith('hit_')).length});
const report={};
for(const key of ['start','duration','hits','critical','contactFrames','now'])assert.equal(after[key],before[key],key);
for(const [cut,oldLog,log] of [['fifth','before-audio/fifth.json','qa/mix-fifth.json'],['pair','before-audio/mix.json','qa/mix-pair.json']]){
    const old=get(oldLog),now=get(log);
    assert.ok(now.count>0&&now.count<=old.count*.40,cut);
    assert.ok(now.polyphony<=old.polyphony);
    assert.ok(now.log.every(e=>!['down','slap','toss'].includes(e.name)&&(!e.name.startsWith('cast_')||e.kind==='core')));
    const hits=now.log.filter(e=>e.name.startsWith('hit_'));
    for(let i=1;i<hits.length;i++)assert.ok(hits[i].at-hits[i-1].at>=.7-1e-7);
    report[cut]={before:stats(old),after:stats(now),reductionPercent:+(100-100*now.count/old.count).toFixed(1)};
}
assert.equal(report.fifth.after.count,after.audio);
const muted=get('qa/sparse-audio.json');
assert.equal(muted.identicalHits,after.hits);assert.equal(muted.muted,0);
assert.equal(muted.played.length,after.audio);
report.fifth.hits=after.hits;report.fifth.criticals=after.critical;
const file='潮膜来袭-第五波.mp4';
execFileSync('ffmpeg',['-y','-v','error','-i',path.join(base,'before-audio',file),'-i',path.join(base,file),
    '-filter_complex','[0:a]atrim=duration=10,asetpts=PTS-STARTPTS[a];[1:a]atrim=duration=10,asetpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=0:a=1[out]',
    '-map','[out]','-b:a','192k',path.join(base,'第五波-前后对比.mp3')],{windowsHide:true});
fs.writeFileSync(path.join(base,'qa/audio-compare.json'),JSON.stringify(report,null,2)+'\n');
console.log(report);
