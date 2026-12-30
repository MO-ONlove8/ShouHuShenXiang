// PROTOTYPE - NOT FOR PRODUCTION
// Original canvas silhouettes. Projection is visual only and never resolves hits.
import {t, numberText} from './strings.mjs';
const INK='#26372F';
const COLORS={wind:'#62A685',thunder:'#9178C8',water:'#61A0CA',fire:'#D78956',ice:'#A4CBCB'};
const ALT={wind:'#2C8069',thunder:'#6E469D',water:'#215B9A',fire:'#A74F1F',ice:'#186C7A'};
const polygon=(ctx,points)=>{ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();};
const line=(ctx,points)=>{ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();};
const ellipse=(ctx,x,y,rx,ry)=>{ctx.beginPath();ctx.ellipse(x,y,Math.max(.01,rx),Math.max(.01,ry),0,0,Math.PI*2);};

export class BattleRenderer {
  constructor(canvas,getState){
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});this.getState=getState;this.dirty=true;
    this.resizeObserver=new ResizeObserver(()=>{this.dirty=true;});this.resizeObserver.observe(canvas);
    this.drawLoop=()=>{if(this.disposed)return;if(this.dirty){this.draw();this.dirty=false;}this.raf=requestAnimationFrame(this.drawLoop);};
    this.raf=requestAnimationFrame(this.drawLoop);
  }
  invalidate(){this.dirty=true;}
  draw(){
    const rect=this.canvas.getBoundingClientRect(),w=rect.width,h=rect.height;if(w<=0||h<=0)return;
    const dpr=Math.min(devicePixelRatio||1,2);
    if(this.canvas.width!==Math.round(w*dpr)||this.canvas.height!==Math.round(h*dpr)){this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr);}
    const ctx=this.ctx;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.lineCap='round';ctx.lineJoin='round';
    this.w=w;this.h=h;const state=this.getState(),f=state.frame;this.colors=state.settings.alternatePalette?ALT:COLORS;this.reduced=state.settings.reduceMotion;
    this.background(ctx,w,h);
    if(!f?.world||f.phase==='lobby')return;
    this.frame=f;
    this.sx=(w-24)/f.world.width;this.sy=Math.max(1,h-16)/f.world.height;this.wallY=h-8;
    // HUD floats above the same full-height world used by every combat layer.
    ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    for(const zone of f.zones??[])this.zone(ctx,zone,f.now);
    for(const pet of [...(f.pets??[])].sort((a,b)=>b.position.y-a.position.y))this.pet(ctx,pet);
    const enemies=[...(f.enemies??[])].sort((a,b)=>b.position.y-a.position.y);
    for(const enemy of enemies)this.enemy(ctx,enemy);
    for(const projectile of f.projectiles??[])this.projectile(ctx,projectile,f.now);
    const effects=(f.fx??[]).slice(-6);
    this.largeText=state.settings.largeText;
    for(const effect of effects)if(effect.kind!=='critical')this.effect(ctx,effect,f.now);
    const labels=[];
    for(const effect of effects)if(effect.kind==='critical')this.effect(ctx,effect,f.now,labels);
    for(const enemy of enemies)this.enemyIndicators(ctx,enemy);
    ctx.restore();
  }
  point(p){return{x:12+p.x*this.sx,y:this.wallY-p.y*this.sy};}
  background(ctx,w,h){
    const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#E7ECDF');grad.addColorStop(1,'#DBE3D1');
    ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
    // Sparse, deterministic edge decoration; no fake targets or gameplay paths.
    for(let n=0;n<9;n++){
      const side=n%2, x=side?w-8-(n*7%17):8+(n*11%17), y=40+(n*67)%Math.max(1,h-64);
      ctx.fillStyle=n%3?'#D0D9C6':'#BFCDB6';polygon(ctx,[[x-4,y],[x+2,y-3],[x+6,y+2],[x-2,y+4]]);ctx.fill();
      if(n%3===0){ctx.strokeStyle='#BFCDB6';line(ctx,[[x,y+8],[x+1,y+3],[x+5,y+6]]);}
    }
    ctx.fillStyle='#9DAB93';ctx.fillRect(0,h-6,w,6);ctx.fillStyle='#6E8269';ctx.fillRect(0,h-7,w,2);
  }
  enemy(ctx,e){
    const p=this.point(e.position),boss=e.boss,s=(boss?1.35:.9)*Math.max(.9,Math.min(1.15,this.w/390));
    ctx.save();ctx.translate(p.x,p.y);ctx.scale(s,s);
    ctx.fillStyle='rgba(50,65,44,.15)';ellipse(ctx,0,3,boss?16:11,4);ctx.fill();
    ctx.strokeStyle=INK;ctx.lineWidth=1.25;
    const type=e.type;
    if(e.downed){ctx.fillStyle='#A9AC9C';polygon(ctx,[[-12,0],[-4,-7],[10,-4],[14,2]]);ctx.fill();ctx.stroke();ctx.restore();return;}
    if(type==='runner')ctx.transform(1,0,-.2,1,0,0);
    // D339: keep the shadow at the actor position even during a stationary volley.
    if(type==='tempest')ctx.translate(0,-9);
    ctx.fillStyle=type==='tide_film'?'#8FA99D':boss?'#8E8870':'#A8AF99';
    polygon(ctx,[[-8,-15],[7,-15],[10,0],[-10,0]]);ctx.fill();ctx.stroke();
    if(type==='tempest'){
      ctx.strokeStyle='#526D8C';
      line(ctx,[[-12,2],[-5,4],[4,3],[12,1]]);
      line(ctx,[[-5,6],[0,7],[6,5]]);
      ctx.strokeStyle=INK;
    }else{
      line(ctx,[[-5,0],[-5,4]]);line(ctx,[[5,0],[6,4]]);
    }
    ctx.fillStyle=boss?'#B9B49A':'#C7C9B5';
    polygon(ctx,[[-8,-24],[0,-28],[8,-24],[9,-16],[-9,-16]]);ctx.fill();ctx.stroke();
    ctx.strokeStyle=INK;line(ctx,[[-4,-20],[-1,-20]]);line(ctx,[[3,-20],[5,-20]]);
    if(type==='runner'){
      ctx.fillStyle='#7C8C70';polygon(ctx,[[-10,-25],[2,-32],[11,-24]]);ctx.fill();ctx.stroke();
      line(ctx,[[-12,-6],[-18,-3],[-13,-2]]);
    }else if(type==='thrower'){
      const raised=Boolean(e.windup);ctx.fillStyle='#B7A88F';ellipse(ctx,raised?10:12,raised?-29:-12,6,5);ctx.fill();ctx.stroke();
      line(ctx,[[6,-12],[raised?8:11,raised?-26:-16]]);
    }else if(type==='bulwark'){
      ctx.fillStyle=e.guarding?'#777D64':'#A4AC91';const x=e.guarding?0:-12;
      polygon(ctx,[[x-10,-21],[x+10,-21],[x+12,-2],[x,-0],[x-12,-2]]);ctx.fill();ctx.stroke();
      for(let n=0;n<3;n++)line(ctx,[[x-7,-16+n*5],[x+7,-16+n*5]]);
    }else if(type==='tempest'){
      ctx.fillStyle='#8C91A2';polygon(ctx,[[-9,-26],[-9,-34],[-3,-30],[0,-38],[4,-30],[10,-34],[9,-26]]);ctx.fill();ctx.stroke();
      ctx.strokeStyle='#4F6074';for(let n=0;n<3;n++)line(ctx,[[-6,-12+n*4],[-2,-14+n*4],[3,-11+n*4],[7,-13+n*4]]);
      if(e.phase?.includes('remote')){ctx.strokeStyle='#526D8C';ellipse(ctx,0,-12,18,22);ctx.setLineDash([3,3]);ctx.stroke();ctx.setLineDash([]);}
    }else{
      ctx.fillStyle='#7F8F78';ellipse(ctx,-7,-9,6,8);ctx.fill();ctx.stroke();line(ctx,[[-10,-9],[-5,-9]]);
    }
    if(type==='tide_film'){
      ctx.strokeStyle='#497A76';ctx.lineWidth=1.8;ctx.beginPath();ctx.ellipse(0,-13,15,20,0,Math.PI*.15,Math.PI*1.82);ctx.stroke();
      line(ctx,[[-8,-5],[-3,-7],[2,-4],[7,-6]]);
    }
    if(e.frozen){ctx.strokeStyle='#3C6D7A';ctx.lineWidth=1.7;polygon(ctx,[[-13,3],[-16,-13],[-8,-31],[7,-33],[15,-12],[12,3]]);ctx.stroke();}
    if(e.slow>0){ctx.strokeStyle='#497A76';line(ctx,[[-10,7],[-3,7]]);line(ctx,[[3,7],[10,7]]);}
    if(e.resistanceReduction>0){ctx.strokeStyle='#713B16';line(ctx,[[13,-9],[18,-6],[14,-2],[18,1]]);}
    if(e.windup){ctx.strokeStyle='#943F34';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,-14,boss?22:16,Math.PI*.95,Math.PI*1.9);ctx.stroke();}
    ctx.restore();
  }
  enemyIndicators(ctx,e){
    const p=this.point(e.position),s=(e.boss?1.35:.9)*Math.max(.9,Math.min(1.15,this.w/390));
    const width=e.boss?36:22,y=p.y-(e.boss?56:35)*s;
    ctx.fillStyle='#C8D1BE';ctx.fillRect(p.x-width/2,y,width,3);
    ctx.fillStyle=e.hp/e.maxHp<.3?'#943F34':'#4E7763';ctx.fillRect(p.x-width/2,y,width*Math.max(0,e.hp/e.maxHp),3);
    if(e.attachment){
      ctx.save();ctx.translate(p.x,y-7);ctx.strokeStyle=INK;ctx.lineWidth=1.1;ctx.fillStyle=this.colors[e.attachment];
      this.elementMark(ctx,e.attachment,3.5);ctx.restore();
    }
  }
  pet(ctx,p){
    const at=this.point(p.position);ctx.save();ctx.translate(at.x,at.y);ctx.strokeStyle='#315A69';ctx.lineWidth=1.3;
    if(p.firstZeroAt!==null)ctx.setLineDash([2,2]);
    ctx.fillStyle='#A6CCD0';ellipse(ctx,0,-4,9,7);ctx.fill();ctx.stroke();
    polygon(ctx,[[7,-4],[15,-8],[13,1],[7,0]]);ctx.fill();ctx.stroke();
    ctx.fillStyle='#D3E5DF';ellipse(ctx,-3,-9,6,5);ctx.fill();ctx.stroke();
    ctx.fillStyle=INK;ellipse(ctx,-5,-10,1,1);ctx.fill();
    ctx.fillStyle='#61A0CA';polygon(ctx,[[-2,-17],[0,-13],[-4,-13]]);ctx.fill();
    ctx.setLineDash([]);ctx.fillStyle='#D8DFCD';ctx.fillRect(-10,-22,20,3);ctx.fillStyle='#4E7763';ctx.fillRect(-10,-22,20*Math.max(0,p.hp/p.maxHp),3);ctx.restore();
  }
  elementMark(ctx,kind,size){
    if(kind==='water'){ctx.beginPath();ctx.moveTo(0,-size*1.5);ctx.bezierCurveTo(-size*2,size,-size,size*1.5,0,size*1.5);ctx.bezierCurveTo(size,size*1.5,size*2,size,0,-size*1.5);ctx.fill();ctx.stroke();}
    else if(kind==='thunder'){polygon(ctx,[[1,-size*1.6],[-size,size*.2],[0,size*.2],[-1,size*1.6],[size,-size*.3],[0,-size*.3]]);ctx.fill();ctx.stroke();}
    else if(kind==='fire'){polygon(ctx,[[0,-size*1.6],[size*.8,-size*.2],[size, size*.8],[0,size*1.3],[-size,size*.8],[-size*.4,-size*.2]]);ctx.fill();ctx.stroke();}
    else if(kind==='ice'){for(let a=0;a<3;a++){const angle=a*Math.PI/3;line(ctx,[[Math.cos(angle)*size,Math.sin(angle)*size],[-Math.cos(angle)*size,-Math.sin(angle)*size]]);}}
    else{ctx.beginPath();ctx.arc(0,0,size,Math.PI*.1,Math.PI*1.7);ctx.stroke();}
  }
  projectile(ctx,p,now){
    const at=this.point(p.position),kind=p.kind,god=p.metadata?.god??(kind==='gust'?'wind':kind.startsWith('enemy')?null:kind.split('_')[0]);
    const dir=p.facing??p.direction??{x:0,y:1};const angle=Math.atan2(-dir.y*this.sy,dir.x*this.sx);
    ctx.save();ctx.translate(at.x,at.y);ctx.rotate(angle);ctx.strokeStyle=INK;ctx.lineWidth=1.1;ctx.fillStyle=this.colors[god]??'#85735E';
    if(kind==='fire_dragon'||kind==='phoenix'||kind==='ice_ball'){
      const half=Math.max(4,Math.hypot((p.halfWidth??2)*dir.y*this.sx,(p.halfWidth??2)*dir.x*this.sy));
      if(kind==='fire_dragon'){
        ctx.fillStyle=this.colors.fire;ctx.strokeStyle='#713B16';
        ctx.beginPath();ctx.moveTo(12,0);ctx.quadraticCurveTo(8,-half*.4,3,-half);ctx.quadraticCurveTo(-4,-half*.9,-14,-half*.85);
        ctx.quadraticCurveTo(-8,-half*.35,-9,0);ctx.quadraticCurveTo(-8,half*.35,-14,half*.85);ctx.quadraticCurveTo(-4,half*.9,3,half);ctx.quadraticCurveTo(8,half*.4,12,0);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.strokeStyle='#F7F4E8';ctx.lineWidth=1;line(ctx,[[-6,-half*.4],[0,-half*.3],[5,0]]);
        ctx.fillStyle='#F7F4E8';ellipse(ctx,6,-half*.22,1.1,1.1);ctx.fill();
      }else if(kind==='phoenix'){
        ctx.fillStyle=this.colors.ice;polygon(ctx,[[12,0],[-1,-half*.24],[-8,-half],[-13,-half*.6],[-8,0],[-13,half*.6],[-8,half],[-1,half*.24]]);ctx.fill();ctx.stroke();
        ctx.strokeStyle='#F7F4E8';ctx.lineWidth=1;line(ctx,[[-9,-half*.6],[-4,-half*.4],[5,0],[-4,half*.4],[-9,half*.6]]);
        if(p.synergy==='thunder_phoenix'){ctx.strokeStyle='#644A85';ctx.lineWidth=1.3;line(ctx,[[-7,-half*.8],[-2,-half*.45],[-6,-half*.4],[-2,0]]);line(ctx,[[-7,half*.8],[-2,half*.45],[-6,half*.4],[-2,0]]);}
      }else{
        ctx.fillStyle=this.colors.ice;polygon(ctx,[[half,0],[half*.5,-half*.8],[-half*.5,-half],[-half,0],[-half*.5,half*.8],[half*.5,half]]);ctx.fill();ctx.stroke();
        ctx.fillStyle='#F7F4E8';ctx.globalAlpha=.65;polygon(ctx,[[half*.5,-half*.8],[half*.15,-half*.1],[-half*.5,-half]]);ctx.fill();ctx.globalAlpha=1;
      }
    }else if(kind.startsWith('enemy')){
      ctx.fillStyle='#85735E';ellipse(ctx,0,0,4,3);ctx.fill();ctx.stroke();
    }else{
      if(!this.reduced){ctx.strokeStyle=this.colors[god]??INK;ctx.lineWidth=1.4;ctx.globalAlpha=.35;line(ctx,[[-9,0],[-4,0]]);ctx.globalAlpha=1;}
      if(god==='wind'){
        const radius=kind==='gust'?6:4.5;ctx.strokeStyle='#34634C';ctx.lineWidth=kind==='gust'?3.1:2.2;
        ctx.beginPath();ctx.arc(-1,0,radius,-1.35,1.35);ctx.stroke();ctx.strokeStyle=this.colors.wind;ctx.lineWidth=kind==='gust'?2.1:1.3;ctx.stroke();
        ctx.strokeStyle='#F7F4E8';ctx.lineWidth=.65;ctx.beginPath();ctx.arc(-1,0,radius,-1.1,.55);ctx.stroke();
      }else if(god==='thunder'){
        const points=[[-5,-2],[-1,-2],[-3,1],[2,0],[5,2]];ctx.strokeStyle='#644A85';ctx.lineWidth=2.8;line(ctx,points);ctx.strokeStyle='#F7F4E8';ctx.lineWidth=1;line(ctx,points);
      }else if(god==='water'){
        ctx.strokeStyle='#315A69';ctx.beginPath();ctx.moveTo(6,0);ctx.bezierCurveTo(0,-5,-5,-4,-5,0);ctx.bezierCurveTo(-5,4,0,5,6,0);ctx.fill();ctx.stroke();
        ctx.strokeStyle='#F7F4E8';ctx.lineWidth=.8;ctx.beginPath();ctx.arc(-1,0,2,-2.8,-1);ctx.stroke();
      }else if(god==='fire'){
        ctx.strokeStyle='#713B16';ctx.beginPath();ctx.moveTo(5,0);ctx.bezierCurveTo(4,-4,0,-4,-5,-3);ctx.quadraticCurveTo(-3,-1,-6,0);ctx.quadraticCurveTo(-3,1,-5,3);ctx.bezierCurveTo(0,4,4,4,5,0);ctx.fill();ctx.stroke();
        ctx.fillStyle='#F7F4E8';ellipse(ctx,1,0,1.8,1.5);ctx.fill();
      }else if(god==='ice'){
        ctx.strokeStyle='#3C6D7A';polygon(ctx,[[7,0],[-4,-3],[-1,0],[-4,3]]);ctx.fill();ctx.stroke();ctx.strokeStyle='#F7F4E8';ctx.lineWidth=.8;line(ctx,[[-2,-1.8],[5,0]]);
      }else this.elementMark(ctx,god,2.8);
    }
    ctx.restore();
  }
  zone(ctx,z,now){
    if(z.kind==='fire_beam'){
      const d=z.direction,origin=z.origin,w=this.frame.world;
      const times=[];if(d.x>0)times.push((w.width-origin.x)/d.x);if(d.x<0)times.push(-origin.x/d.x);if(d.y>0)times.push((w.height-origin.y)/d.y);if(d.y<0)times.push(-origin.y/d.y);
      const travel=Math.min(...times.filter(t=>t>=0)),end={x:origin.x+d.x*travel,y:origin.y+d.y*travel},n={x:-d.y*z.halfWidth,y:d.x*z.halfWidth};
      const corners=[{x:origin.x+n.x,y:origin.y+n.y},{x:end.x+n.x,y:end.y+n.y},{x:end.x-n.x,y:end.y-n.y},{x:origin.x-n.x,y:origin.y-n.y}].map(p=>this.point(p));
      ctx.save();ctx.fillStyle=this.colors.fire;ctx.globalAlpha=.14;polygon(ctx,corners.map(p=>[p.x,p.y]));ctx.fill();ctx.globalAlpha=1;ctx.strokeStyle='#A65C34';ctx.lineWidth=1;ctx.stroke();
      const a=this.point(origin),b=this.point(end);ctx.strokeStyle='#F7F4E8';ctx.globalAlpha=.7;ctx.lineWidth=1.4;line(ctx,[[a.x,a.y],[b.x,b.y]]);ctx.restore();return;
    }
    if(!z.center||!Number.isFinite(z.radius))return;
    const p=this.point(z.center),rx=z.radius*this.sx,ry=z.radius*this.sy;
    const color=z.kind==='vortex'?this.colors.wind:z.kind==='fire_vortex'?this.colors.fire:z.kind==='thunder'||z.kind==='focused_warning'?this.colors.thunder:this.colors.ice;
    ctx.save();ctx.strokeStyle=color;ctx.lineWidth=1.35;ctx.fillStyle=color;ctx.globalAlpha=.12;ellipse(ctx,p.x,p.y,rx,ry);ctx.fill();ctx.globalAlpha=1;
    if(z.kind.includes('warning'))ctx.setLineDash([3,4]);ellipse(ctx,p.x,p.y,rx,ry);ctx.stroke();ctx.setLineDash([]);
    if(z.kind==='vortex'||z.kind==='fire_vortex'){
      const angle=this.reduced?0:(now-z.bornAt)*1.7;
      ctx.strokeStyle=z.kind==='fire_vortex'?'#713B16':'#34634C';ctx.lineWidth=1.1;
      for(let n=0;n<3;n++){const a=angle+n*Math.PI*2/3;ctx.beginPath();ctx.ellipse(p.x,p.y,rx*(.36+n*.16),ry*(.36+n*.16),0,a,a+Math.PI*1.08);ctx.stroke();}
      if(z.kind==='fire_vortex'){ctx.strokeStyle='#F7F4E8';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(p.x,p.y,rx*.48,ry*.48,0,angle+.4,angle+2.5);ctx.stroke();}
    }else if(z.kind==='thunder'){
      const recent=(z.strikeTimes??[]).find(t=>now>=t && now-t<.16);
      if(recent!==undefined){const points=[[p.x+5,p.y-ry-13],[p.x-3,p.y-7],[p.x+3,p.y-7],[p.x-4,p.y+3]];ctx.strokeStyle='#644A85';ctx.lineWidth=2.8;line(ctx,points);ctx.strokeStyle='#F7F4E8';ctx.lineWidth=1;line(ctx,points);}
      else{ctx.strokeStyle='#644A85';for(let n=0;n<3;n++){const x=p.x+(n-1)*rx*.5;line(ctx,[[x-2,p.y-3],[x+2,p.y+3]]);}}
    }else if(z.kind==='focused_warning'){
      ctx.strokeStyle='#644A85';line(ctx,[[p.x-5,p.y-9],[p.x,p.y-14],[p.x+5,p.y-9]]);
    }
    ctx.restore();
  }
  effect(ctx,e,now,labels=[]){
    const center=e.position??e.center;
    if(!center||now<e.at||now-e.at>e.duration)return;
    const p=this.point(center),age=(now-e.at)/(e.duration||1);
    if(e.kind==='critical'){
      const size=this.largeText?20:16;
      const text=t('criticalHit',{amount:e.hpLoss<.01?t('damageTrace'):numberText(e.hpLoss,2)});
      ctx.save();ctx.font=`bold ${size}px system-ui, sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
      const half=ctx.measureText(text).width/2+4, x=Math.max(half,Math.min(this.w-half,p.x));
      // Separate nearby numbers and keep the floating top controls clear.
      const anchor=p.y-(e.boss?110:60)-(this.reduced?0:age*10);
      const minY=44+size/2, maxY=this.h-size/2-8;
      const base=Math.max(minY,Math.min(maxY,anchor));
      const y=[0,-1,1,-2,2].map(i=>base+i*(size+4))
        .find(y=>y>=minY&&y<=maxY&&!labels.some(l=>Math.abs(x-l.x)<half+l.half&&Math.abs(y-l.y)<size+3));
      if(y!==undefined){
        labels.push({x,y,half});
        ctx.lineWidth=3;ctx.strokeStyle='#FFF8DF';ctx.fillStyle='#713B16';
        ctx.strokeText(text,x,y);ctx.fillText(text,x,y);
      }
      ctx.restore();return;
    }
    if(e.kind==='overload'){
      if(!Number.isFinite(e.radius)||e.radius<=0)return;
      ctx.save();
      ctx.fillStyle=this.colors[e.element]??this.colors.fire;ctx.strokeStyle=e.element==='thunder'?'#644A85':'#713B16';ctx.lineWidth=1.5;
      // The outer ring is the authoritative footprint, including at reduced motion.
      ellipse(ctx,p.x,p.y,e.radius*this.sx,e.radius*this.sy);
      ctx.globalAlpha=.12*(this.reduced?1:1-age*.3);ctx.fill();
      ctx.globalAlpha=this.reduced ? .75 : 1-age*.7;ctx.stroke();ctx.restore();return;
    }
    const r=this.reduced?5:3+age*5;
    ctx.save();ctx.globalAlpha=1-age;ctx.strokeStyle=e.kind==='death'?'#85735E':'#52604F';ctx.lineWidth=1.2;
    if(e.kind==='death'){
      ctx.beginPath();ctx.ellipse(p.x,p.y-7,r,r*.65,0,.2,2.3);ctx.stroke();
      if(!this.reduced)line(ctx,[[p.x-r*.7,p.y-10],[p.x-r,p.y-12]]);
    }else{
      line(ctx,[[p.x-r,p.y-9],[p.x-r*.4,p.y-7]]);line(ctx,[[p.x+r*.4,p.y-10],[p.x+r,p.y-12]]);
    }
    ctx.restore();
  }
  dispose(){this.disposed=true;cancelAnimationFrame(this.raf);this.resizeObserver.disconnect();}
}
