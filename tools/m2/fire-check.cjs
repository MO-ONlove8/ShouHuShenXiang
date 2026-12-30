// Compare the same controlled cast at 60 display samples/s, using actual exported Cocos sprites.
if(process.argv.includes('--before'))process.env.M2_DELIVERY='m26';
const {run}=require('./play.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const baseline=process.argv.includes('--before');
const out=path.join(baseline?path.resolve(__dirname,'../../production/technical/m27-2026-12-16'):require('./delivery.cjs').directory,'qa');
fs.mkdirSync(out,{recursive:true});
run(async open=>{
 for(const h of baseline?[844]:[844,694,910]){
  const {f,p,errors}=await open(390,h);
  const result=await f.evaluate(({h,baseline})=>{
   const {component,b,cc}=window.inspectM2;
   component.ready=false;
   b.engine.seed=()=>5;
   b.send('start',{preference:'fire'});
   b.send('summon');
   cc.game.pause();
   const top=h===694?24:h===910?59:47;
   const host=h===910?'tt':'wx';
   globalThis[host]={getWindowInfo:()=>({windowWidth:390,windowHeight:h,statusBarHeight:top})};
   b.hud.layout(h);
   delete globalThis[host];
   b.configure();
   const c=b.combat,frame=b.frame,art=c.art.sheets.beam;
   const z={id:'probe',kind:'fire_beam',origin:{x:50,y:0},direction:{x:h===694?-1:h===910?.34:0,y:1},bornAt:0,endAt:.25,halfWidth:2.5};
   z.fireView={slot:frame.roster.units[0].slot,aim:{x:h===694?2:h===910?77:53.1847133758,y:h===694?15:78}};
   const beams=[z],none=[];
   const live=()=> (c.firePool||c.fx).list.filter(v=>v.node.active&&v.sheet===art);
   function show(j){
     const t=j/60,sim=Math.floor(j/3)/20;
     if(j%3===0)b.refresh({...frame,now:sim,zones:sim<=.25?beams:none},false);
     if(c.animateFire&&j%3!==0)c.animateFire(t,false);
   }
   function checkStraight(piece,{slot,aim}){
     const n=piece.node,rad=n.angle*Math.PI/180;
     const x=37.5+52.5*(slot%7),y=h-212+54*Math.floor(slot/7);
     if(Math.hypot(n.position.x-x,-n.position.y-y)>.1)throw Error('main beam begins at wall instead of caster');
     const dx=28+3.14*aim.x-x,dy=y-(h-300-aim.y*(h-420)/100-20);
     if(Math.abs(dx*Math.cos(rad)+dy*Math.sin(rad))>.1||dy*Math.cos(rad)-dx*Math.sin(rad)<=0)
       throw Error('beam misses initial target');
     if(c.fireLink?.list.some(v=>v.node.active))throw Error('second shaft at the wall');
   }
   function checkEdge(piece,w,vh){
     if(!piece)throw Error('missing fire');
     const node=piece.node,angle=node.angle*Math.PI/180,len=615*node.scale.y*.92;
     const x=node.position.x-Math.sin(angle)*len,y=-node.position.y-Math.cos(angle)*len;
     if(Math.abs(x-195)<w/2 && Math.abs(y-h/2)<vh/2)throw Error('fire ends inside screen at '+[x,y]+' for '+[w,vh]);
   }
   const samples=[],snapshots=[];
   for(let j=0;j<=39;j++){
     show(j);cc.game.step();
     const piece=live()[0];
     if(!baseline&&j<36){
       checkEdge(piece,b.width/b.scale,b.screenH/b.scale);
       checkStraight(piece,z.fireView);
     }
     samples.push(piece?[art.frames.indexOf(piece.sprite.spriteFrame),piece.sprite.color.a,+piece.node.scale.x.toFixed(3),+piece.node.scale.y.toFixed(3)]:null);
     if(h===844?[1,5,15,19,24,30,36].includes(j):j===9)snapshots.push([j,cc.game.canvas.toDataURL().split(',')[1]]);
   }
   if(!baseline){
     const many=Array.from({length:14},(_,slot)=>({...z,id:'fire-'+slot,bornAt:.05,endAt:.30,
       fireView:{slot,aim:{x:slot%7<3?98:2,y:1}}}));
     c.reset();
     const r=Array.from({length:6}).reduce(v=>v+1/120,0)-.05;
     c.show({...frame,now:.05,zones:many},b.engine,false,r);
     if(live().length!==14)throw Error('120 Hz first frame lost');
     c.show({...frame,now:.05,zones:many},b.engine,false);
     if(live().length!==14)throw Error('duplicate on redraw');
     live().forEach((piece,i)=>checkStraight(piece,many[i].fireView));
     c.animateFire(.41,false);
     live().forEach((piece,i)=>checkStraight(piece,many[i].fireView));
     const a=live()[0].sprite.color.a;
     c.show({...frame,now:.40,zones:[]},b.engine,false);
     if(live()[0].sprite.color.a!==a)throw Error('pause rewound');
     c.reset();
     if(live().length!==0)throw Error('cast survived restart');
     for(const [w,vh,dx,dy] of [[390,1000,0,1],[900,h,1,0],[520,h,-1,.1],[520,h,1,.1]]){
       c.layout(h,w,vh);
       c.show({...frame,now:0,zones:[{...z,fireView:undefined,direction:{x:dx,y:dy}}]},b.engine,true);
       checkEdge(live()[0],w,vh);
       c.reset();
     }
     c.layout(h,b.width/b.scale,b.screenH/b.scale);
   }
   const times=[];
   for(let k=0;k<46;k++){
     const start=performance.now();
     c.fireTime=0;
     for(let j=0;j<42;j++)show(j);
     if(k>=6)times.push((performance.now()-start)/42);
   }
   times.sort((x,y)=>x-y);
   return {samples,snapshots,header:b.hud.headerOffset??0,top,medianMs:times[20],p95Ms:times[37]};
  },{h,baseline});
  const prefix=(baseline?'old':'new')+'-'+h;
  for(const [j,img] of result.snapshots)fs.writeFileSync(path.join(out,prefix+'-'+j+'.png'),Buffer.from(img,'base64'));
  delete result.snapshots;
  fs.writeFileSync(path.join(out,prefix+'.json'),JSON.stringify(result,null,2));
  const frames=new Set(result.samples.filter(Boolean).map(v=>v[0])).size;
  console.log(prefix,frames,result.header,result.medianMs,result.p95Ms,errors);
  assert.deepEqual(errors,[]);
  if(!baseline){
    assert.equal(result.header,result.top);
    assert.ok(frames>=16);
    assert.ok(result.samples[15][1]>220&&result.samples[19][1]>110);
    assert.ok(result.samples[24][1]>result.samples[30][1]&&result.samples[30][1]>0);
    assert.ok(!result.samples[36]);
  }
  await p.close();
 }
 if(!baseline){
   const {f,p,errors}=await open(390,844);
   const resume=await f.evaluate(()=>{
     const {cc,component,b}=window.inspectM2;
     component.ready=false;
     b.engine.seed=()=>2;
     b.send('start',{preference:'fire'});b.send('summon');cc.game.pause();
     for(let i=0;i<174;i++)b.update(.05);
     const read=()=>b.combat.firePool.list.filter(v=>v.node.active)
       .map(({node})=>[node.position.x,-node.position.y,node.angle]);
     const before=read();
     b.suspend(true);b.suspend(false);
     const after=read();
     for(let i=0;i<7;i++)b.update(.05);
     const tail=read();
     for(let i=0;i<6;i++)b.update(.05);
     return {before,after,tail,cleared:read()};
   });
   assert.deepEqual(errors,[]);
   assert.equal(resume.before.length,1);
   assert.deepEqual(resume.before[0].slice(0,2),[90,632]);
   assert.deepEqual(resume.after,resume.before);
   assert.deepEqual(resume.tail,resume.before);
   assert.deepEqual(resume.cleared,[]);
   console.log('fire resume',resume);
   fs.writeFileSync(path.join(out,'fire-resume.json'),JSON.stringify(resume,null,2));
   await p.close();
 }
}).catch(e=>{console.error(e);process.exitCode=1});
