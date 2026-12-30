// Motion study only. Fixed-step cues for the review, no game state is loaded or saved.
const duration=22,step=60,wallY=586,types=['wind','thunder','water','fire','ice'];
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),dist=(a,b)=>Math.hypot((a.x-b.x)/3.45,(a.y-b.y)/5);
const heroes=types.map((type,i)=>({type,x:37.4+i*52.4,y:670,poses:[],index:i}));
const units=[],shots=[],events=[],frames=[],sounds=[];
function timeline(){
 let t=0,wall=2510,gold=85,next=0;
 const fx=(kind,x,y,len,k,extra={})=>events.push({kind,x,y,t,len,k,...extra});
 const sound=(kind,x,k,amp=1)=>sounds.push({kind,t,x,k,amp});
 const add=(kind,x,y,born=0)=>{
 const [hp,speed,period,prep,box]=({march:[120,4,2.25,.6,54],run:[90,7,1.8,.4,49],tide:[160,3.2,2.8,.7,56],peng:[5000,2.5,10,0,145]})[kind];
 let id=units.length;units.push({id,kind,x,y,hp,max:hp,born,speed,box,period,prep,stride:(id*7.23)%1,hit:-9,dead:999,freeze:-1,slow:-1,splash:-1,push:0,contact:999,atk:999,cycle:999});
 };
 // Start in the middle of wave five. All distances are measured to ground contacts.
 add('peng',195,186);
 for(let [kind,x,y] of [['march',148,564],['march',84,442],['tide',226,421],['run',306,405],['march',151,355],['march',275,318],['tide',74,285],['run',240,245],['tide',130,230],['tide',107,195],['march',146,180],['march',303,156],['tide',62,117],['march',96,42],['run',258,82],['march',251,32],['tide',300,20]])add(kind,x,y);
 for(let [kind,x,b] of [['run',144,1.1],['march',259,2.15],['run',312,3.6],['tide',93,4.15],['march',60,5.5],['march',255,6.2],['run',114,7.4],['march',283,8.7],['run',189,10.2],['tide',142,11],['run',73,13.45],['march',260,14.5],['run',295,16]])add(kind,x,-5,b);
 const live=()=>units.filter(z=>z.born<=t&&z.hp>0&&z.y>=45);
 const near=(from,except=[])=>live().filter(e=>!except.includes(e.id)).sort((a,b)=>dist(a,from)-dist(b,from));
 const pt=(e)=>({x:e.x,y:e.y-(e.kind==='peng'?49:18)});
 function hit(z,k,v,style='hit'){
 if(!z||z.hp<=0)return;
 if(z.kind==='tide')v*=k===2?.4:k===1?1:.9;
 let n=Math.round(v);z.hp-=n;z.hit=t;
 const p=pt(z);fx(style,p.x,p.y,.36,k,{id:z.id});sound(style,p.x,k,style==='hit'?.65:.9);
 if(n>0){
 z.num=t;fx('number',p.x+(z.id%2?12:-12),p.y-17,.58,k,{n,id:z.id});}
 if(z.hp<=0){z.dead=t;gold+=z.kind==='tide'?35:z.kind==='run'?25:20;fx('down',p.x,p.y,.51,k);sound('down',p.x,k,.51);return}
 if(k===2)z.splash=t;
 if(k===4&&t-z.splash<1.65&&z.splash>=0){z.freeze=t+(z.kind==='peng'?.72:1.2);z.splash=-1;fx('frost',p.x,z.y,.5,4);sound('frost',p.x,4)}
 }
 function wallHit(x,n,k){wall-=n;fx('wall',x,608,.4,k,{n});sound('wall',x,k)}
 function pose(h,z,when,special){
 let flip=z.x<h.x;
 let p={t:when,flip,special,k:h.index};h.poses.push(p);
 let X=h.x+(flip?-1:1)*[19,19,17,19,21][h.index],Y=h.y-[55,60,57,55,62][h.index];
 return {x:X,y:Y}
 }
 function launch(k,a,z,power,used=[],boost=false){
 const speed=[160,240,100,140,160,80][k];let b=k===5?{x:195,y:608}:pt(z);
 const travel=dist(a,b)/speed;
 shots.push({k,a,z,used,boost,power,b,t,travel,arr:t+travel,done:false});
 if(k!==1||!used.length)sound('cast',a.x,k,k===5?1.35:.65);
 if(!used.length)fx('spark',a.x,a.y,.21,k);
 }
 const at=[.42,1.02,.72,1.36,1.79],base=[1.5,1.2,1.5,1.5,1.7],powers=[36,35,33,38,36],buff=[-1,-1,-1,-1,-1];
 const skills=[
 [1.74,1,'bolt'],[2.65,3,'beam'],[3.26,4,'ring'],[3.76,0,'gust'],[4.16,2,'buff'],[5.45,1,'storm'],[7.74,1,'bolt'],[8.65,3,'beam'],[9.35,4,'ring'],[10.76,0,'gust'],[11.16,2,'buff'],[7.5,0,'vortex'],[7.67,3,'dragon'],[13.74,1,'bolt'],[14.65,3,'beam'],[15.45,1,'storm'],[16.4,4,'ring'],[17.76,0,'gust'],[18.16,2,'buff'],[19.74,1,'bolt'],[20.65,3,'beam']];
 skills.sort((a,b)=>a[0]-b[0]);const queue=[];function wait(sec,fn){queue.push([t+sec,fn])}
 function ray(a,b){
 const dx=b.x-a.x,dy=b.y-a.y;
 const f=Math.min((-12-a.y)/dy,dx>0?(390-a.x)/dx:dx<0?-a.x/dx:999);
 return {x:a.x+dx*f,y:a.y+dy*f};
 }
 function skill(k,name){
 const h=heroes[k],z=near({x:h.x,y:wallY})[0];if(!z)return;
 const a=pose(h,z,t,name),p=pt(z),b=ray(a,p);
 if(name==='gust'){launch(0,a,z,38,[],true);return}
 if(name==='buff'){
 for(const j of (t<6?[0,3]:t<16?[1,4]:[1,3])){buff[j]=t+2;fx('bless',heroes[j].x,664,2,2,{a})}
 sound('bless',a.x,2);return}
 if(name==='bolt'){fx('warning',p.x,p.y,.25,1,{id:z.id});wait(.25,()=>{if(z.hp>0){let q=pt(z);fx('strike',q.x,q.y,.34,1);hit(z,1,1.8*35,'bolt')}});return}
 if(name==='ring'){
 const crowd=live(),other=crowd[Math.floor([.17,.73,.11][t<6?0:t<12?1:2]*crowd.length)],point={x:other.x,y:other.y};fx('warning',point.x,point.y,.35,4);
 wait(.35,()=>{fx('frost',point.x,point.y,.59,4);sound('frost',point.x,4);for(let e of live())if(dist(point,e)<=6){hit(e,4,36*1.3);if(e.hp>0)e.slow=t+1.5}});return}
 if(name==='storm'){
 const q={x:z.x,y:z.y};fx('zone',q.x,q.y,1.62,1);
 for(let [ordinal,dt] of [.4,.9,1.4].entries())wait(dt,()=>{
 const inside=live().filter(e=>dist(e,q)<7);
 fx('strike',q.x,q.y-(z.kind==='peng'?49:18),ordinal===2?.445:.395,1,{ordinal,ground:q.y,targets:inside.map(e=>e.id)});
 sound('storm',q.x,1,[.88,1,1.13][ordinal]);
 for(let e of inside)hit(e,1,26)});
 return}
 if(name==='beam'){
 for(let dt of [0,.25])wait(dt,()=>{
 fx('beam',a.x,a.y,.265,3,{b});sound('beam',a.x,3);
 for(let e of live()){let m=pt(e),v=(m.y-a.y)/(b.y-a.y);if(v>0&&v<1&&Math.abs(a.x+(b.x-a.x)*v-m.x)<10.5)hit(e,3,45)}});
 return}
 if(name==='vortex'){
 const q={x:z.x,y:z.y},v={kind:'vortex',t,x:q.x,y:q.y,len:3,k:0,burn:999};events.push(v);sound('vortex',v.x,0);
 for(let dt=.5;dt<=3;dt+=.5)wait(dt,()=>{for(let e of near(q).slice(0,5))if(dist(e,q)<=8){if(dt===.5&&e.kind!=='peng'){e.pull={x:q.x,y:q.y,stop:t+.5}}hit(e,v.burn<t?3:0,12);(v.ticks??=[]).push([t,e.id,v.burn<t])}});
 return}
 if(name==='dragon'){
 const len=dist(a,b)/40;fx('dragon',a.x,a.y,len+.4,3,{b,travel:len});sound('dragon',a.x,3);
 const cut=new Set();for(let dt=0;dt<len;dt+=1/30)wait(dt,()=>{let q={x:a.x+(b.x-a.x)*dt/len,y:a.y+(b.y-a.y)*dt/len};
 for(let e of live())if(!cut.has(e.id)&&dist(q,pt(e))<=5.6){cut.add(e.id);hit(e,3,118)}
 for(let v of events)if(v.kind==='vortex'&&v.t<=t&&t<v.t+3&&v.burn>t&&dist(v,q)<9){v.burn=t;fx('ignite',v.x,v.y-14,.4,3);sound('ignite',v.x,3)}
 });}
 }
 for(let f=0;f<=duration*step;f++){
 t=f/step;
 for(let z of units){
 if(z.born>t||z.hp<=0||z.freeze>t)continue;
 const boss=z.kind==='peng';
 if(boss&&z.y>=336&&z.cycle===999){z.cycle=t;z.y=336}
 const age=t-z.cycle;
 if(boss&&age>=0&&age%10<4){
 if([1.5,2,2.5].some(x=>Math.abs(age%10-x)<.007))launch(5,{x:z.x,y:z.y-30},null,25);
 continue;
 }
 if(z.pull&&t<z.pull.stop){z.x+=clamp(z.pull.x-z.x,-.38,.38);z.y+=clamp(z.pull.y-z.y,-.49,.49);continue}
 if(z.push>0){let v=Math.min(z.push,10/15);z.y-=v;z.push-=v}
 else if(z.y<wallY){const walking=Math.min(wallY-z.y,z.speed*5/step*(z.slow>t?.8:1));z.y+=walking;z.stride+=walking/({march:16.4,run:20,tide:14.8,peng:12})[z.kind];z.contact=999;z.atk=999}
 if(!boss&&z.y>=wallY){
 if(z.contact===999)z.contact=t;
 let a=t-z.contact,b=Math.floor(a/z.period);z.atk=z.contact+b*z.period;
 if(a%z.period>=z.prep&&z.past!==b){z.past=b;wallHit(z.x,{march:12,run:9,tide:14}[z.kind],6)}
 }
 }
 for(let [i,h] of heroes.entries())if(t<=21.001&&t+1e-5>=at[i]){
 const z=near({x:h.x,y:wallY})[0];if(z){let a=pose(h,z,t,'');launch(i,a,z,powers[i]*(buff[i]>t?1.08:1));at[i]+=base[i]/(buff[i]>t?1.1:1)}
 }
 while(next<skills.length&&skills[next][0]<=t+.0001){const [,k,n]=skills[next++];skill(k,n)}
 for(let [i,e] of queue.entries())if(e[0]<=t+.0001){e[0]=999;e[1]()}
 for(let q of shots)if(!q.done){
 if(q.z&&q.z.hp<=0){q.end=t;q.done=true;continue}
 if(q.z)q.b=pt(q.z);
 if(q.arr<=t+.001){q.done=true;
 const {k,z,b,power,used,boost}=q;if(k===5){wallHit(b.x,25,k);continue}
 hit(z,k,power);
 if(k===1&&used.length<2){const pass=used.concat(z.id);const a=near(z,pass)[0];if(a)launch(k,b,a,13,pass)}
 if(k===2||k===3){for(let e of near(z,[z.id]).filter(e=>dist(e,z)<=(k===2?6:5)).slice(0,k===2?2:99))hit(e,k,k===2?8:power)}
 if(boost&&z.hp>0)z.push=z.kind==='peng'?5:10;
 }}
 frames.push({wall,gold,units:units.filter(e=>e.born<=t&&e.dead+.35>=t).map(e=>({...e}))})
 }
}
timeline();
if(typeof module!=='undefined')module.exports={sounds,heroes,events,shots,frames,duration};

