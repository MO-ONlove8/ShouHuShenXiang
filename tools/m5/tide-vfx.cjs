// One quad per live cast. Bake all sparks, leaves and foam on the CPU, not on the phone.
// node tools/m5/tide-vfx.cjs --write   /   node tools/m5/tide-vfx.cjs --check
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),sharp=require('sharp');
const folder=path.resolve(__dirname,'../../src/creator/assets/resources');
const output=path.join(folder,'tide_vfx.png');
// Pitch includes two transparent pixels on each edge. Coordinates are in StageArt units.
// Top, pitch X/Y, columns, frames, width, height, anchor X/Y from top left.
const strips={
    focus:[0,192,224,8,16,156,184,78,143],   // 5 lock-on frames, then 11 discharge frames
    gust:[448,192,192,8,8,120,120,60,38],    // looping, pointing up
    burst:[640,128,128,12,12,108,108,54,54], // wind pressure at impact
    bless:[768,128,160,12,24,84,104,42,75],  // center on the receiving god
    wave:[1088,192,192,8,16,180,180,90,90]   // crest reaches radius 75 at the pet's feet
};
const width=1536,height=1472;

function bake({width,height,strips}){
    const {min,max,sin,cos,atan2,PI}=Math,T=PI*2;
    const frac=x=>x-Math.floor(x),rand=i=>frac(sin(81.29*i+13.25)*31259.016);
    const clamp=x=>min(1,max(0,x)),ease=x=>1-(1-clamp(x))**3;
    const path=(fn,n=40)=>Array.from({length:n+1},(_,j)=>fn(j/n));
    const polar=(r,a,x=0,y=0,sy=1)=>[x+r*cos(a),y+sy*r*sin(a)];
    const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
    const out=canvas(width,height),dest=out.getContext('2d',{willReadFrequently:true});
    let c;
    function push(x=0,y=0,angle=0,alpha=1,scale=1){
        c.save();c.translate(x,y);c.rotate(angle);c.scale(scale,scale);c.globalAlpha*=clamp(alpha);
    }
    function pop(){c.restore();}
    function gradient(y,h,...colors){
        const g=c.createLinearGradient(0,y,0,y+h);
        colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
        return g;
    }
    function stroke(points,ink,w=0){
        c.beginPath();c.moveTo(...points[0]);
        for(let k=1;k<points.length;k++)c.lineTo(...points[k]);
        if(w){c.lineWidth=w;c.strokeStyle=ink;c.stroke();}
        else{c.closePath();c.fillStyle=ink;c.fill();}
    }
    function ribbon(pts,w,ink,shape=u=>sin(u*PI)**.73){
        const l=[],r=[];
        pts.forEach(([x,y],i)=>{
            const prev=pts[max(0,i-1)],next=pts[min(pts.length-1,i+1)];
            const a=atan2(next[1]-prev[1],next[0]-prev[0])+PI*.5;
            const rad=w*.5*shape(i/(pts.length-1));
            l.push(polar(rad,a,x,y));r.push(polar(-rad,a,x,y));
        });
        stroke(l.concat(r.reverse()),ink);
    }
    function oval(x,y,rx,ry,ink,w=0){
        c.beginPath();c.ellipse(x,y,rx,ry,0,0,T);
        if(w){c.lineWidth=w;c.strokeStyle=ink;c.stroke();}
        else{c.fillStyle=ink;c.fill();}
    }
    function glow(x,y,r,col,alpha=1,h=r){
        push(x,y,0,alpha);c.scale(1,h/r);
        const g=c.createRadialGradient(0,0,0,0,0,r);
        g.addColorStop(0,col);g.addColorStop(.33,col+'a0');g.addColorStop(1,col+'00');
        oval(0,0,r,r,g);pop();
    }
    function star(x,y,r,col='#fffeed',a=0){
        push(x,y,a);glow(0,0,r*1.5,col,.5);
        stroke([[0,-r],[r*.12,-r*.14],[r*.74,0],[r*.12,r*.14],[0,r],[-r*.12,r*.14],[-r*.74,0],[-r*.12,-r*.14]],col);
        pop();
    }
    function arc(r,a,b,w,ink,x=0,y=0,sy=1){
        ribbon(path(u=>polar(r,a+u*(b-a),x,y,sy)),w,ink);
    }
    function lance(pts,r){
        stroke(pts,'#6320ec7e',r*4.2);
        stroke(pts,'#b041ff',r*2.5);
        stroke(pts,'#f3adff',r*1.6);
        stroke(pts,'#fffce8',r);
    }
    function focus(i){
        // A single local lock reads differently from the large sky-to-ground triple bolt.
        const pre=i<5,u=clamp((i-5)/11),f=clamp((16-i)/4),a=i*.31;
        push(0,0,0,f);
        const r=pre?39-i*4:18+31*ease(u*1.25);
        glow(0,6,r*1.28,'#7f08ef',pre?.42:.74,r*.67);
        for(let j=0;j<4;j++){
            const k=a+j*T/4;
            arc(r,k,k+1.43,4.4,'#620cab',0,6,.58);
            arc(r,k,k+1.43,2.4,'#ffa0ff',0,6,.58);
            arc(r*.9,k,k+1.15,1.4,'#fff7dd',0,6,.58);
            const [x,y]=polar(r,k,0,6,.58);
            star(x,y,pre?4:6,'#ffedb0',k);
        }
        if(pre){
            push(0,-70+4*i,0,.72+.06*i);
            glow(0,0,34,'#a11bff');glow(0,0,15,'#ffe2ff',1,26);
            for(const side of [-1,1]){
                push();c.scale(side,1);
                stroke([[0,-23],[10,-13],[8,2],[0,24]],'#6634a7');
                stroke([[0,-20],[7,-12],[5,0],[0,19]],side>0?'#feacff':'#a944ff');
                stroke([[0,19],[0,-19],[7,-12],[5,0],[0,19]],'#fffcd2',1.7);
                stroke([[13,-7],[22,-13],[18,-1],[10,5]],'#edb4ff');
                pop();
            }
            star(0,-6,8);
            pop();
        }else{
            const power=clamp(1-u*1.48);
            if(power>0){
                push(0,0,0,power**.48);
                glow(0,-60,29,'#b320ff',.84,73);
                for(const s of [-1,1]){
                    const start=-95+17*rand(s*11+i);
                    const sparks=path(v=>[s*(5+31*sin(PI*v))+18*(rand(i*5+s*v)-.5),start*(1-v)],13);
                    lance(sparks,1.35*power);
                    const [x,y]=sparks[6];
                    lance([[x,y],[x+s*18,y+3],[x+s*12,y+7],[x+s*19,y+23]],power*.96);
                    star(x,y,4*power,'#ffd4ff');
                }
                const bend=(rand(i)-.5)*25;
                lance([[3,-116],[bend*.36,-95],[bend+5,-96],[bend-12,-72],[bend+9,-79],
                    [bend*.5,-59],[bend*.25+4,-60],[-10-bend,-39],[9-bend,-44],
                    [-bend*.25,-24],[6-bend*.21,-26],[0,0]],4.7*power);
                star(0,-117,14,'#ffe6ff',.31);pop();
            }
            for(let j=0;j<16;j++){
                const k=j*T/16+.11*sin(j),d=(31+rand(j)*34)*ease(u+.22),sy=.47;
                const points=path(v=>polar(d*(.6+v*.4),k+sin(v*PI)*.065,0,0,sy),7);
                ribbon(points,2+3*rand(j),'#f598ff');
                ribbon(points,1.5,'#fffdf9');
                if(j%2===0)star(...points.at(-1),4,'#ffed9b',k);
            }
            for(let j=0;j<9;j++){
                const side=j%2?1:-1,k=rand(51+j);
                const x=side*(14+42*k)*ease(u+.18),y=-7+11*u-(15+49*rand(44+j))*sin((u+.14)*2.57);
                star(x,y,3.5+3*k,'#ffedbd',side*u*PI);
            }
            glow(0,-2,46,'#ca4bff',1-u);star(0,-2,32*(1-u));
        }
        pop();
    }
    function leaf(x,y,a,s){
        push(x,y,a,1,s);
        stroke([[-7,2],[-4,-2],[2,-3],[7,-3],[4,1],[1,2]],'#a9f630');
        stroke([[-7,2],[1,-.3],[7,-3]],'#ffffcb',1.1);pop();
    }
    function gust(i){
        const t=i/8,a=t*T;
        glow(0,17,32,'#00bd77',.82,57);
        for(let j=0;j<4;j++){
            const k=a+j*T/4;
            const trail=path(v=>[(23+5*sin(PI*v))*sin(k+v*3.6)*(1-v*.77),-5+v*(65+13*cos(k))]);
            ribbon(trail,10,'#058a78d4');ribbon(trail,7,'#30f5a3');ribbon(trail,2,'#ffffb2');
        }
        for(const s of [-1,1]){
            const helix=path(v=>[s*(22+11*sin(v*4.25+a))*sin(v*2.09),-18+78*v]);
            ribbon(helix,3,'#85ffd7');ribbon(helix,1.5,'#fcffca');
        }
        for(let j=0;j<12;j++){
            const v=frac(rand(j)+t),k=v*5+j*2.4;
            leaf((25+8*cos(j))*sin(k),v*64,k,.3+.4*sin(v*PI));
        }
        oval(0,0,19,19,'#007a66');oval(0,0,17,17,gradient(-17,35,'#efffab','#30f5be','#009862'));
        glow(0,-2,21,'#c1ffd8');
        for(let j=0;j<3;j++){
            const k=j*T/3+a;
            const p=path(v=>polar(5+v*24,k+v*2.65));
            ribbon(p,10,'#027561');ribbon(p,7,'#56ffb1');ribbon(p,3,'#fffed7');
            arc(29,k+.1,k+1.76,1.8,'#baff7c');
        }
        glow(0,-1,11,'#ffffc7');star(0,-1,14,'#fffef0',a);
    }
    function burst(i){
        const t=i/12,spread=ease(t*1.2+.09),r=12+31*spread;
        push(0,0,0,clamp((12-i)/5));glow(0,-2,38,'#00dc93',.8*(1-t));
        for(let j=0;j<4;j++){
            const k=j*T/4+t*4.2;
            const blade=path(v=>polar(r*(.4+.66*v),k+v*2.73,0,3-6*t,.88));
            ribbon(blade,10,'#00675dcc');ribbon(blade,8,'#12eda0');
            ribbon(blade,4,'#ddff8c');ribbon(blade,1.7,'#ffffff');
            arc(r,k-.3,k+1.37,2,'#dbfff1',0,3-6*t,.88);
        }
        for(let j=0;j<15;j++){
            const k=j*2.4+1.18*t,[x,y]=polar((33+13*rand(j))*spread,k,0,-3*t);
            if(j%2===0)leaf(x,y,k+t*4,.5+.4*rand(j));
            else star(x,y,3+3*rand(j),'#ecffab',k);
        }
        star(0,0,29*(1-t));pop();
    }
    function bless(i){
        const t=i/24,bob=sin(t*T*2),gain=clamp((24-i)/5)*clamp((i+1)/4);
        push(0,0,0,gain);
        glow(0,9,34,'#037aff',.48,19);
        oval(0,12,27,9,'#27ffff',1.6);
        for(let j=0;j<2;j++){
            const p=path(v=>polar(28-(1-v)*9,v*4.9+j*PI+t*T,0,12-v*38,.28));
            ribbon(p,5,'#087df1');ribbon(p,3,'#39fafa');ribbon(p,1.6,'#faffff');
        }
        for(let j=0;j<12;j++){
            const v=frac(rand(j)+t*2),x=(j%2?1:-1)*(14+10*rand(j)+4*sin(j+7*v));
            push(x,12-56*v,0,sin(v*PI));
            if(j%3)star(0,0,3.6+1.5*rand(j),'#c5fcff');
            else{oval(0,0,3,3,'#1972e0');oval(0,0,2.6,2.6,'#85ffff',1);oval(-.6,-1,1,.8,'#fff');}
            pop();
        }
        push(0,-22-16*ease(i/6)-2*bob);
        glow(0,0,26,'#0062ee',.91);glow(0,0,16,'#62ffff',.78);
        const drop=[[0,-24],[-12,-9],[-15,1],[-12,10],[-7,14],[0,16],[7,14],[12,10],[15,1],[12,-9],[0,-24]];
        stroke(drop,gradient(-24,40,'#a6ffff','#00b6fc','#1150bc','#15dbff'));
        stroke(drop,'#0f518e',3.4);stroke(drop,'#beffff',1.6);
        for(const y of [6,-3]){
            push(0,y-1.8*bob);
            const chevron=[[-10,0],[0,-8],[10,0],[10,6],[0,-1],[-10,6],[-10,0]];
            stroke(chevron,'#17498c',2.6);
            stroke(chevron,gradient(-7,13,'#fffde0','#ffe75e','#f9a52b'));
            stroke(chevron.slice(0,3),'#ffffff',1.5);pop();
        }
        star(-11,-9,6,'#fffee1');star(12,5,4.5);pop();pop();
    }
    function wave(i){
        const t=i/16,r=8+67*ease(t*1.45);
        push(0,0,0,clamp((16-i)/5));glow(0,0,r,'#1379ff',.38);
        const ring=c.createRadialGradient(0,0,r*.43,0,0,r);
        for(const [u,col] of [[0,'#0071ef00'],[.62,'#0463e3a8'],[.84,'#147efa'],[1,'#0eeaf6']])ring.addColorStop(u,col);
        oval(0,0,r,r,ring);oval(0,0,r,r,'#0553c6',4.8);oval(0,0,r,r,'#beffff',2.6);
        for(let j=0;j<8;j++){
            const k=j*T/8+t*1.58;
            arc(r*.86,k,k+.74,3.8,'#46f5ff');arc(r*.65,k-.4,k+.29,2.1,'#8affff');
            const edge=path(v=>polar(r+sin(v*PI)**2*(4+4*sin(j+i*.4)),k+.7*v));
            const lip=path(v=>polar(r-11*sin(v*PI),k+.7*v));
            stroke(edge.concat(lip.reverse()),'#30d5ff');ribbon(edge,3.8,'#efffff');
            arc(r*.96,k-.09,k+.35,3,'#e7ffff');
        }
        for(let j=0;j<27;j++){
            const k=j*2.47+t*1.2;
            const [x,y]=polar(r+(j%3?8:-15)*sin(PI*t),k);
            if(j%4===0)star(x,y,3+3*rand(j),'#ffffff',k);
            else{push(x,y,k);oval(0,0,2+rand(j)*2,1.76,'#a3feff');oval(.8,-.5,1.4,.8,'#fff');pop();}
        }
        pop();
    }
    for(const [key,[top,cw,ch,cols,count,w,h,ox,oy]] of Object.entries(strips)){
        const dw=cw-4,dh=ch-4,draw={focus,gust,burst,bless,wave}[key];
        const large=canvas(2*dw,2*dh);
        c=large.getContext('2d',{willReadFrequently:true});
        for(let i=0;i<count;i++){
            c.save();c.clearRect(0,0,dw*2,dh*2);
            c.scale(2*dw/w,2*dh/h);c.translate(ox,oy);
            c.lineCap='round';c.lineJoin='round';draw(i);c.restore();
            dest.imageSmoothingQuality='high';
            dest.drawImage(large,cw*(i%cols)+2,top+Math.floor(i/cols)*ch+2,dw,dh);
        }
    }
    return out.toDataURL().split(',')[1];
}

async function run(){
    const mode=process.argv[2];assert.ok(['--write','--check'].includes(mode));
    const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu']});
    let raw;
    try{
        const page=await browser.newPage({offline:true});
        raw=Buffer.from(await page.evaluate(bake,{width,height,strips}),'base64');
    }finally{await browser.close();}
    const png=await sharp(raw).png({palette:true,colours:256,effort:7,dither:.6,compressionLevel:9}).toBuffer();
    const rgba=await sharp(png).ensureAlpha().raw().toBuffer();
    let frames=0;
    for(const [key,[top,cw,ch,cols,count]] of Object.entries(strips)){
        for(let i=0;i<count;i++){
            const x=i%cols*cw,y=top+Math.floor(i/cols)*ch;
            let lit=0;
            for(let v=0;v<ch;v++)for(let u=0;u<cw;u++){
                const a=rgba[4*((y+v)*width+x+u)+3];
                if(minEdge(u,v,cw,ch)<2)assert.equal(a,0,key+' bleeds at '+i);
                else if(a>10)lit++;
            }
            assert.ok(lit>80,key+' empty at '+i);frames++;
        }
    }
    if(mode==='--check')assert.ok(fs.readFileSync(output).equals(png),'Rebuild tide_vfx.png');
    else fs.writeFileSync(output,png);
    console.log(mode,'tide_vfx.png',width,height,png.length,'bytes',frames,'frames, clear 2px borders');
}
function minEdge(x,y,w,h){return Math.min(x,y,w-x-1,h-y-1);}
run().catch(err=>{console.error(err);process.exitCode=1;});
