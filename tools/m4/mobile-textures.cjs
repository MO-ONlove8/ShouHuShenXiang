// Staged Creator 3.8.8 export only. Keep all source artwork and the original logical sprite geometry.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),source=path.join(root,'src/creator/assets/resources');
const dir=path.join(root,'production/technical/m408-2026-12-19/mobile');
const record=path.join(dir,'manifest.json');
const hash=data=>createHash('sha256').update(data).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const save=value=>Buffer.from(JSON.stringify(value,null,2)+'\n');
const plan={
    frontField:1,castField:1,frontLeaders:1,castLeaders:1,armored:.9,unsealed:.9,fold:.9,
    castGuide:1.25,thrower:1.1,waterpet:1.1,stone:1.25,
    crystalWing:1.05,chargedWing:1.05,chargeHit:1.25,chargeTip:1.5,iceOrb:1.25,splash:1,
    fire:1.2,ice:1.2,wind:1.2,water:1.2,thunder:1.2,
    sky0:.6,sky1:.6,sky2:.6,ignite:.8,frost:.9,vortex:.65,dragon:.75,beam:.5
};
function check(staged){
    const spec=read(record);
    assert.equal(spec.recipe,hash(fs.readFileSync(__filename)),'Rebuild the texture export with node tools/m4/mobile-textures.cjs');
    for(const entry of spec.files){
        const file=entry.name;
        assert.equal(path.basename(file),file);
        assert.equal(entry.sourceHash,hash(fs.readFileSync(path.join(source,file))),file+' source drift');
        const blob=fs.readFileSync(path.join(dir,file));
        assert.equal(entry.hash,hash(blob),file+' export drift');
        if(staged){
            const dst=path.join(staged,'assets/resources',file);
            assert.equal(entry.sourceHash,hash(fs.readFileSync(dst)));
            fs.writeFileSync(dst,blob);
        }
    }
    return hash(fs.readFileSync(record));
}
module.exports={check};
// Downsample each pose independently. Keep one transparent texel where possible inside its bounds,
// plus two empty guard texels on each side, so adjacent poses never bleed at linear sampling.
async function pack(sharp,blob,strip,ratio,colours){
    const {cw,ch,w,h,count,cols}=strip;
    const dw=Math.min(cw-4,Math.round(w*ratio)),dh=Math.min(ch-4,Math.round(h*ratio));
    const {data,info}=await sharp(blob).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.equal(info.channels,4);
    const unique=new Map(),frames=[];
    for(let i=0;i<count;i++){
        const ox=(i%cols)*cw+2,oy=Math.floor(i/cols)*ch+2;
        assert.ok(ox+cw-4<=info.width&&oy+ch-4<=info.height);
        const pixels=Buffer.alloc((cw-4)*(ch-4)*4);
        for(let y=0;y<ch-4;y++){
            const start=((oy+y)*info.width+ox)*4;
            data.copy(pixels,y*(cw-4)*4,start,start+(cw-4)*4);
        }
        const id=hash(pixels);
        if(unique.has(id)){frames.push(unique.get(id));continue;}
        const resized=await sharp(pixels,{raw:{width:cw-4,height:ch-4,channels:4}})
            .resize(dw,dh,{fit:'fill',kernel:'lanczos3'}).raw().toBuffer();
        let l=dw,r=-1,t=dh,b=-1;
        for(let y=0;y<dh;y++)for(let x=0;x<dw;x++)if(resized[(y*dw+x)*4+3]){
            l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
        }
        if(r<0){l=r=t=b=0;}
        l=Math.max(0,l-1);t=Math.max(0,t-1);b=Math.min(dh-1,b+1);r=Math.min(dw-1,r+1);
        const item={l,t,w:r-l+1,h:b-t+1,resized};
        unique.set(id,item);frames.push(item);
    }
    const blocks=[...unique.values()].sort((a,b)=>b.h-a.h||b.w-a.w);
    let best;
    // Try several shelf widths to avoid paying for empty rows in GPU memory.
    for(let width=Math.max(...blocks.map(r=>r.w+4));width<=2048;width+=8){
        const xy=[];let x=0,y=0,line=0,max=0;
        for(const item of blocks){
            if(x+item.w+4>width){x=0;y+=line;line=0;}
            xy.push([x+2,y+2]);line=Math.max(line,item.h+4);
            x+=item.w+4;max=Math.max(max,x);
        }
        const height=y+line;
        if(height<=2048&&(!best||max*height<best.width*best.height))best={width:max,height,xy};
    }
    assert.ok(best,'Sheet too large');
    const {width,height,xy}=best;
    const raw=Buffer.alloc(width*height*4);
    blocks.forEach((item,i)=>{
        const [x,y]=xy[i];
        item.coords=[x,y,item.w,item.h,item.l,item.t];
        for(let j=0;j<item.h;j++){
            const p=((item.t+j)*dw+item.l)*4;
            item.resized.copy(raw,((y+j)*width+x)*4,p,p+item.w*4);
        }
    });
    strip.packed={width:dw,height:dh,rects:frames.map(f=>f.coords)};
    // A palette may map fully transparent margins to a faint non-zero alpha.
    const image=sharp(raw,{raw:{width,height,channels:4}});
    let bytes=await image.clone().png({palette:true,quality:colours,dither:0,effort:6,compressionLevel:9}).toBuffer();
    const probe=await sharp(bytes).ensureAlpha().extractChannel('alpha').raw().toBuffer();
    if(probe[0]!==0)bytes=await image.png({compressionLevel:9}).toBuffer();
    return {bytes,width,height};
}
async function generate(){
    const sharp=require(require.resolve('sharp',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
    fs.mkdirSync(dir,{recursive:true});
    const files=[];
    function write(name,bytes,width,height){
        const original=fs.readFileSync(path.join(source,name));
        const entry={name,sourceHash:hash(original),hash:hash(bytes),bytes:bytes.length,width,height};
        files.push(entry);fs.writeFileSync(path.join(dir,name),bytes);
    }
    const atlas=read(path.join(source,'play_ui.json'));
    for(const [key,scale] of Object.entries(plan)){
        const name=key+'.png',original=fs.readFileSync(path.join(source,name));
        const colours=/^(sky|beam|vortex|splash|charge|iceOrb|ignite)/.test(key)?42:56;
        const {bytes,width,height}=await pack(sharp,original,atlas.strips[key],scale,colours);
        write(name,bytes,width,height);
    }
    for(const kind of ['home','valley'])for(let i=0;i<5;i++){
        const name=kind+(i||'')+'.jpg';
        const bytes=await sharp(path.join(source,name)).resize(585,1266).jpeg({quality:kind==='home'?80:73,mozjpeg:true}).toBuffer();
        write(name,bytes,585,1266);
    }
    // Preserve the source track, mix and timeline. Only the shipping copy is encoded at mobile bitrate.
    const music='soundtrack.mp3';
    // A seekable output preserves the MP3 encoder delay and padding for gapless looping.
    const temp=fs.mkdtempSync(path.join(dir,'.audio-')),track=path.join(temp,music);
    try{
        require('node:child_process').execFileSync('ffmpeg',['-v','error','-i',path.join(source,music),
            '-map_metadata','-1','-ar','44100','-ac','1','-codec:a','libmp3lame','-b:a','64k',track],{windowsHide:true});
        write(music,fs.readFileSync(track));
    }finally{
        if(fs.existsSync(track))fs.unlinkSync(track);
        fs.rmdirSync(temp);
    }
    write('play_ui.json',save(atlas));
    fs.writeFileSync(record,save({recipe:hash(fs.readFileSync(__filename)),sharp:sharp.versions.sharp,files}));
}
if(require.main===module)(async()=>{
    if(!process.argv.includes('--check'))await generate();
    console.log('Verified',check());
})().catch(e=>{console.error(e);process.exitCode=1;});
