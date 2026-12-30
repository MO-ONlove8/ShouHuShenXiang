// Canvas presentation layer. The clock samples the same cues for video and the local player.
const cv=document.querySelector('canvas'),main=cv.getContext('2d',{alpha:false}),fxLayer=document.createElement('canvas');
fxLayer.width=cv.width;fxLayer.height=cv.height;
const fxCtx=fxLayer.getContext('2d');let c=main;
const PI=Math.PI,tau=PI*2,sin=Math.sin,cos=Math.cos;
const inks=['#23c9a0','#9653eb','#219dfa','#ff671d','#5ccdef','#7a55b8','#dfac72'];
const lights=['#c3ffba','#faddff','#bbfbff','#ffec72','#e3ffff','#80fff4','#fff0c2'];
const R=n=>{const v=sin(n*19.371+1.83)*41221.63;return v-Math.floor(v)};
let images={},glints={},white={},T=0,dry=false,F;
const ready=Promise.all([...Object.keys(atlas),'hud','valley'].map(async n=>{
 const im=images[n]=new Image;im.src='art/'+n+'.png';await im.decode();
 if(atlas[n]){
 const q=document.createElement('canvas');q.width=im.width;q.height=im.height;const a=q.getContext('2d');a.drawImage(im,0,0);a.globalCompositeOperation='source-in';a.fillStyle='#fff8da';a.fillRect(0,0,q.width,q.height);white[n]=q;}
}));
function at(x,y,a=0,alpha=1){c.save();c.translate(x,y);if(a)c.rotate(a);c.globalAlpha*=clamp(alpha)}
const pop=()=>c.restore();
function oval(x,y,rx,ry,col){c.beginPath();c.ellipse(x,y,Math.max(.02,rx),Math.max(.02,ry),0,0,tau);c.fillStyle=col;c.fill()}
function path(p,col,w=0){c.beginPath();c.moveTo(...p[0]);for(let i=1;i<p.length;i++)c.lineTo(...p[i]);if(w){c.strokeStyle=col;c.lineWidth=w;c.stroke()}else{c.closePath();c.fillStyle=col;c.fill()}}
function arc(x,y,rx,ry,a,b,col,w){c.beginPath();c.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,a,b);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
function halo(x,y,r,col,alpha=.75){
 if(!glints[col]){let q=document.createElement('canvas');q.width=q.height=100;let a=q.getContext('2d'),g=a.createRadialGradient(50,50,0,50,50,50);g.addColorStop(0,col);g.addColorStop(.4,col+'86');g.addColorStop(1,col+'00');a.fillStyle=g;a.fillRect(0,0,100,100);glints[col]=q}
 at(x,y,0,alpha);c.drawImage(glints[col],-r,-r,r*2,r*2);pop()
}
function txt(x,y,str,size,fill='#fff9e6',border='#163144',w=3){
 c.font='900 '+size+'px "Arial", "Microsoft YaHei"';c.textAlign='center';c.textBaseline='middle';c.strokeStyle=border;c.lineWidth=w;c.strokeText(str,x,y);c.fillStyle=fill;c.fillText(str,x,y)
}
function star(x,y,r,col,a=0){at(x,y,a);path([[0,-r],[.21*r,-.2*r],[.75*r,0],[.18*r,.19*r],[0,r],[-.18*r,.2*r],[-.75*r,0],[-.19*r,-.2*r]],col);pop()}
function sprite(n,f,x,y,size,mirror=false,flash=0,ctr=false,ang=0){
 const sp=atlas[n],o=sp.frames[f],s=sp.scale;
 let dx=ctr?-size/2:-size*(anchors[n]?.[f]/100||((o.left+o.right+1)/2/s)),dy=ctr?-size/2:-size*(o.foot/s);
 at(x,y,ang);if(mirror)c.scale(-1,1);
 c.drawImage(images[n],o.x,o.y,s,s,dx,dy,size,size);
 if(flash>0){c.globalAlpha*=flash;c.drawImage(white[n],o.x,o.y,s,s,dx,dy,size,size)}
 pop()
}
function particle(x,y,p,i,k,d=1){
 const a=i*2.4+R(i)*.7,L=(10+22*R(4*i))*(1-(1-p)**3)*d;
 at(x+cos(a)*L,y+sin(a)*L*.75+p*p*11*d,a,1-p*p);
 oval(0,0,(1-p)*6*d+.3,1.5*d,i%2?lights[k]:inks[k]);pop()
}
function scene(){
 c.drawImage(images.valley,0,0,390,844);
 for(let i=0;i<35;i++){let x=R(i)*390,y=R(i+4)*560;let a=sin(T*2+i*1.1);if(a>.25){at(x+4*sin(i+T),y+6*cos(i+T*.83),0,.48*a);star(0,0,R(i+1)*3+1,'#ffffc7');pop()}}
 for(let i=0;i<9;i++){const p=(T*.063+R(i*4))%1;at(390*R(i*14)+sin(T*.94+i)*23+45*p,42+p*517,T*1.8+i,sin(p*PI)*.75);oval(0,0,4,1.9,'#73b765');oval(0,-.5,3.5,.85,'#c8ec77');pop()}
 for(let [x,y] of [[17,175],[369,242],[9,398],[383,432],[35,101]]){
 for(let j=0;j<2;j++){let q=(T*.64+j*.5+x)%1;at(x,y,0,(1-q)*.6);arc(0,0,7+19*q,2+6*q,.3,4.1,'#e8fffa',1.2);pop()}}
}

// Torso centers measured at 100 units per cell; impact poses are independent drawings.
const anchors=Object.fromEntries(Object.entries({wind:50,thunder:49,water:49,fire:50,ice:52,march:50,run:53,tide:51}).map(([k,x])=>[k,Array(12).fill(x)]));
const ease=u=>clamp(u)**2*(3-2*clamp(u));
function key(d,keys){
 if(d<=keys[0][0])return keys[0][1];
 for(let j=1;j<keys.length;j++){
 let [a,b]=keys[j-1],[t,v]=keys[j];if(d<=t)return b+(v-b)*ease((d-a)/(t-a))}
 return keys.at(-1)[1]
}
function slash(x,y,r,angle,len,w,col,asp=1){
 at(x,y);c.scale(1,asp);const pts=[];
 for(let i=0;i<=24;i++){let u=i/24,a=angle+len*u,d=r+w*sin(PI*u)*.35;pts.push([d*cos(a),d*sin(a)])}
 for(let i=24;i>=0;i--){let u=i/24,a=angle+len*u,d=r-w*sin(PI*u)*.65;pts.push([d*cos(a),d*sin(a)])}
 path(pts,col);pop()
}
function sigil(x,y,r,k,q,alpha){
 at(x,y,0,alpha);halo(0,0,r*1.4,inks[k],.34);
 for(let i=0;i<3;i++){
 let a=q*3+i*tau/3;slash(0,0,r,a,1.95,4,inks[k],.38);slash(0,-1,r,a,1.76,2,lights[k],.38);
 star(r*cos(a),r*.38*sin(a),3.5,'#ffffef',.2)}
 pop()
}
// One pose for near-simultaneous shots. Only the palms and trails pulse twice.
for(const h of heroes){
 h.moves=[];
 for(const q of h.poses){let last=h.moves.at(-1);
 if(last&&q.t-last.t<.26&&q.flip===last.flip){
 last.until=Math.max(q.t+(q.special==="beam"?.25:0),last.until);if(q.special)last.special=q.special;continue}
 h.moves.push({...q,until:q.t+(q.special==='beam'?.25:0)})}
}
function bodyIdle(x,y,i,side){
 if(dry)return;let u=(T*.72+i*.63)%1;
 at(x+side*(18+3*sin(u*PI)),y-20-36*u,0,sin(u*PI)*.75);star(0,0,2.4,lights[i],u);pop()
}
function drawHero(h){
 let i=h.index,k=h.type,x=h.x,y=h.y;
 let prev=h.moves.findLast(p=>p.t<=T),next=h.moves.find(p=>p.t>T);
 const p=prev&&T<=prev.until+.18?prev:next&&next.t-T<.39?next:prev&&T-prev.until<.39?prev:null;
 const flip=p?.flip??prev?.flip??h.moves[0].flip,side=flip?-1:1;
 const d=p?T-clamp(T,p.t,p.until):2,big=!!p?.special;
 const amp=big?1.15:.78;
 const f=d<-.35?0:d<-.28?1:d<-.215?2:d<-.16?3:d<-.095?4:d<-.062?5:d<-.036?6:d<-.009?7:d<.083?8:d<.163?9:d<.253?10:d<.338?11:0;
 const z=[63,67,59,64,68][i];
 const anticip=clamp((d+.39)/.34)*clamp((.23-d)*5);
 const handX=x+side*[21,23,18,20,26][i],handY=y-[40,47,39,34,43][i];
 if(!p)bodyIdle(x,y,i,side);
 oval(x,y,15,3.7,'#09182f8a');
 if(!dry&&p){
 sigil(x,y-2,(big?25:19)*(1.26-anticip*.26),i,T*side,anticip);
 if(d<0){let u=clamp((d+.39)/.39);
 let ax=x+(handX-x)*(.54+.46*u),ay=y-19+(handY-y+19)*ease(u);
 halo(ax,ay,8+u*17,inks[i],u);
 for(let j=0;j<5;j++){let a=u*4+j*1.257;star(ax+cos(a)*24*(1-u),ay+sin(a)*24*(1-u),.7+3*u,lights[i],a)}}
 }
 // Preserve the rest frame below the knee. Draw the changing shoulder, cape and arm poses above it.
 const seam=y-[7,7,6,10,6][i];
 c.save();c.beginPath();c.rect(x-40,seam,80,15);c.clip();sprite(k,0,x,y,z);c.restore();
 c.save();c.beginPath();c.rect(x-42,y-90,84,seam-y+90);c.clip();
 // All torsion is above the fixed hips, with no vertical impulse.
 const twist=side*key(d,[[-.35,0],[-.158,-.058],[-.081,-.087],[.017,.074],[.098,.053],[.238,-.021],[.355,0]]);
 at(x,y-11,twist);sprite(k,f,0,11,z,flip);pop();c.restore();
 if(!dry&&p&&d>=-.045&&d<.19){
 let u=clamp((T-p.t+.045)/.165);
 let sx=x+side*[19,19,17,19,21][i],sy=y-[55,60,57,55,62][i];
 at(0,0,0,clamp(1.6-u)*clamp((.18-d)*8));
 path([[handX,handY],[sx,sy]],inks[i]+'66',6);path([[handX,handY],[sx,sy]],lights[i],2.3);pop()
 }
 if(!dry&&d>-.125&&d<.245){
 const u=clamp((d+.125)/.37);at(x,y-32,0,sin(u*PI)**.65);c.scale(side,1);
 let end=1.06-2.43*ease(u*1.7);
 slash(0,0,30,end,2.37,6*amp,inks[i]+'da');slash(0,-1,30,end,2.16,2.75*amp,lights[i]);
 slash(0,-1,34,end+.2,1.42,1.5,'#ffffff');pop();
 if(d>=-.04){halo(handX,handY,23,inks[i],1-u);star(handX,handY,16*(1-u),'#ffffe6',u*1.5)}
 }
 at(x,680);const pts=Array.from({length:10},(_,j)=>[sin(j*.2*PI)*(j%2?3.6:7),-cos(j*.2*PI)*(j%2?3.6:7)]);path(pts,'#ffcf46');path(pts,'#844821',.8);pop()
}
// Four independent legs for the fox, two for each other walker.
// World-space support: dy/dphase = -stride while planted. Only the free foot swings.
const steps={march:16.4,tide:14.8,run:20};
function stepPoint(kind,p){
 const span=steps[kind],stance=kind==='run'?.55:.535;
 const u=clamp((p-stance)/(1-stance));
 const d=span*(stance*.5-p+ease(u))-(kind==="run"?1.85:1.38);
 return {plant:p<stance,dy:d,lift:sin(u*PI)**2*(kind==='run'?1.5:1.1),toe:sin(u*PI)}
}
function legs(e,p,back,shift){
 const n=e.kind,wet=n==='tide',fox=n==='run',h=fox?9.8:wet?8.4:8.2;
 let stroke=fox?'#3e2332':wet?'#31509a':'#221a29';
 for(let j=0;j<(fox?4:2);j++){
 const footPhase=(p+(fox?[0,.5,.72,.22]:[0,.5])[j])%1,far=fox?j%2===1:footPhase>.27&&footPhase<.85;
 if(far!==back)continue;
 const sign=j%2?1:-1,a=stepPoint(n,footPhase),rear=fox&&j>=2;
 const base=fox?[-7.9,-2.75,10.2,4.75][j]:sign*(wet?4.15:3.9);
 let x=base+(fox?-2.1:1.25*sign)*a.toe,y=a.dy-a.lift-(fox?(rear?2.7:0)+(far?1.7:0):0);
 const hip=base+shift+(fox?1.25:0),hy=-h-(rear?2:0),knee=(hip+x)/2+(fox?(rear?1.5:-1.2):sign*.5),ky=hy*.53+y*.42-1*a.toe;
 const r=fox?2.24:wet?2.85:2.95;
 const line=[[hip,hy],[knee,ky],[x,y-r*.62]];
 if(!dry&&a.plant){oval(x,y+.34,r*1.42,.83,wet?'#9af5fa96':'#39293648');
 if(wet&&footPhase<.25)arc(x,y,2+footPhase*30,.6+footPhase*10,.1,5.5,'#cffdffbe',.9)}
 path(line,stroke,2*r+.96);path(line,fox?(far?'#b26542':'#ffab45'):wet?(far?'#6397e3':'#87d2fd'):'#584352',2*r);
 path([[knee,ky],[x,y-r*.62]],wet?(far?'#639dde':'#90e1ff'):fox?'#623747':'#665452',2*r-.38);
 if(!fox&&!wet){path([[knee-2.1,ky-1],[knee+2.1,ky-1]],'#9b986e',1.65)}
 let tx=x-(fox?1.02:1.05),ty=y-r*.54;
 oval(tx,ty,r+1,r*.7,stroke);
 oval(tx,ty-.14,r+.4,r*.59,wet?(far?'#75b6eb':'#a2ebff'):fox?'#543346':'#514650');
 oval(tx-.75,ty-.56,r*.49,.42,wet?'#fffaff':'#bda4a591')
 }
}
function walking(e,p,force,flash){
 const n=e.kind,fox=n==='run',water=n==='tide',turn=fox&&e.x<180;
 const wave=sin(tau*p),a=sin(tau*p+.55),f=Math.floor(p*12)%12;
 const shift=wave*(fox?.38:water?.92:.8);
 const twist=(water?.042:fox?.026:.034)*a+(e.id%2?1:-1)*force*.076;
 const base=fox?-7.7:water?-7.2:-7.65;
 at(0,0);if(turn)c.scale(-1,1);
 legs(e,p,true,shift);legs(e,p,false,shift);
 at(shift,base,twist);
 c.beginPath();c.rect(-35,-60,70,61);c.clip();
 // The body pivots at the pelvis. Its height does not follow the lifted foot.
 const cell=atlas[n],o=cell.frames[f],s=cell.scale,sz=e.box;
 const dx=-anchors[n][f]*sz/100,dy=-base-sz*(fox?.9:water?.9:.88);
 c.drawImage(images[n],o.x,o.y,s,s,dx,dy,sz,sz);
 if(flash){c.globalAlpha*=flash;c.drawImage(white[n],o.x,o.y,s,s,dx,dy,sz,sz)}
 pop();pop()
}
const bossY=e=>e.y-49-3.8*sin(T*6.22-.85);
function drawUnit(e){
 const {x,y,kind,id,box}=e,bird=kind==='peng',d=T-e.dead,sec=(T-e.cycle)%10,dead=d>=0;
 if(y<0||d>.24)return;
 const phase=e.stride%1,walk=phase*tau,beat=phase*2%1;
 let yy=y,xx=x,f=0,ang=0,turn=false,n=kind,size=box;
 if(bird){
 f=[0,1,2,3,4,5,6,5,4,3,7,8][Math.floor(T*13.2)%12];yy=bossY(e);
 let kick=0;for(let j=0;j<3;j++){let a=sec-1.5-.5*j;if(a>0&&a<.31)kick+=sin(a/.31*PI)*(1-a/.31)}
 yy-=kick*10;ang=.028*sin(T*3.2);size=151;
 if(!dry&&sec>=0&&sec<3.1){
 let u=clamp(sec/1.5)*clamp((3.1-sec)/.55);
 halo(x,yy,91,'#695bff',.4*u);
 for(let j=0;j<3;j++){let r=sec-1.5-.5*j;if(r>0)continue;
 at(x+(j-1)*46*clamp(-r*2),y-26-15*Math.abs(j-1)*clamp(-r*2)+3*sin(T*8+j),0,u);
 halo(0,0,23,'#794aff');oval(0,0,9,9,'#543798');arc(0,0,8,8,T*7,T*7+5.1,'#91ffff',2.3);star(0,0,7,'white',T*4);pop()}}
 }else if(e.atk<900){
 let a=T-e.atk-e.prep;n=kind+'atk';
 f=a<-.32?8:a<-.024?9:a<.12?10:a<.34?11:8;
 ang=0;
 if(!dry&&a>-.15&&a<.17){let u=(a+.15)/.32;at(x,y-12,0,sin(PI*u));slash(0,0,33,3+u*3.2,-2.9,8,'#ffc448');slash(0,0,34,3+u*3.2,-2.7,4,'#fffbd8');pop()}
 }
 const hit=T-e.hit,kick=clamp(1-hit/.21),force=(bird?.25:1)*(hit<.043?1:kick**2);
 if(bird){yy-=force*5;ang+=force*.135}
 const flash=dry?0:clamp(1-hit/.115)*(bird?.19:.48);
 at(xx,yy,ang,dead?clamp(1-d/.235):1);
 if(!bird&&e.atk>900)walking(e,phase,force,flash);
 else sprite(n,f,0,0,size,turn,flash,bird);
 pop();
 if(!dry&&!dead){
 if(e.freeze>T){at(x,y-18,0,.72);sprite('burst',9,0,0,64,false,0,true);pop()}
 if(e.slow>T)arc(x,y-1,21,5,0,tau,'#9bf8ff',2)
 }
}

// A fixed branching tree grows towards each target. Limit the fine flicker to the active discharge.
function conductor(x,y,X,Y,seed,amp=1){
 const d=Math.max(.0001,Math.hypot(X-x,Y-y)),ex=(Y-y)/d,ey=(x-X)/d;
 const count=Math.max(8,Math.ceil(d/4.6)),pts=[];
 const rand=i=>R(seed+5.17*i)*2-1;
 for(let i=0;i<=count;i++){
 const v=i/count,lim=Math.min(1,6*v,6*(1-v)),l=amp*Math.min(1,d/68);
 let q=0;
 for(let [f,w] of [[4,3.3],[9,2.3],[21,1.5],[48,.64]]){
 let a=v*f,b=Math.floor(a);q+=w*(rand(b+f)+(rand(b+1+f)-rand(b+f))*(a-b))}
 let o=lim*l*(q+rand(i)*1.22);
 pts.push([x+(X-x)*v+ex*o,y+(Y-y)*v+ey*o])
 }return pts
}
function electric(pts,w,heat=1){
 if(pts.length<2||w<=.01)return;
 for(let [z,col] of [[14,'#7024fa11'],[8.3,'#642aff22'],[4,'#8e3aff62'],[2.1,'#bd6affae']])path(pts,col,w*z);
 path(pts,heat>.65?'#fff7ff':'#f0cfff',w)
}
function linkArc(q,x,y,after){
 const {a,t,used}=q,tail=clamp(after/.142),power=1-ease(tail),seed=t*137.91;
 if(power<.02)return;
 const pts=conductor(a.x,a.y,x,y,seed,.87);
 at(0,0,0,power);
 const w=(used.length?1.55:1.88)*(.65+power*.35);
 const j=Math.floor(Math.min(T,q.arr)*32);
 let thread=conductor(a.x,a.y,x,y,seed+j*.371,1.38);
 electric(thread,w*.38,power);
 electric(pts,w,power);if(used.length&&after<.04){halo(a.x,a.y,14,"#a15cff",.74);star(a.x,a.y,5,"#fff5ff",.77)}
 for(let k=0;k<2;k++){
 let h=pts[Math.floor((.39+.28*k)*pts.length)],side=k?-1:1;
 if(pts.length>12)electric(conductor(...h,h[0]+side*(6+R(seed+k)*7),h[1]-13-R(seed+k)*9,seed+k,.78),.66*power)
 }
 if(!q.end){
 halo(x,y,22,'#7b20ff',.8);halo(x,y,14,'#e98cff',.85);
 for(let i=0;i<4;i++){
 let a=seed+i*1.57,dx=cos(a)*11,dy=sin(a)*10;electric(conductor(x,y,x+dx,y+dy,j+i,.92),.63)}
 star(x,y,8,'#fffaff',.77);oval(x,y,2.35,2.35,'white')
 }
 pop()
}
function projectile(q){
 const {a,b,k,t,arr}=q,stop=q.end??arr,after=T-stop;
 if(T<t||after>(q.end?.19:k===1?.142:.115))return;
 const u=clamp((Math.min(stop,T)-t)/(arr-t)),pt=v=>[a.x+(b.x-a.x)*v,a.y+(b.y-a.y)*v-(k===2?sin(PI*v)*27:0)];
 const [x,y]=pt(u),angle=Math.atan2(b.y-a.y,b.x-a.x)+PI/2;
 if(q.end&&after>=0){
 for(let j=0;j<6;j++)particle(x,y,after/.19,j,k,.53);
 }
 if(k===1){linkArc(q,x,y,after);return}
 let last=clamp((Math.min(stop,T)-t-Math.max(.005,.113-Math.max(0,after)))/(arr-t));
 let colr=inks[k];
 if(after<.115&&last<u){let curve=[];
 for(let j=0;j<=14;j++)curve.push(pt(last+(u-last)*j/14));
 at(0,0,0,.67*clamp(1-after/.115));
 for(let j=1;j<curve.length;j++){let w=(k===5?12:k===0?9:5)*j/14;
 path([curve[j-1],curve[j]],colr+'9e',w*2);path([curve[j-1],curve[j]],lights[k],w*.66)}
 pop()}
 if(after>0)return;
 at(x,y,angle);const s=q.boost?1.4:1;c.scale(s,s);
 const col=inks[k];halo(0,0,k===5?28:18,col,.78);
 if(k===0){if(q.boost){for(let j of [-1,1]){at(j*12,14,.52*j);slash(0,13,25,3.6,2.24,7,"#40dec7");slash(0,13,26,3.6,2.08,3,"#edffcf");pop()}}for(let side of [-1,1]){at(0,0);c.scale(side,1);c.beginPath();c.moveTo(0,-10);c.quadraticCurveTo(16,-9,23,10);c.quadraticCurveTo(14,-1,0,0);c.fillStyle='#0b998c';c.fill();c.strokeStyle='#aaffdb';c.lineWidth=2.4;c.stroke();pop()}
 arc(0,9,14,13,3.55,5.9,'#ffffe8',2.3)
 }else if(k===3){
 for(let j=0;j<6;j++){let r=R(j+Math.floor(T*25));at(sin(j*2.5+T*19)*4,3,0,.86);path([[-5,0],[2*sin(T*32+j),15+r*26],[6,0]],j%2?'#ffbb22':'#ff5016');pop()}
 oval(0,0,8,10,'#f54b16');oval(0,-1,6,8,'#ffe02e');oval(0,-3,4,5,'#fff9bc')
 }else if(k===2){
 for(let j=1;j<=4;j++)oval(4*sin(T*24+j),j*6,5-j,5-j,'#71dafa');
 oval(0,0,10,10,'#197cde');oval(-1,-2,8.2,7.8,'#5fd5ff');arc(0,0,8,8,2,4.74,'#f4ffff',2);oval(3,3,2,2,'white');for(let j=0;j<2;j++){let l=T*17+j*PI;slash(0,0,14,l,2.84,4,'#9efbff');star(cos(l)*14,sin(l)*14,4,'#ffffff')}
 }else if(k===4){
 path([[0,-17],[8,5],[0,16],[-8,5]],'#3884db');path([[0,-17],[0,10],[-6,4]],'white');path([[0,-17],[6,4],[0,11]],'#91f5ff');path([[-5,7],[0,24],[5,7]],'#d6fbffb0')
 }else{for(let i of [-1,1]){at(0,0);c.scale(i,1);slash(1,11,18,-1.43,2.6,7,'#5d3aa4',1.55);slash(1,11,19,-1.35,2.36,3,'#9effff',1.55);pop()}c.rotate(T*11);oval(0,0,12,12,'#382a84');for(let j=0;j<3;j++){arc(0,0,14,14,2.1*j,j*2.1+1.84,'#75fcf1',3);c.rotate(.32)}star(0,0,10,'#eee2ff')}
 pop()
}

// A ribbon is sampled along its own axis so both tips can thin independently.
function ribbon(len,start,end,offset,width,col){
 const b=[];
 for(let j=0;j<=48;j++){let u=j/48,v=start+(end-start)*u;b.push([offset(v)+width(v,u),-len*v])}
 for(let j=48;j>=0;j--){let u=j/48,v=start+(end-start)*u;b.push([offset(v)-width(v,u),-len*v])}
 path(b,col)
}
function impact(x,y,p,k,scale){
 at(x,y,.27,clamp((1-p)*1.5));c.scale(scale,scale);
 const r=6+43*(1-(1-p)**3),w=1-p;
 for(let i=0;i<11;i++){
 let a=i*2.4+R(i)*.56,L=r*(.43+.87*R(i+12));
 at(0,0,a);
 path([[0,4*p],[-4*w,L*.43],[0,L],[2*w,L*.45]],i%2?lights[k]:inks[k]);pop()}
 for(let i=0;i<3;i++){slash(0,0,r*.86,i*2.1+p*3,1.52,5*w,lights[k],.66)}
 star(0,0,29*w,'#fffef4',-.27);pop()
}
function beam(e,p){
 const {x,y,b}=e,L=Math.hypot(b.x-x,b.y-y),theta=Math.atan2(b.y-y,b.x-x)+PI/2;
 const h=ease(p*5.4),s=.83*ease((p-.44)/.56),a=1-p,hot=1-ease((p-.62)/.38);
 const power=(T>8.55&&T<9.3)?.38:T>14&&T<16?.61:.95;
 at(x,y,theta,hot*power);
 const fat=(v,u)=>Math.min(1,.38+u*8,(1-u)*13)*(.64+.36*a)*(.8+.22*sin(16*v-T*44)**2);
 for(let [w,color] of [[28,'#ff4c1735'],[18,'#ff661675'],[11,'#f4390e'],[8,'#ff9e12'],[5.4,'#ffe047'],[2.75,'#ffffdc']]){
 ribbon(L,s,h,v=>0,(v,u)=>fat(v,u)*w,color)}
 for(let j=0;j<6;j++){
 let wave=v=>sin(v*32-T*38+PI*(j%2)+j*.33)*(9+2*j)*(.53+sin(v*PI)*.7);
 ribbon(L,s,h,wave,(v,u)=>Math.max(0,sin(v*18-T*21+j*2))*fat(v,u)*(j<2?4:1.6),['#ffb314','#ff7011','#ffeda1','#fff641','#fffa94','#ffb012'][j])}
 for(let i=0;i<33;i++){let v=(R(i)+T*.88)%1;if(v<s||v>h)continue;
 let dx=sin(i*4.12)*25;oval(dx,-v*L,1+R(i),3+R(i)*10,i%2?'#ffda38':'#ff7933')}
 halo(0,0,39,'#ff7815');star(0,-5,23*a,'#ffffad',.3);
 pop()
}
const skyEvents=events.filter(e=>e.kind==='strike');

// Triple strike only. Coordinates here are local to the locked ground contact.
// The shaft is a tapering brush silhouette, with a separate light source at the foot.

const fieldEvents=events.filter(e=>e.kind==='zone');
const decay=(age,start,end)=>1-ease((age-start)/(end-start));
function softLight(x,y,w,h,color,strength){
 if(strength<=.001)return;
 at(x,y);c.scale(1,h/w);halo(0,0,w,color,strength);pop()
}
function shardLine(list,col){
 const points=[];
 for(let i=0;i<list.length;i++){
 let a=list[Math.max(i-1,0)],b=list[Math.min(i+1,list.length-1)],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;
 const [x,y,r]=list[i];points.push([x-r*dy/l,y+r*dx/l,x+r*dy/l,y-r*dx/l])
 }
 path([...points.map(p=>[p[0],p[1]]),...points.reverse().map(p=>[p[2],p[3]])],col)
}
function groundArc(p,width,intensity){
 if(p.length<2)return;
 at(0,0,0,intensity);
 path(p,'#380fd961',width*7);path(p,'#8141ff9c',width*3.9);
 path(p,'#d8a0ff',width*1.78);path(p,'#fff5ff',width*.79);pop()
}
function fracturedGround(seed,r,u,a,front){
 let frame=Math.floor(u*24);
 at(0,0,0,a);
 for(let j=0;j<10;j++){
 let angle=j*tau/10+seed, rr=r*(.81+R(j+seed)*.24),p=[];
 for(let i=0;i<=9;i++){
 const t=angle+.56*i/9+.1*u,rad=rr*(.96+.085*R(j*101+i+seed));
 p.push([cos(t)*rad,sin(t)*rad*.46+1.2*R(i+j*2)])}
 if((p[4][1]>0)!==front)continue;
 let strength=.31+.68*(.5+.5*cos(j*2.11+u*16));
 groundArc(p,.77,strength);
 let f=p[4],side=Math.sign(f[0])||1;
 let twig=conductor(...f,f[0]-side*(4+8*R(seed+j)),f[1]-5-8*R(j+seed*2),seed+j*30+Math.floor(frame/4),.73);
 groundArc(twig,.66,strength*.87);
 }
 pop()
}
function pool(e,age){
 let alpha=ease(age/.25)*decay(age,1.68,1.94);
 if(alpha<.005)return;
 at(e.x,e.y,0,alpha);
 let beat=clamp((age-.4)% .5/.5),shock=age>=.4?decay(beat,0,.5):0;
 let r=32+9*ease(age/.38)+8*shock;
 softLight(0,-36,210,228,'#151440',.39+shock*.12);
 softLight(0,-68,115,160,'#311390',.34);
 softLight(0,0,r*1.74,r*.83,'#150347',.9);
 softLight(0,0,r*1.4,r*.63,'#5c19de',.77);
 softLight(0,0,r*.71,r*.37,'#ab43ff',.68);
 for(let j=0;j<6;j++){
 let ang=age*2.4+j*tau/6;
 slash(0,0,r*(.91+.09*sin(j+age*7)),ang,.76,4,'#3b167aca',.465);
 slash(0,0,r,ang+.14,.8,1.5,'#cc93fbbe',.465)}
 fracturedGround(e.t,r,age,.72,false);fracturedGround(e.t,r,age,.65,true);
 for(let j=0;j<11;j++){
 let u=(age*1.3+R(j*3.1))%1,z=age+j*2.43;
 at(cos(z)*r*(1-u),sin(z)*r*.47*(1-u)-6*u,0,sin(PI*u));oval(0,0,1,.8,'#fff9ff');pop()}
 pop()
}
function bladeTrace(e,d,x0,h,m,side,seed){
 const lead=d<0,progress=clamp(1+d/.067),life=decay(d,.119,.312),drop=lead?progress**1.45:1;
 if(life<=0||drop<=0)return;
 const bend=side*key(d,[[-.07,1],[0,1],[.05,.74],[.106,-.43],[.18,-.73],[.26,.42],[.32,.16]]);
 const tail=lead?0:ease((d-.037)/.131)*.674+.31*ease((d-.14)/.179);
 const amp=decay(d,.044,.149);
 const edge=lead?1:decay(d,.078,.26);
 const charge=lead?1:decay(d,.04,.14);
 // Broad bends near earth give way to a nearly vertical filament at altitude.
 const pts=[[0,side*4,0],[.09,side*3,1.8],[.24,0,1.35],[.42,-side*3,.85],[.56,side*1,1.85],
 [.655,3*bend,2.7],[.7,14*bend,4.9],[.74,11*bend,3.1],[.79,22*bend,5.9],[.825,18*bend,7.3],
 [.888,6*bend,4],[.932,side*3+4*bend,6],[1,0,1.6]];
 const center=v=>{
 for(let k=1;k<pts.length;k++){
 const [l,x,w]=pts[k-1],[r,X,W]=pts[k];if(v<=r+.00001){
 const q=(v-l)/(r-l);return [x+(X-x)*q+x0*(1-v)+(e.targets.includes(0)?side*14*Math.exp(-(((1-v)*h-67)**2)/1010):0)+sin(v*21+d*38+seed)*sin(PI*v)*1.08,h*(v-1),w+(W-w)*q]}}
 return [0,0,1]};
 let axis=[center(tail),...pts.filter(n=>n[0]>tail&&n[0]<drop).map(n=>center(n[0])),center(drop)];
 axis[0][2]=0;
 let curve=axis.map(([x,y])=>[x,y]);
 at(0,0,0,life);
 // A continuous lateral falloff keeps the shaft luminous without drawing concentric outlines.
 for(let i=1;i<axis.length;i++){
 const [ax,ay,ar]=axis[i-1],[bx,by,br]=axis[i];
 if(by-ay<.03)continue;
 const radius=(lead?17:19+Math.min(10,ar+br))*m;
 at(ax,ay,0,life*(.28+.58*amp));
 c.transform(1,0,(bx-ax)/(by-ay),1,0,0);
 const g=c.createLinearGradient(-radius,0,radius,0);
 for(const [v,a] of [[0,'00'],[.1,'09'],[.22,'28'],[.31,'55'],[.44,'bf'],[.5,'fd'],[.56,'bf'],[.69,'55'],[.78,'28'],[.9,'09'],[1,'00']])g.addColorStop(v,'#5b1de8'+a);
 c.fillStyle=g;c.fillRect(-radius,0,radius*2,by-ay+.4);pop()
 }
 let width=(lead?.52:.42+amp*.57)*m;
 if(!lead){
 for(let i=0;i<8;i++){
 let p=tail+(1-tail)*i/8,[x,y]=center(p);
 softLight(x,y,(14+14*p)*m,44,'#7236ff',.33*life)}
 }
 const silhouette=(q,offset=0)=>axis.map(([x,y,w])=>[x+offset*w*.36,y,w*width*q]);
 shardLine(silhouette(1.95),'#592af7b5');
 shardLine(silhouette(1.38),'#af59ff');
 shardLine(silhouette(1.08),'#ffaaff');
 shardLine(silhouette(.83),'#fffaff');
 if(lead){
 const [x,y]=axis.at(-1);softLight(x,y,34,47,'#d35aff',.78);
 at(x,y);shardLine([[2,-85,0],[2,-39,2.5],[0,-24,9],[-4,-14,11],[0,1,0]],'#ac49ffe5');
 shardLine([[0,-61,0],[0,-23,3],[1,-13,7],[0,1,0]],'#fffaff');
 path([[-9,-47],[-7,-20],[-2,-7],[-11,-19]],'#ffecff');pop()
 }else{
 if(d>.098){
 at(0,0,0,1-edge);
 shardLine(silhouette(.82),'#19066b');shardLine(silhouette(.16,1.5),'#8077ff');pop()}
 const l=clamp(.812+1.8*d);
 if(l<1){
 const [a,b]=center(l);
 softLight(a,b,24,38,'#ffd5ff',.8*charge)}
 at(0,0,0,charge);
 const small=axis.filter(v=>v[1]>-h*.46).map(([x,y,w],j)=>[x-side*7*sin(j*.83),y,w*.21]);
 if(small.length>1)shardLine(small,'#fff6ff');pop()}
 pop()
}
function landing(e,d,m,seed){
 if(d<0)return;
 const u=clamp(d/e.len),dying=decay(u,.42,1),flash=decay(d,.029,.104),flicker=decay(d,.089,.223);
 let r=(17+42*(1-(1-u)**5))*m;
 at(0,0,0,dying);
 softLight(0,0,89*m,46,'#4a14f5',.61);
 softLight(0,-17,64*m,67*m,'#994cff',.36*flicker);
 // Ink-dark wedges and white-hot splinters share an origin but break up at different rates.
 for(let j=0;j<16;j++){
 let q=R(seed+j*91.22),sg=j%2?-1:1,ph=(j%5)*.014-.028;
 let t=clamp((d-ph)/(.155+q*.162));
 if(t<=0||t>=1)continue;
 let a=sg*(.33+R(j*7+seed)*1.23),L=(26+q*46)*m;
 let reach=L*1.11*(1-(1-t)**6),base=reach*ease((t-.32)/.7),w=(2.3+q*4.35)*m*sin(PI*Math.sqrt(t))**.68;
 at(sg*4,0,a,decay(t,.47,1));
 const mid=base+(reach-base)*.48;
 path([[-w*.52,-base],[w*1.3,-mid],[w*.67,-mid*1.1],[0,-reach],[-w*.56,-mid],[-w,-base]],j%3?'#360aa8':'#200474');
 path([[0,-base],[w*.92,-mid],[0,-reach],[-w*.39,-mid]],'#b55bff');
 at(0,0,0,j%3?1-.35*t:flicker);
 path([[0,-base],[w*.57,-mid],[0,-reach],[-w*.21,-mid]],'#fffaff');pop();pop()
 }
 for(let j=0;j<10;j++){
 const a=j*2.399+seed,len=r*(.46+R(seed+j)*.63),X=cos(a)*len,Y=sin(a)*len*.48;
 const v=[[0,0],[X*.22,Y*.22+4],[X*.38+5,Y*.35],[X*.63,Y*.48-3],[X*.52,Y*.69-2],[X*.76,Y*.78],[X,Y]];
 let start=Math.floor(ease((u-.29)/.69)*6),end=2+Math.floor(5*ease(u/.3));
 groundArc(v.slice(start,end),.87-.32*u,.74);
 if(j%2===0)groundArc(conductor(X*.63,Y*.48-3,X*.62+12,Y*.48-14,seed+j,.82),.76,.7*flicker)
 }
 fracturedGround(seed,r*.91,d,.7*dying,true);
 // Low forked filaments jump from the corona. Their tips disappear first.
 for(let j=0;j<9;j++){
 let sign=j%2?-1:1,z=R(j*2.483+seed),v=clamp((u-.025*(j%4))/.62);
 if(v<=0||v>=1)continue;
 let xt=sign*(18+34*z),yt=-6-65*R(j+seed*.4);
 let line=conductor(sign*5,0,xt,yt,seed*1.7+j*3.2,1.87);
 let cut=Math.floor(ease(v*3)*line.length);
 groundArc(line.slice(Math.floor(v*v*line.length),cut),.82,Math.min(1,1.45-v*1.48))
 }
 for(let j=0;j<31;j++){
 let p=clamp((u-R(seed+j)*.16)*1.26),v=R(seed+j*35),vx=(R(j+32+seed)-.5)*123;
 let dx=vx*(1-(1-p)**2),dy=(-.78-sin(PI*v)*.76)*145*p*(1-p)+p*12;
 if(p<=0||p>=1)continue;
 at(dx*m,dy*m,Math.atan2(-1.21+2*p,vx/121)+PI/2,decay(p,.52,1));
 let size=(j%5?1.1:2.8)*(.53+v);
 path([[0,-size*2.5],[size,0],[-size*.5,size*.55],[-size,0]],j%5?'#fff2ff':'#27076c');
 if(j%5===0)path([[0,-size*2.5],[size,0],[0,.2]],'#d88eff');pop()}
 softLight(0,0,44*m,15*m,'#ed85ff',.63);
 at(0,0,0,flicker);
 c.globalCompositeOperation='screen';
 softLight(0,-10,43,55,'#df83ff',.91);
 softLight(0,-47,18,73,'#be4cff',.83);
 pop();
 softLight(0,-5,27*m,31*m,'#fff4ff',flash*.8);
 if(e.targets.includes(0)&&d<.138){
 const top=decay(d,.04,.135);
 at(0,-29,0,top);softLight(0,0,25,21,'#ffadff',.94);softLight(0,0,13,11,'#fffaff',.95);
 let side=e.ordinal===1?-1:1;
 shardLine([[side*22,-27,0],[side*15,-9,2.1],[0,0,3.1],[-side*2,14,1.9],[0,28,0]],'#ffedff');
 softLight(1,0,18,13,'#fff5ff',.93);
 for(const sign of [-1,1]){
 const line=conductor(sign*3,0,sign*(sign>0?16:21),sign*10-3,seed+sign*12,1.2);
 path(line,'#f7d2ff',.8)}
 pop()
 }
 at(0,0,0,flash);
 oval(0,-1,11*m,3.7,'#fffaff');
 pop();pop()
}
function groundThunder(e){
 const d=T-e.t,i=e.ordinal,seed=47.5*e.t+31*i,side=i===1?-1:1,m=[.92,1,1.12][i];
 const base=e.ground;
 at(e.x,base);
 bladeTrace(e,d,[2,-3,0][i],base-7,m,side,seed);
 landing(e,d,m,seed);
 pop()
}


function thunder(e,p){
 if(e.ordinal!==undefined){groundThunder(e);return;}
 const {x,y,t,ordinal}=e,major=ordinal!==undefined,final=ordinal===2,d=T-t;
 let seed=t*71.3,fade=1-ease((p-.115)/.885);
 const sign=major?[1,-1,1][ordinal]:Math.sign(sin(t*21)),h=major?y+9:Math.min(y+8,194);
 const offset=major?[64,-52,17][ordinal]:sign*29;
 const change=major?(final?1.3:1):.69;
 const sourceX=clamp(x+offset,25,363);
 const lift=major?.083:.05;
 if(d< -lift||d>=e.len)return;
 const leader=d<0,head=leader?.94*ease(1+d/lift):1;
 let vertices=[[sourceX,y-h],[x+offset*.53+sign*13,y-h*.79],[x+offset*.38-sign*9,y-h*.59],[x+offset*.51+sign*14,y-h*.53],[x-sign*12,y-h*.29],[x+sign*7,y-h*.218],[x,y]];
 if(e.targets?.includes(0)){vertices[5][0]+=sign*14;vertices[4][0]+=sign*11}
 let pts=[];for(let i=1;i<vertices.length;i++)pts.push(...conductor(...vertices[i-1],...vertices[i],seed+i*91,1.25));
 let mainPath=pts.slice(0,Math.max(1,Math.floor(head*pts.length)));
 const pulse=leader?.09:1-ease((d-.037)/.117);
 at(0,0,0,leader?.66:fade);
 if(!leader){
 // Indigo corona stays behind the white return stroke.
 for(let i=0;i<9;i++){
 let pt=pts[Math.floor(pts.length*(.1+i*.1))];halo(...pt,40*change,'#671bfa',.14+pulse*.15)}
 }
 let forks=major?9:5;
 for(let i=0;i<forks;i++){
 let pos=.11+i*.74/forks;if(pos>head)break;
 let [cx,cy]=pts[Math.floor(pos*pts.length)],side=i%2===0?1:-1;
 const L=(27+R(i+seed)*66)*change,deltaY=Math.min(y-cy-3,L*(.61+R(seed+i+7)*.65));
 let ex=cx+L*side*(.33+.5*R(i*3+seed)),ey=cy+deltaY;
 let branch=conductor(cx,cy,ex,ey,seed+i,1.5),w=(leader?.62:.69+pulse*1.46)*change;
 electric(branch,w,fade);
 const midway=branch[Math.floor(branch.length*.46)];electric(conductor(...midway,ex+side*10,ey-17,seed+i+4,.9),w*.46,fade)
 }
 if(!leader&&pulse>.02){
 const across=mainPath.map(([xx,yy],i)=>[xx+sin(i*.43)*5*sin(PI*i/mainPath.length),yy]);
 electric(across,1.5*pulse);
 }
 electric(mainPath,leader?.93:(.53+4.15*pulse)*change,fade);
 if(!leader&&pulse>.08){
 c.save();c.lineJoin='miter';c.miterLimit=2.1;
 path(mainPath,'#fffefe',change*(1.25+pulse*2.64));
 c.restore()}
 if(leader){halo(...mainPath.at(-1),10,'#f9c7ff',.7);pop();return}
 if(major&&pulse>0){
 // The brightest taper travels up the branch at impact.
 let n=Math.floor(pts.length*(1-clamp(d/.09)));
 for(let i=Math.max(n-6,1);i<Math.min(n+10,pts.length);i++)path([pts[i-1],pts[i]],'#ffffff',change*6.3*pulse);
 }
 const ground=e.ground??y+9,hit=e.targets?.length??1;
 at(x,ground,0,fade);
 let r=(1-(1-p)**5)*(final?55:42)+8;
 halo(0,-5,52*change,'#854dff',.78);
 for(let i=0;i<3;i++){
 let a=i*tau/3+T*3;slash(0,0,r,a,1.94,6,'#984aff',.38);slash(0,-.5,r,a+.1,1.72,3.4,'#f9dbff',.38);
 let end=[cos(a)*r*1.17,sin(a)*r*.4];electric(conductor(0,0,...end,seed+i,.75),1.03*fade,fade)}
 if(major){
 for(let i=0;i<7;i++){
 let a=i*.897+seed,dy=sin(a),dx=cos(a),reach=r*(.75+R(i*55)*.67);
 at(0,0,0,clamp(1-p*1.5));path([[0,0],[dx*reach*.6+4,dy*reach*.23],[dx*reach,dy*reach*.36]],'#6032ac',2.4);path([[0,0],[dx*reach*.6+4,dy*reach*.23],[dx*reach,dy*reach*.36]],'#ffe9ff',1.1);pop()
 }}
 for(let i=0;i<(final?18:10);i++){
 let angle=i*2.399,dx=cos(angle)*(17+31*R(i+seed)),dy=sin(angle)*12;
 let u=1-(1-p)**3;
 at(dx*u,dy*u-sin(PI*Math.sqrt(p))*(8+33*R(i+5)),-angle+p*4,1-p);
 let h=(3+6*R(i+seed))*change;
 path([[0,-h],[2,0],[0,h*.33],[-2,0]],i%3?'#993bfa':'#ffc349');path([[0,-h],[0,h*.25],[-1.5,0]],'#fff8ff');pop()}
 pop();
 if(hit){
 const f=1-ease((d-.016)/.067),cy=y+(e.targets?.includes(0)?9:1);
 halo(x,cy,32*change,'#da8dff',pulse*.54);
 star(x,cy,(6+13*f)*change*fade,'#fffbea',.16);
 at(x,cy,0,f);c.scale(1,.17);star(0,0,35*change,'#fff9d8');pop()}
 pop()
}
function airBand(cx,cy,rx,ry,ang,span,width,col,rise){
 const pts=[];
 for(let i=0;i<=64;i++){let u=i/64,a=ang+span*u;pts.push([cx+rx*cos(a),cy+ry*sin(a)+rise*(.5-u)-width*sin(u*PI)*.46])}
 for(let i=64;i>=0;i--){let u=i/64,a=ang+span*u;pts.push([cx+rx*cos(a),cy+ry*sin(a)+rise*(.5-u)+width*sin(u*PI)*.54])}
 path(pts,col)
}
function funnel(e,p){
 const burn=ease((T-e.burn)/.36),age=T-e.t;
 const u=ease(age/.225)*(1-ease((age-2.65)/.36)),spin=age*10.4;
 let r=(17+33*u)*(1+.035*sin(age*9)),h=68*u+8;
 at(e.x,e.y,0,clamp(u*2));
 const cx=sin(age*5.5)*4;
 halo(0,-h*.64,65,burn>.55?'#f97416':'#15ddb2',.29);
 // Translucent, shaded air. The opening stays hollow and reads as an ellipse in perspective.
 const g=c.createLinearGradient(-r,0,r,0);
 for(let [f,col] of [[0,'#5afadf39'],[.18,'#158e897a'],[.48,'#0857617f'],[.82,'#0b9a9499'],[1,'#8cfff835']])g.addColorStop(f,col);
 c.beginPath();c.moveTo(cx-r,-h);c.bezierCurveTo(-r*.85,-h*.53,2,-22,-9,-2);c.quadraticCurveTo(0,6,9,-2);c.bezierCurveTo(13,-24,r*.91,-h*.59,cx+r,-h);c.closePath();c.fillStyle=g;c.fill();
 const eye=c.createRadialGradient(cx,-h,1,cx,-h,r);
 eye.addColorStop(0,'#044559b8');eye.addColorStop(.56,'#067876a8');eye.addColorStop(.88,'#33e0bedd');eye.addColorStop(1,'#d8fff595');
 oval(cx,-h,r,r*.342,eye);
 for(let i=0;i<4;i++)slash(cx,-h,r*(.58+.135*i),spin*.88+i*1.877,3.7,3.4,i%2?'#b5fff6cb':'#14b899d4',.34);
 for(let i=0;i<17;i++){
 let v=(i/17+age*.72)%1,rr=8+(r-8)*v**1.36,b=spin+i*2.39;
 let yy=-h*v,xx=sin(age*5.5+3*(1-v))*5*v;
 at(0,0,0,Math.min(1,(1-v)*11)*(.42+.57*(i%3!==0)));
 airBand(xx,yy,rr,rr*.31,b,4.6,8,i%2?'#047879a4':'#1bcfac94',15);
 airBand(xx,yy,rr+1,rr*.31,b+.18,4.14,i%3?2.6:1.3,i%3?'#99ffe1':'#f3fff5',14);
 pop()
 }
 for(let i=0;i<3;i++){
 let a=spin+i*tau/3;airBand(cx,-h,r+1,r*.34,a,2.43,4.8,'#50f4c8',1);
 airBand(cx,-h-1,r+2,r*.34,a+.4,1.98,2.7,'#ecffef',.5)}
 if(burn>0){
 at(0,0,0,burn);
 halo(0,-h*.42,r,'#ff710b',.66);
 for(let i=0;i<10;i++){
 let v=(i*.1+age*.94)%1,a=spin+i*2.37,rr=9+(r+1)*v**1.29;
 airBand(cx*v,-h*v,rr,rr*.33,a,4.15,9,'#ee4d0ccf',22);
 airBand(cx*v,-h*v-1,rr,rr*.33,a+.1,3.93,5,'#ffad15',22);
 airBand(cx*v,-h*v-2,rr,rr*.33,a+.2,3.64,2,'#fff597',21)
 }pop()}
 for(let j=0;j<21;j++){
 let v=(T*.92+j/21)%1,a=spin+j*2.4,rr=(18+43*v)*(.9+.19*R(j)),xx=rr*cos(a),yy=-h*1.25*v+sin(a)*12;
 at(xx,yy,a,sin(PI*v));if(j%3===0)star(0,0,4,burn?'#fff194':'#e1fff4');else oval(0,0,3.3,1.25,burn?'#ff9825':'#87ffd9');pop()}
 slash(0,1,26,spin,4,2,'#cbfff1',.3);pop()
}
function wyrm(e,p){
 let {x,y,b}=e,u=(T-e.t)/e.travel,theta=Math.atan2(b.y-y,b.x-x)+PI/2,L=Math.hypot(b.x-x,b.y-y);
 const s=Math.max(0,u-.227),end=Math.min(1,u),fade=1-ease((u-.963)/.15);
 if(s>=end)return;
 at(x,y,theta,fade);
 let bend=v=>sin(v*39-T*5)*13*sin((u-v)*11);
 for(let [r,col] of [[31,'#ff571333'],[22,'#ff681c77'],[15,'#ff4208'],[9,'#ff9d00'],[5,'#fff580']]){
 ribbon(L,s,end,bend,(v,h)=>r*h**1.23*(.83+.18*sin(v*50+T*21)),col)}
 for(let j=0;j<3;j++)ribbon(L,s,end,v=>bend(v)+(10+4*j)*sin(v*39-T*9+j*2),(v,h)=>h*h*sin(PI*h)*(j%2?4:7),j%2?'#ffff9cca':'#ff8200c4');
 for(let j=0;j<23;j++){let h=(j/23+T*.63)%1;star(27*sin(j*4.7)*h,-(end-h*(end-s))*L,3.7*(1-h*.8),j%2?'#ffdd42':'#ff6616',j)}
 at(0,-L*u,0,1-ease((u-.92)/.08));halo(0,0,63,'#ff800b',.82);
 sprite('dragon',Math.floor(T*20)%12,0,0,128,false,0,true);pop();pop()
}
function fireExit(e){
 const atEnd=e.t+(e.kind==='dragon'?e.travel:.045),p=(T-atEnd)/.45;if(p<0||p>=1)return;
 const v=(e.b.y<=0?(24-e.y)/(e.b.y-e.y):.97);
 let x=e.x+(e.b.x-e.x)*v,y=e.y+(e.b.y-e.y)*v;
 at(x,y,0,(1-p)**1.7);
 for(let j=0;j<18;j++){
 let dx=(R(j)-.5)*(25+66*p),dy=R(j*12)*36-24*p-8;
 at(dx,dy,(R(j)-.5)*1.6);oval(0,0,1.45,2+7*(1-p),j%2?'#ffab14':'#fff88e');pop()}
 pop()
}

let floats=[];function effect(e){
 let {x,y,k,t,kind,len}=e,p=clamp((T-t)/len),a=1-p,col=inks[k];
 if(kind==='hit'&&k===1){
 at(x,y,0,clamp(1-p*1.82));
 halo(0,0,25,'#a257ff',.8);halo(0,0,15,'#f6c7ff',.87);
 for(let i=0;i<5;i++){let u=i*1.256+e.t*2;electric(conductor(0,0,cos(u)*(11+p*19),sin(u)*(9+p*14),e.t+i,1.12),.94*a)}
 star(0,0,12*a,'#fffde0',.27);pop()
 }else if(kind==='number'){
 const up=25*Math.sin(p*1.55);
 let offset=(Math.round(e.t*10)%2?1:-1),boss=F.units[0];
 let xx=e.id===0?195+offset*65:clamp(x+offset*8,28,321),yy=e.id===0?y-up-6:y-up-5;
 if(yy<81&&Math.abs(xx-195)<85)xx=195+(xx>195?89:-89);
 if(Math.abs(xx-195)<56&&Math.abs(yy-boss.y+75)<46)xx=195+(xx>195?62:-62);
 if(yy<19)yy=19;
 for(const r of floats){if(Math.abs(r.x-xx)<29&&Math.abs(r.y-yy)<17){if(yy>101||yy>41&&Math.abs(xx-195)>84)yy-=18;else xx+=xx<195?-27:27}}
 xx=clamp(xx,25,334);floats.push({x:xx,y:yy});
 at(xx,yy,-.05,clamp(a*3.6));txt(0,0,e.n,14+3*sin(Math.min(p*4,1)*PI),e.n>40?'#ffe091':'#fffceb','#50322f',3);pop();
 }else if(kind==='hit'||kind==='bolt'||kind==='ignite'){
 at(x,y+(e.id===0?10:0),0,clamp(a*2)*(e.id===0?.68:1));if(e.id===0)c.scale(.72,.72);
 impact(0,0,p,k,kind==="ignite"?2.05:kind==="bolt"?1.2:.75);halo(0,0,33+12*p,col,a);star(0,0,a*21,'#ffffdb',p*.5);
 if([2,3].includes(k))sprite('burst',(k===2?4:0)+Math.min(3,Math.floor(4*p)),0,0,e.kind==='ignite'?98:e.id===0?39:54,false,0,true);
 else arc(0,0,4+p*17,4+p*14,0,tau,lights[k],2*a);
 for(let j=0;j<7;j++)particle(0,0,p,j,k,.85);pop()
 }else if(kind==='down'){
 at(x,y,0,clamp(a*2));for(let j=0;j<9;j++){
 let r=j*5.12;oval(cos(r)*22*p,sin(r)*17*p-19*p,8*p*a*4,6*p*a*4,j%2?'#dae4df99':'#fff4cfac')}
 for(let j=0;j<4;j++)star(sin(j*5)*p*19,-p*42*R(j+3),a*6,'#ffe181',T*4);pop()
 }else if(kind==='spark'){halo(x,y,17*a+8,col);star(x,y,a*12,'#fffedb',T*7)
 }else if(kind==='beam')beam(e,p);
 else if(kind==='strike')thunder(e,p);
 else if(kind==='warning'||kind==='zone'){
 const z=F.units.find(u=>u.id===e.id);if(z){x=z.x;y=z.y}
 if(kind==='zone'){pool(e,T-t);return} at(x,y,0,clamp(a*6));let r=24;sigil(0,0,r+(1-p)*9,k,T*1.87,.87);oval(0,0,r,r*.36,col+'44');arc(0,0,r,r*.36,0,tau,col,1.7);
 arc(0,0,r,r*.36,-PI/2,tau*p-PI/2,'#fcfcff',2.2);pop()
 }else if(kind==='frost'){
 at(x,y,0,clamp(a*3));arc(0,0,24+9*p,11+5*p,0,tau,'#4ac7ff',2);halo(0,-23,63,'#49ccff',.67);sprite('nova',Math.min(11,Math.floor(p*12)),0,-43,106,false,0,true);impact(0,-6,p,4,1);
 for(let j=0;j<6;j++)particle(0,-15,p,j,4,.8);pop()
 }else if(kind==='bless'){
 const u=clamp(p*7);at(x,y,0,a);arc(0,0,21,8,0,tau,'#63fbff',2);halo(0,-22,36,'#36c5ff',.3);for(let j=0;j<5;j++)star(16*sin(j*3+T*4),-48*((p*2+j*.2)%1),3.6,'#ccffff');pop();
 if(u<1){for(let i=0;i<12;i++){let h=u-i*.028;if(h<0)continue;
 let bx=e.a.x+(x-e.a.x)*h,by=e.a.y-61*sin(PI*h)+26*h;
 if(!i){halo(bx,by,26,'#37aafe');star(bx,by,12,'#ffffff',T*4)}
 oval(bx,by,6-i*.46,5-i*.38,i%2?'#a6faff':'#2ecafa')}
 }
 }else if(kind==='vortex')funnel(e,p);
 else if(kind==='dragon')wyrm(e,p);
 else if(kind==='wall'){
 at(x,y,0,clamp(a*3));impact(0,0,p,k,1.2);halo(0,0,41,k===5?'#8652ff':'#fbab32');star(0,0,27*a,'#fff2b1',.2);
 for(let i=0;i<10;i++)particle(0,0,p,i,k);
 txt(25,-33-26*p,'−'+e.n,15,'#ffdb92','#86352e');pop()
 }
}

function overlay(){
 c.drawImage(images.hud,0,240,780,974,0,120,390,487);
 let elapsed=Math.floor(T+222);
 at(0,0);c.shadowColor='#102533ad';c.shadowBlur=5;c.shadowOffsetY=2;
 txt(195,38,'第 7 关 · 潮膜来袭',16,'#fffef2','#26413d',2.7);
 txt(195,58,'第 5 / 5 波',12,'#fff5c7','#234036',2.3);
 txt(29,70,String(Math.floor(elapsed/60)).padStart(2,'0')+':'+String(elapsed%60).padStart(2,'0'),11,'#fff','#193636',2.2);
 for(let x of [22,31]){c.fillStyle='#ffffe7';c.strokeStyle='#274941';c.lineWidth=2.4;c.beginPath();c.roundRect(x,35,5,17,2);c.stroke();c.fill()}pop();
 txt(65,557,F.gold,16,'#fff8d6','#173745',1.6);
 const h=c.createLinearGradient(0,584,0,594);h.addColorStop(0,'#bcff93');h.addColorStop(.5,'#7fd757');h.addColorStop(1,'#48a357');
 c.fillStyle=h;c.beginPath();c.roundRect(42,585,188*F.wall/3061,9,4);c.fill();
 const b=F.units[0];
 if(b&&b.kind==='peng'&&b.hp>0){
 at(b.x,b.y-108);
 c.beginPath();c.roundRect(-34,-3,68,6,3);c.fillStyle='#ecd9bc';c.fill();c.strokeStyle='#964543';c.lineWidth=1.25;c.stroke();c.clip();
 let g=c.createLinearGradient(0,-3,0,3);g.addColorStop(0,'#ffb977');g.addColorStop(.45,'#ff5560');g.addColorStop(1,'#dc214b');
 c.fillStyle=g;c.fillRect(-34,-3,68*b.hp/b.max,6);pop()}
 txt(264,590,F.wall.toLocaleString('en-US'),16);txt(310,791,28-Math.floor(T),20);
}
// Attenuate spell color only. Units, world and heads-up labels are never clipped to an inset play area.
function feather(){
 c.save();c.globalCompositeOperation='destination-in';
 for(let edge of [false,true]){
 let g=edge?c.createLinearGradient(0,0,390,0):c.createLinearGradient(0,0,0,844);
 g.addColorStop(0,'#fff0');g.addColorStop(edge?.069:.063,'#fff');
 if(edge){g.addColorStop(.931,'#fff');g.addColorStop(1,'#fff0')}
 c.fillStyle=g;c.fillRect(0,0,390,844)}
 c.restore()
}
function setup(ctx){c=ctx;c.setTransform(2,0,0,2,0,0);c.lineJoin=c.lineCap='round';c.imageSmoothingQuality='high'}
function draw(seconds,noEffects=false){
 T=clamp(seconds,0,duration);floats=[];dry=noEffects;F=frames[Math.floor(T*step+.0001)];
 setup(main);scene();
 let layer=F.units.filter(e=>e.y>=0).sort((a,b)=>a.y-b.y);
 const active=events.filter(e=>T>=e.t&&T<e.t+e.len);
 const emphasis=active.reduce((v,e)=>e.ordinal!==undefined?v:Math.max(v,({strike:.105,ignite:.24,beam:.086,dragon:.085}[e.kind]||0)*sin((T-e.t)*PI/e.len)),0);
 if(!dry&&emphasis){c.fillStyle='rgba(17,34,76,'+emphasis+')';c.fillRect(0,0,390,620)}
 for(let e of layer)if(e.hp>0){let w=e.kind==='peng'?35:e.box*.31;oval(e.x,e.y,w,w*.29,'#23244433');oval(e.x,e.y,w*.65,w*.16,'#15203733')}
 if(!dry){for(const e of fieldEvents)if(T>=e.t&&T<e.t+1.94)pool(e,T-e.t);for(let e of active)if(e.kind==='warning')effect(e)}
 for(let e of layer)if(e.kind!=='peng')drawUnit(e);
 for(let e of layer)if(e.kind==='peng')drawUnit(e);
 // The wall and platforms sit beneath the casts and above ground contacts.
 c.drawImage(images.hud,0,1214,780,474,0,607,390,237);
 if(!dry){
 setup(fxCtx);c.clearRect(0,0,390,844);
 for(let kind of ['beam'])for(let e of active)if(e.kind===kind)effect(e);
 const bird=layer.find(u=>u.kind==='peng');
 if(bird){
 const y=bossY(bird)-18,x=bird.x;c.save();c.globalCompositeOperation='destination-out';
 let clear=c.createRadialGradient(x,y,10,x,y,43);clear.addColorStop(0,'rgba(0,0,0,.98)');clear.addColorStop(1,'rgba(0,0,0,0)');oval(x,y,44,44,clear);c.restore();
 for(const e of active)if(e.kind==='beam'){
 let u=(y-e.y)/(e.b.y-e.y),cx=e.x+(e.b.x-e.x)*u;
 const s=(T-e.t)/e.len;
 if(Math.abs(cx-x)<28&&s<.7&&s>.1){at(cx,y,.04,.48*sin(s*PI));path([[0,-35],[0,31]],'#ffeba2',1.6);pop()}}
 }
 for(let kind of ['vortex','dragon','frost','down','hit','bolt','ignite','bless','wall'])for(let e of active)if(e.kind===kind)effect(e);
 for(let e of events)if(e.kind==='beam'||e.kind==='dragon')fireExit(e);
 for(let q of shots)projectile(q);
 for(const e of skyEvents)if(T>=e.t-.085&&T<e.t+e.len)thunder(e,clamp((T-e.t)/e.len));
 feather();
 setup(main);c.drawImage(fxLayer,0,0,390,844)}
 overlay();
 if(!dry){
 // Preserve motion across the wall meter without obscuring its digits.
 c.save();c.beginPath();c.rect(43,582,186,15);c.clip();c.globalAlpha=.65;
 c.drawImage(fxLayer,0,0,390,844);c.restore()}
 for(let h of heroes)drawHero(h);
 if(!dry){
 for(let e of active)if(e.kind==='spark')effect(e);
 for(let e of active.slice().reverse())if(e.kind==='number')effect(e)
 }
}