// Measure the final PNGs independently of the pose baker, after quantization.
const {sharp,root}=require('./sources.cjs');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {frontFrames}=require('../../src/creator/assets/FrontFrames.ts');
const {report:folder}=require('./front-models.cjs');
const {atlases}=require(path.join(folder,'registration.json'));
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
const summary={};
async function audit(){
    const seen=new Set();
    for(const [sheet,s] of Object.entries(atlases)){
        const buf=fs.readFileSync(path.join(root,'src/creator/assets/resources',sheet+'.png'));
        assert.equal(digest(buf),s.sha256);
        const {data,info}=await sharp(buf).ensureAlpha().raw().toBuffer({resolveWithObject:true});
        assert.equal(info.channels,4);assert.equal(info.width,s.width);assert.equal(info.height,s.height);
        const {cw:w,ch:h}=s;
        for(const [id,f] of Object.entries(frontFrames)){
            if(f.sheet!==sheet)continue;
            for(const start of [f.start,f.alt].filter(Number.isInteger)){
                const series=[],key=id+(start===f.start?'':'_alt');
                for(let i=start;i<start+f.count;i++){
                    const cell=Buffer.alloc(w*h*4);
                    let l=w,r=0,t=h,b=0;
                    for(let y=0;y<h;y++){
                        const src=((Math.floor(i/s.cols)*h+y)*s.width+(i%s.cols)*w)*4;
                        data.copy(cell,y*w*4,src,src+w*4);
                        for(let x=0;x<w;x++){
                            const a=cell[(y*w+x)*4+3];
                            if(!a)continue;
                            assert.ok(x>=2&&x<w-2&&y>=2&&y<h-2,key+' rim '+i);
                            if(a<128)continue;
                            l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
                        }
                    }
                    assert.ok(l<r&&t<b,key);
                    const hash=digest(cell);assert.ok(!seen.has(hash),key+' duplicate '+i);seen.add(hash);
                    // Upper silhouette centroid and lowest opaque row in logical units.
                    let area=0,sx=0;
                    for(let y=t;y<=t+(b-t)*.35;y++)for(let x=l;x<=r;x++){
                        const alpha=cell[(y*w+x)*4+3];area+=alpha;sx+=x*alpha;
                    }
                    series.push({i,hash,bounds:[l,t,r,b],upperX:+((sx/area+.5-w/2)*s.w/(w-4)).toFixed(2),
                        baseY:+(((b-1)*s.h/(h-4))-s.oy).toFixed(2)});
                }
                const range=k=>{const v=series.map(s=>s[k]);return +(Math.max(...v)-Math.min(...v)).toFixed(2)};
                summary[key]={sheet,upperSpan:range('upperX'),baseSpan:range('baseY'),series};
            }
        }
    }
    assert.equal(seen.size,384);
    fs.writeFileSync(path.join(folder,'audit.json'),JSON.stringify(summary,null,2)+'\n');
    console.log('Unique cells',seen.size);
    for(const k of ['upperSpan','baseSpan'])console.log(k,Object.entries(summary).map(([id,r])=>[id,r[k]]).sort((a,b)=>b[1]-a[1]).slice(0,4));
}
audit().catch(e=>{console.error(e);process.exitCode=1});
