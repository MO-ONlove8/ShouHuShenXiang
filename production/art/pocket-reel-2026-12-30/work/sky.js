// Offline reel — one lightning strike. All time is relative to the ground contact.
(() => {
  'use strict';
  const {PI, sin, cos, sqrt, min, max, floor, hypot} = Math;
  const turn = PI * 2;
  const sat = n => max(0, min(1, n));
  const ease = n => (n = sat(n), n*n*(3-2*n));
  const fade = (t, a, b) => 1-ease((t-a)/(b-a));
  const mix = (a,b,u) => a + (b-a)*u;
  const S = (a,b,u) => [mix(a[0],b[0],u),mix(a[1],b[1],u)];
  const halos = new Map();
  // Premade soft falloffs keep hundreds of small highlights inexpensive.
  function light(color) {
    if (!halos.has(color)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext('2d'), g = ctx.createRadialGradient(128,128,0,128,128,128);
      for (let [k,a] of [[0,'ff'],[.14,'cb'],[.36,'68'],[.60,'26'],[.83,'08'],[1,'00']])
        g.addColorStop(k,color+a);
      ctx.fillStyle = g;
      ctx.fillRect(0,0,256,256);
      halos.set(color,canvas);
    }
    return halos.get(color);
  }

  window.skyFall = function(c,t,n,x,y,seed,layer) {
    if (t < -.58 || t > 1.05 || ![1,2,3].includes(n)) return;
    const big = n===3, m = [.88,1,1.31][n-1], side = n===2 ? -1 : 1;
    const base = (seed || 0)*.125 + 803.61*n;
    function r(k) { const z = sin(base+k*57.153)*19343.9182; return z-floor(z); }
    const opacity = c.globalAlpha;
    c.save();
    c.translate(x,y);
    c.lineCap = 'round'; c.lineJoin = 'round';
    function paint(color,alpha,mode='source-over') {
      c.globalCompositeOperation=mode;
      c.globalAlpha=opacity*sat(alpha);
      c.fillStyle=c.strokeStyle=color;
    }
    function glow(a,b,w,h,color,alpha) {
      if (alpha<.002||w<=0||h<=0) return;
      c.globalCompositeOperation='screen'; c.globalAlpha=opacity*sat(alpha);
      c.drawImage(light(color),a-w,b-h,w*2,h*2);
    }
    function polygon(p,col,a,mode) {
      if (a<.004||p.length<3) return;
      paint(col,a,mode); c.beginPath(); c.moveTo(...p[0]);
      for(let j=1;j<p.length;j++) c.lineTo(...p[j]);
      c.closePath(); c.fill();
    }
    function line(p,w,col,a,mode) {
      if (a<.004||w<.06||p.length<2) return;
      paint(col,a,mode); c.beginPath(); c.moveTo(...p[0]);
      for(let j=1;j<p.length;j++) c.lineTo(...p[j]);
      c.lineWidth=w; c.stroke();
    }
    function blade(a,b,w,color,alpha,k=.28,mode) {
      const dx=b[0]-a[0],dy=b[1]-a[1],s=w/max(.1,hypot(dx,dy)),mid=S(a,b,k);
      polygon([a,[mid[0]+dy*s,mid[1]-dx*s],b,[mid[0]-dy*s,mid[1]+dx*s]],color,alpha,mode);
    }
    // Branches keep the same silhouette across frames. Only the ionisation front moves.
    function crack(vertices,jitter,key,steps) {
      let p=vertices;
      for(let d=0;d<steps;d++) {
        const q=[p[0]];
        for(let j=1;j<p.length;j++) {
          const a=p[j-1],b=p[j],v=key+57*d+j*2;
          const z=S(a,b,.37+.26*r(v)), k=(r(v+1)-.5)*jitter;
          q.push([z[0]+k*(a[1]-b[1]),z[1]+k*(b[0]-a[0])],b);
        }
        p=q; jitter*=.86;
      }
      return p;
    }
    function section(p,u,v) {
      const q=[],a=sat(u)*(p.length-1),b=sat(v)*(p.length-1);
      if(b<=a) return q;
      q.push(S(p[floor(a)],p[floor(a)+1],a%1));
      for(let j=floor(a)+1;j<b;j++) q.push(p[j]);
      q.push(b===p.length-1?p.at(-1):S(p[floor(b)],p[floor(b)+1],b%1));
      return q;
    }
    function arc(p,w,a,cold=false) {
      line(p,w*5.2,'#6511ec',a*.16);
      line(p,w*2.14,cold?'#298cf5':'#a22aff',a*.86);
      line(p,w,cold?'#baffff':'#fff2ff',a);
    }
    // A jagged, tapering ribbon gives each discharge a pointed tip and avoids
    // the rounded ends of a uniform stroked polyline. The centre stays unbroken.
    function ribbon(p,w,color,alpha,key=0) {
      if(p.length<2||alpha<.004) return;
      const l=[],h=[];
      for(let j=0;j<p.length;j++) {
        const q=p[j],a=p[max(0,j-1)],b=p[min(p.length-1,j+1)];
        const dx=b[0]-a[0],dy=b[1]-a[1];
        const s=w*(.59+.75*r(j+key))*sqrt(1-j/(p.length-1))/max(.1,hypot(dx,dy));
        l.push([q[0]+dy*s,q[1]-dx*s]);
        h.push([q[0]-dy*s,q[1]+dx*s]);
      }
      polygon(l.concat(h.reverse()),color,alpha);
    }
    const age=max(0,t), p=sat((t+.57)/.57), pulse=fade(t,.022,.126);
    const shock=1-(1-sat(t/.45))**3;
    const after=fade(t,.04,big ? .65 : .42);
    if(layer===0) {
      if(t<0) {
        const power=ease(p), k=(1-power*.7)*157*m;
        glow(0,2,192*m,78*m,'#6020df',power*.74);
        glow(0,-2,60*m,26*m,'#d745ff',power*.68);
        if(n===1) {
          for(let i=0;i<12;i++){
            const id=66*i+914,b=sin(id)*.42,u=cos(id),rad=m*(69+89*r(id));
            const A=[u*rad,b*rad], B=[u*rad*.63,b*rad*.58];
            const sparks=crack([A,B],.42,id+2,3);
            const f=ease((p-r(id+4)*.25)/.78)*2;
            arc(section(sparks,f-1,f),1.45,p*.78);
          }
        }
        for(let i=0;i<7;i++){
          const z=i*63, a=turn*(i/7+r(z)*.05+p*.24), u=k*(.8+.4*r(z+2));
          const b=a+.09+.31*r(z+4);
          const edge=[[cos(a)*u,sin(a)*u*.39],[cos(b)*u,sin(b)*u*.39]];
          const flick=.57+.42*sin(29*t+13*r(z+1));
          arc(crack(edge,.59,z+6,3),.65+1.6*power,flick*power,i%3===1);
        }
      } else {
        const wide=m*(23+shock*169);
        glow(0,0,289*m,94*m,'#7934ff',after*.87);
        glow(1,0,146*m,38*m,'#ffceff',pulse);
        // Dark fractured rock survives the travelling white tips and violet afterglow.
        for(let i=0;i<(big?15:11);i++) {
          const id=1000+i*39,a=turn*(i+.57*r(id))/ (big?15:11);
          const dx=cos(a)*m*(91+108*r(id+1)),dy=sin(a)*m*(45+43*r(id+1));
          const path=crack([[0,0],[dx*.51,dy*.55],[dx,dy]],.49,id+2,3);
          const u=(t-.033*r(id+4))/.18;
          const q=section(path,0,u);
          const dim=fade(t,.15,.79)*sat(u*7);
          ribbon(q,m*2.55,'#210d47',dim*.84,id);
          ribbon(q,m*.93,'#ae6bff',dim*.85,id);
          arc(section(path,u*.26-.38,u),m*1.18,after*(.6+.39*sin(37*t+id)),i%4===0);
          arc(section(path,u-.38,u),m*1.95,dim,i%4===0);
          if(q.length>4) {
            const f=q[4];
            const branch=crack([f,[dx*.71+dy*.32,dy*.84-dx*.13]],.56,id+7,3);
            arc(section(branch,0,u*1.6-.5),1.1*m,after*.84);
          }
        }
        // A staggered, foreshortened pressure ring, broken into tapered crescents.
        for(let i=0;i<9;i++) {
          const a=i*turn/9, span=.25+r(90+i)*.43;
          const points=[];
          for(let j=0;j<=20;j++) {
            const f=j/20,v=a+f*span;
            const rad=wide*(1+.036*r(i))+ (j%2 ? .74 : 0)*m;
            points.push([cos(v)*rad,sin(v)*rad*.38]);
          }
          const k=fade(t,.06,.355)*sat(t*27);
          line(points,12*m,'#bd9aff',k*.49,'screen');
          line(points,3.1*m,'#fef3ff',k);
          line(points.slice(1,10).map(([a,b])=>[a*1.085,b*1.085]),1.5,'#70deff',k*.86);
        }
      }
      c.restore(); return;
    }

    if(t<.135) {
      // Three distant and incomplete streamers cue the origin before contact.
      const skyX=side*(big?47:121);
      const strength=ease((t+.52)/.37)*fade(t,.021,.135);
      glow(skyX,-y+11,246*m,182,'#8e36ff',strength*.83);
      glow(skyX,-y,115*m,123,'#c490ff',strength*.82);
      for(let i=0;i<4;i++) {
        const k=i*71+2410, sign=i%2?-1:1, len=129+107*r(k);
        const u=(t+.48-.061*i)/.33;
        if (u<=0||u>=1) continue;
        const ix=skyX+sign*r(64+k)*109;
        const v=crack([[ix,-y-68],[ix+sign*28,-y+38],[ix-sign*30,-y+len*.63],
          [ix+sign*9,-y+len]],.39,k,3);
        const strength=sin(u*PI)**1.4;
        const part=section(v,1.46*u-.8,1.65*u);
        ribbon(part,3.5,'#952cff',strength*.79,k);
        ribbon(part,1.3,'#dfffff',strength*.91,k);
        if(part.length)glow(...part.at(-1),23,37,'#b58aff',strength*.73);
      }
    }
    if(t<0) {
      // Upstream sparks trace back to the approaching stepped leader.
      glow(0,-64,112*m,155*m,'#6221dc',p*p*.38);
      for(let i=0;i<6;i++) {
        const k=1451+43*i,a=(p-.17*r(k))*1.42;
        if(a<0||a>1)continue;
        const s=i%2?-1:1,dx=(54+136*r(k+1))*s;
        const top=[dx*.32,-69-68*r(k+2)];
        const v=crack([[dx,6],[dx*.54,-32],[dx*.61,-46],top],.58,k,3);
        const part=section(v,a*1.46-.55,a*1.46);
        const al=sin(a*PI)**1.4;
        arc(part,2.35,al*.85,i%2);
        if(part.length)glow(...part.at(-1),19,39,'#c45dff',al*.81);
      }
      for(let i=0;i<23;i++) {
        const z=i*8+76,f=(p*1.52+r(z))%1;
        const q=(1-f)*(.6+r(z+3)*.49),dx=(r(z+1)-.5)*230*m;
        const a=[dx*q,-q*86-r(z+7)*36],b=[dx*(q-.082),a[1]-7-29*f];
        const k=sin(f*PI)*p;
        blade(a,b,3.2*m,'#7c49ff',k*.76);
        blade(a,b,1.55*m,i%3?'#fbd9ff':'#b4faff',k);
        glow(...b,9,12,'#ac50ff',k*.6);
      }
    }
    if(t>=-.168 && t<.315) {
      // Slanted primary channel with a sharp dogleg just above the ground.
      const H=y+146,dx=side*(big?72:151),flip=side*(big?-1:1);
      const nodes=[[dx,-H],[dx*.62,-H*.83],[dx*.84,-H*.735],
        [dx*.16,-H*.55],[dx*.48,-H*.515],[-39*flip,-H*.305],
        [26*flip,-H*.338],[-16*flip,-H*.142],[11*flip,-H*.164],[0,0]];
      const path=crack(nodes,.276,400,3);
      const head=sat((t+.168)/.168)**1.54;
      const tail=ease((t-.103)/.21);
      const main=section(path,tail,head);
      const glowK=fade(t,.051,.293)*sat((t+.168)*25);
      const flash=t<0?0:pulse, second=Math.exp(-(((t-.114)/.025)**2));
      const w=m*(t<0?1.4+2.5*head:1.29+8.1*flash+3.42*second);
      for(let j=1;j<main.length;j+=3) {
        const a=main[j];
        glow(...a,89*m,103*m,'#6511fa',glowK*(.29+.43*flash));
        glow(...a,37*m,52*m,'#aa3eff',glowK*.66);
      }
      // Smaller discharges fork down and out, then break into isolated remnants.
      for(let j=0;j<(big?16:12);j++) {
        const id=79*j+2021,k=7+floor((j+.75*r(id))*50/(big?16:12)),v=k/72;
        if(head<v||tail>v+.22) continue;
        const a=path[k],s=j%2?1:-1,ft=1-tail;
        const reach=(56+118*r(id+2))*m,dy=min(-a[1]-13,reach*(.63+.78*r(id+3)));
        const b=[a[0]+reach*s*(.36+.42*r(id+1)),a[1]+dy];
        const q=crack([a,[mix(a[0],b[0],.52),a[1]+dy*.28],b],.54,id+4,4);
        const h=(head-v)*4.1,life=glowK*fade(t,.034,.127+r(id+9)*.124);
        const w1=(.73+1.32*r(id+5)+flash)*m;
        const part=section(q,tail*2,h);
        const cold=j%4===2;
        line(part,w1*4,'#6511ec',life*.16);
        ribbon(part,w1*1.38,cold?'#487aff':'#9e27ff',life*.92,id);
        ribbon(part,w1*.76,cold?'#afffff':'#fff4ff',life,id);
        line(part,.57*sqrt(ft),'#f2fbff',life*.73);
        if(h>.4) arc(section(crack([q[12],[b[0]+s*21,b[1]-dy*.46]],.51,id+12,3),tail,h-.4),w1*.38,life*.83,true);
      }
      for(let q=8;q>0;q--) line(main,w*(1.68+.51*q),'#6406f9',glowK*(.185-.019*q));
      ribbon(main,w*2.1,'#7617ff',glowK*.81,8);
      line(main,w*1.49,'#d78aff',glowK);
      ribbon(main,w*1.1,'#ffd4ff',glowK,8);
      line(main,w*.75,'#f8fdff',glowK);
      ribbon(main,w*.81,'#fffde8',glowK,8);
      line(main,w*.39,'#fff7d7',flash);
      for(let j=1;j<main.length;j+=3) {
        const a=main[j],b=main[min(j+5,main.length-1)];
        blade(a,b,w*(.72+.93*r(j)),j%2?'#ddb4ff':'#82faff',glowK*.48,.21,'screen');
      }
      const leader=main.at(-1);
      if(leader&&t<0) {
        glow(...leader,43*m,74*m,'#e5afff',.98);
        glow(...leader,13*m,24*m,'#ffffff',1);
      }
      if(t>=0) {
        const back=1-t/.092;
        line(section(path,back-.13,back+.23),w*1.42,'#ffffed',pulse*.97);
        const ghost=path.map(([a,b],j)=>[a+sin(j*.31+t*21)*m*(12+57*t),b+sin(j)*9]);
        arc(section(ghost,tail,.97),1.95*m,glowK*.74,true);
      }
    }
    if(t<0) { c.restore(); return; }

    // Radial contact fan with needle-like, asymmetrical pointed silhouettes.
    const rise=1-(1-sat((age+.021)/.162))**3;
    const hit=fade(t,.024,.193);
    if(hit>0) {
      for(let i=0;i<(big?21:15);i++) {
        const k=104+i*47,a=PI*(.025+.95*r(k)),ex=cos(a),ey=-sin(a);
        const len=m*(67+132*r(k+4))*(.62+rise*.38);
        const A=[ex*len*(1-hit)*.65,ey*len*(1-hit)*.65];
        const B=[ex*len,ey*len];
        const w=(2+10*r(k+3))*m*hit;
        blade(A,B,w*2.4,'#6a04f9',hit*.48);
        blade(A,B,w*1.33,'#b14aff',hit*.89);
        blade(A,B,w*.87,i%4?'#fff6ff':'#9bffff',hit,.31);
        glow(...S(A,B,.46),29*m,43*m,'#c054ff',hit*.53);
      }
      glow(0,-19,166*m,137*m,'#c445ff',hit);
      glow(0,-11,126*m,87*m,'#fff1fa',hit);
      glow(0,-7,67*m,49*m,'#ffffdb',hit);
      glow(0,-8,264*m,12*m,'#ffe2ff',hit*.91);
      blade([-189*m,-3],[176*m,-14],4.4*hit,'#fffde9',hit,.52);
    }
    // Fine splinters, hot ejecta, and heavy rocks follow different parabolic arcs.
    for(let j=0;j<(big?81:53);j++) {
      const k=j*16+1111, rock=j%5===0;
      const delay=.068*r(k),d=t-delay,D=(rock ? .54 : .32)+.26*r(k+1)+(big ? .1 : 0);
      if(d<0||d>D) continue;
      const f=d/D,sg=j%2?-1:1;
      const reach=(54+155*r(k+2))*m*sg;
      const height=(rock?34:54)+(rock?81:177)*r(k+3);
      const endY=(r(k+4)-.36)*94*m;
      const pos=q=>[reach*(1-(rock ? .76 : .96)*(1-q)**1.85),endY*q-height*m*4*q*(1-q)];
      const a=pos(f),b=pos(max(0,f-.035-.131*r(k+6)));
      const al=fade(f,.48,1)*ease(d/.039);
      if(rock) {
        c.save(); c.translate(...a); c.rotate(sg*f*(5+8*r(k+7)));
        const s=(2.6+6.7*r(k+5))*m*(.69+.31*al);
        polygon([[-s,-s*.45],[.26*s,-s],[s,.11*s],[s*.24,s],[-s,s*.45]],'#37294a',al);
        polygon([[-s,-s*.45],[.26*s,-s],[s,.11*s],[-.48*s,.24*s]],'#967ab5',al);
        line([[-s,-s*.45],[.26*s,-s],[s,.11*s]],1.6,'#eddaff',al);
        c.restore();
      } else {
        const v=(.5+1.82*r(k+5))*m;
        blade(a,b,v*2.5,'#a440ff',.68*al,.18);
        blade(a,b,v,j%3?'#fff4ff':'#abffff',al,.19);
        glow(...a,v*5,v*5,'#bb69ff',al*.86);
      }
    }
    for(let i=0;i<21;i++){
      const k=381+i*34,u=(t-.044-.114*r(k))/.73;
      if(u<=0||u>=1) continue;
      const s=i%2?1:-1, q=m*s*(28+133*r(k+1))*(1-(1-u)**4);
      const h=m*(13+41*r(k+4))*sqrt(u);
      const b=38*r(k+2)-91*u*r(k+3);
      const al=sin(PI*sqrt(u))*.27;
      glow(q,b,h*1.69,h,'#b899d5',al);
      glow(q,b-6,h*1.3,h*.8,'#ffdabb',al*.77);
      if(i%3===1) {
        const tail=q-(s*h*1.2);
        const dust=[];
        for(let j=0;j<=12;j++){
          const a=j/12;
          dust.push([mix(tail,q,a),b+h*.38*sin(a*PI)+h*.09*cos(4*a*PI+u*6)]);
        }
        ribbon(dust,h*.16,'#e3bfdf',al*.6,k);
      }
    }
    c.restore();
  };
})();
