function draw(t){
 T=t; U=demo.gameTime(t);
 let pulse=0,zoom=0,pan=0;dim=0;
 const shake=(a,s,l=.32)=>{let p=U-a;if(p>=0&&p<l)pulse+=s*(1-p/l)**2};
 for(let a of dragons){let d=U-a,q=smooth(d/.46)*(1-smooth((d-1.55)/.81));dim+=.23*q;zoom+=.039*q;shake(a+.63,4);shake(a+.95,2.4,.5)}
 for(let a of storms){let d=U-a,s=smooth(d/.47)*(1-smooth((d-1.78)/.83));dim+=.34*s;zoom+=.044*s;[1.5,2.4,6].forEach((v,i)=>shake(a+.55+.5*i,v))}
 for(let t of [30.8,31.3,31.8])shake(t,2);shake(42.45,7.5,.46);
 zoom+=.054*smooth((U-41.85)/.6)*(1-smooth((U-42.61)/.86));dim+=.31*smooth((U-41.85)/.76);
 c.setTransform(cv.width/720,0,0,cv.height/1440,0,0);c.lineJoin='round';c.lineCap='round';c.imageSmoothingQuality='high';
 rect(0,0,720,1440,'#11162a');
 at();c.beginPath();c.rect(0,0,720,1145);c.clip();
 at(360+pulse*sin(U*119),1072+pulse*cos(U*98),0,1,1+zoom);c.translate(-360,-1072);
 scenery();for(let a of dragons)dragonStain(a);
 for(let b of bolts)if(abs(U-b.at)<1.104)skyFall(c,U-b.at,b.index,b.x,b.y,127+b.index*19,0);
 const live=mob.filter(e=>e.start<=U&&e.death+1>U).sort((a,b)=>loc(a,U).y-loc(b,U).y);
 for(let e of live)mobDraw(e);
 bossMove();for(let a of dragons)dragon(a);
 for(let h of hits)impact(h);
 for(let b of bolts)if(abs(U-b.at)<1.104)skyFall(c,U-b.at,b.index,b.x,b.y,127+b.index*19,1);
 finale();for(let h of hits)scoring(h);
 pop();pop();
 tray();
 // Launch in the hand's local frame. The front rank and every HUD label occlude passing attacks.
 for(let q of shots)if(U>q.at&&U<q.end+.22){
 if(q.i>=7&&!q.chain){
   // The occupied front cells occlude shots from the row behind them.
   at();c.beginPath();c.rect(0,0,720,1144);c.rect(0,1222,720,78);
   for(let i=0;i<8;i++)c.rect(19+i*96,1144,10,78);
   c.clip();projectile(q);pop()
 }else projectile(q)
 }
 party();status();
 for(let a of dragons)callout(a,2,'火龙穿行',a===19.5);
 for(let a of storms)callout(a,3,'天雷三击',false);
 header();endBanner();
 if(T>=19.5&&T<24.5){
 const age=T-19.5;
 const loc=age<=.36?age:age<3.05?.36+(age-.36)*(1.9-.36)/(3.05-.36):age<3.8?1.9+(age-3.05)*.46/.75:age<4.66?2.36+(age-3.8)*.54/.86:2.9+(age-4.66)*.1/.34;
 drawOffer(c,loc,0,ui)
 }
 if(T>49.5)rect(0,0,720,1440,'rgba(4,7,18,'+smooth((T-49.5)/.5)+')')
}
window.sceneReady=Promise.all([ready,faceReady]).then(()=>{
 draw(0);if(!location.search){let s=performance.now();function loop(t){draw(((t-s)/1000)%50);requestAnimationFrame(loop)}requestAnimationFrame(loop)}
})
