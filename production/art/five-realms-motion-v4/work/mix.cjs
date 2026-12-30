// Original mix for presentation. No samples taken from reference videos.
const {sounds,duration}=require('../motion.js'),fs=require('fs');
const rate=44100,N=rate*duration,L=new Float32Array(N),R=new Float32Array(N),pi=Math.PI,tw=pi*2,exp=Math.exp,sin=Math.sin;
let rnd=41;function rand(){rnd=rnd*16807%2147483647;return rnd/1073741824-1}
function note(t,d,f,g,v,pan=0,shape='tone',attack=.004){
 const start=Math.round(t*rate),n=Math.round(d*rate),a=v*Math.sqrt(.5-pan*.49),b=v*Math.sqrt(.5+pan*.49);
 let ang=0,lo=0,hi=0;let decay=shape==='pad'?1:shape==='swish'?2.6:5;
 for(let i=0;i<n&&i+start<N;i++){
 const u=i/n,s=i/rate,h=g+(f-g)*exp(-u*4);
 ang+=tw*h/rate;let x=sin(ang),e=(1-exp(-s/attack))*exp(-decay*u)*Math.min(1,(1-u)*12);
 if(shape==='pluck')x=sin(ang)+.33*sin(2.007*ang)*exp(-u*9)+.24*sin(3*ang)*exp(-u*16);
 if(shape==='wood')x=sin(ang)+.35*sin(ang*2.7)+.12*sin(ang*5.42);
 if(shape==='pad'){x=(sin(ang)+sin(ang*1.005))*.47;e*=sin(u*pi)}
 if(['swish','snap'].includes(shape)){
  const raw=rand();lo+=Math.min(1,h*tw/rate)*(raw-lo);hi+=Math.min(.72,h*1.6/rate)*(lo-hi);x=(lo-hi)*1.85;
  if(shape==='swish')e*=sin(pi*u)*1.86
 }
 if(i+start>=0){L[start+i]+=x*e*a;R[start+i]+=x*e*b}
 }
}
function freq(m){return 440*Math.pow(2,(m-69)/12)}
const chord=[[50,57,62,65,69],[46,53,58,62,65],[48,55,60,64,67],[45,52,57,62,64],[50,57,62,65,69],[46,53,58,62,69],[43,50,55,58,62],[45,52,57,61,64],[50,57,62,65,69]];
let beat=.588;
for(let [bar,h] of chord.entries()){
 let t=bar*4*beat;
 for(let k=0;k<h.length;k++)note(t-.17,3.2,freq(h[k]),freq(h[k]),.045,k%2?.4:-.4,'pad',.11);
 for(let i=0;i<8;i++){
 let f=freq(h[[1,2,3,4,1,3,4,2][i]]+(i%4===3?12:0));let tm=t+i*beat/2;
 note(tm,.89,f,f,i%2?.042:.069,(i%3-1)*.32,'pluck',.006);
 if(i%4===0){note(tm,.57,143,56,.155,0,'tone',.002);note(tm,.91,freq(h[0]-12),freq(h[0]-12),.093,0,'pluck')}
 if(i===3||i===6){note(tm,.22,450,262,.047,.18,'wood');note(tm,.16,4100,1500,.045,.11,'snap')}
 }
}
for(let [j,o] of sounds.entries()){
 let {kind,t,x,k,amp}=o,pan=(x/390-.5)*1.14;
 const n=(dt,d,a,b,v,sh='tone',attack=.004)=>note(t+dt,d,a,b,v*amp,pan,sh,attack);
 let r=1+rand()*.08;
 if(kind==='cast'||kind==='dragon'||kind==='vortex'||kind==='beam'){
 n(-.122,.168,455,3450,.118,'swish',.035);n(0,.162,215,70,.12,'tone',.002);
 }
 if(kind==='hit'){n(.002,.129,203,73,.17,'tone',.001)}
 if(kind==='bolt'||kind==='ignite'||kind==='wall'){
 n(.002,.31,133,57,.193,'tone',.001);n(.03,.19,1320,420,.185,'snap');
 }
 if(kind==='hit'||kind==='bolt'){
 n(0,.099,3250,820,.16,'snap',.0008);n(0,.128,380*r,102,.185,'wood',.001);
 if(k===2)n(.01,.16,470,1160,.115);
 if(k===4)n(0,.23,1920*r,1780*r,.065,'pluck');
 if(k===3)n(0,.28,790,158,.245,'swish');
 if(k===1){n(.009,.075,5300,1900,.17,'snap');n(.001,.09,1520*r,270,.065);}
 if(kind==='bolt'){n(0,.43,193,47,.27);n(0,.36,6500,140,.34,'snap')}
 }
 if(kind==='storm'){
 n(-.073,.122,780,5250,.22,'swish',.016);
 n(0,.113,7100,710,.5,'snap',.0005);
 n(.009,.33,212,48,.28,'tone',.0015);
 n(.021,.52,1430,112,.37,'snap',.003);
 for(let i=0;i<(amp>1?11:7);i++){
 const off=.036+i*.052+rand()*.009;
 n(off,.48,315+rand()*90,68,.265*(1-i*.085),'swish',.007);
 n(off,.4,63+rand()*23,37,.057*(1-i*.09),'tone',.01);
 }
 }
 if(kind==='cast'){
 n(0,.26,[2820,5250,570,1300,4500,781][k],240,k===5?.19:.115,'swish');
 if(k===2)n(0,.19,490,890,.086);if(k===4)n(0,.23,1760,1480,.053,'pluck');
 if(k===1)n(0,.105,1450,130,.064);if(k===5)n(0,.41,489,86,.145,'wood')
 }
 if(kind==='down'){n(0,.16,490,185,.19,'wood');n(.038,.27,988,988,.103,'pluck');n(.078,.22,1318,1318,.065)}
 if(kind==='wall'){n(0,.48,151,51,.45,'wood',.001);n(0,.37,2300,240,.37,'snap');n(.025,.22,490,195,.14,'wood')}
 if(kind==='frost'||kind==='bless')for(let b=0;b<3;b++){const f=freq([81,86,88][b]+(k===4?5:0));n(b*.052,.46,f,f,.105,'pluck');n(0,.22,3760,350,.078,'swish')}
 if(kind==='beam'){n(0,.47,1580,138,.39,'swish');n(.005,.32,222,54,.23,'tone');n(0,.13,1950,350,.32,'snap')}
 if(kind==='vortex'||kind==='dragon'){for(let q=0;q<6;q++)n(.41*q,.68,k===3?700:1300,135,.22,'swish');if(k===3)n(0,1.1,189,52,.18,'wood',.07)}
 if(kind==='ignite'){n(0,.84,180,36,.37,'wood');n(0,.6,2100,262,.55,'swish')}
}
const wav=Buffer.alloc(44+4*N);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(N*4,40);
for(let i=0;i<N;i++){
 if(i>5880){L[i]+=R[i-5880]*.14;R[i]+=L[i-4912]*.12}
 const g=Math.min(1,i/1900,(N-i)/17700)*22400;
 wav.writeInt16LE(Math.round(g*Math.tanh(L[i]*1.73)),44+i*4);wav.writeInt16LE(Math.round(g*Math.tanh(R[i]*1.73)),46+i*4)
}
fs.writeFileSync('work/mix.wav',wav);console.log(sounds.length+' audio cues')




