// Repackage the project's approved background artwork at the existing Creator aspect ratio.
const path=require('node:path'),fs=require('node:fs');
const sharp=require(require.resolve('sharp',{paths:[path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const source=path.resolve(__dirname,'../../production/art/stage-theme-backgrounds/2026-12-14-v1');
const out=path.resolve(__dirname,'../../src/creator/assets/resources');
const names=require('../../data/m3_campaign.json').realms;
(async()=>{
 for(let i=1;i<names.length;i++)for(const type of ['home','battle']){
    const file=path.join(source,type+'-0'+(i+1)+'-'+names[i]+'.png');
    const dest=path.join(out,(type==='home'?'home':'valley')+i+'.jpg');
    const bytes=await sharp(file).resize(780,1688).jpeg({quality:80,mozjpeg:true}).toBuffer();
    fs.writeFileSync(dest,bytes);
    if(!fs.existsSync(dest+'.meta')){
        const from=type==='home'?'home':'valley';
        const meta=fs.readFileSync(path.join(out,from+'.jpg.meta'),'utf8');
        const id=JSON.parse(meta).uuid;
        const uuid=require('node:crypto').randomUUID();
        fs.writeFileSync(dest+'.meta',meta.replaceAll(id,uuid).replaceAll('"'+from+'"','"'+from+i+'"'));
    }
    console.log(path.basename(dest),bytes.length);
 }
})()
