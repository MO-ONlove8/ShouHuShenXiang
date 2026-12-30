// M3 enemy cue sheet. Based on design/audio/{sound-bible,audio-m26-sparse}.md.
// Run without flags to audition the mix numerically in memory. --write emits the
// 18 original clips and appends their entries to the current sparse audio bank.
'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {enemies}=require('../../data/m3_campaign.json');
const resources=path.resolve(__dirname,'../../src/creator/assets/resources');
const bankPath=path.join(resources,'audio_bank.json');
const bank=JSON.parse(fs.readFileSync(bankPath,'utf8'));
const write=process.argv.includes('--write');
const rate=32000;
// Per layer: onset ms, length ms, start/end Hz, relative level and material.
// Centered mono. No reverb, positional falloff or random playback pitch.
// Visual counterparts: successful healing, launched orb or actual wall damage.
// Select a single clip per event. Do not double a projectile with a melee impact.
const cues={
    charger:[[0,129,267,99,1,'stone'],[17,83,651,260,.4,'rub']],
    striker:[[0,186,199,83,1,'stone'],[6,91,552,294,.42,'wood'],[66,79,128,99,.24]],
    weaver:[[0,75,488,302,.7,'wood'],[39,91,682,372,.58,'wood'],[1,123,324,880,.26,'rub']],
    frost_shell:[[0,148,241,121,.82,'stone'],[2,111,1002,953,.44,'clay'],[52,69,1460,1320,.23,'clay']],
    flame_coat:[[0,146,328,124,.8,'wood'],[1,116,1290,360,.67,'rub'],[37,43,1030,442,.28,'stone']],
    thunder_mark:[[0,56,897,636,.68,'clay'],[15,99,317,101,.86,'stone'],[21,49,1210,600,.35,'rub']],
    wind_sail:[[0,170,360,1210,.75,'rub'],[24,94,448,224,.56,'wood']],
    shifter:[[0,100,550,286,.7,'clay'],[22,151,281,565,.44],[62,87,1270,385,.39,'rub']],
    shield:[[0,139,332,200,.7,'stone'],[3,182,718,716,.36,'clay'],[11,124,1060,1056,.19,'clay']],
    stubborn:[[0,95,201,121,.86,'wood'],[43,115,298,123,.77,'stone']],
    steady:[[0,196,148,91,1,'stone'],[2,118,360,276,.43,'clay']],
    recoil:[[0,87,404,167,.88,'wood'],[37,130,192,659,.57,'rub'],[56,88,282,525,.45]],
    healer:[[0,190,436,598,.74],[70,185,590,883,.45],[101,166,886,904,.21,'clay']],
    reviver:[[0,154,255,173,.79,'wood'],[48,128,344,171,.46,'clay'],[81,126,511,231,.18,'rub']],
    raider:[[0,173,223,103,.92,'stone'],[47,161,179,84,.78,'wood'],[1,198,1012,280,.34,'rub']],
    tide_thunder:[[0,120,247,529,.89],[21,103,754,456,.32,'clay'],[66,155,388,98,.56,'stone']],
    siege:[[0,274,167,69,1,'stone'],[3,198,347,198,.51,'wood'],[19,123,575,356,.37,'clay'],[71,152,130,83,.25]],
    magma_frost:[[0,240,197,88,1,'stone'],[7,166,723,228,.44,'rub'],[31,163,802,729,.28,'clay'],[92,122,1045,988,.2,'clay']]
};
function render(layers,peakDb){
    const length=Math.max(...layers.map(([ms,len])=>ms+len))*rate/1000;
    const mix=new Float64Array(length);
    let seed=29991;
    for(const [ms,len,from,to,level,material] of layers){
        let phase=0,body=0,air=0;
        const size=len*rate/1000;
        for(let j=0;j<size;j++){
            const k=j/size;
            const frequency=to+(from-to)*(1-k)**2;
            phase+=2*Math.PI*frequency/rate;
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            const noise=seed/2147483648-1;
            air+=(noise-air)*Math.min(.67,8*frequency/rate);
            body+=(air-body)*.033;
            const grain=(air-body)*2;
            const hum=Math.sin(phase);
            const wave=material==='rub'?grain*2:
                material==='stone'?hum+.45*Math.sin(1.61*phase)+.53*grain:
                material==='wood'?hum+.38*Math.sin(2.73*phase)+.15*grain:
                material==='clay'?hum+.29*Math.sin(2.09*phase):hum;
            const attack=material==='rub'?.18:material?.014:.06;
            const env=Math.min(1,k/attack)*Math.exp(-3*k)*Math.min(1,(1-k)*8);
            mix[ms*rate/1000+j]+=level*env*wave;
        }
    }
    const peak=Math.max(...mix.map(Math.abs)), pcm=Buffer.alloc(length*2);
    const gain=32767*10**(peakDb/20)/peak;
    for(let j=0;j<length;j++)pcm.writeInt16LE(Math.round(mix[j]*gain),2*j);
    return pcm;
}
function ffmpeg(args,input){
    return execFileSync('ffmpeg',['-v','error',...args,'pipe:1'],{input,windowsHide:true});
}
assert.equal(bank.voices,4);
assert.equal(Object.keys(cues).length,18);
assert.deepEqual(Object.keys(cues).sort(),Object.keys(enemies).filter(id=>enemies[id].skin!==id).sort());
const clips=new Map(), seen=new Set();
for(const [id,layers] of Object.entries(cues)){
    const heavy=enemies[id].kind==='boss'&&id!=='tide_thunder';
    const skill=id==='healer'||id==='tide_thunder';
    const model=bank.clips[heavy?'trunk':skill?'bless':'counter'];
    const pcm=render(layers,heavy?-10:skill?-13:-12);
    const mp3=ffmpeg(['-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0',
        '-map_metadata','-1','-b:a','80k','-f','mp3'],pcm);
    const check=ffmpeg(['-i','pipe:0','-ac','1','-ar',String(rate),'-f','s16le'],mp3);
    let max=0;
    for(let i=0;i<check.length;i+=2)max=Math.max(max,Math.abs(check.readInt16LE(i))/32768);
    const duration=check.length/(2*rate);
    assert.ok(max>.12&&max<.45&&duration<.4,id);
    const key='foe_'+id;
    const entry={duration,priority:model.priority,gap:model.gap,group:model.group,
        gain:heavy?.56:skill?.4:.29};
    bank.clips[key]=entry;
    clips.set(key,mp3);
    seen.add(mp3.toString('base64'));
    console.log(key,entry.group,duration+'s',(20*Math.log10(max*entry.gain)).toFixed(1)+' dBFS');
}
assert.equal(seen.size,18);
if(write){
    for(const [key,bytes] of clips)fs.writeFileSync(path.join(resources,'sfx',key+'.mp3'),bytes);
    fs.writeFileSync(bankPath,JSON.stringify(bank,null,2)+'\n');
}
console.log(write?'Wrote':'Dry run',clips.size,'clips,',[...clips.values()].reduce((n,buf)=>n+buf.length,0),'bytes');
