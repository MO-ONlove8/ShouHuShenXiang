// Offline inspection only. Proof from the shipped sheets at their native scale.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sharp=require(require.resolve('sharp',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const sha=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
const base='src/creator/assets/resources/';
const out=require('./delivery.cjs').directory+'/qa/';
const spec=require('../../production/art/ice-phoenix-panel11-2026-12-15/flight.json');
const {strips}=require('../../'+base+'play_ui.json');
const bird=require('./ice-phoenix.cjs');
async function check(key,frost){
 const png=fs.readFileSync(base+key+'.png'),s=strips[key];
 assert.deepEqual([s.w,s.h],spec.canvas);
 assert.deepEqual([s.ox,s.oy],spec.anchor);
 assert.equal(s.count,spec.count);
 const frames=[];
 for(let i=0;i<s.count;i++){
    const left=s.cw*(i%s.cols)+2,top=s.ch*Math.floor(i/s.cols)+2;
    const width=s.w*spec.density,height=s.h*spec.density;
    const {data}=await sharp(png).extract({left,top,width,height}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    let l=width,r=0,t=height,b=0,area=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      if(!data[(y*width+x)*4+3])continue;
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);area++;
    }
    const edge=Math.min(l,t,width-1-r,height-1-b);
    assert.ok(edge>=spec.clear_edge*spec.density&&area>500,key+' clipped or empty at '+i);
    frames.push({i,area,edge,sha256:sha(data),bounds:[l,t,r,b]});
 }
 assert.equal(new Set(frames.map(f=>f.sha256)).size,16);
 // Pose 16 must coincide with pose 0 after rasterization.
 const paint=async n=>{
    const overlay=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="248" height="252" viewBox="0 0 124 126">'+bird.layer(n,key==='chargedWing')+'</svg>');
    if(key==='chargedWing')return sharp(overlay).raw().toBuffer();
    const {input,raw}=frost(n);
    return sharp(input,{raw}).composite([{input:overlay}]).raw().toBuffer();
 };
 const initial=await paint(0),wrap=await paint(s.count);
 const delta=initial.reduce((d,x,i)=>d+Math.abs(x-wrap[i]),0)/initial.length;
 assert.ok(delta<.12);
 return {key,sha256:sha(png),delta,frames};
}
// Independently compare high-confidence ice pixels of the drawing to the
// packed glide pose, excluding the animated wake and free particles.
async function checkGlide(){
 const {data,info}=await sharp(spec.reference).removeAlpha().raw().toBuffer({resolveWithObject:true});
 const sheet=await sharp(base+'crystalWing.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const samples=[0,0,0],matched=[0,0,0],errors=[0,0,0];
 for(let y=810;y<=850;y++)for(let x=180;x<=304;x++){
   const src=(y*info.width+x)*3;
   if(data[src+2]<246)continue;
   const ix=Math.round(2+124+(x-243)*1.68-.5);
   const iy=Math.round(2+88+(y-828)*1.68-.5);
   const dst=(iy*sheet.info.width+ix)*4;
   const region=x<236?0:x>249?2:1;
   samples[region]++;
   if(sheet.data[dst+3]<185)continue;
   matched[region]++;
   for(let c=0;c<3;c++)errors[region]+=Math.abs(data[src+c]-sheet.data[dst+c]);
 }
 const result=samples.map((n,i)=>({region:['left','body','right'][i],samples:n,
    coverage:matched[i]/n,meanColorError:errors[i]/(3*matched[i])}));
 console.log(result);
 assert.ok(result.every(r=>r.samples>200&&r.coverage>.91&&r.meanColorError<18));
 fs.writeFileSync(out+'reference-check.json',JSON.stringify(result,null,2)+'\n');
}
async function review(){
 await checkGlide();
 assert.equal(sha(fs.readFileSync(spec.reference)),spec.reference_sha256);
 const frost=await bird.load(sharp);
 const report=await Promise.all(['crystalWing','chargedWing'].map(k=>check(k,frost)));
 fs.writeFileSync(out+'wing-proof.json',JSON.stringify(report,null,2)+'\n');
 console.log(report.map(s=>[s.key,s.frames.length,Math.min(...s.frames.map(f=>f.edge)),s.delta]));
 // Four columns of sky-blue vignettes, frames use fixed pivots throughout.
 const layers=[];
 for(let i=0;i<16;i++){
   const start=i%4*252+2,top=Math.floor(i/4)*256+2;
   for(const [j,name] of ['crystalWing','chargedWing'].entries()){
     const input=await sharp(base+name+'.png').extract({left:start,top,width:248,height:252}).png().toBuffer();
     for(let k=j;k<=1;k++)layers.push({input,left:i%4*580+37+k*258,top:Math.floor(i/4)*300+24});
   }
 }
 const ground=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2320" height="1200"><defs><radialGradient id="mist"><stop stop-color="#32668b"/><stop offset="1" stop-color="#102743"/></radialGradient><pattern id="bg" width="580" height="300" patternUnits="userSpaceOnUse"><rect width="580" height="300" fill="url(#mist)"/></pattern></defs><rect width="2320" height="1200" fill="url(#bg)"/></svg>');
 await sharp(ground).composite(layers).png().toFile(out+'paired-sheet.png');
}
review().catch(error=>{console.error(error);process.exitCode=1});
