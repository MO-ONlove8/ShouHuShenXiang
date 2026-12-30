// Bake the three authored rigs to transparent, independently anchored Cocos frames.
// Usage: node tools/m2/actors.cjs (run after art.cjs if the V4 cast changes).
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const deps=path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node');
const dep=name=>require(require.resolve(name,{paths:[__dirname,deps]}));
const {chromium}=dep('playwright'), sharp=dep('sharp');
const {sequence,layout}=require('./sequence.cjs');
const dir=path.resolve(__dirname,'../../src/creator/assets/resources');
const rules=require('../../prototypes/five-gods-v2/data/actor_combat.json');
function paint({plan,turns}){
 const strips={};
 function bake(key,w,h,ox,oy,scale,count,paint){
    const cw=w*scale+4,ch=h*scale+4;
    const cols=Math.min(count,Math.floor(2048/cw));
    const canvas=document.createElement('canvas');
    canvas.width=cw*cols;canvas.height=ch*Math.ceil(count/cols);
    if(canvas.height>2048)throw Error(key+' too tall');
    const c=canvas.getContext('2d',{willReadFrequently:true});
    for(let i=0;i<count;i++){
       const x=i%cols*cw,y=Math.floor(i/cols)*ch;
       c.save();c.beginPath();c.rect(x,y,cw,ch);c.clip();
       c.translate(x+2+ox*scale,y+2+oy*scale);c.scale(scale,scale);
       c.lineCap=c.lineJoin='round';paint(c,i);c.restore();
       const px=c.getImageData(x,y,cw,ch).data;
       for(let j=0;j<px.length/4;j++)if(px[4*j+3]>5 &&
          (j%cw<2||j%cw>=cw-2||j<2*cw||j>=(ch-2)*cw))throw Error('Clipped '+key+' #'+i+' '+(j%cw)+','+Math.floor(j/cw));
    }
    strips[key]={w,h,ox,oy,cw,ch,count,cols,png:canvas.toDataURL().split(',')[1]};
 }
 function poses(key,box,draw,...extra){
    const frames=[];
    for(const [name,{first,n,contact,cycle}] of Object.entries(plan[key])){
       if(first!==frames.length)throw Error(name);
       for(let i=0;i<n;i++){
          const u=contact ? i<=contact ? .67*(i/contact) : .67+.33*(i-contact)/(n-1-contact) : i/(cycle?n:n-1);
          frames.push([name,u]);
       }
    }
    bake(key,...box,frames.length,(c,i)=>draw(c,...frames[i],...extra));
 }
 const elephant=[168,198,84,145,1.5];
 poses('armored',elephant,drawBulwark,1);
 poses('unsealed',elephant,drawBulwark,0);
 bake('fold',...elephant,turns.length,(c,i)=>drawBulwark(c,...turns[i]));
 poses('thrower',[68,68,34,60,2],drawThrower);
 poses('waterpet',[104,84,52,70,2],drawWaterPet);
 bake('splash',92,70,46,50,2,10,(c,i)=>drawPetSplash(c,i/10));
 // Debris and light only. The Cocos label reads the actual signed wall event.
 bake('barricade',104,80,52,58,1.5,10,(c,i)=>{
    const u=i/10,fade=1-u;
    c.globalAlpha=fade;c.globalCompositeOperation='lighter';
    const halo=c.createRadialGradient(0,0,0,0,0,28+17*u);
    halo.addColorStop(0,'#ffffd4');halo.addColorStop(.38,'#ffb325aa');halo.addColorStop(1,'#ff740000');
    c.fillStyle=halo;c.fillRect(-48,-46,96,66);
    c.lineWidth=3*fade;c.strokeStyle='#fff7ad';
    c.beginPath();c.ellipse(0,0,11+36*u,4+10*u,0,0,Math.PI*2);c.stroke();
    for(let j=-5;j<=5;j++){
       c.save();c.rotate(.297*j);
       const v=j%2===0?34:20,r=7+v*u;
       c.translate(0,-r);c.fillStyle=j%2===0?'#ffe790':'#ffa124';
       c.beginPath();c.moveTo(-3,0);c.lineTo(0,-v*.63*fade);c.lineTo(3,0);c.lineTo(0,6);c.fill();
       c.restore();
    }
 });
 bake('stone',26,58,13,46,2,18,(c,i)=>{
    const u=i/18;
    if(i>5){
       c.save();c.rotate(-.06);
       const length=10+30*u;
       const fade=c.createLinearGradient(0,0,0,-length);
       fade.addColorStop(0,'#ffb332ed');fade.addColorStop(.5,'#ffe7997c');fade.addColorStop(1,'#ffedbd00');
       c.fillStyle=fade;
       c.beginPath();c.moveTo(-6,0);c.lineTo(-1,-length);
       c.lineTo(6,0);c.fill();
       c.strokeStyle='#fffad1be';c.lineWidth=1.35;
       c.beginPath();c.moveTo(-5,0);c.lineTo(-7,-length*.6);c.stroke();
       c.restore();
    }
    c.rotate(u*2.75*Math.PI);drawStone(c);
 });
 return strips;
}
async function main(){
 const cached=path.join(process.env.LOCALAPPDATA||'', 'ms-playwright/chromium-1254/chrome-win64/chrome.exe');
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined)});
 const base=require(path.join(dir,'stage.json'));
 const {data,turns}=sequence(base,rules);
 let sheets;
 try{
    const p=await browser.newPage();
    for(const name of ['bulwark','thrower','waterpet'])await p.addScriptTag({path:path.join(__dirname,'actors',name+'.js')});
    sheets=await p.evaluate(paint,{plan:layout,turns});
 }finally{await browser.close()}
 for(const [key,strip] of Object.entries(sheets)){
    const raw=Buffer.from(strip.png,'base64');delete strip.png;
    data.strips[key]=strip;
    const f=path.join(dir,key+'.png');
    await sharp(raw).png({palette:true,colours:256,effort:4,dither:.15}).toFile(f);
    console.log(key,strip.count,fs.statSync(f).size);
 }
 const used=new Set(['shadow',...data.actors.map(a=>a.kind),...data.heroes.map(a=>a.kind),
   ...data.effects.map(e=>e.key),...data.shots.map(s=>'shot'+s.k),...Object.keys(sheets)]);
 for(const key of Object.keys(data.strips))if(!used.has(key))delete data.strips[key];
 for(const a of data.actors)if(a.track)for(const [t,x,y,key,i] of a.track){
    assert.ok(Number.isFinite(t+x+y)&&i>=0&&i<data.strips[key].count,key+' '+i);
 }
 fs.writeFileSync(path.join(dir,'ensemble.json'),JSON.stringify(data)+'\n');
 console.log(data.actors.length,data.numbers.length,data.hud.at(-1));
}
main().catch(e=>{console.error(e);process.exitCode=1});
