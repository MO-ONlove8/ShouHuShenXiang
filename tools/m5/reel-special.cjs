// Bake the original storm and fire dragon from the project's pocket reel for the
// normal-alpha Cocos sprite renderer. Run with --write or --check. Optional --preview
// renders the packed sprites at gameplay scale into production/technical/reel-check.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const sharp=require('sharp');
const root=path.resolve(__dirname,'../..');
const scene=path.join(root,'production/art/pocket-reel-2026-12-30/work');
const output=path.join(root,'src/creator/assets/resources/reel_special.png');
const width=2048,height=2496,pad=2;
// top, pitch x/y, columns, frame count, logical width/height and pivot from top left.
// The bolt stretches vertically to the sky. Its impact never stretches with it.
const sheets={
    bolt:  [0,168,320,12,36,286,358,143,325],
    storm: [960,256,164,8,24,390,248,195,169],
    dragon:[1452,256,420,8,12,308,510,154,103],
    charge:[2292,204,204,10,10,200,200,100,100]
};

function splitStrike(source){
    // Send distant light and lightning branches to layer 1. Keep floor, near
    // sparks, debris and pressure ring together in layers 0 and 2.
    for(const [cut,replacement] of [
        ['window.skyFall','out.strike'],
        ['if(t<.135) {','if(layer===1 && t<.135) {'],
        ['if(t<0) {\n      // Upstream','if(layer===2 && t<0) {\n      // Upstream'],
        ['if(t>=-.168 && t<.315)','if(layer===1 && t>=-.168 && t<.315)'],
        ['if(t<0) { c.restore(); return; }','if(layer===1 || t<0) { c.restore(); return; }']
    ]){
        assert.equal(source.split(cut).length,2,'Recheck strike separation for '+cut);
        source=source.replace(cut,replacement);
    }
    return source;
}

async function bake(page){
    const source=name=>fs.readFileSync(path.join(scene,name+'.js'),'utf8').replaceAll('\r\n','\n');
    const stage=source('stage');
    const helpers=stage.slice(stage.indexOf('function at('),stage.indexOf('const picture='))+
        stage.slice(stage.indexOf('function sprite('),stage.indexOf('function scenery('));
    // Use the same sprite lookup, light brushes, paths, colors, particles and
    // simulation time as the approved animation. No frames copied from a movie.
    const fx=source('effects');
    const program=helpers+splitStrike(source('sky'))+
        fx.slice(fx.indexOf('function tail('),fx.indexOf('function zline('))+
        fx.slice(fx.indexOf('function dragon('),fx.indexOf('function dragonStain('))+
        'out.dragon=dragon; out.fireTime=t=>{U=t;};';
    return page.evaluate(({width,height,pad,sheets,program})=>{
        const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
        const atlasCanvas=canvas(width,height),buffer=atlasCanvas.getContext('2d');
        const superSample=2,scale=390/720;
        const mat=canvas(16,16).getContext('2d');
        mat.drawImage(bg,bg.width*.3,bg.height*.24,bg.width*.4,bg.height*.46,0,0,16,16);
        // Use the actual courtyard's mean color, dimmed as in the original reel.
        const sample=mat.getImageData(0,0,16,16).data;
        const backdrop=[0,1,2].map(i=>{
            let sum=0;for(let j=i;j<sample.length;j+=4)sum+=sample[j];
            return Math.round(.69*sum/256);
        });
        for(const [key,[top,cw,ch,cols,count,w,h,ox,oy]] of Object.entries(sheets)){
            const pw=cw-2*pad,ph=ch-2*pad;
            const surface=canvas(pw*superSample,ph*superSample);
            const ctx=surface.getContext('2d',{willReadFrequently:true});
            const small=canvas(pw,ph).getContext('2d',{willReadFrequently:true});
            const out={};
            new Function('c','out','"use strict";let U=0;'+program)(ctx,out);
            function render(i,opaque){
                const X=360,Y=600;
                const p=(19+i)/28;
                const cy=1153-p*1218;
                const cx=X+Math.sin(cy*.013+19.5*4)*32*Math.cos(cy*.005+1)+Math.sin(cy*.0051)*12;
                const anchorX=key==='dragon'?cx:X;
                const anchorY=key==='dragon'?cy:key==='charge'?1153:Y;
                ctx.save();
                ctx.clearRect(0,0,surface.width,surface.height);
                if(opaque){
                    ctx.fillStyle='rgb('+backdrop.join(',')+')';
                    ctx.fillRect(0,0,surface.width,surface.height);
                }
                ctx.scale(surface.width/w,surface.height/h);
                ctx.translate(ox,oy);
                ctx.scale(scale,scale);
                ctx.translate(-anchorX,-anchorY);
                ctx.lineCap=ctx.lineJoin='round';ctx.imageSmoothingQuality='high';
                if(key==='bolt'){
                    const n=1+Math.floor(i/12);
                    out.strike(ctx,(i%12-4)/25,n,X,Y,127+n*19,1);
                }else if(key==='storm'){
                    for(const layer of [0,2])out.strike(ctx,(i-8)/16,3,X,Y,184,layer);
                }else{
                    out.fireTime(19.5+.55+(key==='dragon'?p:(i-10)/20));
                    out.dragon(19.5);
                }
                ctx.restore();
                small.clearRect(0,0,pw,ph);
                small.imageSmoothingQuality='high';
                small.drawImage(surface,0,0,pw,ph);
                return small.getImageData(0,0,pw,ph).data;
            }
            for(let i=0;i<count;i++){
                const a=render(i,false),over=render(i,true),tile=small.createImageData(pw,ph);
                let lit=0;
                for(let j=0;j<a.length;j+=4){
                    const alpha=a[j+3]/255;
                    if(alpha<.012)continue;
                    const x=(j/4)%pw,y=Math.floor(j/4/pw);
                    // Prevent cutoff of the far end of the fire trail and distant sky glow.
                    const edge=Math.min(1,x/6,(pw-1-x)/6,(ph-1-y)/(key==='dragon'?38:5));
                    tile.data[j+3]=a[j+3]*edge;
                    // Invert the normal over operation to approximate the original
                    // screen/lighter highlights without changing the game's material.
                    for(let k=0;k<3;k++)
                        tile.data[j+k]=(over[j+k]-backdrop[k]*(1-alpha))/alpha;
                    if(alpha>.12)lit++;
                }
                if(!lit&&(key==='dragon'||(key==='bolt'&&[3,4,5].includes(i%12))||
                    (key==='storm'&&i===8)||(key==='charge'&&i===9)))throw Error(key+' has no ink in frame '+i);
                buffer.putImageData(tile,(i%cols)*cw+pad,top+Math.floor(i/cols)*ch+pad);
            }
        }
        return atlasCanvas.toDataURL().split(',')[1];
    },{width,height,pad,sheets,program});
}

async function preview(page,bytes){
    const preview=await page.evaluate(async({uri,pad,sheets})=>{
        const sheet=new Image();sheet.src=uri;await sheet.decode();
        const card=document.createElement('canvas');card.width=390*4;card.height=490*2;
        const g=card.getContext('2d');
        function stamp(key,i,x,y,sx=1,sy=sx){
            const [top,cw,ch,cols,,w,h,ox,oy]=sheets[key];
            g.drawImage(sheet,(i%cols)*cw+pad,top+Math.floor(i/cols)*ch+pad,cw-pad*2,ch-pad*2,
                x-ox*sx,y-oy*sy,w*sx,h*sy);
        }
        for(let i=0;i<8;i++){
            g.save();g.translate(i%4*390,Math.floor(i/4)*490);
            g.beginPath();g.rect(0,0,390,490);g.clip();
            g.drawImage(bg,0,0,390,780);g.fillStyle='rgba(5,3,27,.30)';g.fillRect(0,0,390,490);
            if(i<4){
                const t=[-.12,0,.08,.33][i],n=Math.min(i,2);
                stamp('storm',Math.floor(8+t*16),195,336,[.68,.76,1][n]);
                if(i<3)stamp('bolt',n*12+Math.round(4+t*25),195,336,1,336/325);
            }else if(i===4)stamp('charge',9,195,394);
            else stamp('dragon',(i-5)*5,195,340-(i-5)*125);
            g.restore();
        }
        return card.toDataURL().split(',')[1];
    },{uri:'data:image/png;base64,'+bytes.toString('base64'),pad,sheets});
    const folder=path.join(root,'production/technical/reel-check');
    fs.mkdirSync(folder,{recursive:true});
    fs.writeFileSync(path.join(folder,'special-frames.png'),Buffer.from(preview,'base64'));
}

async function main(){
    const mode=process.argv[2];
    assert.ok(['--write','--check'].includes(mode),'Pass --check or --write');
    const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu','--allow-file-access-from-files']});
    try{
        const page=await browser.newPage({offline:true});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(pathToFileURL(path.join(scene,'stage.html')).href+'?export');
        await page.evaluate(()=>window.sceneReady);
        assert.deepEqual(errors,[]);
        const raw=Buffer.from(await bake(page),'base64');
        const bytes=await sharp(raw).png({palette:true,colours:256,effort:7,dither:1,compressionLevel:9}).toBuffer();
        const info=await sharp(bytes).metadata();
        assert.equal(info.width,width);assert.equal(info.height,height);assert.ok(info.hasAlpha);
        assert.ok(bytes.length<2*1024*1024,'Special effects atlas too large');
        if(process.argv.includes('--preview'))await preview(page,bytes);
        if(mode==='--check')assert.ok(fs.readFileSync(output).equals(bytes),'Special atlas mismatch');
        else fs.writeFileSync(output,bytes);
        console.log(mode,'reel_special.png',width,height,bytes.length,'bytes');
    }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
