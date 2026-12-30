// Render the original hand, trail, impact and projectile functions separately.
// Coordinates in the film are 720-wide, individual sprites use a 390-wide stage.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright'),sharp=require('sharp');
const root=path.resolve(__dirname,'../..'),work=path.join(root,'production/art/pocket-reel-2026-12-30/work');
const output=path.join(root,'src/creator/assets/resources/reel_strokes.png');
async function render(){
  const browser=await chromium.launch({channel:'msedge',args:['--allow-file-access-from-files','--disable-gpu']});
  try{
    const page=await browser.newPage({offline:true});
    await page.goto(pathToFileURL(path.join(work,'stage.html')).href);
    await page.evaluate(()=>Promise.all([ready,faceReady]));
    const data=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');
      canvas.width=2048;canvas.height=1972;
      // Use the same drawing helpers on a transparent surface. The stage itself is opaque.
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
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
      // Thin white-hot core with a soft purple sheath. Each taper meets
      // the center of the next contact, independent of the length of a hop.
      const tau=2*Math.PI;
      const noise=(i,j)=>{const n=Math.sin(81.12*i+41.21*j)*34858.923;return n-Math.floor(n);};
      function path(points,ink,w){
        ctx.beginPath();ctx.moveTo(...points[0]);
        for(let j=1;j<points.length;j++)ctx.lineTo(...points[j]);
        if(w){ctx.strokeStyle=ink;ctx.lineWidth=w;ctx.stroke();}
        else{ctx.fillStyle=ink;ctx.closePath();ctx.fill();}
      }
      function light(x,y,r,hot){
        const g=ctx.createRadialGradient(x,y,0,x,y,r);
        const stops=hot?['#ffffff','#fff9ff','#dbb6ffdf','#a342ff5a','#5708ed00']:
          ['#f3e8ff','#dfbaffec','#b662ffbc','#812dff46','#5f20ef00'];
        [0,.10,.28,.59,1].forEach((u,j)=>g.addColorStop(u,stops[j]));
        ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
      }
      function thread(points,strength){
        for(const [w,color] of [[15,'#6308f41a'],[9,'#8022ff33'],[5.3,'#9e43ff74'],
                [3.2,'#b975ffd8'],[2.1,'#dfa9ff'],[1.13,'#fffaff']]){
          path(points,color,w*strength);
        }
      }
      function lineFrame(i){
        const nodes=[[0,0]];
        let drift=0;
        for(let j=1;j<36;j++){
          const t=j/36;
          drift=drift*.61+(noise(i,j)-.5)*4.2;
          const x=(drift+1.85*Math.sin(4*Math.PI*t+i*1.3))*Math.pow(Math.sin(t*Math.PI),.52);
          nodes.push([x,-200*t+3.6*(noise(i+5,j)-.5)]);
        }
        nodes.push([0,-200]);
        // Fine side branches are short, faint, and never resemble extra attacks.
        for(let j=0;j<2;j++){
          const p=3+Math.floor(noise(i,50+j)*26),[x,y]=nodes[p],s=(j+i)%2?1:-1;
          const a=3+noise(i+9,j)*4;
          ctx.save();ctx.globalAlpha=.41+.34*noise(i,71+j);
          thread([[x,y],[x+s*a*.63,y-5],[x+s*a*.49,y-7],[x+s*a,y-10],[x+s*a*1.32,y-16]],.46);
          ctx.restore();
        }
        thread(nodes,.96+.09*Math.sin(i*3.2));
        for(const p of [4+i%6,13+i%8]){
          const [x,y]=nodes[p];ctx.save();ctx.globalAlpha=.55;light(x,y,3.6,false);ctx.restore();
        }
      }
      function point(i,hit){
        const t=i/10,phase=i*tau/8;
        const r=hit?30-13*t:18+1.7*Math.sin(phase);
        const fade=hit?Math.min(1,(1-t)*1.6):1;
        ctx.save();ctx.globalAlpha=fade;
        light(0,0,r,hit);
        // A shifting knot of light leads the thread. At contact the charge
        // splits sideways before collapsing to a small star.
        for(let j=0;j<4;j++){
          const a=j*1.57+.41*i,spread=hit?6+3*t:3.4+noise(i,j);
          ctx.save();ctx.globalAlpha*=hit?.63*(1-t):.57;
          light(Math.cos(a)*spread,Math.sin(a)*spread,hit?12:7,false);
          ctx.restore();
        }
        const count=hit?7:4;
        for(let j=0;j<count;j++){
          const a=j*tau/count+noise(j,87)*.52+phase*.065;
          const length=(hit?13+11*noise(j,37):7+3*noise(j,23))*(hit?1-t*.37:1);
          ctx.save();ctx.rotate(a);
          const w=hit?1.75:.95;
          path([[-2,-w*1.48],[length*.46,-w*.5],[length+3,0],[length*.32,w],[-2,w*1.52]],'#bd77ff91');
          path([[0,-w],[length,0],[0,w]],'#fffaffdc');
          ctx.restore();
        }
        // Two twitching open filaments and a compact, irregular knot of light.
        for(let j=0;j<(hit?4:2);j++){
          const a=j*1.74+i*.17+noise(i,j)*.66;
          const l=hit?16+9*noise(i,80+j):6+4*noise(i,48+j);
          const start=hit?t*10+2:1;
          ctx.save();ctx.rotate(a);ctx.globalAlpha*=.83;
          thread([[start,0],[l*.51,2],[l*.67,-1.2],[l*.8,.4],[l,2.7]],hit?.54:.47);
          ctx.restore();
        }
        light(0,0,hit?13*(1-t*.62):7.1,true);
        ctx.restore();
      }
      for(let i=0;i<12;i++)cell(i*160,1456,160,384,1,80,2+203*380/206,()=>{
        ctx.scale(156/84,380/206);lineFrame(i);
      });
      for(let i=0;i<8;i++)cell(i*88,1840,88,88,84/44,44,44,()=>point(i,false));
      for(let i=0;i<10;i++)cell(704+i*132,1840,132,132,128/68,66,66,()=>point(i,true));
      return canvas.toDataURL().split(',')[1];
    });
    // A local sheet replaces only the isolated arc, leader and discharge rows.
    // Without it, the fully procedural sheet above remains reproducible.
    const optional=path.join(root,'production/local-effects/thunder.png');
    let atlas=sharp(Buffer.from(data,'base64'));
    if(fs.existsSync(optional)){
      const strip=await sharp(optional).ensureAlpha().raw().toBuffer({resolveWithObject:true});
      assert.deepEqual([strip.info.width,strip.info.height,strip.info.channels],[2048,516,4]);
      const original=await atlas.ensureAlpha().raw().toBuffer();
      original.set(strip.data,1456*2048*4);
      atlas=sharp(original,{raw:{width:2048,height:1972,channels:4}});
    }
    const png=await atlas.png({palette:true,colours:256,dither:.2,effort:7}).toBuffer();
    const {data:rgba,info:{width:w,height:h}}=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    let x0=w,x1=0,y0=h,y1=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(rgba[(y*w+x)*4+3]>1){
      x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);
    }
    const prior=JSON.parse(fs.readFileSync(output+'.meta','utf8'));
    const meta=require('./tide-vfx.cjs').frameMetadata(prior,{w,h,x0,x1,y0,y1});
    if(process.argv.includes('--check')){
      assert.ok(png.equals(fs.readFileSync(output)));
      assert.deepEqual(JSON.parse(fs.readFileSync(output+'.meta')),JSON.parse(meta));
    }
    else {assert.ok(process.argv.includes('--write'));fs.writeFileSync(output,png);fs.writeFileSync(output+'.meta',meta);}
    console.log('reel_strokes',png.length,'bytes');
  }finally{await browser.close();}
}
render().catch(e=>{console.error(e);process.exitCode=1;});
