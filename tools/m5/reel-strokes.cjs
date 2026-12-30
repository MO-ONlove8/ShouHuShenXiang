// Render the original hand, trail, impact and projectile functions separately.
// Coordinates in the film are 720-wide, individual sprites use a 390-wide stage.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright'),sharp=require('sharp');
const root=path.resolve(__dirname,'../..'),work=path.join(root,'production/art/pocket-reel-2026-12-30/work');
const output=path.join(root,'src/creator/assets/resources/reel_strokes.png');
async function render(){
  const browser=await chromium.launch({channel:'msedge',args:['--allow-file-access-from-files']});
  try{
    const page=await browser.newPage({offline:true});
    await page.goto(pathToFileURL(path.join(work,'stage.html')).href);
    await page.evaluate(()=>Promise.all([ready,faceReady]));
    const data=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');
      canvas.width=2048;canvas.height=1840;
      // Use the same drawing helpers on a transparent surface. The stage itself is opaque.
      const ctx=canvas.getContext('2d');
      const src=projectile.toString();
      const tailStart=src.indexOf('at();add()'), glowStart=src.indexOf('glow(x,y,55');
      if(tailStart<0||glowStart<tailStart)throw Error('projectile body changed');
      const straight=src.slice(0,src.indexOf('let curve='))+
        'let point=u=>[(u-p)*500,0];'+src.slice(src.indexOf('let [x,y]=point'));
      const head=straight.slice(0,straight.indexOf('at();add()'))+'const size=.65;'+straight.slice(straight.indexOf('glow(x,y,55'));
      const trail=straight.slice(0,straight.indexOf('glow(x,y,55'))+'}';
      const helpers=[at,line,oval,glow,glint,spray,sprite,tail,zline,handCharge,impact].map(fn=>fn.toString()).join('\n');
      const bind=new Function('c',helpers+'\nconst pop=()=>c.restore(),add=()=>{c.globalCompositeOperation="lighter"};return {head:('+head+'),trail:('+trail+'),zline,handCharge,impact};');
      const fx=bind(ctx);
      function cell(x,y,w,h,scale,ox,oy,draw){
        ctx.save();ctx.beginPath();ctx.rect(x+2,y+2,w-4,h-4);ctx.clip();
        ctx.translate(x+ox,y+oy);ctx.scale(scale,scale);ctx.lineCap=ctx.lineJoin='round';
        ctx.imageSmoothingQuality='high';draw();ctx.restore();
      }
      const tile=(i,draw)=>cell(i%16*128,Math.floor(i/16)*128,128,128,124/136,64,64,draw);
      for(let k=0;k<5;k++){
        for(let i=0;i<14;i++){
          const d=-.34+(i+.5)*.57/14;
          tile(k*14+i,()=>fx.handCharge({sx:0,sy:0},k,d,false,1));
        }
        for(let i=0;i<10;i++){
          U=i*.041;
          tile(70+k*10+i,()=>fx.impact({id:k+13,k,x:0,y:0,at:0,show:true}));
        }
      }
      [0,1,2,4].forEach((k,j)=>{
        for(let i=0;i<6;i++){
          U=1+i/31;
          const q={k,sx:-350,sy:0,x:150,y:0,at:U-.35,end:U+.15,id:i+3};
          tile(120+j*6+i,()=>fx.head(q));
          cell(340*i,1152+j*76,340,76,2,306,38,()=>fx.trail(q));
        }
      });
      for(let i=0;i<12;i++)cell(160*i,1456,160,384,1,80,376,
        ()=>fx.zline(0,0,0,-368,i+11,4.2,1));
      return canvas.toDataURL().split(',')[1];
    });
    const png=await sharp(Buffer.from(data,'base64')).png({palette:true,colours:256,dither:.2,effort:7}).toBuffer();
    if(process.argv.includes('--check'))assert.ok(png.equals(fs.readFileSync(output)));
    else {assert.ok(process.argv.includes('--write'));fs.writeFileSync(output,png);}
    console.log('reel_strokes',png.length,'bytes');
  }finally{await browser.close();}
}
render().catch(e=>{console.error(e);process.exitCode=1;});
