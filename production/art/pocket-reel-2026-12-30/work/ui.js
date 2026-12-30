const portraits=[[10,159],[369,167],[545,170],[192,156],[735,149]];
function pic(x,y,w,h,X,Y,W,H){c.drawImage(ui,x,y,w,h,X,Y,W,H)}
function bust(k,x,y,w){let [lx,lw]=portraits[k];pic(lx,778,lw,196,x-w*.5,y-w*98/lw,w,w*196/lw)}
function bevel(x,y,w,h,cols,border='#e9b768'){
 let a=w*.5,b=h*.5,r=min(14,h*.31);
 at(x,y);const shape=s=>[[-a+s,0],[-a+r+s,-b+s],[a-r-s,-b+s],[a-s,0],[a-r-s,b-s],[-a+r+s,b-s]];
 line(shape(-2),'#110e20');line(shape(0),border);line(shape(2.2),gradient(0,-b,0,b,cols));pop()
}
function metal(x,y,w,col='#ffd789',mirror=false){
 at(x,y);if(mirror)c.scale(-1,1);
 let p=[[0,0],[19,0],[28,-5],[w-8,0],[28,2],[21,4]];
 line(p,col);line([[7,5],[19,6],[13,11]],col);
 glint(w-3,0,5,col);pop()
}
const outline='#171732';
function label(s,x,y,size=24,fill='#fff5d5',font='Microsoft YaHei'){
 glyph(s,x,y+2,size,'#131127','#131127',5,font);glyph(s,x,y,size,fill,'#2d213e',2.8,font)
}
function coin(x,y,s){
 at(x,y,0,1,s);glow(0,0,39,'#ffb428',.42);
 pic(0,1330,67,70,-27,-28,54,56);pop()
}
function medallion(x,y,r,k){
 at(x,y);
 oval(0,3,r+3,r+3,'#090d26');oval(0,0,r+2,r+2,gradient(0,-r,0,r,['#ffffcd','#af7337','#f1c16c']));
 oval(0,0,r-.7,r-.7,gradient(0,-r,0,r,['#101734','#253c52','#476568']));
 if(k>=0){c.beginPath();c.arc(0,0,r-1,0,TAU);c.clip();glow(0,2,r*1.5,base[k]);bust(k,0,r*.74,r*2.35)}
 pop()
}
function header(){
 let time=235+floor(U),v=String(time%60).padStart(2,'0');
 rect(0,0,720,185,gradient(0,0,0,185,['#090d27cc','#0b102458','#0b102400']));
 at(0,1);metal(178,47,46,'#ffd898',true);metal(542,47,46);
 label('第 4 关  ·  潮膜来袭',360,45,34,'#ffedb0','KaiTi');
 const bossOn=smooth((U-23.03)/.45);
 if(bossOn<1){
 at(360,91,0,1-bossOn);label('第 5 / 5 波',-74,0,23);
 for(let i=0;i<5;i++){
 let x=8+i*29;if(i<4)rect(x,0,30,3,'#ffdb7c');at(x,0,PI/4,1,i===4?1.35:1);rect(-8,-8,16,16,'#472332',2);rect(-6,-6,12,12,'#ffcc48',1);rect(-4,-4,6,6,'#fff5bb',1);pop();
 }pop()}
 if(bossOn){at(360,96,0,bossOn*(1-smooth((U-42.7)/.44)));bevel(0,0,365,25,['#34112e','#450d2b']);
 const current=boss.max-boss.hits.filter(h=>U>=h.at).reduce((v,h)=>v+h.num,0),lag=boss.max-boss.hits.filter(h=>U>=h.at+.31).reduce((v,h)=>v+h.num,0);
 rect(-173,-7,346*lag/boss.max,14,'#fff4a2',4);
 rect(-173,-7,346*current/boss.max,14,gradient(0,-7,0,7,['#ffb775','#fc4b44','#bb194b']),4);
 for(let j=1;j<10;j++)rect(-173+34.6*j,-7,1.4,15,'#47132577');label('风暴',0,0,22);
 pop()}
 medallion(59,57,32,-1);
 for(let s of [-1,1])rect(54+s*8,44,9,26,'#fff0bb',2);
 label(floor(time/60)+':'+v,59,109,21,'#fff6d8','Arial');
 medallion(661,57,32,-1);for(let j=0;j<3;j++)rect(645+j*12,69-[17,29,23][j],8,[17,29,23][j],'#ffeabb',2);
 for(let [start,kind,period,y] of [[19.5,2,14.4,318],[1.80,3,12,217]]){
 if(U<=start)continue;let a=smooth((U-start)/.23);let e=(U-start)%period;
 let vanish=max(smooth((U-42.7)/.44),...storms.map(q=>smooth((U-q)/.085)*(1-smooth((U-q-.95)/.18))));
 at(663+(1-a)*71+vanish*99,y,0,a*(1-vanish));glow(0,0,58,base[kind],.65);
 medallion(0,0,31,kind);
 oval(0,0,36,36,'#211327',6);
 oval(0,0,36,36,pale[kind],4,-PI/2,-PI/2+TAU*e/period);
 if(e<1){glow(0,0,53,base[kind],.65);glint(22,-25,19,'#fffccd',U)}
 else label(''+ceil(period-e),19,27,22,'#fffadf','Arial');
 pop()
 }pop()
}
function callout(a,k,title,first=true){
 let d=U-a;if(d<=0||d>1.15)return;
 let s=smooth(d/.13)*(1-smooth((d-(first?.70:.55))/.21));
 let right=k===3;
 let x=right?720:0;
 let sign=right?-1:1;
 at(x-sign*380*(1-s),first?352:314,0,s,first?.82:.65);
 if(right)c.scale(-1,1);
 const path0=[[-8,-121],[342,-95],[411,-67],[360,-58],[383,-36],[323,-32],[362,-6],[298,9],[347,24],[307,25],[322,44],[139,82],[172,87],[-5,119]];
 line(path0,gradient(0,0,390,0,k===2?['#30102d','#932219','#fe8413bf']:['#1c1031','#542198','#743dff8e']));
 line([[-5,-122],[295,-99],[403,-73],[240,-91],[-4,-113]],'#ffce69');
 line([[-7,122],[164,84],[328,44],[184,88],[0,125]],'#ffe190');
 for(let j=0;j<25;j++){let u=frac(rand(j)+d*1.25);let y=(rand(j+7)-.5)*215;glint(394*u-40,y,4+4*sin(u*PI),pale[k],.12,2.1)}
 glow(93,-42,165,base[k],.92);
 at(0,0);c.beginPath();c.moveTo(-50,-225);c.lineTo(400,-225);c.lineTo(390,25);c.lineTo(-35,125);c.clip();
 if(right){c.translate(199,0);c.scale(-1,1)}bust(k,91+18*d,-8,215);pop();
 at(246,10,-.09);
 if(right)c.scale(-1,1);
 glyph(title,0,3,49,'#401525','#28122d',9,'KaiTi');glyph(title,0,0,49,gradient(0,-24,0,21,['#ffffd2','#ffeb98','#ffa341']),'#681b1c',2,'KaiTi');
 glint(85,-27,18,'#fffad4',d*2);pop();pop()
}
function endBanner(){
 let d=U-43.45;if(d<=0)return;
 let p=ease(d/.33);at(360,537,0,p,1+.25*(1-p));
 rect(-389,-150,778,361,gradient(0,-150,0,211,['#10142c00','#0e1026bb','#10142c00']));
 glow(0,-14,342,'#ffb23f',.64,149);
 for(let dir of [-1,1]){
 at(0,0);c.scale(dir,1);
 for(let j=0;j<5;j++){let r=j*19;
 line([[62,47],[180+r,2-j*10],[289+r,-53+j*9],[242+r,-8+j*10],[190,26+j*6],[53,44]],gradient(50,0,320,0,['#d36922','#ffbd44','#fff1a3','#ffce5900']))}
 pop()
 }
 bevel(0,11,515,114,['#623527','#30172c','#592931']);
 line([[-270,-16],[-177,-57],[-79,-58],[-39,-45],[-191,-45]],'#ffcd64');
 line([[270,-16],[177,-57],[79,-58],[39,-45],[191,-45]],'#ffcd64');
 for(let j=-1;j<2;j++){let a=ease((d-.08-(j+1)*.095)/.22);let x=68*j,y=j===0?-94:-73;at(x,y,0,a,a*(j?1:1.35));glow(0,0,66,'#ffa51b');star5(0,0,35,'#b86823');star5(0,-4,32,'#ffca3f');star5(0,-6,26,'#ffeb77');glint(-13,-17,12,'#ffffed');pop()}
 glyph('守 护 成 功',0,14,67,gradient(0,-30,0,51,['#fffff1','#ffe599','#ee942c']),'#3e1421',5,'KaiTi');
 for(let j=0;j<22;j++){let q=frac(d*.57+j*.65);glint((rand(j*31)*2-1)*322,113-238*q,10*sin(q*PI),'#ffed99',j+q*.25)}
 pop()
}
