// D355–356. Independent quads in the StageArt format. GOD-015, panel 11.
// The two phoenix strips share a shoulder pivot. Positive Y is aft.
const {sin,cos,PI}=Math, tau=PI*2;
const defs='<defs><radialGradient id="glow"><stop stop-color="#fff"/><stop offset=".22" stop-color="#eacaff" stop-opacity=".96"/><stop offset=".49" stop-color="#b782ff" stop-opacity=".73"/><stop offset="1" stop-color="#6110e9" stop-opacity="0"/></radialGradient><radialGradient id="ice"><stop stop-color="#fff"/><stop offset=".5" stop-color="#75eaff" stop-opacity=".77"/><stop offset="1" stop-color="#239eff" stop-opacity="0"/></radialGradient></defs>';
function poly(points,fill,edge='none',w=.55){
 return '<polygon points="'+points+'" fill="'+fill+'" stroke="'+edge+'" stroke-width="'+w+'"/>';
}
function line(d,c,w,alpha=1){
 return '<path d="'+d+'" fill="none" stroke="'+c+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+w+'" opacity="'+alpha+'"/>';
}
const aura=(x,y,r,h=r,key='glow')=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+r+'" ry="'+h+'" fill="url(#'+key+')"/>';
function facet(x,y,tx,ty,w,light,mid,dark='#2464bc'){
 const d=Math.hypot(tx-x,ty-y),u=(x+tx)*.5,v=(y+ty)*.5,n=(ty-y)*w/d,m=(x-tx)*w/d;
 const a=[x,y],b=[u+n,v+m],c=[tx,ty],e=[u-n,v-m],p=[u+.25*n,v+.25*m];
 return poly([a,b,c,e],dark,'#e5fcff',.93)+poly([a,b,c,p],mid)+poly([p,c,e],light)+line('M'+a+'L'+p+' '+c,'#f4ffff',.54);
}
const phoenix=require('./ice-phoenix.cjs');
function orb(i){
 let s='<g transform="translate(23,23) rotate('+(i*360/16)+')">';
 for(let j=0;j<11;j++)s+='<g transform="rotate('+(360*j/11)+')">'+facet(0,-4,0,-20+j%3*1.6,3,'#e2ffff','#62cfff')+'</g>';
 for(let j=0;j<11;j++){
  const pt=k=>[12.5*cos(k*tau/11),12.5*sin(k*tau/11)];
  s+=poly([pt(j),pt(j+1),[-3,-3]],['#6fc7ff','#aedcff','#509edc','#2779bc'][j%4],'#d0fcff',.5);
 }
 return s+'</g>'+line('M14 21Q15 14 23 14','#efffff',1.9)+aura(19,17,6,6,'ice');
}
// Local lightning strip from emitter at y=320 to tip at y=0.
// A broad translucent penumbra surrounds a tapered white filament and one hairline.
function beam(i){
 const t=i*tau/10;
 const pts=Array.from({length:65},(_,k)=>{
   const u=k/64,env=sin(u*PI);
   return [16+env*(3.2*sin(u*10+t)+1.25*sin(u*27-2*t)+.63*sin(3.6*k+t)+.42*cos(2.1*k-3*t)),320-k*5];
 });
 const d='M'+pts.join(' ');
 const thin=pts.map(([x,y],k)=>[x+sin(k*PI/64)*(2.5*sin(k*.17+2*t)+1.6*cos(k*.37-t)),y]);
 const edge=sign=>pts.map(([x,y],k)=>[x+sign*(.32+.96*Math.pow(sin(k*PI/64),.7)*(.74+.23*sin(k*.31+t)+.17*cos(k*.75-t))),y]);
 return line(d,'#6026ce',17,.073)+line(d,'#6414d7',11,.17)+line(d,'#8834fa',6.7,.35)+line(d,'#c690ff',3.75,.85)+line('M'+thin.join(' '),'#edd4ff',.8,.76)+poly([...edge(1),...edge(-1).reverse()],'#fffaff');
}
function tip(i,hit){
 const t=i*tau/8,u=hit?i/8:0;
 const r=hit?15+u*15:14+2*sin(t);
 let s='<g transform="translate(32,32)" opacity="'+(1-u*u)+'">'+aura(0,0,r)+aura(0,0,r*.8);
 for(let j=0;j<(hit?14:7);j++){
  const angle=j*2.4+(hit?.1:i*.24),len=(hit?14:7)*(1+.42*sin(j*71+t*.4)+u*.48);
  const d='M0 0L'+[.18*len,1.3*cos(t+j)]+' '+[len*.58,-1.5*sin(t+j)]+' '+[len*.55,.83+sin(j+t)]+' '+[len,.9*cos(j)];
  s+='<g transform="rotate('+(angle*180/PI)+')">'+line(d,'#bc60ff',2.6,.51)+line(d,'#fff7ff',j%3?.72:1.33,.97)+'</g>';
 }
 // Keep the hot center clear even against pale grass.
 const heart=(hit?5.9:3.9)+.85*sin(t);
 return s+aura(0,0,10+sin(t))+'<circle r="'+heart+'" fill="#fcf8ff" opacity=".92"/>'+'</g>';
}
module.exports=async(sharp,save,strips)=>{
 const frost=await phoenix.load(sharp);
 for(const [key,w,h,ox,oy,count,cols,paint] of [
   ['crystalWing',124,126,62,44,16,4,i=>phoenix.layer(i,false)],
   ['chargedWing',124,126,62,44,16,4,i=>phoenix.layer(i,true)],
   ['iceOrb',46,46,23,23,16,4,orb],
   ['filament',32,320,16,320,10,10,beam],
   ['chargeTip',64,64,32,32,8,4,i=>tip(i,false)],
   ['chargeHit',64,64,32,32,8,4,i=>tip(i,true)]
 ]){
   const cw=w*2+4,ch=h*2+4;
   const frames=[];
   for(let i=0;i<count;i++){
     const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w*2+'" height="'+h*2+'" viewBox="0 0 '+w+' '+h+'">'+defs+paint(i)+'</svg>';
     if(key==='crystalWing')frames.push({...frost(i),left:i%cols*cw+2,top:Math.floor(i/cols)*ch+2});
     frames.push({input:Buffer.from(svg),left:i%cols*cw+2,top:Math.floor(i/cols)*ch+2});
   }
   const pixels=await sharp({create:{width:cols*cw,height:Math.ceil(count/cols)*ch,channels:4,background:'#00000000'}}).composite(frames).png({palette:true,colours:256,effort:4}).toBuffer();
   save(key+'.png',pixels);strips[key]={w,h,ox,oy,cw,ch,count,cols};
 }
};
