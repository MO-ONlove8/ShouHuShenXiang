// Bake the studio's V4 hand-authored per-actor poses and isolated effects.
// Only geometry and event cues are sampled. No video or composited battle frames.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');

const deps=path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const dep=name=>require(require.resolve(name,{paths:[__dirname,path.dirname(deps)]}));
const {chromium}=dep('playwright'),sharp=dep('sharp');
const v=path.resolve(__dirname,'../../production/art/five-realms-motion-v4');
const out=path.resolve(__dirname,'../../src/creator/assets/resources');
const clip=require(path.join(v,'motion.js'));
const q=n=>Math.round(n*1000)/1000;
function cues(){
  const actors=[],hud=[],numbers=[],effects=[];
  const {events,frames,heroes,shots}=clip;
  const flagged=new Set([2,11,23,36,52,67,76,92,104,112,127,136]);
  for (let i=0;i<frames.length;i+=4) {
    const {wall,gold,units}=frames[i],t=i/60;
    const boss=units.find(e=>e.kind==='peng');
    const hp=boss?.hp??0;
    if (!hud.length||wall!==hud.at(-1)[1]||gold!==hud.at(-1)[2]||hp!==hud.at(-1)[3])
      hud.push([q(t),wall,gold,hp]);
    for(const u of units){
      const a=actors[u.id]??={kind:u.kind,start:q(t),samples:[]};
      const attack=u.atk<900?t-u.atk-u.prep:-9;
      a.samples.push([q(u.x),q(u.y),q(u.stride),q(attack),q(u.hit),q(u.dead),q(u.freeze)]);
    }
  }
  for (const e of events) {
    if(e.kind==='number'){
      numbers.push({time:q(e.t),x:q(e.x),y:q(e.y),value:e.n,critical:flagged.has(numbers.length),boss:e.id===0});
      continue;
    }
    const key=e.kind==='hit'||e.kind==='spark'?e.kind+e.k:e.kind==='strike'?
      e.ordinal==null?'boltline':'sky'+e.ordinal:e.kind;
    const rise=e.kind==='strike'?.083:0;
    effects.push({key,t:q(e.t-rise),duration:q(e.len+rise),x:q(e.x),y:q(e.ground??e.y),
      dx:q((e.b?.x??e.x)-e.x),dy:q((e.b?.y??e.y)-e.y)});
  }
  numbers.sort((a,b)=>a.time-b.time);
  return {version:1,duration:clip.duration,rate:15,actors,hud,numbers,effects,
    heroes:heroes.map(h=>({kind:h.type,x:q(h.x),poses:h.poses.map(m=>[q(m.t),m.flip?-1:1])})),
    shots:shots.map(s=>({k:s.k,t:q(s.t),arr:q(s.arr),stop:q(s.end??s.arr),
       x:q(s.a.x),y:q(s.a.y),dx:q(s.b.x-s.a.x),dy:q(s.b.y-s.a.y)}))};
}
// This function runs inside the project's V4 drawing environment. Cut out individual
// actors at their own local foot origin, independently of all other scene nodes.
function bake(onlyBeam){
 const strips={};
 function add(key,w,h,ox,oy,count,rate,fn){
   const b=document.createElement('canvas'),cw=Math.round(w*rate)+4,ch=Math.round(h*rate)+4;
   const cols=Math.min(Math.floor(2048/cw),Math.ceil(Math.sqrt(count*ch/cw)));
   b.width=cols*cw;b.height=Math.ceil(count/cols)*ch;
   if(b.height>2048)throw Error(key+' too tall: '+b.height);
   const ctx=b.getContext('2d');
   for(let i=0;i<count;i++){
     const x=i%cols*cw+2,y=Math.floor(i/cols)*ch+2;
     ctx.save();ctx.translate(x,y);ctx.scale(rate,rate);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
     ctx.translate(ox,oy);ctx.lineJoin=ctx.lineCap='round';c=ctx;
     fn(i/count,i);ctx.restore();
   }
   strips[key]={w,h,ox,oy,cw,ch,cols,count,png:b.toDataURL().split(',')[1]};
 }
 dry=false;F={units:[]};
 // Render in local coordinates. Keep both ends visible and the origin centred.
 // The game controls the release after the last hit, independently of the ribbon motion.
 add('beam',92,680,46,635,20,.65,(_,i)=>{
   T=1+i/34;
   beam({x:0,y:0,b:{x:0,y:-615}},.28);
 });
 if(onlyBeam)return strips;
 for(const h of heroes){
   add(h.type,92,92,46,72,18,1.5,(p,i)=>{
     T=i===0?0:1+(i-9)*.042; c.translate(-h.x,-h.y);
     drawHero({...h,moves:[{t:1,until:1,flip:false,special:''}]});
   });
 }
 for(const [kind,box] of [['march',54],['tide',56],['run',49]]){
   add(kind,68,68,34,54,16,1.5,(p,i)=>{
     T=3;
     const u={id:2,x:250,y:100,box,kind,stride:i/12,dead:999,hit:-9,freeze:-1,slow:-1,prep:0,atk:i<12?999:T-[-.4,-.22,.05,.24][i-12]};
     c.translate(-250,-100);drawUnit(u);
   });
 }
 add('peng',156,156,78,78,12,1.5,(p,i)=>sprite('peng',[0,1,2,3,4,5,6,5,4,3,7,8][i],0,0,151,false,0,true));
 add('shadow',64,20,32,10,1,1,()=>{oval(0,0,30,8.7,'#23244433');oval(0,0,19.5,4.8,'#15203733')});
 for(let k=0;k<6;k++){
   add('shot'+k,76,180,38,36,k===1?4:1,1.25,(p,i)=>{
     T=1+i*.024;
     projectile({t:T-.18,arr:T+.18,k,used:[],a:{x:0,y:130},b:{x:0,y:k===2?-76:-130}});
   });
   for(const kind of ['hit','spark']){
     add(kind+k,90,90,45,45,7,1,(p)=>{
       T=1+p*.36;effect({x:0,y:0,t:1,len:.36,kind,k,id:2});
     });
   }
 }
 for(const [key,kind,w,h,ox,oy,n,rate] of [
   ['sky0','strike',244,428,122,346,12,1],['sky1','strike',244,428,122,346,12,1],['sky2','strike',244,428,122,346,12,1],
   ['boltline','strike',132,254,66,204,9,1],['bolt','bolt',112,112,56,56,8,1],
   ['vortex','vortex',146,172,73,127,48,1],['down','down',86,90,43,60,8,1],['wall','wall',108,108,54,54,7,1],
   ['warning','warning',90,66,45,33,6,1],['zone','zone',426,464,213,266,18,.57],['frost','frost',144,154,72,112,10,1],
   ['bless','bless',74,104,37,81,12,1],['ignite','ignite',160,160,80,80,8,1]
 ]){
   const sky=key.startsWith('sky'),lift=kind==='strike'?.083:0;
   const e=sky?skyEvents.find(e=>e.ordinal===+key.at(-1)&&e.targets.includes(0)):
     events.find(e=>e.kind===kind&&(e.ordinal===undefined));
   if(!e)continue;
   add(key,w,h,ox,oy,n,rate,(u,i)=>{
     T=e.t-lift+(e.len+lift)*(u+.33/n);
     c.translate(-e.x,-(e.ground??e.y));
     effect(e);
   })
 }
 const dragon=events.find(e=>e.kind==='dragon');
 add('dragon',144,264,72,66,24,1,p=>{
   const u=.28+p*.53;
   T=dragon.t+dragon.travel*u;
   const x=dragon.x+(dragon.b.x-dragon.x)*u,y=dragon.y+(dragon.b.y-dragon.y)*u;
   c.translate(-x,-y);wyrm(dragon,p)
 });
 return strips;
}
async function run(){
 fs.mkdirSync(out,{recursive:true});
 const cached=path.join(process.env.LOCALAPPDATA||'', 'ms-playwright/chromium-1254/chrome-win64/chrome.exe');
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined)});
 let strips;
 const onlyBeam=process.argv.includes('--beam');
 try{
   const page=await browser.newPage();
   await page.route('http://v4.local/**',route=>{
     const item=new URL(route.request().url()).pathname.slice(1);
     return /^(stage\.html|(?:motion|atlas|draw)\.js|art\/[a-z]+\.png)$/.test(item)?
       route.fulfill({path:path.join(v,item)}):route.abort();
   });
   await page.goto('http://v4.local/stage.html');
   await page.evaluate(()=>ready.then(()=>true));
   strips=await page.evaluate(bake,onlyBeam);
 } finally {await browser.close()}
 if(onlyBeam){
   const {png,...beam}=strips.beam;
   await sharp(Buffer.from(png,'base64')).png({palette:true,colours:80,effort:5,dither:0}).toFile(path.join(out,'beam.png'));
   for(const name of ['stage','ensemble','play_ui']){
     const file=path.join(out,name+'.json');
     const obj=JSON.parse(fs.readFileSync(file));
     obj.strips.beam=beam;
     fs.writeFileSync(file,JSON.stringify(obj)+'\n');
   }
   return;
 }
 const data=cues();
 for(const e of data.effects)assert.ok(strips[e.key],e.key);
 for(const [key,strip] of Object.entries(strips)){
    const buffer=Buffer.from(strip.png,'base64');delete strip.png;
    await sharp(buffer).png({palette:true,...(key==='beam'?{colours:80,effort:5,dither:0}:{quality:93,effort:3,dither:.25})}).toFile(path.join(out,key+'.png'));
 }
 // Keep only the art below the old stage caption. The header and meters are dynamic.
 await sharp(path.join(v,'art/hud.png')).extract({left:0,top:240,width:780,height:1448}).png({palette:true,quality:94}).toFile(path.join(out,'hud.png'));
 await sharp(path.join(v,'art/valley.png')).jpeg({quality:90,mozjpeg:true}).toFile(path.join(out,'valley.jpg'));
 fs.writeFileSync(path.join(out,'stage.json'),JSON.stringify({...data,strips})+'\n');
 console.log(Object.keys(strips).length,'animations,',data.actors.length,'actors,',data.numbers.length,'numbers');
}
run().catch(e=>{console.error(e);process.exitCode=1});
