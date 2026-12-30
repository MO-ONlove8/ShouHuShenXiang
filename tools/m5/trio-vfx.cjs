// Bake effects only. The live game owns the pet, hitboxes, upgrade state and lifetime.
// node tools/m5/trio-vfx.cjs --write --preview | --check
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright'),sharp=require('sharp');
const root=path.resolve(__dirname,'../..');
const film=path.join(root,'production/art/pocket-reel-2026-12-30/work');
const resources=path.join(root,'src/creator/assets/resources');
const output=path.join(resources,'trio_vfx.png');
const strips=JSON.parse(fs.readFileSync(path.join(resources,'play_ui.json'),'utf8')).strips;
const pad=2,size=2048;
// Top, pitch X, pitch Y, columns, count, design W/H and pivot from top left.
// One texture, one quad per effect, precomputed particles, no runtime shaders or allocation.
const sheets={
    wind:    [0,256,244,8,16,228,216,114,164],
    tide:    [488,256,186,8,16,250,181,125,125],
    claw:    [860,168,144,12,12,142,121,71,63],
    phoenix: [1004,256,264,8,16,244,251,122,77],
    orb:     [1532,168,164,12,12,141,138,70.5,46],
    frost:   [1696,256,176,8,16,212,145,106,89]
};

// This function is compiled in the animation's own drawing scope. Positions in design pixels.
function plates(c,images,strips,at,pop,add,line,oval,glow,glint,tail,arcOf,spray){
    const {sin,cos,PI,abs,pow,min,max,atan2}=Math,T=PI*2;
    const clamp=u=>max(0,min(1,u)),fract=u=>u-Math.floor(u);
    const rng=x=>fract(sin((x+.79)*68.539)*26230.494);
    const ease=u=>1-(1-clamp(u))**3;
    const smooth=u=>clamp(u)**2*(3-2*clamp(u));
    const path=(fn,n=32)=>Array.from({length:n+1},(_,i)=>fn(i/n));
    const taper=u=>sin(PI*clamp(u))**.72;
    function tint(y0,y1,...colors){
        const ink=c.createLinearGradient(0,y0,0,y1);
        colors.forEach((color,i)=>ink.addColorStop(i/(colors.length-1),color));
        return ink;
    }
    function sprite(key,frame,width,x,y){
        const {cw,ch,cols,w,h,ox,oy}=strips[key],s=width/w;
        c.drawImage(images[key],(frame%cols)*cw+2,Math.floor(frame/cols)*ch+2,cw-4,ch-4,
            x-ox*s,y-oy*s,w*s,h*s);
    }
    function gleam(x,y,r,a=0,col='#ecffff'){
        at(x,y);add();glow(0,0,r*1.8,col,.38);glint(0,0,r,col,a,.66);pop();
    }
    function ribbon(pts,w,col,hi,alpha=1){
        at(0,0,0,alpha);
        tail(pts,w,col,taper);
        add();tail(pts,w*.51,hi,taper);
        tail(pts,min(1.5,w*.21),'#ffffef',taper);pop();
    }
    function arc(x,y,w,h,a,b,r,col){
        at(x,y);tail(arcOf(w,h,a,b,42),r,col,taper);pop();
    }
    function flake(x,y,a,size,opacity){
        at(x,y,a,opacity,size);
        for(let j=0;j<6;j++){
            c.rotate(PI/3);
            line([[0,0],[0,-1]],'#c1fbff',.12);
            line([[-.23,-.74],[0,-.52],[.23,-.74]],'#d9fdff',.11);
        }
        pop();
    }
    function shard(x,y,a,w,h,alpha=1){
        at(x,y,a,alpha);
        const tip=[0,-h],l=[-w,-h*.35],r=[w,-h*.27],m=[w*.22,-h*.39],end=[0,0];
        line([tip,l,end,r],'#2547bf');line([tip,l,m],'#cbffff');
        line([l,m,end],'#528bfb');line([tip,m,r],'#69e6ff');line([r,m,end],'#b1b8ff');
        line([l,tip,r],'#ddfaff',min(1.05,w*.32));line([tip,m,end],'#f8ffff',min(.8,w*.3));pop();
    }
    function splash(x,y,a,l){
        at(x,y,a);
        const ring=[[0,-l],[-l*.25,-.24*l],[-l*.21,0],[0,.16*l],[.27*l,-.12*l]];
        line(ring,'#0b76ff');line([ring[0],ring[1],ring[3],[l*.12,-.27*l]],'#72f6ff');
        oval(-l*.09,-l*.2,l*.1,l*.13,'white');pop();
    }
    function wind(t){
        // A narrowing funnel. Phase-shift the crown and curve the column around a fixed floor pivot.
        const angle=t*T;
        const center=h=>(.6+7*h)*sin(5.2*h+angle)+4*h*sin(3*angle-6*h);
        const r=h=>12+19*h+47*h*h+2*sin(angle*2+h*12);
        const ring=(h,a)=>[center(h)+r(h)*cos(a),-h*130+r(h)*.25*sin(a)];
        glow(0,0,93,'#00b576',.54,43);glow(0,-80,77,'#15e7ae',.4,92);
        for(let j=0;j<6;j++){
            const a=angle*(j%2?2:1)+j*1.45;
            const track=path(u=>{
                const d=85-66*u,b=a+u*1.9;return [d*cos(b),d*.37*sin(b)+3-7*u];
            });
            ribbon(track,j%2?1.4:2.3,'#00f8b580','#edffaeb0',.79);
        }
        const shell=path(h=>[center(h)-r(h)*.89,-130*h],24)
            .concat(path(u=>[center(1-u)+r(1-u)*.89,-130*(1-u)],24));
        line(shell,tint(-139,1,'#02724b89','#13c79477','#a6ffbb9a','#fff9a724'));
        for(let j=0;j<14;j++){
            const seed=j*31+71,sg=j%2?1:-1;
            const pts=path(h=>ring(h,sg*angle*2+seed*.71-9*h));
            tail(pts,2+rng(seed)*4,j%3?'#00d59e48':'#baffbc5f',taper);
        }
        // Full blades turn with a dark lower edge followed by narrow white-hot highlights.
        for(let j=0;j<7;j++){
            const z=(j+.4)/7,phase=j*1.84+angle*2;
            const surface=path(u=>ring(clamp(z+.19*(u-.5)),phase-4.6*u),51);
            const outer=3+z*6;
            tail(surface,outer,'#007467b0',taper);
            ribbon(surface,outer*.83,'#24e38fc9','#c5ff78d2',.95);
            const [x,y]=surface[28];glow(x,y,13,'#afffad',.44);
        }
        for(let i=0;i<7;i++){
            const a=angle*2+i*.86,d=81-i*6;
            const y=-128+5*sin(i+angle),x=center(1);
            arc(x,y,d,d*.245,a,a+4.4,3.2,'#16e8a2a6');
            at();add();arc(x,y,d,d*.245,a+.25,a+3.8,1.2,'#e2ffac');pop();
        }
        glow(0,-9,35,'#caff87',.72,18);
        for(let j=0;j<24;j++){
            const z=fract(t+rng(j*3)),a=angle*2-j*2.39-z*4;
            const d=r(z)+(15+12*sin(j))*(1-abs(z-.5));
            const x=center(z)+cos(a)*d,y=-z*130+.29*d*sin(a);
            at(x,y,a+1+t*2*T,taper(z),.6+.6*rng(3.1*j));
            if(j%3===0)gleam(0,0,5);
            else{
                line([[-5,2],[-2,-1],[2,-2],[6,-2],[3,.9],[0,1.8]],j%2?'#9ff432':'#f3e763');
                line([[-5,2],[1,.2],[6,-2]],'#ffffab',.87);
            }
            pop();
        }
    }
    function tide(t){
        const u=ease(t*1.65),rise=sin(PI*clamp(.018+t*1.02))**.67,opacity=1-smooth((t-.57)/.47);
        at(0,0,0,opacity);
        const rx=20+91*u,ry=rx*.37;
        glow(0,-12,121,'#1273ff',.83,65);
        oval(0,0,rx,ry,'#0740b68a');oval(0,0,rx*.98,ry*.98,'#25edff',1.9);
        for(let j=0;j<7;j++){
            const a=j*2.36+t*T*1.1,d=(.51+.076*j);
            arc(0,0,rx*d,ry*d,a,a+2.36,2.8,j%2?'#91faff':'#009cf5');
        }
        for(const s of [-1,1]){
            at(0,-3);c.scale(s,1);
            // A curling crest wraps back towards the pet, with pale blue foam on its leading lip.
            for(let j=0;j<2;j++){
                const scale=1-j*.23,drift=(1-u)*39,tilt=.072*sin(3*t+j+s);
                at(-drift+j*22,j*9,tilt,1,scale);
                const wave=path(v=>{
                    const a=.08+v*5.42,d=41-34*v,jag=sin(24*v+t*7+s)*2;
                    return [55+cos(a)*d+jag,-(62+sin(a)*d+jag)*rise];
                },47);
                const lip=wave[0],last=wave.at(-1);
                const foam=path(v=>[108+(lip[0]-108)*v,8+(lip[1]-8)*v**.89+sin(v*11)*2]);
                const back=path(v=>[last[0]+11*sin(PI*v)*cos(PI*v*1.24)-v*53,last[1]*(1-v*.83)+sin(v*4.8)*4+v*22]);
                line(foam.concat(wave,back),tint(-91,21,'#8af7ff','#0dbeff','#1156d6','#0732aca8'));
                for(let i=0;i<5;i++){
                    const band=path(v=>[29+10*i+51*sin(v*PI*.75)-67*v*v+2*sin(12*v+t*8),
                        14-87*rise*sin(v*PI*.64)+i*3+sin(v*11+i)*2]);
                    const clip=new Path2D();
                    for(const [x,y] of [...foam,...wave,...back])clip.lineTo(x,y);
                    c.save();c.clip(clip);
                    tail(band,i%2?5:2,i%2?'#0957c4af':'#a4ffffc9',taper);
                    tail(path(v=>[77+i*7-45*v**3,-87*rise*v+3*sin(v*5+t*7+i)]),1.4,'#e5ffffd8',taper);
                    c.restore();
                }
                ribbon(wave,4,'#55dcf7','#f8ffff');
                for(let i=4;i<wave.length;i+=2){
                    const [x,y]=wave[i];
                    const size=(2+rng(i*8)*4.2)*rise;
                    oval(x,y,size*1.4,size,'#c3fcff');
                    oval(x-size*.3,y-.7*size,size*.87,size*.64,'white');
                    const d=rng(i+22)*14*rise;
                    oval(x-d*.75,y-d*1.15,size*.37,size*.46,'#edffff');
                }
                pop();
            }
            for(let j=0;j<22;j++){
                const f=clamp((t-rng(j*7)*.14)*1.2),r=rng(j+6),b=rng(j*2+9);
                const x=10+37*b+f*(25+70*r),y=4-(38+79*r)*4*f*(1-f)+9*b;
                if(f>0&&f<1){
                    at(x,y,0,taper(f));
                    if(j%4)splash(0,0,atan2(48*r,190*(1-2*f)),2+7*b);
                    else gleam(0,0,2+4*r);
                    pop();
                }
            }
            for(let j=0;j<9;j++){
                const a=t*6.5+j*.72;
                const x=97+sin(a*2)*8,y=-36+cos(a)*32;
                splash(x*u,y*rise,.45+sin(a+4)*.38,4+7*rng(j+4));
            }
            pop();
        }
        glow(0,-11,63,'#3cfaff',.87*rise,56);
        for(let j=0;j<3;j++){
            const a=t*T+j*2.1;
            at();add();arc(0,3,rx*.92,ry*.91,a,a+1.8,3.3,'#c9ffff');pop();
        }
        pop();
    }
    function claw(t){
        const vis=1-smooth((t-.5)/.55);
        at(0,0,0,vis);
        glow(-2,-4,64,'#008bfc',.82);glow(-2,-4,36,'#4df5ff',.95);
        for(let j=-1;j<2;j++){
            const p=clamp(t*2.31-j*.12),q=clamp((t-.37)*1.56);
            const pts=path(u=>{
                const a=q+(p-q)*u;
                return [-58+91*a+13*j+19*sin(PI*a),33-83*a+8*j+6*cos(PI*a)];
            });
            ribbon(pts,6.5,'#1359d8','#20e5ff');
            at();add();tail(pts,2.2,'#f2ffff',taper);pop();
            gleam(...pts.at(-1),8*clamp(1-t),.54);
        }
        for(let i=0;i<18;i++){
            const a=i*2.4,d=ease(t)*(.6+.4*rng(47+i));
            splash(cos(a)*60*d,sin(a)*46*d+11*t*t,a+1.57,(1-t*.86)*(3+9*rng(i)));
        }
        spray(0,0,t*.41,1,21,48,62,.43);
        pop();
    }
    function wake(t,span,length,count){
        glow(0,length*.43,span*.77,'#1290ff',.66,length*.7);
        for(let j=0;j<8;j++){
            const a=t*T+j*2.39;
            const trail=path(v=>{
                const u=1-v;
                return [u*span*.76*sin(5*u+a)+span*.21*sin(a-u*12)*(1-u),u*length-1];
            });
            tail(trail,2.7,j%2?'#418cffb2':'#d7feffaa',v=>v**.61);
            if(j%3===0)ribbon(trail,1.65,'#39dafe8f','#e9fcff');
        }
        for(let j=0;j<count;j++){
            const a=fract(rng(30+j)+t),x=span*(.15+.85*a)*(rng(j)-.5)*2;
            const y=a*length;
            if(j%5===0)flake(x,y,T*t+8*j,3+4*rng(j+10),taper(a));
            else if(j%3)shard(x,y,x*.012,1.4+1.1*rng(j),4+13*rng(j+4),taper(a));
            else gleam(x,y,4*taper(a),.6);
        }
    }
    function phoenix(t,i){
        const f=T*t,z=cos(f),y=5*sin(f);
        wake(t,63,174,34);
        glow(0,4,108,'#51b8ff',.64,57);
        for(const s of [-1,1]){
            at();c.scale(s,1);
            for(let j=0;j<7;j++){
                const pts=path(v=>[23+83*v+j*1.5,72+6*j-103*v+42*sin(f+.8*v)*v-29*sin(PI*v)]);
                tail(pts,4.8,j%2?'#0c88fb46':'#67deff5c',taper);
                if(j%2)ribbon(pts,1.4,'#11afffaf','#e7ffffc4',.65);
            }
            for(let j=0;j<7;j++){
                const a=j/7,x=28+a*66,dy=12+23*sin(f+1.4*a)+16*a;
                shard(x,dy,.74+.49*a,6-2*a,36-11*a,.98);
            }
            pop();
        }
        sprite('crystalWing',i,211,0,0);
        for(const s of [-1,1]){
            at();c.scale(s,1);
            const plume=path(u=>[11+74*sin(u*PI*.92)+16*u,138-163*u+11*sin(9*u+f)*u]);
            ribbon(plume,1.9,'#4b94ff9c','#c5ffff');
            const j=fract(t+.15*s);
            gleam(96*j,-17+21*sin(f+1.4*j),2+7*sin(PI*j),f);
            for(let k=0;k<6;k++){
                const a=fract(t*.99999+rng(k+4));
                flake(51+a*56,87-99*a+12*sin(k),f+.4*k,1+6*rng(k),taper(a)*.86);
            }
            pop();
        }
        gleam(0,8+y*.4,8+z*3,.38);
    }
    function orb(t,i){
        const a=t*T;
        wake(t,40,89,18);
        glow(0,2,53,'#60baff',.9,49);
        for(let j=0;j<3;j++){
            at(0,0,a+j*T/3);
            arc(0,0,48,36,-1,.92,3,'#006cff');
            arc(0,0,48,36,-.91,.87,1.5,'#b7fcff');
            for(let k=0;k<2;k++)shard(39,18,-.32+k*.65,2+k,11+k*4,.89);
            pop();
        }
        sprite('iceOrb',Math.floor(i*16/12),71,0,0);
        gleam(cos(a)*23,sin(a)*21,11,.31);
        at(0,0,.36);add();arc(0,0,41,14,a,a+3.9,1.5,'#f2ffff');pop();
    }
    function frost(t){
        const u=ease(t*2.2),v=1-smooth((t-.55)/.48);
        at(0,0,0,v);
        glow(0,-4,110,'#39b3ff',.73,63);glow(0,-7,47,'#dffeff',.85,24);
        at(0,0);c.scale(1,.48);add();
        const r=88*u;
        flake(0,0,.33+t*.6,r*.96,.65);
        for(let j=0;j<6;j++){
            const a=j*T/6+t*.6;
            arc(0,0,r,r,a,a+.86,2.2,'#b8faff');
            arc(0,0,r*.88,r*.88,a+.12,a+.95,1.2,'#88c8ff');
        }
        pop();
        for(let j=0;j<14;j++){
            const a=j*2.399,delay=.14*rng(31+j),p=clamp((t-delay)*1.22);
            const x=67*u*cos(a),y=33*u*sin(a);
            const k=clamp(1-smooth((p-.45)*2))*ease(5*p);
            const h=(27+24*rng(j*5)-4*sin(a))*k;
            shard(x,y,.6*cos(a),9*k,h);
            if(j%2===0)gleam(x+.56*h*cos(a),y-.86*h,6*k,.3);
        }
        for(let j=0;j<23;j++){
            const a=j*2.39,f=clamp(t-rng(j)*.16)*1.25;
            const x=cos(a)*93*ease(f),y=sin(a)*31*ease(f)-49*4*f*(1-f);
            if(f>0&&f<1){
                if(j%3)shard(x,y,f*5+a,3.2,8+6*rng(j),taper(f));
                else flake(x,y,a+3*t,6+rng(j)*2,taper(f));
            }
        }
        spray(0,0,t*.54,4,22,83,64,.62);
        pop();
    }
    return {wind,tide,claw,phoenix,orb,frost};
}

async function bake(page){
    const src=name=>fs.readFileSync(path.join(film,name+'.js'),'utf8').replaceAll('\r\n','\n');
    const main=src('stage'),fx=src('effects');
    const brushes=main.slice(main.indexOf('function at('),main.indexOf('const picture='))+
        fx.slice(fx.indexOf('function tail('),fx.indexOf('function shock('));
    const program=brushes+'\nreturn ('+plates.toString()+')(c,images,strips,at,pop,add,line,oval,glow,glint,tail,arcOf,spray)';
    return page.evaluate(async({size,pad,sheets,program,strips})=>{
        const images={};
        for(const k of ['crystalWing','iceOrb','waterpet'])images[k]=await picture('../../../../src/creator/assets/resources/'+k+'.png');
        const draw=new Function('c','images','strips',program);
        const canvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
        const out=canvas(size,size),g=out.getContext('2d');
        const back=canvas(16,16).getContext('2d');
        back.drawImage(bg,bg.width*.3,bg.height*.24,bg.width*.4,bg.height*.46,0,0,16,16);
        const sample=back.getImageData(0,0,16,16).data;
        const base=[0,1,2].map(k=>{
            let n=0;for(let j=k;j<sample.length;j+=4)n+=sample[j];
            return Math.round(.76*n/256);
        });
        for(const [key,[top,cw,ch,cols,count,w,h,ox,oy]] of Object.entries(sheets)){
            const tw=cw-pad*2,th=ch-pad*2;
            const large=canvas(2*tw,2*th),ctx=large.getContext('2d',{willReadFrequently:true});
            const small=canvas(tw,th).getContext('2d',{willReadFrequently:true});
            const render=draw(ctx,images,strips)[key];
            function paint(i,opaque){
                ctx.save();ctx.clearRect(0,0,large.width,large.height);
                if(opaque){ctx.fillStyle='rgb('+base.join(',')+')';ctx.fillRect(0,0,large.width,large.height);}
                ctx.scale(large.width/w,large.height/h);ctx.translate(ox,oy);
                ctx.lineCap='round';ctx.lineJoin='round';ctx.imageSmoothingQuality='high';
                render(i/count,i);
                ctx.restore();
                small.clearRect(0,0,tw,th);small.imageSmoothingQuality='high';small.drawImage(large,0,0,tw,th);
                return small.getImageData(0,0,tw,th).data;
            }
            for(let i=0;i<count;i++){
                const alpha=paint(i,false),opaque=paint(i,true),f=small.createImageData(tw,th);
                let lit=0;
                for(let j=0;j<alpha.length;j+=4){
                    const a=alpha[j+3]/255;if(a<.012)continue;
                    const x=(j/4)%tw,y=Math.floor(j/4/tw);
                    const tail=key==='phoenix'||key==='orb'?27:7;
                    const edge=Math.min(1,x/7,(tw-1-x)/7,y/7,(th-1-y)/tail);
                    for(let k=0;k<3;k++)f.data[j+k]=(opaque[j+k]-base[k]*(1-a))/a;
                    f.data[j+3]=alpha[j+3]*edge;
                    if(f.data[j+3]>4)lit++;
                }
                if(!lit)throw Error('Empty plate '+key+' '+i);
                g.putImageData(f,(i%cols)*cw+pad,top+Math.floor(i/cols)*ch+pad);
            }
        }
        window.trioPet=images.waterpet;
        return out.toDataURL().split(',')[1];
    },{sheets,size,pad,program,strips});
}
async function preview(page,bytes){
    const png=await page.evaluate(async({uri,sheets,pad})=>{
        const sheet=await picture(uri),can=document.createElement('canvas');
        can.width=4*256;can.height=6*237;
        const g=can.getContext('2d');
        let row=0;
        for(const [name,[top,cw,ch,cols,count,w,h,ox,oy]] of Object.entries(sheets)){
            for(let j=0;j<4;j++){
                g.save();g.translate(j*256,row*237);
                g.beginPath();g.rect(0,0,256,237);g.clip();g.drawImage(bg,-70,-162,390,844);
                g.fillStyle='#0c193943';g.fillRect(0,0,256,237);
                const i=Math.floor(([.11,.32,.54,.78][j])*count);
                const y=(237-h)/2+oy;
                g.drawImage(sheet,(i%cols)*cw+pad,top+Math.floor(i/cols)*ch+pad,cw-2*pad,ch-2*pad,
                    128-ox,y-oy,w,h);
                if(name==='tide'){
                    const pose=[2,8,11,12][j];
                    g.drawImage(window.trioPet,pose%9*212+2,Math.floor(pose/9)*172+2,208,168,128-43,y-58,86,70);
                }
                g.restore();
            }
            row++;
        }
        return can.toDataURL().split(',')[1];
    },{uri:'data:image/png;base64,'+bytes.toString('base64'),sheets,pad});
    const dir=path.join(root,'production/technical/trio-check');
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'trio-sample.png'),Buffer.from(png,'base64'));
}
async function main(){
    const mode=process.argv[2];
    assert.ok(['--write','--check'].includes(mode),'Pass --check or --write');
    const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu','--allow-file-access-from-files']});
    try{
        const page=await browser.newPage({offline:true});
        const errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.goto(pathToFileURL(path.join(film,'stage.html')).href+'?export');
        await page.evaluate(()=>window.sceneReady);
        const raw=Buffer.from(await bake(page),'base64');
        assert.deepEqual(errors,[]);
        const bytes=await sharp(raw).png({palette:true,colours:256,effort:7,dither:.8,compressionLevel:9}).toBuffer();
        const {data,info}=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
        assert.equal(info.width,size);assert.equal(info.height,size);
        let tiles=0;
        for(const [key,[top,cw,ch,cols,count]] of Object.entries(sheets)){
            for(let i=0;i<count;i++){
                const x=i%cols*cw,y=top+Math.floor(i/cols)*ch;
                let painted=0;
                for(let v=0;v<ch;v++)for(let u=0;u<cw;u++){
                    const a=data[((y+v)*size+u+x)*4+3];
                    if(u<pad||u>=cw-pad||v<pad||v>=ch-pad)assert.equal(a,0);
                    else if(a)painted++;
                }
                assert.ok(painted,key+' empty at '+i);
                tiles++;
            }
        }
        if(process.argv.includes('--preview'))await preview(page,bytes);
        if(mode==='--check')assert.ok(fs.readFileSync(output).equals(bytes),'Atlas mismatch');
        else fs.writeFileSync(output,bytes);
        console.log(mode,'trio_vfx.png',size,size,bytes.length,'bytes',tiles,'frames, clear 2px borders');
    }finally{await browser.close();}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
