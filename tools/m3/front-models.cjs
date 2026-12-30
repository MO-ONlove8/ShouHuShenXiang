// Approved plate registration. Every pose uses the same crop and root per monster.
const {sharp,root,source}=require('./sources.cjs');
const {cut,heights}=require('./cast.cjs');
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const report=path.join(root,'production/art/m35-2026-12-18');
const supplemental=path.join(root,'production/art/m32-front-2026-12-16');
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const sizes={marcher:41,runner:39,tide_film:42,thrower:47,...heights};
const base={...require('./front-light.cjs'),...require('./front-heavy.cjs')};
// Three supplement views. Knockout alpha is provided in the source.
const trio={
 striker:{rect:[8,8,797,707],chest:.45,split:.74,axis:.535},
 recoil:{rect:[813,3,1480,707],chest:.35,split:.67,axis:.405},
 healer:{rect:[1488,0,2120,712],chest:.45,split:.856,axis:.50}
};
const ids=Object.keys(base).filter(id=>!['bulwark','tempest'].includes(id));
async function sample(id,alt=false){
 const fixed=trio[id],spec={...base[id],...fixed};
 const file=fixed?path.join(supplemental,'three-front.png'):source(id);
 const [x,y,r,b]=spec.rect;
 let image;
 if(fixed)image=sharp(file).extract({left:x,top:y,width:r-x,height:b-y});
 else{
    const {data,info}=await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject:true});
    image=cut(data,info.width,[x,y,r,b,null,spec.exclude||[]],alt?id:'',false,id,true).image;
 }
 const png=await image.png().toBuffer();
 const {data,info}=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 let l=info.width,t=info.height,right=0,bottom=0;
 for(let j=0;j<info.height;j++)for(let i=0;i<info.width;i++){
    if(data[(j*info.width+i)*4+3]<96)continue;
    l=Math.min(l,i);t=Math.min(t,j);right=Math.max(right,i);bottom=Math.max(bottom,j);
 }
 const width=right-l+1,height=bottom-t+1;
 const body=await sharp(png).extract({left:l,top:t,width,height}).png().toBuffer();
 return {id,body,spec,width,height,sourceFile:path.relative(root,file).replaceAll('\\','/'),sha256:hash(file)};
}
async function sheet(){
 const list=[];
 for(const [index,id] of ids.entries()){
    const m=await sample(id);
    console.log(id,m.width,m.height);
    const scaled=await sharp(m.body).resize(178,168,{fit:'contain',background:'#00000000'}).png().toBuffer();
    list.push({input:scaled,left:182*(index%6),top:172*Math.floor(index/6)});
 }
 await sharp({create:{width:1092,height:688,channels:3,background:'#97b6ad'}}).composite(list).png().toFile(path.join(report,'models.png'));
}
module.exports={sample,sizes,ids,report,hash};
if(require.main===module)sheet();
