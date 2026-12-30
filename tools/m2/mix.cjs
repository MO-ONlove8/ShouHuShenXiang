// Render an exported Cocos voice log at scene time, independent of capture speed.
// No legacy mix is read. Restore native levels from the exact MP3s in the project.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const res=path.resolve(__dirname,'../../src/creator/assets/resources');
const opts={windowsHide:true,maxBuffer:8e6};
const rate=44100;
function samples(key){
 const pcm=execFileSync('ffmpeg',['-loglevel','error','-i',path.join(res,key+'.mp3'),
   '-ac','1','-ar',String(rate),'-f','f32le','pipe:1'],opts);
 return new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4);
}
function render(qa,log,segment=null){
 const bank=require(path.join(res,'audio_bank.json'));
 const bg=samples('soundtrack'),seconds=segment?.duration??22,fx=new Float32Array(seconds*rate);
 const cache={},names={};
 let peak=0,sfxPeak=0,polyphony=0;
 const load=new Uint8Array(fx.length);
 for(let i=0;i<log.length;i++){
    const {at,name,slot}=log[i];
    const clip=cache[name]??=samples('sfx/'+name);
    names[name]=(names[name]||0)+1;
    const next=log.slice(i+1).find(s=>s.slot===slot);
    const start=Math.round(at*rate);
    const n=Math.min(clip.length,Math.round((next?.at??seconds)*rate)-start);
    for(let j=0;j<n;j++){
       const k=start+j;
       fx[k]+=clip[j]*bank.clips[name].gain*Math.min(1,(n-j)/110);
       polyphony=Math.max(polyphony,++load[k]);
    }
 }
 const mix=fx.map((v,i)=>{
    const sample=v+(bg[(i+Math.round((segment?.start??0)*rate))%bg.length]??0)*bank.music;
    sfxPeak=Math.max(sfxPeak,Math.abs(v));peak=Math.max(peak,Math.abs(sample));
    return sample;
 });
 const save=(filename,data)=>execFileSync('ffmpeg',['-loglevel','error','-y','-f','f32le','-ar',String(rate),
   '-ac','1','-i','pipe:0','-c:a','pcm_s16le',filename],{...opts,input:Buffer.from(data.buffer)});
 const result={peak,sfxPeak,polyphony,names,count:log.length};
 // A sparse excerpt may contain only soft hits. Check actual scheduled voices, not a minimum loudness.
 assert.ok(peak<.96&&sfxPeak>0&&polyphony>0&&polyphony<=bank.voices);
 if(!segment)assert.equal(Object.keys(names).length,Object.keys(bank.clips).length);
 save(path.join(qa,'preview.wav'),mix);
 if(!segment)save(path.join(qa,'..','仅战斗音效.wav'),fx);
 fs.writeFileSync(path.join(qa,'mix.json'),JSON.stringify({...result,log},null,2)+'\n');
 console.log(result);
}
module.exports={render};
