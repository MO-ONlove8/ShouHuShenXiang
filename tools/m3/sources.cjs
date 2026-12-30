// Project-authored V2 character sheets. The approved PNGs are immutable.
const path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'../..');
const art=path.join(root,'production/art');
const report=path.join(art,'m3-cast-2026-12-16');
const sharp=require(require.resolve('sharp',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const {enemies}=require('../../data/m3_campaign.json');
function source(id){
 const {kind,name}=enemies[id];
 const type=kind==='boss'?'boss':kind+'-enemy';
 return path.join(art,type+'-character',kind==='basic'?'配色图鉴-2026-12-14-v2':'生成图鉴-2026-12-14-v2',type+'-'+name+'.png');
}
module.exports={root,source,report,sharp,enemies};
if(require.main===module)(async()=>{
 const dir=path.join(report,'inspection');
 fs.mkdirSync(dir,{recursive:true});
 for(const id of Object.keys(enemies)){
    const art=sharp(source(id));
    const {width,height}=await art.metadata();
    console.log(id,width,height);
    await art.resize(Math.round(width/2)).jpeg({quality:84}).toFile(path.join(dir,id+'.jpg'));
 }
})();
