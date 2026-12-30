// The formation, roster receipts and staged combat share a clock. Only the card stops combat time.
const demo=(()=>{
 const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(h,x)),fr=x=>x-Math.floor(x),rr=x=>fr(Math.sin(17.271*x+1.5)*14651.9);
 const gameTime=t=>t-clamp(t-19.5,0,5),reelTime=u=>u+(u<19.5?0:5);
 const HERO=['wind','water','fire','thunder','ice'];
 const arrangement=[[0,1],[3,3],[1,2],[2,1],[4,2],[0,2],[3,1], [1,1],[2,3],[4,1],[0,1],[3,2],[2,1],[1,1]];
 const heroes=arrangement.map(([k,level],i)=>({i,k,level,x:72+(i%7)*96,y:i<7?1207:1285,n:HERO[k],casts:[]}));
 const hand=[ [23,-21],[-19,-17],[22,-26],[28,-29],[25,-32] ];
 const merge=8.58,source=12,goal=3;
 const showAt=u=>u<3.20?13:u<merge?14:u<11.6?13:14;
 function occupant(i,u){
 if(i===source&&(u<3.2||(u>=merge&&u<11.6)))return null;
 let h=heroes[i],k=i===source&&u>=11.6?4:h.k;
 return {k,n:HERO[k],level:h.level+(i===goal&&u>=merge?1:0)}
 }
 const mob=[],shots=[],hits=[],sounds=[],bolts=[],dragons=[19.5,33.9],storms=[13.8,25.8,37.8];
 const add=(kind,x,y,v,hp,spawn=0)=>{
 let id=mob.length,b=kind==='peng',phase=rr(id*2)*6.28;
 let e={id,b,kind,x,y,start:spawn,phase,speed:v,size:({march:91,tide:93,run:83,peng:310})[kind],max:hp,hp,hits:[],death:100};
 mob.push(e);return e
 };
 // Small groups move through the lanes on foot. Each group has a distinct lead.
 const field=(time,y,row,hp=1)=>{
 for(let j=0;j<7;j++){
 let kind=({m:'march',r:'run',t:'tide'})[row[j]];if(!kind)continue;
 let x=108+j*84+rr(mob.length+1.7)*12-6,v=kind==='run'?41:kind==='tide'?22:27;
 add(kind,x,y+rr(mob.length+7)*27,v,Math.round(({march:96,run:76,tide:128})[kind]*hp),time);
 }};
 field(0,674,'.r.m.r.');field(0,546,'m.tm..m');field(0,419,'.rm.mtm');field(0,307,'tm.m.rm');field(0,194,'.mrrmt.');
 field(1.2,108,'m.m.m.m');field(4.3,108,'.mrm.t.');field(7.5,107,'tm.mr.m');field(10.8,104,'.mmt.m.');field(14.1,108,'m.r.m.r');field(17.5,107,'.mtmm..');
 field(21.2,113,'mt...tm');field(24.4,102,'r.m.m.r');field(27.4,113,'.r.m.r.');
 const boss=add('peng',360,90,54,10000,23);
 function raw(e,u){
 let age=u-e.start;
 if(e.b)return {x:360+Math.sin(age*1.1)*15,y:95+Math.min(452,Math.max(0,age)*49+132*Math.sin(Math.PI*clamp(age/9.24)))+13*Math.sin(age*3.34)};
 return {x:e.x+Math.sin(age*1.18+e.phase)*8+4*Math.sin(age*.54+e.id),y:Math.min(922,e.y+Math.max(0,age)*e.speed)}
 }
 const loc=(e,u)=>{if(!e.track)return raw(e,u);let q=clamp(u*60,0,e.track.length-1),i=Math.floor(q),a=e.track[i],b=e.track[i+1]||a;return {x:a.x+(b.x-a.x)*(q-i),y:a.y+(b.y-a.y)*(q-i)}};
 const scaleY=(e,u)=>e.b?1:.80+.24*clamp(loc(e,u).y/920);
 const target=(e,u)=>{const p=loc(e,u);return {x:p.x,y:p.y-(e.b?128:scaleY(e,u)*e.size*.36)}};
 const alive=t=>mob.filter(e=>e.start<t&&e.death>t&&raw(e,t).y>(e.b?270:174));
 function cast(i,t,big=false){
 let h=heroes[i],k=occupant(i,t).k;
 let c={at:t,k,i,sx:h.x+hand[k][0],sy:h.y+hand[k][1],big};h.casts.push(c);return c;
 }
 function hit(e,t,k,num,crit=false,special='',show=true){
 if(e.death<=t)return;
 const h={id:e.id,at:t,k,num,crit,special,show};
 e.hits.push(h);hits.push(h);e.hp-=num;if(!e.b&&e.hp<=0)e.death=t
 }
 const events=[],event=(t,fn)=>events.push({t,fn});
 function basic(i,t,fin=false){
 let h=heroes[i],u=occupant(i,t);if(!u)return;
 let {k,level}=u;
 let cand=alive(t).filter(e=>e.death>t+.72);
 if(!cand.length)return;
 const score=e=>raw(e,t).y-.54*Math.abs(raw(e,t).x-h.x)+rr(e.id*4.7+t)*46+(e.b?(t>=24&&t<33?-215:0):t>=32?250:0);
 cand.sort((a,b)=>score(b)-score(a));let e=fin?boss:cand[0],p=target(e,t);
 const a=cast(i,t),d=fin?42.45-t:(k===3?.149:.17+Math.hypot(h.x-p.x,(i<7?1111:1228)-p.y)/1850),end=t+d;
 const crit=fin||rr(i*122+t)>.93,num=fin?216:Math.round([9,9,7,9,9][k]*2.20*[0,1,2,3.52][level]*(crit?1.75:1));
 let q={...a,end,id:e.id,crit};shots.push(q);hit(e,end,k,num,crit,fin?'fin':'');
 sounds.push({t:reelTime(end),launch:reelTime(t),hero:HERO[k],x:p.x,crit});
 if(k===3&&!fin){
 let others=cand.filter(m=>m!==e&&m.death>end+.09&&Math.hypot(target(m,t).x-p.x,target(m,t).y-p.y)<154);
 if(others.length){let w=others[0],te=end+.12;shots.push({at:end+.014,end:te,id:w.id,sx:p.x,sy:p.y,k,chain:true,parent:e.id});hit(w,te,k,Math.round(num*.42),false,'',false)}
 }
 }
 // Stagger the formation; leave quiet beats for the summons and upgrade.
 const order=[2,6,8,11,0,4,10,3,1,9,13,5,7,12];
 for(let n=0;n<175;n++){
 let u=.37+n*.273+.062*Math.sin(n*1.03),i=order[n%14];
 if(u>41.3||u>18.75&&u<=19.5||[...storms,...dragons].some(a=>u>a-.69&&u<a+(storms.includes(a)?1.97:1.76))||u>7.12&&u<8.75&&[3,12].includes(i)||i===12&&(u<4.05||u>=8.2&&u<12.53))continue;
 event(u,()=>basic(i,u))
 }
 for(let a of storms){
 event(a,()=>{
 let cy=a<17?594:a<30?333:447;
 cast(1,a+.55,true);
 for(let i=0;i<3;i++){let t=a+.55+i*.5,y=cy+i*13;
 bolts.push({at:t,index:i+1,x:360,y});
 event(t,()=>{
 const cand=alive(t).filter(e=>e.b||Math.hypot(target(e,t).x-360,(target(e,t).y-y)*.83)<(i===2?237:200));
 cand.forEach((e,j)=>hit(e,t,3,(i===2?54:27)*(e.b?4:1),i===2,'thunder',e.b||j%2===0));
 });
 }
 })
 }
 for(let a of dragons){
 event(a,()=>{
 cast(3,a+.55,true);
 for(let e of alive(a+.42)){
 let t=a+1;for(let n=0;n<4;n++)t=a+.55+(1038-target(e,t).y)/1090;
 if(Math.abs(target(e,t).x-360)>163)continue;
 event(t,()=>hit(e,t,2,e.b?432:108,true,'dragon'))
 }
 })
 }
 event(41.94,()=>basic(3,41.94,true));
 while(events.length){events.sort((a,b)=>a.t-b.t);events.shift().fn()}
 boss.max=boss.hits.reduce((p,h)=>p+h.num,0);boss.hp=0;boss.death=42.45;
 for(let e of mob){
 e.hits.sort((a,b)=>a.at-b.at);
 if(!e.b){
  let rem=e.max;
  for(const h of e.hits)rem-=h.num;
  if(rem<=0)e.death=e.hits.at(-1).at;
 }
 if(e.death===100)throw Error('Unresolved staged enemy '+e.id);
 }
 for(let h of heroes)h.casts.sort((a,b)=>a.at-b.at);
 // Bake soft contact spacing before pinning projectile endpoints.
 let prev=mob.map(()=>({x:0,y:0}));
 for(let e of mob)e.track=[];
 for(let fr=0;fr<=2700;fr++){
 let t=fr/60,live=mob.filter(e=>!e.b&&e.start<=t&&e.death>t-.14);
 let v=mob.map(e=>{let p=raw(e,t),d=prev[e.id];return {x:p.x+d.x*.91,y:p.y+d.y*.91}});
 for(let n=0;n<3;n++)for(let j=1;j<live.length;j++)for(let f=0;f<j;f++){
 let p=v[live[j].id],q=v[live[f].id],x=p.x-q.x,y=p.y-q.y;
 if(Math.abs(x)>70||Math.abs(y)>70)continue;
 let d=Math.hypot(x,y),r=53+p.y*.014;if(d>=r)continue;
 let w=(r-d)*.36/Math.max(1,d);
 p.x=clamp(p.x+w*x,84,622);q.x=clamp(q.x-w*x,84,622);p.y=Math.min(926,p.y+w*y);q.y=Math.min(926,q.y-w*y)
 }
 for(let e of mob){let p=raw(e,t),b=v[e.id],d=prev[e.id];
 d.x+=clamp(b.x-p.x-d.x,-1.15,1.15);d.y+=clamp(b.y-p.y-d.y,-1,1);
 const margin=clamp((483-p.y-d.y)/117);
 const push=e.b?0:Math.pow(clamp((p.x+d.x-108)/521),1.38)*47*margin;
 e.track.push({x:p.x+d.x-push,y:p.y+d.y+clamp((p.y+d.y-170)/775)*96});}
 }
 for(let b of bolts)b.y+=clamp((b.y-170)/775)*96;
 for(let h of hits)Object.assign(h,target(mob[h.id],h.at));
 for(let q of shots){Object.assign(q,target(mob[q.id],q.end));if(q.chain){let p=target(mob[q.parent],q.at);q.sx=p.x;q.sy=p.y}}
 function ledger(u){
 const dead=mob.filter(e=>e.death+.09<=u);
 const reward=dead.reduce((a,e)=>a+(e.b?400:e.kind==='run'?25:20),0),xp=156+dead.length;
 return {gold:815+reward-(u>=3.2?305:0)-(u>=11.6?330:0),cost:u<3.2?305:u<11.6?330:355,full:showAt(u)===14,count:showAt(u),pending:2+Number(xp>=182)+Number(xp>=216)-Number(u>19.5),reward,xp}
 }
 return {mob,boss,hits,shots,sounds,HERO,loc,target,heroes,scaleY,dragons,storms,bolts,gameTime,reelTime,occupant,showAt,ledger}
})();
if(typeof module!=='undefined'){
 module.exports=demo;if(require.main===module)require('fs').writeFileSync(__dirname+'/cues.json',JSON.stringify(demo.sounds,null,2))
}
