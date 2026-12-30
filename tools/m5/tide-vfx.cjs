// One quad per live cast. Bake all sparks, leaves and wind on the CPU, not on the phone.
// node tools/m5/tide-vfx.cjs --write   /   node tools/m5/tide-vfx.cjs --check
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),sharp=require('sharp');
const folder=path.resolve(__dirname,'../../src/creator/assets/resources');
const output=path.join(folder,'tide_vfx.png');
// Pitch includes two transparent pixels on each edge. Coordinates are in StageArt units.
// Top, pitch X/Y, columns, frames, width, height, anchor X/Y from top left.
const strips={
    focus:[0,192,224,8,16,156,184,78,143],   // 5 lock-on frames, then 11 discharge frames
    gust:[448,216,176,7,14,152,124,76,28], // travelling, opens once
    burst:[800,192,168,8,16,164,144,82,79], // shearing air at contact
    bless:[1136,64,72,1,1,14,16,7,8]       // one small corner badge
};
const width=1536,height=1216;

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
    // A fan of jade-coloured air. Each tapered leading edge carries a
    // transparent sheet, two receding wakes and a few individually tumbling leaves.
    // There is no central projectile or closed loop.
    function leaflet(x,y,a,s,i){
        push(x,y,a,1,s);
        c.scale(1,.31+.69*Math.abs(cos(3*a)));
        const leaf=[[-8,1],[-5,-2],[0,-3.9],[4,-3.5],[8,-2],[4,2.7],[0,3.7],[-5,3]];
        stroke(leaf,'#065d46',1.5);
        stroke(leaf,i%3?'#80ea6a':'#c7fb4a');
        stroke([[-7,1],[0,.1],[7,-2],[3,2],[0,3],[-5,2]],i%3?'#299d65':'#61bc3c');
        stroke([[-9,2],[-6,.9],[0,.1],[5,-1]],'#fffbb9',1.05);pop();
    }
    function silk(points,weight,highlight=1){
        ribbon(points,weight*2.2,'#14e39b2e');
        ribbon(points,weight*1.24,'#044965ba');
        ribbon(points,weight,'#16c5a3');
        ribbon(points,weight*.78,'#64ffcf');
        ribbon(points,weight*.42,highlight?'#f3ffdf':'#a2ff8b');
    }
    function gust(i){
        const t=i/13,turn=sin(t*PI),tilt=sin(t*4.6)*.08-.04;
        push(0,1,tilt);
        const bend=(v,k)=>[v*(68-k*7)+4*sin(t*4+.8*k),
            (31-9*turn+3*k)*v*v-7+12*k+sin(v*3.6-3*t+k)*3-v*(9-15*t)];
        // A soft veil under each cutting edge, feathered toward the trailing tips.
        for(let k=2;k>=0;k--){
            const left=-.97+.09*k+.045*sin(5*t+k),right=.96-.045*k+.04*cos(5*t+2*k);
            const edge=path(u=>bend(left+(right-left)*u,k),70);
            const inner=path(u=>{
                const q=1-u,v=left+(right-left)*q;
                const [x,y]=bend(v,k);
                return [x-v*7*sin(PI*u),y+sin(PI*u)*(27-3*k+6*cos(5*v-t*5))];
            },70);
            stroke(edge.concat(inner),gradient(-8+k*12,35,'#92ffe9df','#10d6b460','#15bd8900'));
            silk(edge,k===0?7.2:4.2-k*.44,k!==1);
            const rim=path(u=>{const v=left+.09+u*(right-left-.2),[x,y]=bend(v,k);return [x,y-4-1.8*sin(u*PI)];});
            ribbon(rim,k===0?1.7:.96,k?'#baffd0':'#fffeb5');
        }
        // Open strokes peel off the back of the fan. Stagger their roots,
        // curve and timing so the wake never closes into a ball.
        for(let j=0;j<5;j++){
            const side=j%2===0?1:-1;
            const pulse=sin(PI*t+j*1.92);
            const y0=15+8*j;
            const w=60-5*j;
            const sweep=path(u=>{
                const arc=u*PI;
                return [side*(w-2*w*u+9*sin(arc+t*3+j))*.9,
                    y0+21*u+11*sin(arc*1.75+2*t+j*.6)-7*sin(arc)+5*pulse];
            });
            push(0,0,0,(.97-.135*j)*(.76+.23*pulse));
            ribbon(sweep,8.2-j*.74,'#03786aa8');
            ribbon(sweep,5.8-j*.64,j%2?'#3fedc6':'#29dfad');
            ribbon(sweep,2.4-j*.29,j%2?'#b3ff72':'#ebfff7');
            pop();
        }
        for(const side of [-1,1]){
            // A small rolled lip at each tip catches the leaves.
            const eddy=path(u=>{
                const k=.47+u*(4.65+sin(t*4+side)*.67),r=21*(1-u)+1;
                return [side*(45+r*cos(k)),20+4*side+6*sin(t*3+side)+r*sin(k)];
            });
            silk(eddy,3.2);
        }
        // Broken highlights sweep along the arc to prevent a flat line in flight.
        for(let j=0;j<10;j++){
            const v=frac(t*.83+rand(j)) * 1.78-.89;
            const [x,y]=bend(v,j%3);
            if(j%3===0)star(x,y,3+3.4*turn,'#ffffe8',.3*t);
            else oval(x,y-5,1.3,.95,'#fffec0');
        }
        for(let j=0;j<11;j++){
            const u=frac(rand(j+20)+t*1.13),s=j%2?-1:1,k=rand(j+4);
            const x=s*(9+40*k+11*sin(t*5+j+u));
            const y=5+u*76+4*cos(5*u+j*1.7);
            push(x,y,0,clamp(5*u)*clamp(4*(1-u)));
            leaflet(0,0,s*(j+2.3*t+u*4),.42+.39*k,j);pop();
        }
        pop();
    }
    function burst(i){
        const t=i/16,p=ease(t),alpha=clamp((1-t)*3.2);
        // The strike breaks into two wings of air moving upfield with the push.
        push(0,0,0,alpha);
        if(t<.42){
            glow(0,-6,37,'#73ffd7',.65*(1-t/.42),22);
            star(0,-4,24*(1-t/.42),'#fffacd',.38);
        }
        for(let j=0;j<3;j++){
            const y=7-38*p+9*j-11*t;
            const air=path(u=>{
                const v=2*u-1;return [(37+31*p-6*j)*v+3*sin(5*t+j),y+(18+7*t)*v*v+v*(j-1)*6];
            });
            push(0,0,0,clamp((1-t)*1.4));
            silk(air,(8-2*j)*(1-t*.8),j!==2);pop();
        }
        for(const side of [-1,1]){
            for(let j=0;j<4;j++){
                const sweep=path(u=>[side*(8+u*(52-3*j)+p*8+6*sin(u*PI)),
                    16-41*p+6*j-8*u+12*sin(4*u+t*4+j*.33)-10*t]);
                ribbon(sweep,3.2-j*.46,j%2?'#ecffa2':'#91ffe3');
            }
        }
        for(let j=0;j<19;j++){
            const side=j%2?-1:1,u=rand(j+65),v=rand(j+53);
            const x=side*(5+u*17+(23+26*u)*p+5*sin(7*t+j));
            const y=10+(v-.5)*34-(27+22*v)*p+11*t*t+6*sin(j+5*t);
            if(j%3===0)star(x,y,2+3.4*(1-t),'#fffbd4',j+t*4);
            else leaflet(x,y,j+side*7*t,.42+.47*v,j);
        }
        pop();
    }
    // A static enamel drop. The dark rim separates it from both the unit
    // and its seat. The arrow still reads when hue perception is reduced.
    function bless(){
        c.beginPath();c.moveTo(0,-6.75);
        c.bezierCurveTo(-1,-5.5,-5.7,-1.4,-5.7,1.25);
        c.bezierCurveTo(-5.7,8.35,5.7,8.35,5.7,1.25);
        c.bezierCurveTo(5.7,-1.4,1,-5.5,0,-6.75);c.closePath();
        c.lineJoin='round';c.lineWidth=2.1;c.strokeStyle='#052542';c.stroke();
        c.fillStyle=gradient(-6,13,'#68fffd','#149fdf','#045ab4');c.fill();
        c.lineWidth=.85;c.strokeStyle='#acffff';c.stroke();
        stroke([[0,3.55],[0,-2.1]],'#fffad1',1.75);
        stroke([[-2.5,.35],[0,-2.3],[2.5,.35]],'#fffad1',1.75);
    }
    for(const [key,[top,cw,ch,cols,count,w,h,ox,oy]] of Object.entries(strips)){
        const dw=cw-4,dh=ch-4,draw={focus,gust,burst,bless}[key];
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
    // Avoid dither error diffusion across the transparent atlas gutters.
    const png=await sharp(raw).png({palette:true,colours:256,effort:7,dither:0,compressionLevel:9}).toBuffer();
    const rgba=await sharp(png).ensureAlpha().raw().toBuffer();
    let frames=0,x0=width,y0=height,x1=0,y1=0;
    for(const [key,[top,cw,ch,cols,count]] of Object.entries(strips)){
        for(let i=0;i<count;i++){
            const x=i%cols*cw,y=top+Math.floor(i/cols)*ch;
            let lit=0;
            for(let v=0;v<ch;v++)for(let u=0;u<cw;u++){
                const a=rgba[4*((y+v)*width+x+u)+3];
                if(minEdge(u,v,cw,ch)<2)assert.equal(a,0,key+' bleeds at '+i);
                else if(a>10)lit++;
                if(a>=2){
                    x0=Math.min(x0,x+u);y0=Math.min(y0,y+v);
                    x1=Math.max(x1,x+u+1);y1=Math.max(y1,y+v+1);
                }
            }
            assert.ok(lit>80,key+' empty at '+i);frames++;
        }
    }
    const ref=JSON.parse(fs.readFileSync(output+'.meta','utf8'));
    const meta=frameMetadata(ref,{w:width,h:height,x0,x1,y0,y1});
    if(mode==='--check'){
        assert.ok(fs.readFileSync(output).equals(png),'Rebuild tide_vfx.png');
        assert.deepEqual(JSON.parse(fs.readFileSync(output+'.meta','utf8')),JSON.parse(meta));
    }else{
        fs.writeFileSync(output,png);fs.writeFileSync(output+'.meta',meta);
    }
    console.log(mode,'tide_vfx.png',width,height,png.length,'bytes',frames,'frames, clear 2px borders');
}
function minEdge(x,y,w,h){return Math.min(x,y,w-x-1,h-y-1);}
function frameMetadata(m,{w,h,x0,x1,y0,y1}){
    const frame=m.subMetas.f9941.userData,X=(x1-x0)/2,Y=(y1-y0)/2;
    Object.assign(frame,{rawWidth:w,rawHeight:h,trimX:x0,trimY:y0,width:2*X,height:2*Y,
        offsetX:x0+X-w/2,offsetY:h/2-y0-Y});
    Object.assign(frame.vertices,{rawPosition:[-X,-Y,0,X,-Y,0,-X,Y,0,X,Y,0],uv:[x0,y1,x1,y1,x0,y0,x1,y0],
        nuv:[x0/w,1-y1/h,x1/w,1-y1/h,x0/w,1-y0/h,x1/w,1-y0/h],minPos:[-X,-Y,0],maxPos:[X,Y,0]});
    return JSON.stringify(m,null,2)+'\n';
}
module.exports={frameMetadata};
if(require.main===module)run().catch(err=>{console.error(err);process.exitCode=1;});
