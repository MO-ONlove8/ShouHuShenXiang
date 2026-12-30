// Check the actual exported copies and reconstruct the atlas bounds independently of SpriteFrame.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {directory,version,folder}=require('../m2/delivery.cjs');
const sharp=require(require.resolve('sharp',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,
    '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const root=path.resolve(__dirname,'../..'),source=path.join(root,'src/creator/assets/resources');
const {mobile}=require('../m2/delivery.cjs'),evidence=path.join(root,'production/qa/evidence');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const old=read(path.join(evidence,'m407-2026-12-19/textures.json')).images;
const atlas=read(path.join(mobile,'play_ui.json')),base=read(path.join(source,'play_ui.json'));
const rgba=images=>images.reduce((s,x)=>s+x.width*x.height*4,0)/2**20;
const samples=file=>execFileSync('ffmpeg',['-v','error','-i',file,'-f','s16le','-ac','1','-ar','44100','pipe:1'],
    {windowsHide:true,maxBuffer:5e6}).length/2;
async function verify(){
    assert.ok(['m502','m408','m409','m410','m411','m412','m414'].includes(version));
    const digest=require('./mobile-textures.cjs').check();
    const paths=['build/web-mobile','packages/wechatgame','packages/bytedance-mini-game'];
    const byId=paths.map(dir=>{
        const entries=fs.readdirSync(path.join(directory,dir,'assets'),{recursive:true,withFileTypes:true})
            .filter(e=>e.isFile()&&/\.(jpg|png)$/.test(e.name));
        const map=new Map(entries.map(e=>[e.name,path.join(e.parentPath,e.name)]));
        assert.equal(map.size,entries.length);
        if(dir.startsWith('packages'))assert.equal(entries.length,65);
        return map;
    });
    const images=[];
    let frames=0,sheets=0;
    for(const item of old){
        const {name}=item,original=path.join(source,name),id=path.basename(item.path);
        assert.equal(hash(original),item.sha256);
        assert.equal(read(original+'.meta').uuid,path.parse(id).name);
        const file=fs.existsSync(path.join(mobile,name))?path.join(mobile,name):original;
        const sha256=hash(file);
        const groups=byId.map(map=>{
            const dst=map.get(id);
            assert.ok(dst,name);
            assert.equal(hash(dst),sha256,dst);
            return dst.split(path.sep).at(-4);
        });
        assert.equal(groups[1],groups[2]);
        const {width,height}=await sharp(file).metadata();
        const key=path.parse(name).name,strip=atlas.strips[key];
        if(strip?.packed){
            const {packed,...geometry}=strip;
            assert.deepEqual(geometry,base.strips[key]);
            const alpha=await sharp(file).ensureAlpha().extractChannel('alpha').raw().toBuffer();
            assert.equal(packed.rects.length,strip.count);
            const seen=new Set(),tiles=[];
            for(const rect of packed.rects){
                frames++;
                assert.ok(rect.length===6&&rect.every(Number.isInteger));
                const [x,y,w,h,l,t]=rect;
                assert.ok(w>0&&h>0&&x>=2&&y>=2&&x+w+2<=width&&y+h+2<=height);
                assert.ok(l>=0&&t>=0&&l+w<=packed.width&&t+h<=packed.height);
                if(seen.has(String(rect)))continue;
                seen.add(String(rect));
                assert.ok(tiles.every(([a,b,c,d])=>x+w+4<=a||a+c+4<=x||y+h+4<=b||b+d+4<=y),key);
                tiles.push(rect);
                for(let j=y-2;j<y+h+2;j++)for(let i=x-2;i<x+w+2;i++){
                    if(i<x||i>=x+w||j<y||j>=y+h)assert.equal(alpha[j*width+i],0,key);
                }
            }
            sheets++;
        }
        images.push({name,group:groups[1],bytes:fs.statSync(file).size,width,height,sha256});
    }
    assert.deepEqual([images.length,sheets,frames],[65,30,1082]);
    assert.ok(rgba(images)<rgba(old));
    const audio=[source,mobile].map(dir=>samples(path.join(dir,'soundtrack.mp3')));
    assert.deepEqual(audio,[40*44100,40*44100]);
    const packages=read(path.join(directory,'packages/report.json')).targets;
    assert.equal(packages.length,2);
    for(const p of packages){
        assert.ok(p.battleBytes<=3e6&&p.startupSubpackageBytes<=3e6&&p.laterBytes>0);
        assert.equal(p.coldStartBytes+p.battleBytes+p.laterBytes,p.totalBytes);
    }
    const results={digest,sheets,frames,originalRgbaMiB:rgba(old),exportedRgbaMiB:rgba(images),
        throughFirstStageRgbaMiB:rgba(images.filter(i=>i.group!=='chapters')),decodedSamples44100:audio};
    console.log(results);
    const file=path.join(evidence,folder,'textures.json');
    const json=JSON.stringify({...results,images},null,2)+'\n';
    if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8'),json);
    else fs.writeFileSync(file,json);
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
