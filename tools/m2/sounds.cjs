// Generate only individual effects and an accompaniment with no combat cues.
// Original synthesizer, fixed seed. Nothing is sourced from the user's video.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const out=path.join(root,'src/creator/assets/resources');
const synth=fs.readFileSync(path.join(root,'production/art/five-realms-motion-v4/work/mix.cjs'),'utf8');
assert.equal(require('node:crypto').createHash('sha256').update(synth).digest('hex'),
    '32a4ba1fb21e9eb5f817688487a32090902a91f0215d6284701415de9d82a3e5');
const part=(a,b)=>synth.slice(synth.indexOf(a),synth.indexOf(b));
const core=part('const rate=','const chord=');
const music=part('const chord=','for(let [j,o]');
const effects=part('for(let [j,o]','const wav=');
const config={version:1,voices:6,stale:.12,music:.69,clips:{}};
fs.mkdirSync(path.join(out,'sfx'),{recursive:true});
function render(name,duration,db,kind,k,notes,priority=3,gap=.10,group=name){
   const bg=name==='soundtrack';
   const sounds=kind?[{kind,t:0,x:195,k,amp:1}]:[];
   const {L,R,rate}=new vm.Script(core+(bg?music:effects)+'\nfor(const args of notes)note(...args);\n({L,R,rate})')
     .runInNewContext({sounds,duration,notes},{timeout:12000});
   const pcm=Buffer.alloc(L.length*2);
   let peak=0;
   for(let i=0;i<L.length;i++){
      // Fade shortened tails. Zero starts preserve attack transients without clicks.
      L[i]=Math.tanh((L[i]+R[i])*.86)*Math.min(1,i/(bg?1900:20),(L.length-i-1)/(bg?17700:1100));
      peak=Math.max(peak,Math.abs(L[i]));
   }
   assert.ok(peak>0);
   // Leave >3 dB measured headroom in the dense segment on the review mix.
   const gain=Math.pow(10,(db+4)/20)/peak;
   for(let i=0;i<L.length;i++)pcm.writeInt16LE(Math.round(L[i]*gain*32767),i*2);
   const file=path.join(out,bg?'':'sfx',name+'.mp3');
   execFileSync('ffmpeg',['-loglevel','error','-y','-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0',
     '-map_metadata','-1','-ar',bg?'44100':'32000','-b:a',bg?'96k':'80k',file],{input:pcm,windowsHide:true});
   if(!bg)config.clips[name]={duration,priority,gap,group,gain:1};
}
render('soundtrack',22,-13,null,0,[]);
for(const [k,id] of ['wind','thunder','water','fire','ice'].entries()){
   const extra=[
     [[.008,.14,800,190,.061,0,'swish']],
     [[0,.08,980,810,.064,0,'wood']],
     [[.03,.12,380,730,.075]],
     [[0,.10,1500,330,.134,0,'snap'],[.01,.14,245,96,.081,0,'wood']],
     [[.04,.09,2100,1970,.038,0,'pluck']]
   ][k];
   render('cast_'+id,.27,-21,'cast',k,extra,2,.09);
   render('hit_'+id,[.16,.15,.18,.28,.23][k],-16,'hit',k,extra,3,.065);
}
render('critical',.20,-13,'hit',0,[[0,.14,580,180,.14,0,'wood',.001],[.014,.16,1350,1150,.153,0,'pluck']],5,.08);
render('storm',.5,-11,'storm',1,[],6,.18);
render('vortex',.83,-16,'vortex',0,[],6,.20);
render('dragon',.85,-14,'dragon',3,[],6,.20);
render('beam',.25,-17,'beam',3,[],3,.12);
render('bless',.36,-19,'bless',2,[],3,.15);
render('toss',.19,-18,null,0,[[0,.16,2100,420,.21,0,'swish'],[0,.11,422,170,.073,0,'wood']]);
render('trunk',.39,-11,'wall',0,[],5,.10,'wall');
render('rock',.23,-13,'wall',0,[[0,.14,640,285,.34,0,'wood',.001],[.02,.10,1300,900,.19,0,'snap']],5,.10,'wall');
render('open',.30,-17,null,0,[[0,.27,370,1800,.19,0,'swish'],[.035,.17,350,520,.14,0,'wood']],6);
render('close',.27,-16,null,0,[[0,.11,1370,340,.13,0,'swish'],[.065,.20,410,121,.20,0,'wood'],[.069,.16,1700,510,.21,0,'snap']],6);
render('birth',.33,-17,null,0,[[0,.18,380,675,.13],[.083,.16,470,930,.10],[.07,.24,1690,320,.14,0,'swish']],6);
render('exit',.23,-21,null,0,[[0,.18,790,370,.09],[.07,.15,640,280,.08]],1);
render('slap',.16,-17,null,0,[[0,.12,285,149,.14,0,'wood'],[.01,.13,430,950,.12],[0,.15,2750,840,.18,0,'snap']],3);
render('counter',.14,-22,null,0,[[0,.115,235,112,.13],[.012,.12,423,232,.1]],1,.14);
render('down',.12,-21,null,0,[[0,.12,410,167,.13,0,'wood']],1,.14);
const needed=new Set(require(path.join(out,'ensemble.json')).events.map(e=>e.sound).filter(Boolean));
assert.deepEqual(needed,new Set(Object.keys(config.clips)));
fs.writeFileSync(path.join(out,'audio_bank.json'),JSON.stringify(config,null,2)+'\n');
console.log(needed.size,'effects, isolated music track');
