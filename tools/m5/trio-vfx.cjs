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
    claw:    [488,168,144,12,12,142,121,71,63],
    phoenix: [632,340,300,6,16,244,251,122,77],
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
    // GOD-015 panel 11, shoulder and wrist phase from the original flight rig.
    // Draw each crystalline plane at bake resolution. No enlargement of the
    // tiny interior of the old portrait strip or glow painted across the face.
    function phoenix(t){
        const phase=t*T,lift=p=>(.5-.5*cos(p))**2;
        const shoulder=.13*sin(phase)-.18*lift(phase);
        const wrist=.122*sin(phase)-.31*(lift(phase-.48)-lift(-.48));
        const unit=211/124*.84;
        const blue='#164ea9',rim='#dfffff',edge='#408fff',shadow='#1163cb';
        const pose=(x,y)=>{
            const a=wrist*smooth((x-13)/18),u=23+(x-23)*cos(a)-(y+14)*sin(a);
            const v=-14+(x-23)*sin(a)+(y+14)*cos(a);
            return [5+(u-5)*cos(shoulder)-v*sin(shoulder),(u-5)*sin(shoulder)+v*cos(shoulder)];
        };
        function pendant(){
            const crest=[-1,-3],end=[0,17],l=[-6,7],r=[3,7],mid=[-1,4];
            const shell=[crest,l,end,r,crest];
            line(shell,blue,1.72);line(shell,tint(-3,17,blue,shadow,'#41c5ff','#cbfdff'));
            line([crest,l,end,mid],tint(-3,17,shadow,'#68c7ff','#f1ffff',rim));
            line([mid,end,r],'#65e8ff94');
            line([crest,mid,end],'#e7feff',.53);
            line([crest,l,end],rim,.7);
        }
        // Hold trails beneath the bird. The curve follows the actual
        // animated wingtips, including the turn at the top of each upstroke.
        at(0,0,0,.75);wake(t,58,173,26);pop();
        glow(0,5,104,'#51b8ff',.56,62);
        for(const side of [-1,1]){
            at();c.scale(side,1);
            const [tx,ty]=pose(71,-9+1.7*sin(phase-.34*8));
            for(let j=0;j<4;j++){
                const trail=path(u=>[tx*unit*(1-u)+u*(11+j*6)+sin(u*PI)*(-5+6*j)+4*u*sin(8*u+phase+j),
                    ty*unit*(1-u)+u*(122+7*j)-sin(u*T+phase)*6*u]);
                tail(trail,2+.6*j,'#4deaff33',taper);
                tail(trail,j%2?.63:1.04,j%2?'#d7fbffc3':'#5addffad',taper);
            }
            const plume=path(u=>[u*tx*unit+23*sin(PI*u)+5,154*(1-u)+ty*unit*u+8*sin(T*u+phase)*u*(1-u)]);
            tail(plume,1.13,'#c9fbffbe',taper);
            for(let j=0;j<6;j++){
                const p=fract(t+rng(j+4));
                flake(20+(tx*unit-12)*p,103+(ty*unit-105)*p+6*sin(j),phase+.4*j,2+4*rng(j),taper(p)*.79);
            }
            pop();
        }
        at(0,0,0,1,unit);
        // Bent vanes follow a smooth rachis. First the blue contour, then the
        // transparent lower web, then a narrow reflection on the leading edge.
        function vane(a,b,d,startWidth,endWidth,opacity,shine){
            const bone=path(v=>[(1-v)**2*a[0]+2*v*(1-v)*b[0]+v**2*d[0],
                                (1-v)**2*a[1]+2*v*(1-v)*b[1]+v**2*d[1]],24);
            const width=v=>(startWidth+(endWidth-startWidth)*v)*taper(v)**.93;
            const grad=c.createLinearGradient(...a,...d);
            grad.addColorStop(0,'#1361c8');grad.addColorStop(.51,'#41caff');
            grad.addColorStop(.83,shine?'#beffff':'#82e1ff');grad.addColorStop(1,'#f0ffff');
            at(0,0,0,opacity);
            tail(bone,1,blue,v=>width(v)+.78*sin(PI*v)**.27);
            tail(bone,1,grad,width);
            const side=bone.map(([x,y],j)=>{
                const v=j/(bone.length-1),dx=(b[0]-a[0])*(1-v)+(d[0]-b[0])*v,dy=(b[1]-a[1])*(1-v)+(d[1]-b[1])*v;
                const w=width(v)*.86/Math.max(.05,Math.hypot(dx,dy));
                return [x+dy*w,y-dx*w];
            });
            line(bone.concat(side.slice().reverse()),shine?'#d4fcffac':'#2467d582');
            tail(side,.42,'#e2feff',taper);tail(bone,.46,'#b0eeff',taper);
            pop();
        }
        // Secondary tail streamers swing in delayed arcs behind the shoulder.
        for(const s of [-1,1]){
            at();c.scale(s,1);
            for(let k=0;k<3;k++){
                const x=38-9*k+sin(phase+k*.65+s*.48)*7;
                const y=57+17*k+7*cos(phase+k*.4);
                const trail=path(u=>[6+sin(u*PI)*x*.65+u*(24-6*k)+9*sin(4*u+phase)*u,
                    12+u*y],40);
                tail(trail,2.7-k*.4,'#195ec68a',taper);
                tail(trail,2.1-k*.37,'#56deffcb',taper);
                tail(trail,.71,'#d1ffff',taper);
                if(k<2)gleam(...trail[29],1.45+1.1*cos(phase+s+k),phase);
            }
            vane([1,8],[15,18],[25+5*sin(phase),40],4.9,1.4,.94,true);
            vane([1,12],[14,34],[26+7*cos(phase),72],6.8,.9,.82,false);
            vane([2,14],[12,33],[8+s*8*sin(phase),87],7.5,1.25,.89,true);
            pop();
        }
        vane([0,13],[-3,46],[10*sin(phase-.47),100],6.2,.48,.75,true);
        for(const s of [-1,1]){
            at();c.scale(s,1);
            const web=[[3,-2],[12,-4],[22,-19],[26,-19],[37,-11],[55,-4],[32,4],[15,12],[5,9]];
            line(web.map(p=>pose(...p)),blue,2.4);
            line(web.map(p=>pose(...p)),tint(-21,13,'#dcffff','#3acfff','#2565d9'));
            // Separate length, camber and lag for each flight feather.
            for(const [j,[x,y,X,Y,w,bow]] of [
                [8,1,17,18,4,5],[10,0,26,16,5.4,10],[13,-3,31,22,6.7,10],
                [15,-6,41,16,6.4,11],[17,-7,49,18,6.6,10],[18,-10,55,8,6.8,10],
                [19,-12,64,8,6.4,9],[20,-14,67,-1,6.1,11],[22,-18,71,-9,4.6,12]
            ].entries()){
                const yy=Y+sin(phase-.34*j)*1.7;
                const base=pose(x,y),tip=pose(X,yy);
                vane(base,pose((x+X)/2,(y+yy)/2+bow),tip,w*1.25,w*.56,1,j%3===1);
                if(j>3)vane([base[0]+3,base[1]+2],pose((x+X)/2+1,(y+yy)/2+bow+3),
                    pose(X-2.7,yy+3.6),1.55,.45,.79,true);
            }
            // Soft shoulder feathers, brighter than the folded lower primaries.
            for(let j=0;j<6;j++){
                const x=8+j*3,y=1-3.3*j;
                vane(pose(x,y),pose(x+3,y+9),pose(x+8+3*j,y+9+.64*j),
                    4.25,1.7,.94,true);
            }
            const ridge=[[4,-1],[10,-2],[16,-7],[22,-18],[25,-20],[30,-16],[37,-12],[51,-7],[66,-8]];
            const p=fract(t+.14*s),spark=pose(22+p*37,-15+10*p);
            tail(ridge.map(pt=>pose(...pt)),1.4,'#80c6ff',taper);
            tail(ridge.map(pt=>pose(...pt)),.81,'#faffff',taper);
            gleam(...spark,1.4+4*sin(p*PI),phase);
            const shoulderGlow=pose(25,-2);
            glow(...shoulderGlow,22,'#6cdfff',.22,15);
            pop();
        }
        // The long raised neck overlaps the wing roots. The hooked beak is
        // seen in slight profile, the crest and two wisps stream backwards.
        for(const s of [-1,1]){
            at();c.scale(s,1);
            vane([3,4],[12,16],[17,22],5.5,.4,1,true);
            vane([2,9],[11,21],[6,35],6,2,.99,false);
            pop();
        }
        vane([0,2],[2,16],[-1,42],7.3,1,.99,true);
        const breast=path(v=>[2*sin(v*PI*1.4+2),-20+43*v]);
        const chest=u=>.5+3.1*sin(PI*u)+5*taper(clamp((u-.26)/.74));
        tail(breast,1,blue,u=>chest(u)+1.6*taper(u));
        tail(breast,1,tint(-12,21,'#b9faff','#eefeff','#319bfd'),chest);
        pendant();
        const neck=path(u=>[-1.8-2.1*sin(5*u+.14*sin(phase))+2.8*u,4-29*u]);
        tail(neck,3.8,blue,u=>1.1+.32*cos(5*u)-.3*u);
        tail(neck,3.4,tint(-28,5,'#8edfff','#d8ffff','#6accff'),u=>.95+.43*cos(5*u)-.25*u);
        tail(neck,1.5,rim,taper);
        at(2.5+.85*sin(phase),-24+cos(phase)*.65,.22*sin(phase)*.34);
        for(let j=0;j<3;j++){
            const k=phase+.25*j;
            vane([1,-2],[-10-j*1.8,2],[-17+2*j+1.3*sin(k),4+4*j+1.4*sin(k)],2,.4,.96,true);
        }
        oval(-.2,-.8,5.1,5.4,blue);oval(.1,-1,4.5,4.75,tint(-6,3,'#f1ffff','#77dbff','#a0f9ff'));
        line([[1,-5],[6,-6],[10,-4],[7,-3],[4,-.8]],blue,1.24);
        line([[1,-5],[6,-6],[10,-4],[7,-3],[4,-.8]],'#dfffff');
        line([[.6,-4],[5,-3.7],[1.9,-1],[-.9,-.7]],'#134381');
        oval(1.8,-2.56,.78,.68,rim);
        pop();
        glow(0,5,12,'#d0ffff',.34);glint(-1,5,2.9+.42*cos(phase),'#ffffff',0,.69);
        pop();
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
    return {wind,claw,phoenix,orb,frost};
}

async function bake(page){
    const src=name=>fs.readFileSync(path.join(film,name+'.js'),'utf8').replaceAll('\r\n','\n');
    const main=src('stage'),fx=src('effects');
    const brushes=main.slice(main.indexOf('function at('),main.indexOf('const picture='))+
        fx.slice(fx.indexOf('function tail('),fx.indexOf('function shock('));
    const program=brushes+'\nreturn ('+plates.toString()+')(c,images,strips,at,pop,add,line,oval,glow,glint,tail,arcOf,spray)';
    return page.evaluate(async({size,pad,sheets,program,strips})=>{
        const images={};
        images.iceOrb=await picture('../../../../src/creator/assets/resources/iceOrb.png');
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
            const density=key==='phoenix'?3:2;
            const large=canvas(density*tw,density*th),ctx=large.getContext('2d',{willReadFrequently:true});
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
        return out.toDataURL().split(',')[1];
    },{sheets,size,pad,program,strips});
}
async function preview(page,bytes){
    const png=await page.evaluate(async({uri,sheets,pad})=>{
        const sheet=await picture(uri),can=document.createElement('canvas');
        can.width=4*256;can.height=Object.keys(sheets).length*237;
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
        const bytes=await sharp(raw).png({palette:true,colours:256,effort:7,dither:0,compressionLevel:9}).toBuffer();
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
