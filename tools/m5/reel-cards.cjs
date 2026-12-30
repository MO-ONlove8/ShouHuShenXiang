// Bake the project's own offer painting functions. Card text remains live in Creator.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const sharp=require('sharp'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'../..'),scene=path.join(root,'production/art/pocket-reel-2026-12-30/work');
const file=path.join(root,'src/creator/assets/resources/offer_atlas.png');
async function render(){
    const browser=await chromium.launch({channel:'msedge',args:['--allow-file-access-from-files','--disable-accelerated-2d-canvas']});
    try{
        const p=await browser.newPage({offline:true});
        await p.goto(pathToFileURL(path.join(scene,'stage.html')).href+'?cards');
        await p.evaluate(()=>window.sceneReady);
        const result=await p.evaluate(input=>{
            const cv=document.createElement('canvas');cv.width=1500;cv.height=1444;
            const ctx=cv.getContext('2d',{willReadFrequently:true});
            const head=input.indexOf('const gods ='),end=input.indexOf("save();c.lineJoin='round'");
            const back=input.indexOf("shape('M-101 -170"),after=input.indexOf('}else front',back);
            if(head<0||end<0||back<0||after<0)throw Error('Offer painting source changed');
            let body=input.slice(head,end).replace('window.drawOffer=','const draw=')
              .replace('const gods = {',`const gods = {
                water:[366,164,'水神','#153374','#157ab9','#5efafe'],
                team:[162,128,'全队','#6d3512','#b57419','#ffed97'],`)
              .replace("c.drawImage(ui,x,778,w,196,", "c.drawImage(ui,x,key==='team'?110:778,w,key==='team'?128:196,")
              .replace('196*dw/w','(key==="team"?128:196)*dw/w')
              .replace('c.font=',"if(!txt||!['确认选择','神像赐福'].includes(txt))return;c.font=");
            body+='return {orbit,front,confirm,star,glow,back(){'+input.slice(back,after)+'}}};return draw;';
            const draw=new Function(body)();
            const cell=(x,y,w,h,fn)=>{
                const c=ctx;c.save();c.beginPath();c.rect(x+2,y+2,w-4,h-4);c.clip();
                c.translate(x+w/2,y+h/2);c.lineJoin=c.lineCap='round';fn(c);c.restore();
            };
            const paint=draw(ctx,1.05,0,ui);
            cell(0,0,724,1444,c=>{c.translate(-360,-720);paint.orbit();});
            ['wind','water','fire','thunder','ice','team','back'].forEach((key,i)=>{
                cell(724+i%3*244,Math.floor(i/3)*468,244,468,c=>{
                    c.scale(240/222,464/429);
                    if(key==='back')paint.back();else paint.front(key,'','','',false);
                });
            });
            [1.1,2.28].forEach((t,i)=>cell(968,936+84*i,324,84,c=>{
                c.scale(1.06,1.06);c.translate(-360,-1052);draw(c,t,0,ui).confirm();
            }));
            cell(968,1104,68,68,c=>{
                c.beginPath();c.arc(0,0,25,0,Math.PI*2);c.fillStyle='#933a0d';c.fill();
                c.strokeStyle='#ffefad';c.lineWidth=4;c.stroke();
                c.strokeStyle='#fffac2';c.lineWidth=7;c.stroke(new Path2D('M-11 -2 L-2 9 L13 -11'));
            });
            cell(1036,1104,56,56,c=>{paint.glow(0,0,26,'#ffbc3ca8');paint.star(0,0,19,'#fffad1');});
            cell(1300,936,112,416,c=>{
                const g=c.createLinearGradient(-54,0,54,0);
                g.addColorStop(0,'#ffec9200');g.addColorStop(.5,'#fff8d888');g.addColorStop(1,'#ffec9200');
                c.fillStyle=g;c.fillRect(-54,-206,108,412);
            });
            return cv.toDataURL().split(',')[1];
        },fs.readFileSync(path.join(scene,'cards.js'),'utf8').replaceAll('\r\n','\n'));
        const bytes=await sharp(Buffer.from(result,'base64')).png({palette:true,colours:256,dither:.75,effort:7}).toBuffer();
        if(process.argv.includes('--check'))assert.ok(bytes.equals(fs.readFileSync(file)),'Offer painting drift');
        else {assert.ok(process.argv.includes('--write'));fs.writeFileSync(file,bytes);}
        console.log('offer_atlas',bytes.length);
    }finally{await browser.close();}
}
render().catch(e=>{console.error(e);process.exitCode=1;});
