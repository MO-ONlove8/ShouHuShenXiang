// Bake the water pet's first contact into two depth layers on one 12 MiB texture.
// node tools/m5/surge-vfx.cjs --write | --check
// The field supplies the center and radii. The front layer never crosses the
// pet's head. At 1.05 seconds per cycle no looping or live particles are needed.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sharp=require('sharp'),{chromium}=require('playwright');
const dir=path.resolve(__dirname,'../../src/creator/assets/resources');
const output=path.join(dir,'surge_vfx.png');
const layout={pitch:256,columns:8,count:24,width:152,height:158,ox:76,anchors:[121,56]};

function render({pitch,columns,count,width,height,ox,anchors}){
    const {abs,min,max,pow,sin,cos,PI}=Math,T=2*PI;
    const cap=x=>max(0,min(1,x));
    const smooth=x=>cap(x)**2*(3-2*cap(x));
    const ramp=(t,a,b)=>smooth((t-a)/(b-a));
    const seed=i=>{const v=sin(287.13*i+12.9)*1429.473;return v-Math.floor(v);};
    const make=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
    const sheet=make(pitch*columns,2*pitch*count/columns);
    const dest=sheet.getContext('2d',{willReadFrequently:true});
    const size=3*(pitch-4),large=make(size,size);
    const c=large.getContext('2d',{willReadFrequently:true});
    const push=(x=0,y=0,sx=1,sy=1,alpha=1)=>{
        c.save();c.translate(x,y);c.scale(sx,sy);c.globalAlpha*=cap(alpha);
    };
    const pop=()=>c.restore();
    function oval(x,y,rx,ry,paint){
        c.fillStyle=paint;c.beginPath();c.ellipse(x,y,rx,ry,0,0,T);c.fill();
    }
    function gradient(y0,y1,colors){
        const g=c.createLinearGradient(0,y0,0,y1);
        colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
    }
    function glow(x,y,w,h,color,strength){
        push(x,y,w,h,strength);
        const g=c.createRadialGradient(0,0,0,0,0,1);
        g.addColorStop(0,color);g.addColorStop(.5,color+'75');g.addColorStop(1,color+'00');
        oval(0,0,1,1,g);pop();
    }
    function shape(points,color,weight=0){
        const p=typeof points==='string'?new Path2D(points):new Path2D();
        if(typeof points!=='string'){
            p.moveTo(...points[0]);for(let j=1;j<points.length;j++)p.lineTo(...points[j]);
        }
        if(weight){c.lineWidth=weight;c.strokeStyle=color;c.stroke(p);}
        else{c.fillStyle=color;c.fill(p);}
    }
    function sample(fn,n=64){return Array.from({length:n+1},(_,i)=>fn(i/n));}
    // Both layers share this footprint, including at the left and right seams.
    const ring=(a,r,t)=>{
        const chop=1+.038*sin(a*7-8*t)+.022*cos(a*12+t*10)+.014*sin(24*a-11*t);
        return [38*r*cos(a)*chop,51*r*sin(a)*chop];
    };
    function foam(x,y,r,phase){
        oval(x,y,r*1.12,r,'#379de2');
        oval(x,y-r*.25,r*1.08,r*.86,'#bff9ff');
        oval(x-r*.13,y-r*.49,r*.87,r*.6,'#fcffff');
        if(r>1.1)oval(x+r*.74,y-r*.4,r*.52,r*.56,'#ffffff');
        if(phase>.6)oval(x-r*.65,y-r*1.83,r*.32,r*.38,'#ffffff');
    }
    function spray(x,y,w,vx,vy){
        push(x,y);c.rotate(Math.atan2(vy,vx));
        const r=w*(1.13+min(1.6,Math.hypot(vx,vy)*.018));
        oval(0,0,r,w,'#36daff');oval(r*.17,-.11*w,r*.84,w*.69,'#f3ffff');pop();
    }
    function pool(t,r){
        // The submerged floor and refracted foam remain behind the actors.
        const floor=sample(v=>ring(T*v,r,t),150);
        push(0,0,1,1,ramp(t,1,.56));
        glow(0,3,53*r,65*r,'#001e70',.75);
        const g=gradient(-45*r,52*r,['#0488dfcd','#1166c9a0','#0836a884','#08bdebcd']);
        shape(floor,g);
        for(let j=0;j<37;j++){
            const a=j*2.399+t*(1+seed(j)),k=.22+.7*seed(j+4);
            const p=sample(v=>ring(a+.46*v,r*(k+.029*sin(v*11+j+t*18)),t),15);
            shape(p,j%3?'#28eaff64':'#73fcffaf',.45+seed(j)*.97);
        }
        glow(0,0,39*r,50*r,'#53fcff',.42);
        glow(-2,-6,22,31,'#e7ffff',ramp(t,.32,0));pop();
        // The near lip covers the floor. Dissolve the submerged butt before
        // the end of the rear tile, including once the foreground recedes.
        c.save();c.globalCompositeOperation='destination-out';
        c.fillStyle=gradient(17,34,['#00000000','#000000ff']);
        c.fillRect(-76,17,152,21);c.restore();
    }
    function breaker(x,y,sx,sy,age,id){
        // A shoaling front arches, overturns and sheds a lip that accelerates
        // under gravity. Deforming the overhang separately keeps a hollow barrel.
        const roll=ramp(age,.05,.58),fall=ramp(age,.46,.78);
        const stretch=.48+roll*.52+fall*.24;
        const fallY=fall*17;
        const tip=13*stretch,lip=-27+fallY;
        push(x,y,sx,sy,ramp(age,.83,.54));
        c.transform(1,-.04,-.21+.22*fall,1,0,0);
        const roof='M-22 4 C-8 -2 -22 -34 -3 -39 C'+
            [3,-41,tip+6,-43+fallY*.8,tip,lip].join(' ');
        const trough=' C'+[tip-3,lip-5,2,-30+fallY,2,-23+fallY*.84].join(' ')+
            ' C2 -9 11 -4 17 1 Q6 7 -22 4Z';
        const barrel=roof+trough;
        glow(-2,-29,26,20,'#41faff',.49);
        shape(barrel,gradient(5,-41,['#0a36c400','#185ce4ba','#035cc9','#00bcee','#98fbff','#efffff']));
        c.save();c.clip(new Path2D(barrel));
        // Curved ribbons shade the inside of the wave, from a cobalt undercut
        // to a bright turquoise rim and fine streaks of reflected skylight.
        shape('M16 3 C-2 1 -13 -31 0 -35 C-6 -21 12 -4 18 -2Z',gradient(2,-31,['#10329f00','#10329fe6']));
        shape('M-19 4 Q-10 -6 -15 -19 Q-18 -36 2 -41 Q-12 -34 -9 -18 Q-8 -4 2 1Z',gradient(3,-30,['#49f4ff00','#49f4ffb2']));
        for(let j=0;j<10;j++){
            const k=seed(id*10+j),w=seed(8*j+id);
            const u=(k+age*.64)%1;
            const start=-18+17*w;
            const points=sample(v=>{
                const b=u*.81+v*.24;
                return [start+7*b*b+3*cos(5*b)+.4*sin(j+b*18),6-46*b];
            },14);
            shape(points,j%2?'#91f6ffc9':'#167edaa1',.5+1.4*k);
        }
        c.restore();
        shape(roof,gradient(4,-27,['#0bb4ff00','#59d7ffe5','#ddffff']),2.8);
        const a0=[-22,4],a1=[-8,-2],a2=[-22,-34],a3=[-3,-39];
        const b1=[3,-41],b2=[tip+6,-43+fallY*.8],b3=[tip,lip];
        const bez=(s,a,b,d,e)=>[0,1].map(j=>(1-s)**3*a[j]+3*s*(1-s)**2*b[j]+3*s*s*(1-s)*d[j]+s**3*e[j]);
        const at=s=>s<1?bez(s,a0,a1,a2,a3):bez(s-1,a3,b1,b2,b3);
        for(let j=0;j<27;j++){
            const k=id*73+j,s=.53+1.46*j/26,[X,Y]=at(s);
            const v=seed(k),size=(1.1+v*2.1)*(.85+.15*sin(16*age+k));
            foam(X,Y,size,v);
            if(s<.94||j%4===1)continue;
            const f=2.2+v*5+3*fall;
            const foot=X+(s>1.65?1:-1)*(1+2*v);
            shape('M'+X+' '+Y+' Q'+[X-1,Y+2,foot,Y+f].join(' '),'#d6fdff',1.6);
            oval(foot,Y+f,.9,1.21,'#f3ffff');
        }
        // The inner arc reveals the negative space beneath a breaking lip.
        const inner='M'+tip+' '+lip+' C'+[tip-4,lip-7,1,-30+fallY,1,-22+fallY*.84].join(' ')+
            ' Q2 -6 15 -1';
        shape(inner,gradient(-1,-24,['#61f5ff00','#61f5ff']),1.75);
        shape(inner,gradient(-1,-24,['#efffff00','#efffff']),.58);
        shape('M-18 -5 Q-23 -15 -19 -27 C-20 -13 -16 -13 -10 -10Z','#64e8ffa3');
        shape('M-24 -8 Q-14 -1 3 -7 Q-14 5 -24 -8','#94fdffc3');
        pop();
    }
    function wall(t,r,front){
        const direction=front?1:-1;
        // An azimuth-dependent envelope creates larger off-axis peaks. The
        // near half is low at the center to keep the pet and its target readable.
        function surface(v,h){
            const a=PI*v,phase=t+.048*sin(4*a-2*t);
            const swell=ramp(phase,.005,.31)*ramp(phase,.84,.45);
            const z=(front?16+10*cos(a)**2:21+4*sin(5*a-3*t))*
                (1+.19*cos(11*a-9*t)+.12*sin(19*a+6*t))*swell;
            const b=r*(1+h*((front?-.07:.14)-.24*sin(PI*h))+.032*cos(8*a+14*t)*h);
            const [x,y]=ring(a*direction,b,t);
            return [x+sin(3*a+6*t)*2*h+(front?5*sin(a*2+t*6)*h:0),y-h*(z+2.5)];
        }
        push(0,0,1,1,ramp(t,.97,.58));
        const section=h=>sample(v=>surface(v,h),108);
        const top=section(1),toe=section(0);
        const band=(a,b,col)=>shape(section(a).concat(section(b).reverse()),col);
        shape(top.concat(toe.slice().reverse()),'#033594c9');
        band(0,.25,'#1d6eedb6');band(.18,.75,'#037be0ca');
        band(.5,.87,'#00c8f6');band(.69,1,'#64f6ff');
        for(let j=1;j<41;j++){
            const u=seed(j*42),v=j/42;
            const q=sample(k=>surface(v+.037*k*k*sin(t*8+j),.06+u*.24+k*(.45+.25*u)),22);
            shape(q,j%2?'#61d9fdb0':'#205cc7aa',.45+u*1.28);
        }
        shape(top,'#c1ffff',2.55);
        for(let j=0;j<56;j++){
            const [x,y]=surface((j+.35)/56,1),s=seed(j+direction*43);
            foam(x,y,.59+1.58*s+.33*sin(t*25+j),s);
        }
        for(let j=0;j<10;j++){
            const q=sample(k=>surface((j+.04+.81*k)/10,.04+.045*sin(k*6+12*t)),12);
            shape(q,'#aafaff',1.08);
            if(front){
                const run=sample(k=>surface((j+.83*k)/10,.08+.4*sin(k*PI+.2)**2),12);
                shape(run,'#23dcffab',1.6);
                for(let i=0;i<3;i++){
                    const [x,y]=q[i*3+3];foam(x,y,.32+seed(i+j*3)*.79,.14);
                }
            }
        }
        pop();
    }
    function draw(t,front){
        const r=.14+.86*(1-(1-cap(t/.5))**2);
        if(!front)pool(t,r);
        wall(t,r,front);
        // At the sides the wave is viewed in profile, revealing the curl.
        // The smaller near crests travel on a subsequent, delayed phase.
        const profiles=front?[]:[
            [-.88,.31,-1.13,1.29,.005],[.88,.06,1.13,1.16,.056]];
        for(const [j,[x,y,sx,sy,delay]] of profiles.entries()){
            const u=t-delay;
            if(u<=0||u>.84)continue;
            const surge=ramp(u,0,.33),settle=ramp(u,.42,.79);
            const X=38*r*x,Y=51*r*y+settle*3;
            breaker(X,Y,sx*(.33+.67*surge),sy*(.16+.84*surge)*(1-.86*settle),
                u,j+(front?7:3));
            for(let p=0;p<17;p++){
                const q=(u-.21-seed(p+8)*.28)/.31;
                if(q<0||q>1)continue;
                const delta=4*q*(1-q);
                push(0,0,1,1,delta);
                spray(X+sx*(8+q*14+6*seed(p+2)),Y-sy*(27+seed(p)*11+delta*22-25*q*q),
                    .57+seed(p+9),21*sx,92*(2*q-1));pop();
            }
        }
        // Ejected parcels coast outward as each lobe collapses. The fall
        // time and velocity are fixed per parcel, independent of frame rate.
        for(let j=0;j<102;j++){
            const k=j+62,a=T*seed(k);
            if((sin(a)>0)!==front)continue;
            const begin=.03+seed(j*8)*.53,life=.27+.15*seed(k+10);
            const q=(t-begin)/life;
            if(q<0||q>1)continue;
            const size=.57+seed(k+2)*1.15;
            const d=.55+begin*.73+q*(.41+.23*seed(k+7));
            const [x,y]=ring(a,d,t);
            const z=(front?9:16)*pow(1-q,2)+(11+26*seed(k+5))*4*q*(1-q);
            push(0,0,1,1,sin(PI*q)**.46);
            spray(x,y-z,size,21*cos(a),27*sin(a)-58*(1-2*q));pop();
        }
        // The retreating water leaves only disconnected whitewater and spray.
        push(0,0,1,1,ramp(t,.3,.58)*ramp(t,1.06,.72));
        for(let j=0;j<23;j++){
            const a=(front?1:-1)*PI*j/23;
            const f=seed(j+287),d=.86+.14*f+.21*ramp(t,.52,.94);
            const arc=sample(v=>ring(a+.094*v,d+.02*sin(v*7+j+t*19),t),15);
            shape(arc,'#26caf7',1.8*f+.6);shape(arc,'#efffff',f+.3);
            const [x,y]=arc[1];foam(x,y,.46+f*1.08,f);
        }
        pop();
    }
    for(let layer=0;layer<2;layer++)for(let i=0;i<count;i++){
        c.save();c.clearRect(0,0,size,size);
        c.scale(size/width,size/height);c.translate(ox,anchors[layer]);
        c.lineCap='round';c.lineJoin='round';
        draw((i+.5)/count,layer===1);c.restore();
        const index=i+layer*count;
        dest.imageSmoothingQuality='high';
        dest.drawImage(large,index%columns*pitch+2,Math.floor(index/columns)*pitch+2,pitch-4,pitch-4);
    }
    return sheet.toDataURL().split(',')[1];
}

async function bake(){
    const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu']});
    let raw;
    try{
        const page=await browser.newPage({offline:true});
        raw=Buffer.from(await page.evaluate(render,layout),'base64');
    }finally{await browser.close();}
    return sharp(raw).png({palette:true,colours:256,effort:7,dither:0,compressionLevel:9}).toBuffer();
}
async function inspect(png){
    const {data,info}=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const {width:w,height:h}=info,{pitch,columns,count}=layout;
    assert.equal(w,pitch*columns);assert.equal(h,2*count/columns*pitch);
    let x0=w,y0=h,x1=0,y1=0;
    for(let i=0;i<2*count;i++){
        let pixels=0;
        for(let v=0;v<pitch;v++)for(let u=0;u<pitch;u++){
            const x=i%columns*pitch+u,y=Math.floor(i/columns)*pitch+v;
            const alpha=data[(w*y+x)*4+3];
            if(!alpha)continue;
            assert.ok(u>=2&&v>=2&&u<pitch-2&&v<pitch-2,'gutter '+i);
            if(alpha>11)assert.ok(Math.min(u,v,pitch-1-u,pitch-1-v)>3,'silhouette clipped '+i);
            if(alpha<2)continue;
            x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);
            if(alpha>10)pixels++;
        }
        assert.ok(pixels>20,'empty frame '+i);
    }
    return {w,h,x0,x1,y0,y1};
}
function metadata({w,h,x0,x1,y0,y1}){
    const uuid='d6739139-3c36-4838-8452-b640ded51846';
    const ref=JSON.parse(fs.readFileSync(path.join(dir,'tide_vfx.png.meta'),'utf8'));
    const m=JSON.parse(JSON.stringify(ref).replaceAll(ref.uuid,uuid).replaceAll('tide_vfx','surge_vfx'));
    return require('./tide-vfx.cjs').frameMetadata(m,{w,h,x0,x1,y0,y1});
}
async function main(){
    const mode=process.argv[2];assert.ok(['--write','--check'].includes(mode));
    const png=await bake(),bounds=await inspect(png),meta=metadata(bounds);
    if(mode==='--write'){
        fs.writeFileSync(output,png);fs.writeFileSync(output+'.meta',meta);
    }else{
        assert.ok(fs.readFileSync(output).equals(png),'surge_vfx.png differs');
        assert.deepEqual(JSON.parse(fs.readFileSync(output+'.meta')),JSON.parse(meta));
    }
    console.log(mode,'surge_vfx.png',png.length,'bytes, 48 frames, clear 2px gutters',bounds);
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={bake,inspect,layout};
