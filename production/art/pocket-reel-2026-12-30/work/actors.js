// Independently painted miniatures. The second row contains the anticipation/release drawings.
// Coordinates exclude neighbouring silhouettes. The pilot is strictly an offline film.
const cel=[
 [[26,74,334,317],[377,71,323,320],[716,71,325,319],[1061,72,327,319],[1407,62,347,330]],
 [[19,487,337,324],[376,484,327,327],[713,486,338,326],[1060,485,346,327],[1408,476,355,336]]
];
const heads=[[[213,278],[562,272],[888,269],[1244,281],[1589,276]],[[218,694],[563,681],[902,691],[1246,694],[1592,690]]];
const bundles=[[],[]];
const faceReady=picture('five.png').then(im=>{
 for(let pose=0;pose<2;pose++)for(let k=0;k<5;k++){
 const [x,y,w,h]=cel[pose][k],a=document.createElement('canvas');
 if(x<0||x+w>im.width||y<0||y+h>im.height)throw Error('Incomplete actor cel '+k);
 a.width=w;a.height=h;
 const g=a.getContext('2d');g.drawImage(im,x,y,w,h,0,0,w,h);
 const b=document.createElement('canvas');b.width=w;b.height=h;
 const l=b.getContext('2d');l.drawImage(a,0,0);l.globalCompositeOperation='source-in';l.fillStyle='#fff8cc';l.fillRect(0,0,w,h);
 bundles[pose][k]={a,b,w,h,foot:h-5,axis:[.526,.537,.54,.511,.52][k]*w,scale:[.19,.19,.19,.19,.186][k]}
 }
});
function person(h,k,x,y,sz,d,big,seed){
 const pose=+(d>=-.125&&d<.235);
 const {a,b,w,foot,axis,scale}=bundles[pose][k],wave=U*2.55+seed*1.802;
 const lift=smooth((d+.37)/.21)*(1-smooth((d+.16)/.135)),out=smooth((d+.136)/.114)*(1-smooth((d-.04)/.24));
 const spring=(big?6.5:3.6)*out-1.9*lift-.83*sin(wave);
 const spin=.024*sin(wave*.91)+(k===1?-1:1)*(.056*lift-.054*out);
 at(x,y-spring,spin,1,scale*sz);
 c.drawImage(a,-axis,-foot);
 if(d>=0&&d<.11){c.globalAlpha*=.13*(1-d/.11);c.drawImage(b,-axis,-foot)}
 pop();
 if(sin(wave*1.1)>.81&&d>1){
 const side=k===1?-1:1;
 glint(x+side*[22,16,24,12,21][k],y-[51,43,50,54,46][k],4*clamp((sin(wave*1.1)-.81)/.19),'#fff9cc',.11)
 }
}
function tile(x,y,i,empty){
 at(x,y-25);
 const width=43,height=34;
 const edge=(d)=>[[-width+d,-height+7],[-width+8,-height+d],[width-8,-height+d],[width-d,-height+7],[width-d,height-6],[width-7,height-d],[-width+7,height-d],[-width+d,height-6]];
 at(0,2.5);line(edge(0),'#0b1729');pop();
 line(edge(0),gradient(0,-34,0,34,empty?['#59788c','#132f42','#66829a']:['#a7adad','#5b7189','#a28a67']));
 line(edge(1.8),gradient(0,-34,0,34,empty?['#16273c','#1c3141','#162b42']:['#243851','#39546a','#516579']));
 line(edge(4),gradient(0,-30,0,30,['#10193122','#15213e22','#10253c77']));
 line([[-32,30],[21,30],[33,29]],'#a0a99766',1.05);
 if(empty){
  c.setLineDash([5,4]);c.strokeStyle='#92afc4';c.lineWidth=1.8;c.beginPath();c.roundRect(-38,-29,76,58,6);c.stroke();
  c.setLineDash([]);glow(0,0,36,'#45dbf9',.2);rect(-11,-2,22,4,'#ccfafc',2);rect(-2,-11,4,22,'#ccfafc',2)
 }else{
  glow(-1,18,42,'#051531',.83,13,'source-over');oval(-1,22,28,6,'#111d3399')
 }
 pop()
}
function tray(){
 rect(0,1141,720,165,gradient(0,1140,0,1306,['#0b1526','#223a52','#152d41','#102233']));
 for(let x of [11,709]){
  rect(x-2,1145,4,155,'#4c5d70');rect(x-1,1145,2,155,'#aa8651');
  for(let y of [1150,1222,1295])glint(x,y,8,'#fbd889')
 }
 for(let h of heroes)tile(h.x,h.y,h.i,!demo.occupant(h.i,U))
}
function status(){
 const state=demo.ledger(U);
 state.hp=2925-[30.8,31.3,31.8].filter(t=>U>=t).length*25;
 state.maxHp=3000;
 drawStatus(c,T,state,ui);
 for(let start of [3.2,11.6]){
 const dt=U-start;if(dt<0||dt>.59)continue;
 const xx=u=>620-68*u+32*sin(u*PI),yy=u=>1066+189*u;
 const u=smooth(dt/.48);
 at(0,0,0,(1-smooth((dt-.44)/.14)));
 for(let j=0;j<14;j++){let a=clamp(u-j*.033);glow(xx(a),yy(a),21,'#ffbc2b',.26*(1-j/14))}
 glow(xx(u),yy(u),41,'#ffce33',.87);glint(xx(u),yy(u),19,'#fff9ba',dt*3);pop();
 }
}
function handCharge(h,k,d,big,amt){
 let e=big?.56:.34;let u=clamp((d+e)/e),p=clamp(1-d/.23);
 if(d< -e||p<=0)return;
 let x=h.sx+(u-1)*5,y=h.sy+(u-1)*-9;
 let a=u*p,r=(big?23:12)*a;
 glow(x,y,2.08*r,base[k],.68*a);
 if(a>.18){glow(x,y,r*.84,pale[k],.9*a);glint(x,y,r*.86,'#fffde6',.34+u*.54)}
 if(d<0)for(let j=0;j<(big?9:4);j++){
 let ang=TAU*j/(big?9:4)+4*u;
 glint(x+cos(ang)*(1-u)*30,y+sin(ang)*(1-u)*23,3*u,pale[k],ang)
 }
 if(big){field(h.sx-19,h.sy+21,34,k,3*U,a);spray(x,y,d,k,10,36,6,.27)}
}

function party(){
 const m=demo.ledger(U);
 const drag=U>=7.76&&U<8.58;
 const picking=smooth((U-7.08)/.22)*(1-smooth((U-8.54)/.27));
 let lit=clamp(1-(U-8.58)/1.06);
 for(const h of heroes){
 let {i,x,y}=h,p=demo.occupant(i,U);
 if(!p)continue;
 let {k,level}=p,selected=i===12||i===3;
 let morph=i===3&&U>=8.58&&U<9.62;
 let spawn=i===12?U-(U>=11.6?11.6:3.2):10;
 if(picking&&selected){
 at(x,y-25,0,picking);
 glow(0,0,71,'#ffcb4c',.46);c.strokeStyle='#ffe084';c.lineWidth=3;c.beginPath();c.roundRect(-45,-36,90,72,10);c.stroke();
 c.lineWidth=1.5;c.strokeStyle='#fffdd3';c.beginPath();c.roundRect(-41,-32,82,64,8);c.stroke();
 for(let j=0;j<4;j++)glint((j%2?42:-42),(j<2?-32:32),8+3*cos(U*7+j),'#fff8b1',.19)
 pop()
 }
 if(i===12&&drag)continue;
 let q=h.casts.find(z=>z.k===k&&U>z.at-(z.big?.56:.41)&&U<z.at+.4);
 const d=q?U-q.at:3;
 const just=clamp((spawn-.31)/.33);
 let light=q?sin(PI*clamp((d+.4)/.8)):0;
 let f=1-(selected?0:.61)*picking;
 at(0,0,0,f);
 if(spawn<1.1){
 const r=sin(PI*clamp((spawn-.06)/1.03));glow(x,y-28,64,base[k],r*.82);field(x,y-6,43,k,U*4,r);
 if(spawn>.45){spray(x,y-36,spawn-.45,k,14,72,i,.57);shock(x,y-3,spawn-.45,.52,49,k)}
 }
 if(morph){
 let u=U-8.58;
 glow(x,y-27,82,'#ffaa25',.95*lit);
 shock(x,y-8,u,.59,58,2);spray(x,y-25,u,2,26,94,384,.68)
 }
 if(light>.04){glow(x,y-30,47,base[k],light*.45);oval(x,y-6,38,9,pale[k],2,-PI/2,-PI/2+light*TAU)}
 glow(x,y-6,32,'#0a0d21',.86,8,'source-over');
 if(just>0){
 let arrive=ease(just),after=sin(clamp((spawn-.43)/.32)*PI),accent=morph?sin(PI*clamp((U-8.58)/.4)):0;
 at(0,0,0,arrive);
 person(h,k,x,y-(1-arrive)*35-4*accent,(.68+.32*arrive+.09*after+.08*accent),d,q?.big,i);
 if(q)handCharge(q,k,d,q.big,light);
 if(morph){glint(x+19,y-55,11*lit,'#ffea80',U*4);glint(x-26,y-37,8*lit,'#fff4cb',U*2)}
 drawRank(c,x+24,y+1,level,morph?lit:after*.62);pop()
 }
 pop()
 }
 drawRail(c,T,m,ui);
 if(U>6.85&&U<8.76){
 let f=smooth((U-6.85)/.27)*(1-smooth((U-8.55)/.21));
 let p=smooth((U-7.76)/.82);
 let x=mix(552,360,p),y=mix(1285,1207,p)-31*sin(PI*p);
 if(drag){at(0,0,0,.88);add();for(let j=0;j<23;j++){let q=clamp(p-j*.018),a=mix(552,360,q),b=mix(1285,1207,q)-31*sin(PI*q);glint(a,b-30,7-j/4,'#ffe082',.31)}pop();
 glow(x,y-31,52,'#ffcb42',.58);person(heroes[12],2,x,y,1.065,3,false,12)
 }
 at(x+43,y-16,0,f);oval(0,0,12,12,'#212746b8');oval(0,0,9.4,9.4,'#ffffffe0');oval(0,0,15+2*sin(U*7),15+2*sin(U*7),'#ffffffe0',2);pop()
 }
 if(U>8.58&&U<10.44){
 let t=U-8.58;
 at(360,981-24*ease(t/.8),0,smooth(t/.15)*(1-smooth((t-1.21)/.55)));
 bevel(0,0,264,53,['#732d28','#3b1524','#291529']);
 label('火神升至 2 星',0,0,27,'#ffed9e');glint(-120,0,16,'#ffe978',.21);glint(120,0,16,'#ffe978',.21);pop()
 }
}
