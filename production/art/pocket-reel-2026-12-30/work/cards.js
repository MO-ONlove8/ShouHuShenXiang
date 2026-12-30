// Frame-addressable overlay for the concept reel. All coordinates are in the 720x1440 camera.
(() => {
  const gods = {
    fire:[545,170,'火神','#731421','#e43816','#ffb12e'],
    thunder:[192,156,'雷神','#341368','#7a3ad1','#ec99ff'],
    wind:[10,159,'风神','#114654','#128b81','#96ed99'],
    ice:[735,149,'冰神','#162e73','#3488d8','#b6ffff']
  };
  const offers = [
    [['wind','风神强化','攻击力','+30%'],['fire','火龙穿行','立即贯穿','整列敌人'],['ice','冰锥穿透','额外穿透','1 名敌人']],
    [['ice','冰神强化','攻击力','+30%'],['thunder','天雷三击','连劈三次','末击翻倍'],['fire','火神加速','普攻频率','+15%']]
  ];
  const pi=Math.PI, tau=2*pi, sin=Math.sin, cos=Math.cos;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>clamp(x)**2*(3-2*clamp(x));
  const out=x=>1-(1-clamp(x))**3;
  const random=i=>Math.abs(sin(i*42.13+25)*1927)%1;
  const serif='"KaiTi","STKaiti","Microsoft YaHei",sans-serif';
  const sans='"Microsoft YaHei","Source Han Sans SC",sans-serif';
  window.drawOffer=function(c,t,round,ui){
    if(t<=0 || t>=3)return;
    const begin=out(t/.32),end=1-smooth((t-2.43)/.48),pick=smooth((t-1.9)/.24);
    const fly=clamp((t-2.42)/.48),hit=clamp((t-1.9)/.38);
    const chosen=offers[round][1][0], finalX=round?492:360;
    const {save,restore}= {save:()=>c.save(),restore:()=>c.restore()};
    const fill=(color,stroke,sz=1)=>{ if(color){c.fillStyle=color;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=sz;c.stroke()} };
    const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
    const circle=(x,y,r,col,stroke,w=1)=>{c.beginPath();c.arc(x,y,r,0,tau);fill(col,stroke,w)};
    function shape(s,color,stroke,w=1){
      const path=new Path2D(s);
      if(color){c.fillStyle=color;c.fill(path)}
      if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke(path)}
      return path;
    }
    function linear(y,z,...colors){
      const g=c.createLinearGradient(0,y,0,z);
      colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
      return g;
    }
    function glow(x,y,r,color){
      const g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
      rect(x-r,y-r,2*r,2*r,g);
    }
    function label(txt,y,size,color,border=null,w=2,font=sans){
      c.font='900 '+size+'px '+font;c.textAlign='center';c.textBaseline='middle';
      if(border){c.strokeStyle=border;c.lineWidth=w;c.strokeText(txt,0,y)}
      c.fillStyle=color;c.fillText(txt,0,y);
    }
    function star(x,y,r,color,angle=0){
      save();c.translate(x,y);c.rotate(angle);c.scale(r,r);
      shape('M0 -1 Q.09 -.12 .78 0 Q.09 .12 0 1 Q-.09 .12 -.78 0 Q-.09 -.12 0 -1',color);
      restore();
    }
    function halo(r,n,color,a){
      save();c.rotate(a);circle(0,0,r,null,color,1);circle(0,0,r-9,null,color,2);
      for(let i=0;i<n;i++){
        c.rotate(tau/n);save();c.translate(0,-r);
        shape('M-6 -1 L0 -15 L6 -1 L0 6 Z',color);
        if(!(i%3)) shape('M-13 0 L0 -26 L13 0 L0 25 Z',null,color,1.5);
        restore();
      }
      restore();
    }
    function ribbons(y,len){
      for(let s of [-1,1]){
        save();c.translate(0,y);c.scale(s,1);
        shape('M9 0 L'+len+' -1 L'+(len+12)+' 0 L'+len+' 2Z','#ffdd88');
        star(len+10,0,6,'#ffed98');restore();
      }
      star(0,y,11,'#ffffd5');
    }
    function orbit(){
      save();c.globalAlpha*=begin*end;
      rect(0,0,720,1440,linear(0,1440,'#060d2290','#07122bf4','#0a1329f5','#060c2099'));
      c.translate(360,698);
      glow(0,-30,575,gods[chosen][4]+'70');
      halo(326,36,'#ffcf662f',.08*t);halo(286,24,'#ffd16f46',-.14*t);
      for(let i=0;i<74;i++){
        const y=620-((random(i)*1200+50*t)%1200), x=random(i+90)*740-370;
        save();c.globalAlpha*=.6+.36*sin(t*6+i);
        glow(x,y,11,'#ff8d2e88'); star(x,y,i%5?2:6,'#ffe698',i);restore();
      }
      c.translate(0,-356+25*(1-begin));
      for(const s of [-1,1]){
        save();c.scale(s,1);c.translate(153,0);
        shape('M8 0 Q30 -10 64 -3 Q96 3 155 -12 Q108 9 62 6 L25 4 Z',linear(-8,6,'#824115','#ffef98','#dc8c2f'));
        shape('M15 9 Q42 21 84 11 Q33 26 19 17Z M45 -11 Q88 -6 112 -22 Q82 -3 45 -11','#ffd87e');
        star(0,0,12,'#fff8ba');restore();
      }
      label('神像赐福',5,67,'#732813','#180f22',7,serif);
      label('神像赐福',0,67,linear(-28,33,'#fffce5','#ffebaa','#ffab3c'),'#ffdb85',1.25,serif);
      ribbons(59,103);
      restore();
    }
    function front(key,title,a,b,mid){
      const [x,w,name,shade,accent,lit]=gods[key];
      const border='M-101 -173 L-79 -195 H-29 L0 -209 L29 -195 H79 L101 -173 V169 L81 189 H40 L0 204 L-40 189 H-81 L-101 169 Z';
      const gold=linear(-206,203,'#fffbd2','#ffba4b','#995122','#ffe18d','#ba672a','#fff7ba','#ffb546');
      shape(border,'#26182a','#171329',14);
      shape(border,shade,gold,9);shape(border,null,'#fff9c1',1.6);
      save();c.clip(new Path2D(border));
      rect(-103,-212,206,421,linear(-206,204,shade,accent,shade));
      glow(0,-60,150,lit);
      save();c.translate(0,-55);halo(87,15,'#fff3c675',t*.27);
      for(let i=0;i<20;i++){
        c.rotate(tau/20);shape('M-2 -50 L-12 -158 L13 -158 Z','#fff9b31d');
      }restore();
      const dw=mid?184:162;
      save();c.translate(0,2*sin(t*3+x));
      c.drawImage(ui,x,778,w,196,-dw/2,-140,dw,196*dw/w);
      restore();
      for(let s of [-1,1]){
        save();c.scale(s,1);
        shape('M45 65 Q48 38 65 39 C49 20 75 5 82 24 C96 13 110 14 113 16 V69 Z', '#ffdc80', '#fff9df',2);
        shape('M68 44 C54 29 81 24 76 37 C74 42 70 39 71 37 M82 38 Q85 22 108 26',null,'#b56123',2);
        restore();
      }
      shape('M-105 44 Q-56 56 0 48 Q56 56 105 44 V215 H-105 Z',linear(59,204,'#ffe6ae','#fff8df','#ffefbd','#eaa650'),gold,3);
      for(let y of [50,51,52]){
        save();c.globalAlpha*=.05;for(let j=0;j<15;j++)rect(-95,52+(y-50)*4+j*10,190,.6,'#72310b');restore();
      }
      shape('M-103 10 L-57 17 Q0 8 57 17 L103 10 L97 37 L103 58 L64 66 Q0 59 -64 66 L-103 58 L-97 37Z',linear(10,68,accent,shade,shade,accent),gold,3);
      label(title,40,mid?36:33,'#fff6ce','#46141b',3,serif);
      label(a,102,28,'#533223');
      label(b,142,b.startsWith('+')?37:29,mid?(round?'#6b269c':'#b73010'):shade);
      save();c.globalAlpha*=.8;c.translate(0,173);c.scale(.72,.72);ribbons(0,66);restore();
      shape('M-70 -198 L70 -198 L57 -154 L0 -148 L-57 -154Z',linear(-198,-148,shade,accent,shade),'#ffd78c',2);
      label(mid?name+'绝技':name,-171,23,'#fffada',shade,2);
      const shine=((t+.1)*.83)%1;
      if(mid && shine<.45){
        save();c.transform(1,0,-.46,1,-230+shine*1070,0);
        const g=c.createLinearGradient(-45,0,45,0);
        g.addColorStop(0,'#fffbc100');g.addColorStop(.55,'#fffbd342');g.addColorStop(1,'#fffbc100');
        rect(-45,-240,90,480,g);restore();
      }
      restore();
      if(mid){
        shape(border,null,'#ffec94',2+pick*3);
        for(let [x,y] of [[-96,-180],[84,185],[-102,67],[99,-56]]){
          glow(x,y,24,'#ffb826a8');star(x,y,13+6*sin(t*7+x),'#fffde6',t*.4);
        }
        if(t>1.98){
          save();c.translate(0,194);const sc=out((t-1.98)/.13);c.scale(sc,sc);
          circle(0,0,23,'#933a0d','#ffefad',4);
          shape('M-11 -2 L-2 9 L13 -11',null,'#fffac2',7);restore();
        }
      }
    }
    function card(i){
      const mid=i===1, face=offers[round][i], progress=clamp((t-.06*i)/.285);
      if(!progress||(!mid&&fly>.48))return;
      const z=mid?1.13+pick*.074-.05*sin(hit*pi*2):.982-.036*pick;
      const lift=(1-out(progress))*93;
      const q=smooth(fly);
      save();c.globalAlpha*=out(progress)*(mid?(1-smooth((fly-.32)/.48)):(1-.48*pick)*(1-out(fly*2.1)));
      c.translate(360+(i-1)*(232+fly*130)+(finalX-360)*q,696+lift+(mid?481*q-32*sin(fly*pi):0));
      c.rotate((i-1)*.045+(mid?fly*.45:0));
      if(mid){
        glow(0,0,320*(1-q),'#ffb32b40');
        save();c.globalAlpha*=.65+pick*.35;
        for(let j=0;j<32;j++){
          const s=j%2?-1:1;const xx=s*(123+random(j)*18),yy=242-(random(j+26)*484+130*t)%484;
          star(xx,yy,(2+random(j+2)*4)*(1-q),'#ffe393',j); 
        }restore();
      }
      const scale=z*(1-.91*q);c.scale(scale*Math.max(.03,Math.abs(cos(progress*pi))),scale);
      if(progress<.5){
        shape('M-101 -170 L-78 -195 H78 L101 -170 V170 L78 195 H-78 L-101 170Z','#172952','#ffcf62',6);
        halo(81,12,'#dfac56',0);c.drawImage(ui,174,110,104,128,-50,-61,100,123);
      }else front(...face,mid);
      if(mid&&hit>0&&hit<1){
        save();c.globalAlpha*=1-hit;circle(28,100,10+out(hit)*91,'#ffef9340','#fffcce',5);
        glow(28,100,86,'#fffadc');star(28,100,47,'#ffffff',.3);restore();
      }restore();
    }
    function confirm(){
      const tap=clamp((t-2.36)/.24);
      save();c.translate(360,1052);
      c.globalAlpha*=smooth((t-.24)/.15)*(1-out(fly*2));
      const scale=1-.085*sin(tap*pi);c.scale(scale,scale);
      const path='M-143 0 L-121 -33 H121 L143 0 L121 33 H-121 Z';
      shape(path,'#102440','#3b1e19',10);
      shape(path,pick>.23?linear(-30,34,'#fff6a0','#ffb01d','#f59318'):linear(-30,34,'#3a5876','#233754','#162d4a'),pick>.23?'#fff6ba':'#8e9faa',3);
      label('确认选择',0,30,pick>.23?'#693010':'#b7c7d4');
      if(tap>0&&tap<1){c.globalAlpha*=1-tap;glow(41,4,96,'#fffde8');circle(41,4,72*out(tap),null,'#ffffdb',4)}
      restore();
    }
    save();c.lineJoin='round';c.lineCap='round';orbit();card(0);card(2);confirm();card(1);
    if(fly>0){
      c.globalCompositeOperation='lighter';
      for(let j=0;j<50;j++){
        let q=clamp(fly-j/117);
        let x=360+(finalX-360)*smooth(q),y=696+481*smooth(q)-32*sin(q*pi);
        let u=1-j/50;
        save();c.globalAlpha*=u*(1-smooth((t-2.88)/.12))*smooth((fly-.13)/.42);
        if(j%3===0) glow(x,y,50+43*u,gods[chosen][4]+'55');
        star(x+(random(j)-.5)*98*(1-u),y,4+u*5,'#ffdd7a',j);restore();
      }
      save();c.globalAlpha*=smooth((t-2.73)/.15)*(1-smooth((t-2.9)/.1));
      glow(finalX,1177,145,'#ffb02d');star(finalX,1177,82,'#ffffde');restore();
    }
    restore();
  };
})();
