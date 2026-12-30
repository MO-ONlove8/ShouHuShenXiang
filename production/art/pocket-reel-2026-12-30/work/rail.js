// Presentation-only overlay. Coordinates match the 720 x 1440 film; all clocks are in seconds.
(() => {
  const tau=Math.PI*2;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const out=x=>1-(1-clamp(x))**3;
  const down=d=>Math.sin(Math.PI*clamp((d+.05)/.135));
  const taps=[[3.2,305],[11.6,330]];
  // play_ui.json UVs, including the common padding in daily-item cells.
  const uv={
    rampart:[2,2,812,104],shield:[2,110,68,68],idol:[162,110,128,128],
    star:[294,110,128,128],item_007:[2,1334,64,64],summon:[70,1334,60,60],
    daily_A01:[194,494,88,88],daily_A03:[378,494,88,88]
  };
  function pic(c,ui,key,x,y,w,h=w){
    c.drawImage(ui,...uv[key],x-w/2,y-h/2,w,h);
  }
  function grad(c,y,h,...colors){
    const g=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((k,i)=>g.addColorStop(i/(colors.length-1),k));return g;
  }
  function paint(c,fill,edge,weight){
    if(fill){c.fillStyle=fill;c.fill()}
    if(edge){c.strokeStyle=edge;c.lineWidth=weight||1;c.stroke()}
  }
  function box(c,x,y,w,h,r,fill,edge,weight){
    c.beginPath();c.roundRect(x,y,w,h,Math.min(w/2,r));paint(c,fill,edge,weight);
  }
  function disc(c,x,y,r,fill,edge,weight){
    c.beginPath();c.arc(x,y,r,0,tau);paint(c,fill,edge,weight);
  }
  function glow(c,x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
  }
  function glint(c,x,y,r){
    c.save();c.translate(x,y);c.scale(r,r);
    c.fillStyle='#fffbd8';
    c.fill(new Path2D('M0 -1 Q.12 -.1 .9 0 Q.12 .1 0 1 Q-.12 .1 -.9 0 Q-.12 -.1 0 -1Z'));
    c.restore();
  }
  function word(c,value,x,y,sz,ink,stroke,weight,w){
    c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
    c.font='900 '+sz+'px Arial,"Microsoft YaHei",sans-serif';
    c.lineWidth=weight;c.strokeStyle=stroke;c.fillStyle=ink;
    c.strokeText(String(value),x,y,w);c.fillText(String(value),x,y,w);
  }
  function clip(c,y,h){c.save();c.beginPath();c.rect(0,y,720,h);c.clip()}
  function tap(c,d,x,y){
    if(d<-.38||d>.28)return;
    const q=clamp((d+.38)/.38),p=out(d/.28);
    c.save();c.translate(x+11*(1-q)**2,y+11*(1-q)**2);
    c.globalAlpha*=out((d+.38)/.08)*(1-clamp((d-.1)/.18));
    const r=16+3*(1-q)-down(d)*3;
    glow(c,0,0,40,'#fffadebe');
    for(const s of [19+24*q+12*p, d>0?10+43*p:0]){
      if(!s)continue;
      disc(c,0,0,s,null,'#10162e66',5);
      disc(c,0,0,s,null,'#ffffffca',2.6);
    }
    c.globalAlpha*=1-out((d-.04)/.11);
    disc(c,0,1,r+4,'#182239ad');disc(c,0,0,r+2,null,'#fff',2);
    disc(c,0,0,r-1,'#fff');
    c.restore();
  }
  function slot(c,ui,x,key){
    c.save();c.translate(x,1367);
    const brass=grad(c,-43,86,'#fff4bf','#daaa5e','#88512d','#ffdf86');
    disc(c,0,4,44,'#090e1e');
    disc(c,0,0,44,brass,'#0b1025',2);
    disc(c,0,0,41,grad(c,-40,80,'#76bcce','#355671','#172937','#334d67'));
    disc(c,0,1,36,grad(c,-36,72,'#0e2036','#1d4359','#337980'),'#0d1f36',2);
    glow(c,0,0,38,'#baffdfa8');
    for(let n=0;n<4;n++){
      c.rotate(tau/4);
      c.fillStyle='#fee9a8';c.fill(new Path2D('M-5 -42 L0 -46 L5 -42 L0 -38Z'));
    }
    pic(c,ui,key,0,1,66);c.restore();
  }
  function idol(c,ui,t,pending){
    const p=down(t-19.5),wave=.5+.5*Math.sin(t*4);
    c.save();c.translate(360,1366+4*p);c.scale(1-.09*p,1-.09*p);
    glow(c,0,0,85,pending?'#ffaf3abc':'#ffb92c47');
    c.save();c.translate(0,51);c.scale(1,.19);
    disc(c,0,0,68,'#0e132e','#c49155',5);
    disc(c,0,0,60,'#284762','#7bd9f1',3);
    disc(c,0,0,49,'#fcc25a66','#ffe9a2',2);
    c.restore();
    if(pending){
      disc(c,0,-3,53+wave*3,null,'#ffcf7590',1.4);
      for(let j=0;j<9;j++){
        const k=(j*.37+t*.52)%1;
        const x=(38+12*Math.sin(7*j))*(j%2?-1:1);
        glint(c,x,44-k*91,(5+j%4)*Math.sin(Math.PI*k));
      }
    }
    pic(c,ui,'idol',0,-3+1.65*Math.sin(t*3),116);
    if(pending>0){
      disc(c,43,-36,20,'#5d2323');
      disc(c,43,-38,19,grad(c,-57,38,'#ff7845','#f3321b','#ad0b21'),'#ffd783',2.8);
      word(c,pending,43,-36,24,'#fffbdc','#8f1920',2,27);
    }
    c.restore();
  }
  window.drawRail=function(c,t,state,ui){
    clip(c,1300,140);
    c.fillStyle=grad(c,1300,140,'#1a2d4b22','#111f40a8','#0a142ecc','#070d20f0');
    c.fillRect(0,1300,720,140);
    for(let dir of [1,-1]){
      c.save();c.translate(360,1300);c.scale(dir,1);
      const brass=c.createLinearGradient(0,0,360,0);
      ['#f6cf76','#d6b47b','#79553b','#e6bc75','#906646'].forEach((v,i)=>brass.addColorStop(i/4,v));
      const plate=new Path2D('M0 24 L53 24 L82 6 H326 Q348 6 362 28 V144 H0');
      c.fillStyle=grad(c,6,131,'#364665ae','#122342ab','#0b142460');
      c.fill(plate);c.strokeStyle='#11172e';c.lineWidth=5;c.stroke(plate);
      c.strokeStyle=brass;c.lineWidth=1.8;c.stroke(plate);
      c.strokeStyle='#fff2a64c';c.lineWidth=1;
      c.stroke(new Path2D('M60 26 L84 11 H323 Q346 11 365 40'));
      c.fillStyle=brass;
      c.fill(new Path2D('M61 68 L87 64 L126 67 L87 71 Z M69 68 L78 61 L86 68 L78 75 Z M269 67 L319 64 L341 67 L319 70Z'));
      glint(c,78,68,6);glint(c,319,67,5);
      c.restore();
    }
    slot(c,ui,144,'daily_A01');slot(c,ui,576,'daily_A03');
    idol(c,ui,t,state.pending);
    tap(c,t-19.5,360,1391);
    c.restore();
  };
  function addButton(c,ui,state,age){
    const p=down(age);
    c.save();c.translate(620,1064+4*p);c.scale(1-.062*p,1-.062*p);
    const active=!state.full;
    box(c,-72,-26,144,62,17,active?'#8b4b21':'#1a3043','#111733',3);
    box(c,-72,-31,144,61,16,
      active?grad(c,-30,61,'#fff5aa','#ffdc61','#ffbd37','#f79021'):
             grad(c,-30,61,'#697f95','#42526d','#303d52'),
      active?'#fcdc92':'#9caaaf',2);
    box(c,-68,-27,136,53,13,null,active?'#fff6b590':'#c9d1e354',1.5);
    if(active){
      pic(c,ui,'summon',-39,0,43);
      word(c,state.cost,21,2,32,'#693015','#fff1ab',1.8,76);
    }else word(c,'满员',0,0,28,'#f7f2db','#17253d',3,113);
    c.restore();
  }
  window.drawStatus=function(c,t,s,ui){
    clip(c,1012,132);
    const [at,cost]=taps[t<7?0:1],age=t-at;
    const progress=clamp(s.hp/(s.maxHp||3000));
    c.fillStyle=grad(c,1012,126,'#13193b00','#15234747','#0b183685','#08112c96');
    c.fillRect(0,1012,720,132);
    pic(c,ui,'rampart',360,1123,720,42);
    box(c,27,1018,133,37,18.5,'#0a1b2ee8','#9d8248',1.7);
    glow(c,49,1036,30,'#ffad3977');
    pic(c,ui,'item_007',49,1036,39);
    word(c,s.gold,109,1038,27,'#fff4ca','#0c122b',3,82);
    if(age>=0&&age<.78){
      c.save();c.globalAlpha*=out(age/.09)*(1-clamp((age-.46)/.32));
      word(c,'−'+cost,211,1050-19*out(age/.67),26,'#ffca79','#4a1a21',4,86);
      c.restore();
    }
    box(c,386,1019,122,34,17,'#0c2035de','#afa06c',1.4);
    c.save();c.translate(408,1036);c.fillStyle='#f7df9d';
    disc(c,0,-6,5,'#f7df9d');
    box(c,-9,1,18,9,4,'#f7df9d');c.restore();
    word(c,s.count+'/14',462,1038,24,s.full?'#ffdc81':'#fff5df','#101631',2,78);
    box(c,41,1067,362,27,13.5,'#0b182b','#849897',1.5);
    if(progress>0)box(c,46,1072,352*progress,17,8.5,
      progress>.3?grad(c,1071,18,'#cdff92','#8bde55','#41ac53'):
      grad(c,1071,18,'#ffba79','#ff6457','#e13835'));
    pic(c,ui,'shield',46,1080,45);
    word(c,s.hp,462,1082,28,'#fffdf1','#0e1d2c',5,103);
    addButton(c,ui,s,age);
    tap(c,age,586,1087);
    c.restore();
  };
  window.drawRank=function(c,x,y,rank,accent=0){
    const a=clamp(accent);
    c.save();c.translate(x,y);c.scale(1+.12*a,1+.12*a);c.lineJoin='round';
    if(a){c.save();c.globalAlpha*=a;glow(c,0,0,31,'#ffc23ae6');c.restore()}
    c.save();c.translate(-8,0);c.rotate(-.1);
    const star=new Path2D('M0 -10 L3 -3.8 L10 -3 L4.8 1.9 L6.5 9 L0 5.4 L-6.5 9 L-4.8 1.9 L-10 -3 L-3 -3.8Z');
    c.lineWidth=3;c.strokeStyle='#42212a';c.stroke(star);
    c.fillStyle=grad(c,-10,19,'#fffbae','#ffda3d','#ff870e');c.fill(star);
    c.lineWidth=1;c.strokeStyle='#ffe886';c.stroke(star);
    c.fillStyle='#fffcc3';c.fill(new Path2D('M0 -8 V.5 L-7 -2.4 L-2.4 -3Z'));
    c.restore();
    word(c,rank,10,1,20,'#fffbe8','#15152a',3.6,14);
    if(a)glint(c,-14,-7,10*a);
    c.restore();
  };
})();
