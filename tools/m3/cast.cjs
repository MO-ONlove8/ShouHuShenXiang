// Build runtime strips directly from the project's approved V2 turnaround pages.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {sharp,root,report,source,enemies}=require('./sources.cjs');
const frames={...require('./frames-field.cjs'),...require('./frames-elite.cjs'),...require('./frames-boss.cjs')};
const assets=path.join(root,'src/creator/assets'),res=path.join(assets,'resources');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const sheets={
 castField:{w:88,h:64,ox:44,oy:59,cw:158,ch:116,cols:12},
 castLeaders:{w:174,h:124,ox:87,oy:114,cw:265,ch:190,cols:7},
 castGuide:{w:72,h:72,ox:36,oy:36,cw:148,ch:148,cols:6}
};
const heights={charger:34,striker:42,weaver:36,frost_shell:35,flame_coat:40,thunder_mark:35,wind_sail:37,shifter:44,
 shield:46,stubborn:39,steady:47,recoil:35,healer:43,reviver:46,raider:81,siege:91,tide_thunder:81,magma_frost:80};
const jobs={castGuide:[],castField:[],castLeaders:[]};
// Locate the connected ink silhouette and fill enclosed highlights. White margins,
// captions, arrows and paper shadows outside the silhouette are never composited.
// Inset paper seen through the hammer handle, open shell and scarf loop.
const gaps={
 tide_thunder:[[951,449,1015,494]],
 siege:[[261,723,322,779],[649,729,681,772],[591,741,612,766],[1055,426,1101,461],[1344,392,1409,434]],
 recoil:[[988,838,1048,867],[1046,388,1143,424],[277,240,362,298]]
};
function cut(rgb,stride,rect,palette,flip,actor,front=false){
 const pale=front&&['tide_film','wind_sail'].includes(actor);
 const [x,y,r,b,center,masks=[]]=rect,w=r-x,h=b-y,n=w*h;
 const tags=new Int32Array(n),stack=new Int32Array(n);
 for(let j=0,i=0;j<h;j++)for(let k=0;k<w;k++,i++){
    const u=x+k,v=y+j,off=3*(v*stride+u);
    if(masks.some(([l,t,r,b])=>u>=l&&u<r&&v>=t&&v<b))continue;
    const lo=Math.min(rgb[off],rgb[off+1],rgb[off+2]),hi=Math.max(rgb[off],rgb[off+1],rgb[off+2]);
    if(j>h*.82&&hi-lo<28&&lo>129)continue;
    if((actor==='raider'&&u>=1260&&u<1350&&v>=790&&v<863&&lo<180)||lo<(pale?196:169)||(hi-lo>53&&lo<200))tags[i]=-1;
 }
 function flood(i,from,to,diag){
    let length=1;stack[0]=i;tags[i]=to;
    function add(k){if(tags[k]===from){tags[k]=to;stack[length++]=k;}}
    for(let q=0;q<length;q++){
        const k=stack[q];
        add(k-w);add(k+w);
        if(k%w>0){add(k-1);if(diag){add(k-1-w);add(k-1+w);}}
        if(k%w<w-1){add(k+1);if(diag){add(k+1-w);add(k+1+w);}}
    }
    return length;
 }
 let largest=0,id=0,best=0;
 for(let i=0;i<n;i++)if(tags[i]===-1){
    const size=flood(i,-1,++id,true);
    if(size>largest){largest=size;best=id;}
 }
 if(largest<n*.07)throw Error('Empty frame '+rect);
 let l=w,t=h,right=0,bottom=0;
 for(let i=0;i<n;i++){
    if(tags[i]!==best&&!(front&&actor==='shield'&&tags[i]&&i/n<.15)){tags[i]=0;continue;}
    const a=i%w,c=Math.floor(i/w);
    l=Math.min(l,a);t=Math.min(t,c);right=Math.max(right,a);bottom=Math.max(bottom,c);
 }
 for(let i=0;i<n;i++)if(!tags[i]&&(i<w||i>=n-w||i%w===0||i%w===w-1))flood(i,0,-2,false);
 const width=right-l+1,height=bottom-t+1;
 const data=Buffer.alloc(width*height*4);
 for(let j=t;j<=bottom;j++)for(let k=l;k<=right;k++){
    if(tags[j*w+k]===-2)continue;
    const offset=3*((j+y)*stride+x+k),p=4*((j-t)*width+(flip?right-k:k-l));
    let R=rgb[offset],G=rgb[offset+1],B=rgb[offset+2];
    if(!pale&&!(front&&actor==='tide_thunder'&&k>l+.37*width&&k<l+.63*width)&&Math.min(R,G,B)>236&&((front&&((actor==='reviver'&&j<t+.25*height)||(actor==='siege'&&k>l+.73*width)))||j>t+height*.57||gaps[actor]?.some(([a,c,d,e])=>k+x>=a&&j+y>=c&&k+x<d&&j+y<e)))continue;
    if(palette==='shifter'&&B>R+28&&G>R+12){[R,G,B]=[B,Math.round(.64*G+.36*R),R];}
    if(palette==='magma_frost'&&R>B+38&&R>1.25*G){[R,G,B]=[B,Math.round(.55*R+.45*G),R];}
    data[p]=R;data[p+1]=G;data[p+2]=B;data[p+3]=255;
 }
 const mid=center==null?width/2:center-x-l;
 return {image:sharp(data,{raw:{width,height,channels:4}}),width,height,mid:flip?width-mid:mid,ink:[l+x,t+y,width,height]};
}
async function build(){
 fs.mkdirSync(report,{recursive:true});
 const portraits=Object.keys(enemies),mapping={},sources={};
 for(const id of portraits){
    const file=source(id),{data,info}=await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject:true});
    sources[id]={file:path.relative(root,file).replaceAll('\\','/'),sha256:sha(file)};
    const row=frames[id],leader=enemies[id].kind==='boss',sheet=leader?'castLeaders':'castField';
    const cache=new Map();
    async function pose(rect,state,index,alt=false){
        const guide=state==='hero',key=guide?'castGuide':sheet,s=sheets[key];
        const flip=(state==='attack'&&index===2&&['charger','striker'].includes(id))||
            (state==='walk'&&id==='thunder_mark');
        const hash=JSON.stringify([rect,alt,flip]);
        if(cache.has(hash))return cache.get(hash);
        const {image,width,height,mid,ink}=cut(data,info.width,rect,alt?id:'',flip,id);
        const unit=(s.ch-4)/s.h;
        let tall=guide?66:heights[id];
        if(state==='special'&&id==='reviver'&&index===1)tall=30;
        if(state==='attack'&&id==='striker'&&index===1)tall=54;
        if(state==='attack'&&id==='siege'&&index===1)tall=104;
        const ox=guide?width/2:mid;
        const scale=Math.min(tall/height,(guide?66:leader?139:73)/width,(s.w/2-2)/Math.max(ox,width-ox))*unit;
        const W=Math.round(width*scale),H=Math.round(height*scale);
        const left=Math.round((s.cw-W)/2+(width/2-ox)*scale);
        const top=guide?Math.round((s.ch-H)/2):Math.round(2+s.oy*unit-H);
        if(left<2||top<2||left+W>s.cw-2||top+H>s.ch-2)throw Error('Bleed '+id);
        const input=await image.resize(W,H,{fit:'fill'}).png().toBuffer();
        const i=jobs[key].length;cache.set(hash,i);
        jobs[key].push({input,id,state,index,alt,flip,rect,ink,fit:[left,top,W,H]});return i;
    }
    await pose(row.hero,'hero',0);
    if(!row.walk)continue;
    const obj=mapping[id]={sheet};
    for(const state of ['walk','attack','special','altWalk','altAttack']){
        const alt=state.startsWith('alt');
        if(alt&&!['shifter','magma_frost'].includes(id))continue;
        const name=alt?state.slice(3).toLowerCase():state;
        // The knight's inset diagrams are busts, use full-body alternate poses.
        const poses=id==='shifter'&&name==='special'?[]:row[name];
        obj[state]=[];
        for(let i=0;i<poses.length;i++)obj[state].push(await pose(poses[i],name,i,alt));
    }
 }
 const atlas=path.join(res,'play_ui.json'),ui=JSON.parse(fs.readFileSync(atlas,'utf8'));
 const proof={sources,atlases:{}};
 for(const [key,list] of Object.entries(jobs)){
    const s=sheets[key];s.count=list.length;ui.strips[key]=s;
    const width=s.cw*s.cols,height=s.ch*Math.ceil(list.length/s.cols);
    if(Math.max(width,height)>2048)throw Error(key+' overflow '+list.length);
    const file=path.join(res,key+'.png');
    await sharp({create:{width,height,channels:4,background:'#00000000'}})
      .composite(list.map(({input,fit},i)=>({input,left:i%s.cols*s.cw+fit[0],top:Math.floor(i/s.cols)*s.ch+fit[1]})))
      .png({palette:true,colours:256,dither:.12,effort:5}).toFile(file);
    proof.atlases[key]={...s,sha256:sha(file),frames:list.map(({input,...record})=>record)};
    console.log(key,width,height,s.count,fs.statSync(file).size);
 }
 fs.writeFileSync(atlas,JSON.stringify(ui)+'\n');
 fs.writeFileSync(path.join(report,'manifest.json'),JSON.stringify(proof,null,2)+'\n');
 const lines=Object.entries(mapping).map(([id,row])=>'    '+id+':'+JSON.stringify(row)+',');
 fs.writeFileSync(path.join(assets,'EnemyFrames.ts'),[
    '// Generated by tools/m3/cast.cjs from the approved V2 sheets.',
    'export type Poses={sheet:string;walk:number[];attack:number[];special:number[];altWalk?:number[];altAttack?:number[]};',
    'export const portraits:string[]='+JSON.stringify(portraits)+';',
    'export const enemyFrames:Record<string,Poses>={',...lines,'};',''].join('\n'));
}
module.exports={cut,heights};
if(require.main===module)build().catch(e=>{console.error(e);process.exitCode=1;});
