// M2.3 deterministic blocking. Only the presentation clocks come from M1.
// Keyframes retain exact event times; contact never depends on render frequency.
const q=x=>Math.round(x*1e5)/1e5;
const clamp=x=>Math.max(0,Math.min(1,x));
function clips(...defs){
 let first=0;
 return Object.fromEntries(defs.map(([name,n,contact=0,cycle=false])=>{
   const info={first,n,contact,cycle};first+=n;return [name,info];
 }));
}
const armor=clips(['walk',16,0,true],['idle',7,0,true],['strike',19,12]);
const layout={armored:armor,unsealed:armor,
 thrower:clips(['walk',14,0,true],['idle',10,0,true],['throw',22,14]),
 waterpet:clips(['birth',11],['run',10,0,true],['idle',10,0,true],['slap',13,8],['exit',12])};
function sequence(base,rules){
 const {duration}=base,heroes=structuredClone(base.heroes),rate=15,unit=586/rules.world.max_y;
 const {bulwark:b,thrower:r,tide_film:tide}=rules.enemies,p=rules.pet;
 const actors=[],effects=[],shots=[],numbers=[],turns=[],ledger=[];
 // Emit semantic cues at the source. Indices address immutable payloads, never
 // texture names, proximity guesses or inferred critical hits.
 const events=[];
 function cue(t,kind,sound,payload={}){
    const e={t:q(t),kind,sound,...payload};
    events.push(e);return e;
 }
 const data={version:2,events,duration,rate,actors,effects,shots,numbers,heroes,hud:[],bossMax:b.hp,strips:{...base.strips}};
 const fx=(key,t,x,y,len)=>effects.push({key,t:q(t),duration:len,x:q(x),y:q(y),dx:0,dy:0});
 function track(kind,shadow,flip=1){
    const a={kind,shadow,flip,start:0,samples:[],track:[]};
    actors.push(a);
    return (t,x,y,key,frame,alpha=1,angle=0,lift=0)=>{
       a.track.push([q(t),q(x),q(y),key,frame,q(alpha),q(angle),q(lift)]);
       if(a.track.length===1)a.start=q(t);
    };
 }
 // Position and angle interpolate between keys. Frame indices always step.
 function span(start,end,n,draw){
   for(let j=0;j<n;j++)draw(start+(end-start)*j/n,j/n,j);
 }
 function loop(key,action,start,end,hz,draw){
   const {n,first}=layout[key][action];
   const dt=1/(hz*n);
   for(let j=0;start+j*dt<end-1e-6;j++)draw(start+j*dt,key,first+j%n);
 }
 function attack(key,action,start,windup,recovery,draw){
   const {first,n,contact}=layout[key][action];
   for(let j=0;j<n;j++)draw(start+(j<=contact?windup*j/contact:
     windup+recovery*(j-contact)/(n-contact)),key,first+j);
 }
 const wall=(t,x,y,amount,sound)=>{
    cue(t,'wall',sound,{fx:[effects.length]});
    effects.push({key:'barricade',t:q(t),duration:.45,x,y,dx:0,dy:0,loss:amount});ledger.push([q(t),-amount,0,0]);
 };
 const hurt=(time,x,y,value,critical,boss=false)=>{
   numbers.push({time:q(time),x:q(x),y:q(y),value,critical,boss});
   if(boss)ledger.push([q(time),0,0,-value]);
 };
 // Background ranks stay behind the featured trio. Their routes are staging data.
 const ranks=[];
 for(const [lane,x] of [68,139,208,290].entries()){
   for(let j=0;j<5;j++){
      const k=[0,1,0,2][lane];
      const spec=[rules.enemies.marcher,tide,rules.enemies.runner][k];
      const speed=spec.speed*unit;
      const end=2+lane*1.1+j*5.45, top=225+Math.min(70,j*22)+lane%2*16;
      const start=Math.max(0,end-(top+15)/speed),dx=x+(j%2?13:0);
      const y=t=>top-speed*Math.max(0,end-t);
      const a={kind:['march','tide','run'][k],start:q(start),samples:[]};
      actors.push(a);
      for(let i=0;start+i/rate<=Math.min(duration,end+.31);i++){
        const t=start+i/rate;
        a.samples.push([dx,q(y(t)),q((t-start)*speed/17),-9,-9,q(end),-1]);
      }
      ranks.push({x:dx,y,end,start});
      if(end<duration){
        fx('down',end,dx,top,.36);fx('hit1',end,dx,top-18,.3);
        ledger.push([q(end),0,20,0]);
        hurt(end,dx,top-43,28+k*6,j===1&&lane===2);
        cue(end,'defeat',numbers.at(-1).critical?'critical':'down',{hit:numbers.at(-1),fx:[effects.length-2,effects.length-1]});
      }
   }
 }
 function gait(clip,start,end,hz,horizontal=0,matchFold=false){
    const a=actors.at(-1);
    (a.walks??=[]).push({start:q(start),end:q(end),cycles:(end-start)*hz,
       phase:matchFold?(start*hz)%1:0,horizontal,matchFold,first:clip.first,frames:clip.n});
 }
 const boss=track('bulwark',1.86);
 const bx=177,stop=14.38,ground=548,speed=b.speed*unit;
 const by=t=>ground-Math.max(0,stop-t)*speed;
 const period=b.guard_duration+b.open_duration;
 const guarded=t=>t%period<b.guard_duration;
 const key=t=>guarded(t)?'armored':'unsealed';
 const placeBoss=(t,k,i)=>boss(t,bx,by(t),k,i);
 // Bake rotating ear plates through the transition, with legs still in phase.
 function fold(t,walking){
    cue(t,'armor',guarded(t)?'close':'open');
    span(t,t+.32,8,(now,u)=>{
       const motion=walking?'walk':'idle';
       turns.push([motion,walking?(now*speed/18)%1:0,guarded(t)?u:1-u]);
       placeBoss(now,'fold',turns.length-1);
    });
 }
 for(let i=0;i/16*18/speed<stop;i++){
    const t=i/16*18/speed;
    if(t>=b.guard_duration&&t<b.guard_duration+.32||t>=period&&t<period+.32)continue;
    placeBoss(t,key(t),i%16);
 }
 fold(b.guard_duration,true);fold(period,true);
 for(const [start,end] of [[0,b.guard_duration],[b.guard_duration+.32,period],[period+.32,stop]])
    gait(armor.walk,start,end,speed/18,0,true);
 for(let t=stop;t<duration;t+=b.interval){
    attack(key(t),'strike',t,b.windup,.54,placeBoss);
    const hit=t+b.windup;
    wall(hit,bx,ground+32,b.wall_damage,'trunk');
    const turn=guarded(t)?period+b.guard_duration:2*period;
    loop(key(t),'idle',hit+.54,turn,.7,placeBoss);
    fold(turn,false);
    loop(key(turn),'idle',turn+.32,Math.min(t+b.interval,duration),.7,placeBoss);
 }
 // Reflect the complete rig, including its stone socket, into the left lane.
 const thrower=track('thrower',.62,-1);
 const hold=586-unit*r.wall_stop,ready=2.8,x=71;
 const tx=t=>hold-Math.max(0,ready-t)*r.speed*unit;
 const pose=(t,k,i)=>thrower(t,x,tx(t),k,i);
 gait(layout.thrower.walk,0,ready,r.speed*unit/14);
 loop('thrower','walk',0,ready,r.speed*unit/14,pose);
 for(let t=ready;t<duration;t+=r.interval){
   const launch=t+r.windup,land=launch+r.wall_stop/r.projectile_speed;
   attack('thrower','throw',t,r.windup,.55,pose);
   loop('thrower','idle',launch+.55,Math.min(duration,t+r.interval),.64,pose);
   cue(launch,'release','toss',{actor:actors.length});
   const stone=track('stone',0);
   span(launch,land,18,(time,u,i)=>stone(time,x+21+17*u,hold+(580-hold)*u,'stone',i,1,0,-17*(1-u)-82*4*u*(1-u)));
   stone(land,x+38,580,'stone',0,0,0);
   wall(land,x+38,580,r.wall_damage,'rock');
 }
 // Water pet runs out diagonally, stops beside a regular tide enemy, then dissolves.
 const birth=.733,run=birth+.46,leave=birth+p.lifetime;
 const sx=152,sy=586-p.birth_wall_distance*unit,px=269,py=sy-175.5;
 const arrive=run+Math.hypot(px-sx,py-sy)/(p.speed*unit);
 const target=track('tide',.53),ty=py-3;
 loop('thrower','walk',0,arrive,tide.speed*unit/14,(t,k,i)=>
    target(t,px+46,ty-(arrive-t)*tide.speed*unit,'tide',i%12));
 for(let t=arrive;t<leave;t+=tide.interval){
    const hit=t+tide.windup;
    for(const [dt,i] of [[-tide.windup,12],[-.32,13],[0,14],[.12,15],[.32,0]]){
       if(hit+dt<leave)target(hit+dt,px+46,ty,'tide',i);
    }
    if(hit<leave){
       cue(hit,'counter','counter',{fx:[effects.length]});
       fx('hit2',hit,px+14,py-17,.31);
    }
 }
 span(leave,duration+.1,12,(t,u,i)=>target(t,px+46,ty+(t-leave)*tide.speed*unit,'tide',i));
 cue(birth,'summon','birth',{actor:actors.length});
 cue(leave,'expire','exit');
 const pet=track('waterpet',.59);
 const petPose=(t,k,i)=>pet(t,px,py,k,i);
 const wp=layout.waterpet;
 gait(wp.run,run,arrive,p.speed*unit/18,(px-sx)/Math.hypot(px-sx,py-sy));
 span(birth,run,wp.birth.n,(t,u,i)=>pet(t,sx,sy,'waterpet',i,clamp(u*3)));
 loop('waterpet','run',run,arrive,p.speed*unit/18,(t,k,i)=>{
    const f=(t-run)/(arrive-run);
    pet(t,sx+(px-sx)*f,sy+(py-sy)*f,k,i);
 });
 for(let t=arrive;t+p.windup<leave;t+=p.interval){
    const hit=t+p.windup;
    attack('waterpet','slap',t,p.windup,.3,petPose);
    const splash=track('splash',0);
    span(hit,hit+.38,10,(time,u,i)=>splash(time,px+40,py,'splash',i,1,0,-22));
    splash(hit+.38,px+40,py,'splash',9,0,0,-22);
    hurt(hit,px+46,py-54,12,false);
    cue(hit,'slap','slap',{actor:actors.length-1,hit:numbers.at(-1)});
    loop('waterpet','idle',hit+.3,Math.min(leave,t+p.interval),.72,petPose);
 }
 span(leave,leave+.56,wp.exit.n,(t,u,i)=>pet(t,px,py,'waterpet',wp.exit.first+i,clamp((1-u)*3)));
 pet(leave+.56,px,py,'waterpet',wp.exit.first+wp.exit.n-1,0);
 // Keep V4's casting beats and independent projectile artwork. No combat RNG.
 let hitIndex=0;
 for(const s of base.shots){
    if(s.y<600||s.t===birth)continue;
    const i=hitIndex++,k=s.k,small=i%4===0&&!(s.t>ready&&((s.t-ready)%r.interval)<1.14);
    const rank=i%5===2?ranks.find(r=>r.start<s.t&&r.end>s.t+.62&&r.y(s.t)>135):null;
    const at=t=>rank?[rank.x,rank.y(t)-22]:small?[x,tx(t)-24]:[bx,by(t)-48];
    const [xx,yy]=at(s.t),arr=q(s.t+Math.hypot(xx-s.x,yy-s.y)/860);
    const [X,Y]=at(arr);
    const hero=heroes[k],cast=hero.poses.find(c=>Math.abs(c[0]-s.t)<.01);
    const direction=X>=hero.x?1:-1;
    if(cast)cast[1]=direction;
    const origin=hero.x+direction*Math.abs(s.x-hero.x);
    const castId='shot'+shots.length;
    cue(s.t,'launch','cast_'+hero.kind,{cast:castId,shot:shots.length,fx:[effects.length]});
    shots.push({...s,x:q(origin),arr,stop:arr,dx:q(X-origin),dy:q(Y-s.y)});
    fx('spark'+k,s.t,origin,s.y,.27);fx('hit'+k,arr,X,Y,.32);
    const isBoss=!rank&&!small,crit=i%9===2;
    const n=Math.round((18+5*k)*(crit?1.5:1)*(isBoss&&guarded(arr)?b.guard_factor:1));
    // Keep the leader's right-hand readouts clear of the pet's ears and tail.
    const right=i%2===1;
    const labelY=isBoss&&right&&arr>arrive&&Math.abs(Y-py)<54?py-76:Y-24;
    hurt(arr,X+(isBoss?(right?10:-10):0),labelY,n,crit,isBoss);
    cue(arr,'impact',crit?'critical':'hit_'+hero.kind,{cast:castId,hit:numbers.at(-1),fx:[effects.length-1]});
 }
 const blessings=new Map();
 for(const e of base.effects){
   if(e.key==='bless'){
      if(!blessings.has(e.t))blessings.set(e.t,cue(e.t,'skill','bless',{fx:[]}));
      blessings.get(e.t).fx.push(effects.length);
      effects.push(e);
   }
   if(['beam','dragon','vortex','zone'].includes(e.key)){
      cue(e.t,'skill',e.key==='zone'?undefined:e.key,{fx:[effects.length]});
      if(e.key==='beam'||e.key==='dragon')effects.push(e);
   }
   if(e.key.startsWith('sky')){
      cue(e.t,'telegraph',undefined,{fx:[effects.length]});
      const t=e.t+.083;
      effects.push({...e,x:bx,y:q(by(t)-8)});
      hurt(t,bx+10,by(t)-68,guarded(t)?13:26,false,true);
      cue(t,'lightning','storm',{hit:numbers.at(-1)});
   }
   if(e.key==='zone')effects.push({...e,x:bx,y:q(by(e.t)-8)});
   if(e.key==='vortex')effects.push({...e,x:148,y:225});
 }
 for(const a of actors)if(a.track)a.track.sort((l,r)=>l[0]-r[0]);
 numbers.sort((a,b)=>a.time-b.time);
 data.hud.push([0,2510,85,b.hp]);
 for(const [at,dw,dg,dh] of ledger.sort((a,b)=>a[0]-b[0])){
   const [,wall,gold,hp]=data.hud.at(-1);
   data.hud.push([at,wall+dw,gold+dg,hp+dh]);
 }
 for(const [god,h] of heroes.entries())for(const [at,side] of h.poses)
    cue(Math.max(0,at-.35),'gesture',undefined,{pose:[god,at,side]});
 for(let i=1;i<data.hud.length;i++)cue(data.hud[i][0],'meter',undefined,{meter:i});
 events.sort((a,b)=>a.t-b.t);
 events.forEach((e,id)=>{
    e.id=id;
    if(e.hit)e.hit=numbers.indexOf(e.hit);
 });
 return {data,turns};
}
module.exports={sequence,layout};
