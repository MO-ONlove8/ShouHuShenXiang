// GOD-015, battle panel 11. Offline sprite renderer for the existing StageArt
// atlas. Use the artist's RGB sheet as a texture; never ship the full sheet.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const spec=require('../../production/art/ice-phoenix-panel11-2026-12-15/flight.json');
const {canvas:[w,h],anchor:[ox,oy],root:[cx,cy],density,scale}=spec;
const clamp=x=>Math.max(0,Math.min(1,x));
function ease(x){const t=clamp(x);return t*t*(3-2*t)}
const tau=2*Math.PI;
const {sin,cos,abs}=Math;

// Bind pose is the exact panel 11 silhouette. The wrists lag the shoulder;
// use a short lift, a quicker return, then glide. Each side has its own UVs.
function pose(n){
 const t=tau*n/spec.count;
 const lift=p=>Math.pow(.5-.5*cos(p),2);
 const shoulder=.13*sin(t)-.18*lift(t);
 const wrist=.122*sin(t)-.31*(lift(t-.48)-lift(-.48));
 const c=cos(shoulder),s=sin(shoulder),u=cos(wrist),v=sin(wrist);
 const rotate=(x,y)=>[5+(x-5)*c-y*s,(x-5)*s+y*c];
 function outer(x,y){
    return rotate(23+(x-23)*u-(y+14)*v,-14+(x-23)*v+(y+14)*u);
 }
 function uv(x,y){
    // Inverse of the two joint rotations, smoothing the seam inside the wing.
    const a=5+(x-5)*c+y*s,b=y*c-(x-5)*s;
    const blend=ease((a-16)/14);
    return [a+blend*((a-23)*(u-1)+(b+14)*v),b+blend*((b+14)*(u-1)-(a-23)*v)];
 }
 return {t,outer,uv};
}

async function load(sharp){
 const bytes=fs.readFileSync(path.resolve(__dirname,'../..',spec.reference));
 assert.equal(require('node:crypto').createHash('sha256').update(bytes).digest('hex'),spec.reference_sha256);
 const {data,info}=await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([info.width,info.height,info.channels],[1536,1024,3]);
 const width=w*density,height=h*density;
 function frame(n){
   const {uv,t}=pose(n);
   const raw=Buffer.alloc(width*height*4);
   for(let j=0;j<height;j++)for(let i=0;i<width;i++){
     const x=((i+.5)/density-ox)/scale,y=((j+.5)/density-oy)/scale;
     const ax=abs(x);
     if(y< -42||y>91||ax>70)continue;
     const [wx,wy]=uv(ax,y);
     const wing=ease((ax-5)/5)*(1-ease((y-18)/11))*(1-ease((y-13)/10)*(1-ease((ax-16)/9)));
     let px=x+Math.sign(x)*wing*(wx-ax),py=y+wing*(wy-y);
     // Restrict the head socket: ice splinters over it belong to the trail,
     // not the crest. No tiles, neighbouring actors or staff in the draw.
     const r=abs(px);
     const upper=r<8?-19+.17*(px+1)**2:r<16?-9-(r-8)*1.1:r<24?-18-(r-16)*.55:-22+(r-24)*.47;
     let gate=ease((70-r)/6)*ease((py-upper+2)/4);
     if(py>11){
       const lower=11+7*ease((r-10)/14)-11*ease((r-37)/30);
       const plumes=ease((25-ax)/10);
       const beam=ease((22-ax)/13);
       const edge=plumes+(beam-plumes)*ease((y-28)/18);
       gate*=Math.max(edge,(1-ease((py-lower)/4))*(1-ease((y-19)/8)));
     }
     const trail=ease((y-31)/24);
     // Let the narrow, translucent wake decay behind the crystal tail.
     gate*=1-ease((y-56)/34);
     const sx=cx+px,sy=cy+py;
     const l=Math.floor(sx),k=Math.floor(sy),dx=sx-l,dy=sy-k;
     const at=3*(k*info.width+l),next=at+3*info.width;
     const channel=c=>(data[at+c]*(1-dx)+data[at+3+c]*dx)*(1-dy)
                           +(data[next+c]*(1-dx)+data[next+3+c]*dx)*dy;
     const red=channel(0),green=channel(1),blue=channel(2);
     // Panel 11 uses almost-white B values on all actual frost texels.
     // Key the neutral floor out at draw time, retaining the soft blue fringe.
     let alpha=ease((blue-194)/52)*gate;
     alpha*=1-trail*(.18+.16*sin(t-y*.24));
     alpha*=1-.32*trail;
     if(alpha<=0)continue;
     const offset=4*(j*width+i);
     raw[offset]=red*(1-.36*(1-alpha));raw[offset+1]=green;raw[offset+2]=Math.min(255,blue+42*(1-alpha));
     raw[offset+3]=Math.round(255*clamp(alpha));
   }
   return {input:raw,raw:{width,height,channels:4}};
 }
 return frame;
}

function layer(n,charged){
 const {outer,t}=pose(n);
 let s='';
 if(charged){
   for(const z of [-1,1]){
     const points=[[14,0],[24,-7],[22,-2],[37,-5],[34,-1],[50,0],[55,1]];
     const d='M'+points.map(([x,y],j)=>{
       const p=outer(x,y+(j===0||j===6?0:1.15*sin(2*t+j*3)));
       return [p[0]*z,p[1]];
     }).join(' ');
     for(const [c,width,alpha] of [['#4b34e3',6,.52],['#a046ff',3.6,.96],['#fff9ff',1.5,1]])
       s+='<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+width+'" opacity="'+alpha+'" stroke-linejoin="round" stroke-linecap="round"/>';
   }
 }else{
   s+='<defs><radialGradient id="wake"><stop stop-color="#ecffff" stop-opacity=".85"/><stop offset=".32" stop-color="#65eaff" stop-opacity=".7"/><stop offset="1" stop-color="#1068ff" stop-opacity="0"/></radialGradient></defs>';
   s+='<ellipse cx="0" cy="55" rx="13" ry="34" fill="url(#wake)" opacity="'+(.72+.16*sin(t))+'"/>';
   // A tapered glint through the ice plume. No extra projectile or hitbox.
   const drift=2.3*sin(t);
   const streak='M0 36 L'+[drift+4,48]+' '+[drift+1,58]+' '+[drift+3,55]+' 0 84 -2 67 -5 70 '+[drift-1,53]+' '+[drift-4,56]+'Z';
   s+='<path d="'+streak+'" fill="#77eeff" opacity=".74"/>';
   s+='<path d="M1 41 Q'+[drift+2,53]+' -1 62 L1 60 0 82 -2 64Z" fill="#f5ffff" opacity="'+(.8+.18*sin(t))+'"/>';
   for(let j=0;j<9;j++){
     const f=(n/spec.count+j*.382)%1,z=j%2?1:-1;
     const x=z*(6+(j%4)*3.7+4*sin(f*4+j)),y=19+f*67;
     const a=sin(Math.PI*f);
     s+='<g transform="translate('+x+' '+y+') rotate('+(z*23)+') scale('+(a*(j%3?.58:.83))+')" opacity="'+a+'"><path d="M0 -5L2 0 0 5 -2 0Z" stroke="#4386ff" fill="#abfaff" stroke-width=".8"/><path d="M0 -4L1 0 -1 1Z" fill="white"/></g>';
   }
 }
 return '<g transform="translate('+ox+' '+oy+') scale('+scale+')">'+s+'</g>';
}
module.exports={load,layer};
