'use strict';
const cv=document.querySelector('canvas'), c=cv.getContext('2d',{alpha:false,willReadFrequently:true});
const {sin,cos,PI,abs,pow,exp,sqrt,min,max,floor,ceil,atan2,hypot}=Math,TAU=PI*2;
const clamp=(t,l=0,h=1)=>max(l,min(t,h)),mix=(a,b,t)=>a+(b-a)*t,ease=u=>1-pow(1-clamp(u),3),smooth=u=>clamp(u)**2*(3-2*clamp(u)),frac=x=>x-floor(x),rand=x=>frac(sin(x*37.491+9.841)*293455.32);
const {heroes,mob,shots,hits,boss,loc,target,scaleY,bolts,storms,dragons}=demo;
const dark='#15152f',base=['#27f6b3','#019dff','#ff4a0d','#9e42ff','#42e5ff'],pale=['#caffb1','#9bfaff','#ffe278','#ffceff','#c0fbff'];
let T=0,U=0,A={},whites={},gmap={},bg,ui,dim=0;
function at(x=0,y=0,ang=0,a=1,s=1){c.save();c.translate(x,y);if(ang)c.rotate(ang);if(a!==1)c.globalAlpha*=clamp(a);if(s!==1)c.scale(s,s)}
const pop=()=>c.restore(),add=()=>{c.globalCompositeOperation='lighter'};
function line(pts,color,w=0){c.beginPath();for(const [x,y] of pts)c.lineTo(x,y); if(w){c.lineWidth=w;c.strokeStyle=color;c.stroke()}else{c.closePath();c.fillStyle=color;c.fill()}}
function gradient(x,y,X,Y,stops){let g=c.createLinearGradient(x,y,X,Y);for(let i=0;i<stops.length;i++)g.addColorStop(i/(stops.length-1),stops[i]);return g}
function rect(x,y,w,h,col,r=0){c.fillStyle=col;if(!r)c.fillRect(x,y,w,h);else{c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}}
function oval(x,y,w,h,col,stroke=0,a=0,b=TAU){c.beginPath();c.ellipse(x,y,max(w,.01),max(h,.01),0,a,b);if(stroke){c.strokeStyle=col;c.lineWidth=stroke;c.stroke()}else{c.fillStyle=col;c.fill()}}
function glyph(txt,x,y,size,fill,st=dark,w=5,font='Microsoft YaHei',weight=900){
 c.font=weight+' '+size+'px "'+font+'", "Microsoft YaHei",sans-serif';c.textAlign='center';c.textBaseline='middle';c.lineWidth=w;c.strokeStyle=st;
 if(w)c.strokeText(txt,x,y);c.fillStyle=fill;c.fillText(txt,x,y)
}
function glow(x,y,r,col,a=.7,h=r,mode='lighter'){
 if(a<=0||r<.5||h<.1)return;
 if(!gmap[col]){
 let g=document.createElement('canvas');g.width=g.height=150;let m=g.getContext('2d'),v=m.createRadialGradient(75,75,0,75,75,75);
 for(let [t,s] of [[0,'ff'],[.16,'bd'],[.38,'60'],[.68,'1d'],[1,'00']])v.addColorStop(t,col+s);m.fillStyle=v;m.fillRect(0,0,150,150);gmap[col]=g
 }
 c.save();c.globalCompositeOperation=mode;c.globalAlpha*=clamp(a);c.drawImage(gmap[col],x-r,y-h,2*r,2*h);c.restore()
}
function glint(x,y,r,col,ang=0,asp=1){
 at(x,y,ang);c.scale(asp,1);line([[0,-r],[.13*r,-.14*r],[.78*r,0],[.13*r,.14*r],[0,r],[-.13*r,.14*r],[-.78*r,0],[-.13*r,-.14*r]],col);pop()
}
function star5(x,y,r,col,ang=0){let v=[];for(let j=0;j<10;j++){let a=ang+j*PI/5,rr=j%2?.52*r:r;v.push([x+sin(a)*rr,y-cos(a)*rr])}line(v,col)}
function spray(x,y,d,k,n=12,r=72,seed=1,span=.42,up=.4){
 if(d<0||d>span)return;
 at(x,y);add();for(let i=0;i<n;i++){let a=rand(i*7+seed)*TAU,l=span*(.48+.52*rand(815+i)),u=d/l;if(u>=1)continue;
 let p=r*(.48+.65*rand(i*1.5+92+seed))*(u*1.8-.85*u*u),xx=p*cos(a),yy=(sin(a)-up)*p*.8+.56*r*u*u,s=(1-u)*r*(.016+.019*rand(i+1));
 at(xx,yy,atan2(yy,xx),min(1,3*(1-u)));line([[-s*6,0],[0,-s],[s*1.3,0],[0,s]],i%3?pale[k]:base[k]);pop()
 }pop()
}
const picture=async (url)=>{let x=new Image();x.src=url;await x.decode();return x};
const ready=Promise.all([...(Object.keys(atlas).map(async n=>{
 let z=A[n]=await picture('../../five-realms-motion-v4/art/'+n+'.png');
 let m=whites[n]=document.createElement('canvas');m.width=z.width;m.height=z.height;
 let b=m.getContext('2d');b.drawImage(z,0,0);b.globalCompositeOperation='source-in';b.fillStyle='#fffbe8';b.fillRect(0,0,z.width,z.height)
})),picture('../../battle-reel-2026-12-30/work/court.png').then(x=>bg=x),picture('../../../../src/creator/assets/resources/play_ui.png').then(x=>ui=x)]);
function sprite(n,f,x,y,sz,flip=false,flash=0,ang=0,center=false){
 const m=atlas[n],b=m.frames[f],s=m.scale,ox=-sz*({wind:.50,thunder:.49,water:.49,fire:.50,ice:.52,march:.50,tide:.51,run:.53}[n]||.5),oy=center?-sz*.5:-sz*b.foot/s;
 at(x,y,ang);if(flip)c.scale(-1,1);c.drawImage(A[n],b.x,b.y,s,s,ox,oy,sz,sz);
 if(flash>0){c.globalAlpha*=clamp(flash);c.drawImage(whites[n],b.x,b.y,s,s,ox,oy,sz,sz)}pop()
}
function scenery(){
 c.drawImage(bg,-8,-8,736,1456);
 rect(-10,-10,740,1460,gradient(0,0,0,1440,['#07092477','#28234a1c','#07153022','#0b113567','#06143089']));
 for(let [x,y] of [[171,61],[550,65],[59,244],[663,122],[19,729],[698,810]]){
 glow(x,y,91,'#ff7512',.42+sin(U*8+x)*.085);
 for(let j=0;j<4;j++){let d=frac(U*.46+j/4+x*.092);oval(x+10*sin(d*6+j),y-d*63,1.7*sin(d*PI),3*sin(d*PI),'#ffcf69')}
 }
 for(let i=0;i<56;i++){
 let u=frac(rand(i*4)+U*(.04+rand(i)*.12));let x=rand(i*3+12)*860-80+sin(U*1.25+i)*46,y=u*1230-40;
 if(i<32){at(x,y,0,sin(PI*u)*.75);oval(0,0,1.7,1.7,'#ffeca7');glow(0,0,9,'#ffab49');pop();continue}
 at(x,y,i+1.45*U+sin(x),sin(PI*u)*.87,.58+rand(i)*.54);c.scale(cos(3*U+i)*.78,1);
 line([[-2,9],[-4,4],[-10,-1],[-4,-1],[-6,-7],[-1,-4],[2,-12],[4,-5],[9,-8],[7,-1],[12,-1],[4,4]],i%2?'#d74632':'#fc7940');line([[0,7],[2,-7],[2,1]],'#ffd067');pop()
 }
 if(dim>0)rect(-16,-16,752,1472,'rgba(5,3,27,'+dim+')')
}
function field(x,y,r,k,u,strength){
 at(x,y,0,strength);c.scale(1,.34);add();
 oval(0,0,r,r,base[k]+'54');oval(0,0,r,r,pale[k],2.4);oval(0,0,r-7,r-7,base[k],1.5);
 for(let j=0;j<10;j++){
 let a=u+j*PI/5;
 oval(0,0,r-3,r-3,pale[k],2,a,a+.28);
 at(cos(a)*r,sin(a)*r,a);line([[8,0],[0,4],[-12,0],[0,-4]],pale[k]);pop()
 }pop()
}
function mobDraw(e){
 let t=min(U,e.death),p=loc(e,t),age=t-e.start,k=e.kind,id=e.id,D=U-e.death;
 if(age<0||D>(e.b?.76:.34))return;
 let latest=e.hits.findLast(h=>h.at<=U),d=latest?U-latest.at:5,hit=clamp(1-d/.21),b=e.b,force=latest?.crit?1.45:1;
 let x=p.x,y=p.y,sz=e.size*scaleY(e,U),a=smooth(age/.38)*(1-smooth(D/(b?.58:.31)))*(b?smooth((p.y-180)/177):smooth((p.y-171)/58)),n=frac(e.phase+age*(k==='run'?2.08:1.24)),s=sin(n*TAU);
 let fade=1-smooth(D/.42),flash=hit*hit*.71+(D>=0&&b?.46:0);if(b)glow(x,y-137,228,'#a457ff',.55*a);
 glow(x,y,sz*(b?.46:.52),'#050522',.77*a,sz*(b?.08:.125),'source-over');
 at(x,y,0,a);
 const dead=D>=0;
 if(b){
 const f=[0,1,2,3,4,5,6,5,4,3,7,8][floor(age*10)%12];
 let hover=sin(age*TAU)*16;
 for(let i=0;i<11;i++){let v=frac(i*.571+U*.76);at(128*sin(i*4.45+U*.56),-146+v*164,v*PI,sin(v*PI));glint(0,0,5+3*v,'#ffdfa1',i);pop()}
 sprite(k,f,hit*6*sin(d*54),-7+hover-17*hit-max(0,D)*87,sz,false,flash,.032*sin(3*age)+.04*hit);
 }else{
 const wet=k==='tide',fox=k==='run',dir=x<360?1:-1;
 let lift=wet?7+6*s:(fox?9:4)*abs(s);
 let shove=sin(PI*clamp(d/.24))*10*force;
 if(!dead&&y<1024&&!wet){let ph=frac(2*n);at(dir*(n<.5?-13:13),-5-8*ph,.24,clamp(1-ph)*.41);
 oval(-7,0,5+ph*15,3+6*ph,'#eedeb1');oval(8,-5,1+ph*8,2+4*ph,'#edd7c5');pop()}
 let frame=floor(n*12)%12,skin=k;
 if(y>1024&&A[k+'atk']){skin+='atk'; frame=floor(frac(age*.96+id)*12)}
 let off=dead?min(1,D/.31):0;
 let qx=-dir*(lift*.16+off*off*35), qy=-lift-shove-off*61+off*off*48;
 sprite(skin,frame,qx,qy,sz*(1-.55*off**2),fox?dir===1:dir===1,flash,dir*(s*(wet?.046:.082)+shove*.011+off*.88));
 }
 pop();
 if(D>=0){const k=latest?.k??2;let h=b?135:42;
 spray(x,y-h,D,k,b?40:12,b?228:69,id,b?.86:.39,.72);
 if(!b){at(x,y-37,0,clamp(1-D/.38));add();oval(0,0,43*ease(D/.36),27*ease(D/.36),pale[k],2.6*(1-clamp(D/.37))+.2);pop()}
 }
}
