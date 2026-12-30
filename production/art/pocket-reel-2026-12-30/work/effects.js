// Elemental light paths. Draw sweeping profiles in local motion space.
function tail(points,w,fill,profile=x=>Math.sqrt(x)){
 if(points.length<2)return;
 const edge=[],other=[];
 for(let i=0;i<points.length;i++){
 let [x,y]=points[i],[X,Y]=points[max(0,i-1)],[xx,yy]=points[min(i+1,points.length-1)];
 let theta=atan2(yy-Y,xx-X),size=w*profile(i/(points.length-1));
 edge.push([x-sin(theta)*size,y+cos(theta)*size]);other.push([x+sin(theta)*size,y-cos(theta)*size]);
 }
 line(edge.concat(other.reverse()),fill)
}
const arcOf=(r,h,a,b,n=24)=>Array.from({length:n+1},(_,i)=>[r*cos(mix(a,b,i/n)),h*sin(mix(a,b,i/n))]);
function shock(x,y,t,duration,r,k){
 let p=t/duration;if(p<0||p>1)return;
 at(x,y,0,(1-p)**1.6);c.scale(1,.47);add();
 let u=ease(p),s=r*(.19+.81*u);
 oval(0,0,s,s,pale[k],3+8*(1-u));
 for(let i=0;i<6;i++){let ang=TAU/6*i+p;tail(arcOf(s*.88,s*.88,ang,ang+.74),7*(1-u)+.5,base[k])}
 pop()
}
function zline(a,b,x,y,seed,w,alpha){
 let dx=x-a,dy=y-b,d=hypot(dx,dy)||1,steps=ceil(d/15),p=[[a,b]];
 for(let j=1;j<steps;j++){
 let t=j/steps,u=(rand(seed*119+j)-.5)*13+(rand(seed+floor(j*.22))-.5)*d*.058;
 p.push([mix(a,x,t)+u*dy/d,mix(b,y,t)-u*dx/d])
 }
 p.push([x,y]); at(0,0,0,alpha);add();line(p,'#5316e951',w*5);line(p,'#752dfb90',w*2.4);line(p,'#db86ff',w*1.16);line(p,'#fffffc',w*.55);
 for(let j=3;j<steps;j+=7){let [u,v]=p[j],sgn=j%2?1:-1;
 line([[u,v],[u+dx/d*13+sgn*8,v+dy/d*10],[u+sgn*6+dx/d*15,v+dy/d*20],[u+sgn*26+dx/d*28,v+dy/d*49]],'#d093ff99',w*.31)}
 pop()
}
function projectile(q){
 let d=U-q.at,span=q.end-q.at,k=q.k,p=d/span;if(p<0||U-q.end>(k===3?.19:.03))return;
 let curve=(q.x-q.sx)*.086+((k%2)?-1:1)*24;
 let point=u=>[mix(q.sx,q.x,u)+sin(PI*u)*curve,mix(q.sy,q.y,u)-sin(PI*u)*(k===1?54:0)];
 let [x,y]=point(clamp(p));
 if(k===3){let u=1-clamp((d-span)/.19);zline(q.sx,q.sy,x,y,q.id+floor(27*d),q.chain?2.6:3.9,u);glow(x,y,51,'#9e5aff',u);glint(x,y,16*u,'white',.46);return}
 if(p>1)return;
 let a=atan2(y-point(p-.03)[1],x-point(p-.03)[0]);
 let pts=Array.from({length:14},(_,j)=>point(max(0,p-(1-j/13)*min(1,.145/span))));
 at();add();
 let size=q.crit?.86:.65;if(q.end===42.45)size=1.53;tail(pts,16*size,base[k]+'64',t=>t);tail(pts,7*size,base[k]);tail(pts,3*size,pale[k]);
 if(q.end===42.45){
 for(let s of [-1,1]){let twist=pts.map(([x,y],j)=>[x+s*42*sin(1.8*p*TAU+j*.37),y]);tail(twist,6,'#ff761b');tail(twist,3,'#ffec7d')}
 }
 for(let j=0;j<12;j++){
 let [ax,ay]=pts[j],rr=rand(j+q.at*190)*22;glint(ax+rr*sin(j*17),ay+rr*cos(j*16),1+rand(j)*j*.41,pale[k],a)
 }
 pop();glow(x,y,55*size,base[k],.72);
 at(x,y,a,1,size);
 if(k===0){
 for(let z=0;z<3;z++){
 let angle=-1.36+z*.18;at(0,0,angle);
 const ring=arcOf(36-z*5,40-z*3,-.36,2.96);tail(ring,8-z*2.2,z===0?'#13c289':z===1?'#88ffac':'#f5ffd0',v=>sin(v*PI));pop()}
 }else if(k===2){
 for(let j=0;j<14;j++){
 let l=rand(j+floor(U*34));let m=j%2?1:-1;
 let a=j%3===0?'#ff3311':j%3===1?'#ff8a0e':'#ffd42e';
 line([[7,0],[0,m*(10+l*8)],[-18,m*(2+l*12)],[-38-l*35,m*(20*sin(l*4))],[-20,m*2]],a)
 }
 oval(2,0,16,12,'#ffdd38');oval(5,-2,11,7,'#fffee1');glint(4,0,18,'#ffffd5',.48)
 }else if(k===4){
 line([[-40,0],[-2,-12],[23,0],[-8,13]],'#34a2f7');line([[-34,-2],[-2,-12],[23,0],[0,2]],'#affcff');line([[23,0],[-5,0],[-16,12]],'#fff');glint(9,-3,12,'#fff')
 }else{
 oval(0,0,17,15,'#097cf4');oval(3,-1,13,12,'#32e7ff');oval(6,-4,8,5,'#ebfeff');
 for(let j=0;j<3;j++){let a=U*12+j*TAU/3;tail(arcOf(22,22,a,a+1.6),2.8,'#d1ffff')}
 }
 pop()
}
function impact(h){
 let d=U-h.at;if(d<0||d>.52||h.special==='splash')return;
 let {x,y,k,id}=h,p=d/.4,superhit=!!h.special,scale=h.special==='fin'?2.4:h.special==='dragon'?1.15:superhit?.86:h.crit?.92:.68;
 if(h.special==='thunder'&&!h.show)return;
 if(d<.21){glow(x,y,87*scale,base[k],1-d/.21);glow(x,y,39*scale,pale[k],1-d/.21);
 at(x,y,.59*id,1-d/.21);add();glint(0,0,41*scale,'#fffada',0,1.55);glint(0,0,36*scale,pale[k],.66);pop()}
 if(k===2||k===4||k===1){
 const i=k===2?0:k===4?8:4;
 if(p<1){at(0,0,0,(1-smooth((p-.44)/.55))*(superhit?.83:.92));
 sprite('burst',i+min(3,floor(p*4)),x,y,scale*(i===0?132:107),false,0,0,true);pop()}
 }else if(p<1){
 at(x,y,.26+id,1-p);add();
 for(let j=0;j<3;j++)tail(arcOf(12+38*ease(p),8+23*ease(p),p*3+j*2,p*3+j*2+1.75),6*(1-p),pale[k]);pop()
 }
 spray(x,y,d,k,superhit?11:9,scale*78,id,.42)
}
// The labels share a reserved rectangle for the whole rise; all impacts are still drawn.
const labels=[];
for(const h of [...hits].sort((a,b)=>a.at-b.at||(b.id===boss.id?1:0)-(a.id===boss.id?1:0))){
 if(!h.show||h.special==='thunder'&&h.id!==boss.id&&h.num===54&&h.id%3===1)continue;
 let b=h.id===boss.id,side=h.x<360?-1:1;
 let w=b?118:h.special==='dragon'?98:h.crit?73:58;
 let life=h.special==='thunder'?.46:h.special==='dragon'?.51:.62;
 let ox=b?(h.special==='fin'?360:h.at%1<.55?495:225):h.x+side*19;
 let oy=b?h.y-(h.special==='fin'?142:99):h.y-41;
 let pos=null;
 for(const [dx,dy] of [[0,0],[-23,-32],[23,-40],[-24,32],[47,0],[-52,0],[12,-69]]){
 let x=clamp(ox+dx,w*.65+25,695-w*.65),y=clamp(oy+dy,199,925);
 if((x>578&&y<410)||labels.some(p=>h.at-p.at<p.life-.045&&abs(x-p.x)<(p.w+w)*.5&&abs(y-p.y+86*(h.at-p.at))<49))continue;
 pos={x,y,life,at:h.at,w};break
 }
 if(pos){h.label=pos;labels.push(pos)}
}
function scoring(h){
 let t=U-h.at;if(!h.label||t<.035||t>h.label.life)return;
 let b=h.id===boss.id,strong=!!h.special,large=strong||h.crit;
 let left=h.x<360?-1:1;
 let x=h.label.x, y=h.label.y-86*t;
 if(h.special==='dragon'&&h.id%3===1&&!b)return;
 let size=b&&large?54:strong?33:h.crit?29:24;
 let s=.68+.32*ease((t-.035)/.056)+.23*exp(-((t-.106)**2)/.00124);
 at(clamp(x,65,650),max(145,y),-.07,(1-smooth((t-h.label.life+.21)/.21))*smooth((t-.033)/.04),s);
 const co=large?['#fffef3','#fff48b','#ff8b17']:['#ffffff','#fffbef','#ffead5'];
 const grad=gradient(0,-size*.46,0,size*.35,co);
 const col=large?'#5a170f':'#251729';
 if(h.crit){let x1=-size*(.30*(''+h.num).length+.29);
 at(x1,0,.12);let p=[[0,-.44],[.23,-.42],[.06,-.06],[.24,-.06],[-.13,.49],[-.03,.1],[-.23,.1],[0,-.44]].map(([u,v])=>[u*size,v*size]);line(p,col,5);line(p,'#ffe432');pop()}
 c.transform(1,0,-.12,1,0,0);glyph(''+h.num,0,2,size,col,col,7,'Arial');glyph(''+h.num,0,0,size,grad,col,3,'Arial');pop();
}
function dragon(a){
 const p=U-a-.55;if(p<-.56||p>1.92)return;
 let start=heroes[3],x=360,y=1153;
 if(p<.12){
 let u=clamp((p+.55)/.54);
 let q=1-smooth(p/.12);
 glow(x,y,185,'#ff5c04',u*q);glow(x,y,65,'#ffeb32',u*q);
 at(x,y,0,u*q);add();
 for(let j=0;j<6;j++){let m=TAU*j/6+u*5;tail(arcOf(132-71*u,90-54*u,m,m+2.1),7+2*u,j%2?'#ff7316':'#ffd757')}
 for(let i=0;i<22;i++){let r=frac(u+rand(i))*141;glint(r*cos(i*4+u),r*.83*sin(i*4+u),5,'#ffcf48',u*5)}
 pop()}
 if(p<0)return;
 let cy=y-p*1218,dx=v=>x+sin(v*.013+a*4)*32*cos(v*.005+1)+sin(v*.0051)*12;
 let headX=dx(cy),fade=1-smooth((p-1.1)/.61);
 shock(360,1154,p,.51,178,2);
 // Ribbons of incandescent fire separate and twist behind the moving head.
 at(0,0,0,fade);add();
 let top=max(-115,cy),bottom=min(y+5,cy+790);
 if(bottom>top){
 for(let j=0;j<12;j++){
 let pts=[],phase=j*.82,s1=1+rand(j)*.8;
 for(let l=0;l<=68;l++){
 let Y=mix(bottom,top,l/68),dist=Y-cy;
 let wobble=sin(dist*.011+j*4.3-p*6)*(.14*dist+26)+sin(dist*.029+j+U*5)*7;
 pts.push([dx(Y)+wobble*(.25+rand(j)),Y])}
 tail(pts,15*s1,[ '#ff380930','#ff310264','#ff690966','#ffb90754'][j%4],t=>pow(t,.78)*(.75+.25*sin(t*31+phase)))
 }
 for(let i=0;i<55;i++){let d=frac(rand(i)-p*1.64)*790;
 let Y=cy+d;if(Y>y)continue;let X=dx(Y)+(rand(i*71)-.5)*(170+.26*d);at(X,Y,.33*sin(i),1-d/790);glint(0,0,11+rand(6*i)*24,i%2?'#ff6a05':'#ffd043',0,.2);pop()}
 }
 pop();
 for(let j=0;j<22;j++){
 let age=p-j*.044-.026,yy=y-(j+1)*48;
 if(age<0||age>.8)continue;
 glow(360,yy,230,'#f83601',.73*(1-age/.8),87);
 for(let side of [-1,1]){
 let xx=360+side*(88+63*rand(3*j+side)),v=(age+side*.024)/.58;
 if(v>=0&&v<1&&(j+side)%4===0){at(xx,yy-44*v,side*.36,(1-smooth(v))*.70);sprite('burst',min(3,floor(v*5)),0,0,105+v*124,side>0,0,0,true);pop()}
 spray(xx,yy,age,2,6,99,j+side,.51)
 }}
 let z=clamp(.55+p*2.9,0,1);
 if(cy>-265){
 glow(headX,cy+40,222,'#ff4d00',.97);glow(headX,cy,117,'#ffcf31',.72);
 at(headX,cy+105,.15*cos(cy*.011),z);
 sprite('dragon',floor(p*28)%12,0,0,300*z,false,0,0,true);
 for(let side of [-1,1]){at(0,0);c.scale(side,1);
 for(let j=0;j<3;j++){let f=rand(j+9);
 let pts=Array.from({length:22},(_,i)=>{let u=i/21;return [19+sin(u*PI)*(.62+.21*j)*160+cos(U*27+j)*21*(1-u),220-343*u+j*12]});
 tail(pts,13,'#ff4315cd',t=>sin(t*PI));tail(pts,6,'#ffe84d',t=>sin(t*PI));tail(pts,2.4,'#fffde1',t=>sin(t*PI))}
 pop()}
 pop()
 }
}
function dragonStain(a){
 let p=U-a-.55;if(p<.09||p>3.8)return;
 for(let i=0;i<27;i++){let d=p-.09-i*.033;if(d<0||d>2.5)continue;
 let yy=1068-i*39,xx=360+22*sin(i);
 let q=clamp(1-d/2.5);
 glow(xx,yy,151,'#2a1030',.48*q,77,'source-over');
 for(let j=0;j<3;j++){
 let x=xx+210*(rand(i*7+j*19)-.5);
 at(x,yy,.7*sin(j*31+i),q*.78);let m=rand(i*1051+j*2275);
 let crack=[[0,12+m*14],[4+m*8,3],[-1,-7],[m*17-1,-16-m*31]];
 line(crack,'#441428',4);add();line(crack,'#ff7117',1.5);glow(0,0,19,'#ff4d00',q);glint(7,1-57*d,3*q,'#ffba38',.24);pop()
 }
 }}
function bossMove(){
 if(U<23.00)return;
 let {x,y}=target(boss,U);
 let p=U-23.00;
 if(p<1.3){
 glow(x,y,265,'#664bff',1-p/1.3);shock(365,190,p,.9,299,3);
 }
 for(let j=0;j<3;j++){
 const t=30.1+j*.5,age=U-t,q=target(boss,t),X=[173,360,547][j];
 if(age<-.56||age>1.16)continue;
 if(age<.70){
 let s=clamp((age+.56)/.46);let rad=67+9*cos(U*27);
 at(X,1055,0,s);glow(0,0,112,'#ff2f18',.63,42);oval(0,0,rad,17,'#ff8056',4);oval(0,0,rad*(1-clamp(age/.7)),17*(1-clamp(age/.7)),'#ffdb79',2);pop()
 glow(x,y,75,'#ff5465',s);if(age<0)continue;
 let u=age/.70;let point=v=>[mix(q.x,X,v),mix(q.y,1055,v)-95*sin(v*PI)];
 let [xx,yy]=point(u);
 let pts=Array.from({length:14},(_,i)=>point(max(0,u-.28+.28*i/13)));
 at();add();tail(pts,18,'#ff1273');tail(pts,7,'#ffe5b4');pop();
 glow(xx,yy,65,'#ff2233',.85);oval(xx,yy,17,21,'#ff5c36');glint(xx,yy,23,'#fff4ad',.2);
 }else{
 let d=age-.7;impact({at:t+.7,x:X,y:1053,k:2,id:99,crit:true});
 at(X,996-80*d,0,1-d/.46);glyph('−25',0,0,32,'#ff9973','#511333',6,'Arial');pop()
 }
 }
}
function finale(){
 if(U>=41.52&&U<42.45){
 let u=clamp((U-41.52)/.47);
 let mt=1-smooth((U-41.96)/.28);
 glow(360,1157,155,'#f9530e',u*mt);
 for(let i=0;i<25;i++){
 let r=198*(1-frac(u*.82+rand(i))),a=i*TAU/25+U;
 at(360+r*cos(a),1157+r*.52*sin(a),a+PI/2,u*mt);
 glint(0,0,15,'#ffcf65',0,.3);pop()
 }
 }
 let p=U-42.45;if(p<0)return;
 const pos=target(boss,42.45),{x,y}=pos;
 let m=clamp(1-p/.8);
 if(p<1.05){
 shock(x,y,p,.76,402,2);glow(x,y,360,'#ffbc40',m);glow(x,y,184,'#fff6cb',m);
 for(let i=0;i<16;i++){
 let q=p-.018*i,r=rand(i)*140;if(q<0||q>.55)continue;
 let xx=x+r*cos(i*2.4),yy=y+r*sin(i*2.4);
 at(xx,yy,i,.9*(1-smooth((q-.29)/.26)));sprite('burst',min(3,floor(q*8)),0,0,130+220*q,false,0,0,true);pop()}
 spray(x,y,p,2,74,384,108,1.07,.14);spray(x,y,p,3,34,289,155,.64,.15);
 }
 if(p<2.48)for(let i=0;i<85;i++){
 let a=rand(i)*TAU,t=p*(.62+rand(i+4)),z=clamp(t/.68);
 let xx=x+(60+270*rand(i*80))*cos(a)*ease(z)+135*sin(t*3+i)*clamp(t-.56),yy=y+(212*sin(a)-194)*ease(z)+263*t*t;
 let g=8+11*rand(i+3);at(xx,yy,t*6+i,clamp(2.6-p));glow(0,0,28,'#ff9e22',.5);glint(0,0,g,'#ffdd54',0,abs(cos(i+t*5))+.18);glint(0,0,g*.59,'#fffed8');pop()
 }
}
