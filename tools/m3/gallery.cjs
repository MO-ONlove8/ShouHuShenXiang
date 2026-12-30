// Portable review page, deliberately outside the playable build. Reads the same
// PNG rectangles, guide text and compressed audio as the Cocos battle.
const {directory,version}=require('../m2/delivery.cjs');
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {enemyGuide}=require('../../src/creator/assets/EnemyGuide.ts');
const {enemyFrames,portraits}=require('../../src/creator/assets/EnemyFrames.ts');
const {frontFrames}=require('../../src/creator/assets/FrontFrames.ts');
const {enemies}=require('../../data/m3_campaign.json');
const {strips}=require('../../src/creator/assets/resources/play_ui.json');
const {clips}=require('../../src/creator/assets/resources/audio_bank.json');
assert.ok(version==='m35'||version.startsWith('m4'),'The alternating-hop gallery requires the M35 animations');
const asset=(file,type='image/png')=>'data:'+type+';base64,'+fs.readFileSync(path.resolve(__dirname,'../../src/creator/assets/resources',file)).toString('base64');
const atlases={};
const ids=Object.keys(enemyFrames);
const keys=new Set(['castGuide',...ids.flatMap(id=>[enemyFrames[id].sheet,frontFrames[id].sheet])]);
for(const key of keys)atlases[key]={...strips[key],url:asset(key+'.png')};
const actions={
 charger:'伏身冲刺',striker:'举锤蓄力',weaver:'侧身交替跳',frost_shell:'滑退',flame_coat:'火拳',thunder_mark:'受击',wind_sail:'扑击',
 shifter:'切换火相',shield:'护幕耗尽',stubborn:'破冰',steady:'抗推',recoil:'反冲加速',healer:'展翅治疗',reviver:'倒地复起',
 raider:'冲锋',tide_thunder:'开合露核',siege:'霸体重砸',magma_frost:'熔甲转霜甲'
};
// Each pose carries its own sheet. Numbers shared by the old action bank and
// a new front gait do not identify the same sprite. One beat is a held pose.
const beat=225,fieldY=4.24,fieldX=3.14;
// A repeatable example of a legal route. Each endpoint is the next takeoff,
// including the loop seam. No battle RNG or save data on this page.
function hops(poses,spec){
    assert.equal(poses.length,16);
    assert.equal(spec.hop_max_streak,1);
    const dx=spec.zigzag_side*fieldX,dy=spec.zigzag_forward*fieldY;
    const period=1000*Math.hypot(spec.zigzag_side,spec.zigzag_forward)/spec.hop_speed;
    const wait=period*spec.hop_ground_ratio,frames=[];
    // Land facing right before the right-facing attack in the full demo.
    for(const side of [-1,1]){
        for(const [i,p] of poses.entries()){
            const facing=i<3?-side:i===3?1:side;
            frames.push({...p,ms:(i<8?wait:period-wait)/8,
                hop:{x:-side*dx/2,dx:side*dx,dy,flight:i-8,facing}});
        }
    }
    return frames;
}
function tracks(id){
    const a=enemyFrames[id],front=frontFrames[id],spec=enemies[id].actor;
    const pose=(sheet,index,ms=beat,x=0,y=0)=>{
        assert.ok(Number.isInteger(index)&&index>=0&&index<strips[sheet].count,id+' '+sheet+' '+index);
        return {sheet,index,ms,x,y};
    };
    const cast=indices=>indices.map(i=>pose(a.sheet,i));
    const cycle=Math.max(850,Math.min(1120,1000*front.stride/(spec.speed*fieldY)));
    const steps=start=>Array.from({length:front.count},(_,i)=>pose(front.sheet,start+i,cycle/front.count));
    const walk=steps(front.start),attack=cast(a.attack);
    let sequence;
    if(id==='weaver'){
        sequence=hops(walk,spec);
        return {walk:sequence,attack,sequence};
    }else if(['charger','raider','recoil'].includes(id)){
        // A planted pause and a fast cycle toward the bottom of the stage.
        const speed=spec.dash_speed??spec.speed*(1+spec.recoil_bonus);
        const ms=1000*front.stride/(speed*fieldY*front.count);
        const distance=front.stride*(spec.boss?506/strips.castLeaders.w:473/strips.castField.w);
        const surge=walk.map((p,i)=>({...p,ms,y:15-distance*(1-i/front.count)}));
        sequence=[{...surge[0],ms:beat},...surge,{...walk[0],ms:beat,y:15}];
    }else if(id==='shifter'||id==='magma_frost'){
        sequence=[...cast(a.special),...steps(front.alt),...cast(a.altAttack)];
    }else if(id==='siege'){
        sequence=cast([...a.special,...a.attack.slice(2)]);
    }else sequence=a.special.length?cast(a.special):attack;
    return {walk,attack,sequence};
}
const data=ids.map(id=>{
    const name='foe_'+id;
    return {...enemyGuide[id],...tracks(id),id,portrait:portraits.indexOf(id),action:actions[id],
      gain:clips[name].gain,audio:asset('sfx/'+name+'.mp3','audio/mpeg')};
});
fs.mkdirSync(directory,{recursive:true});
const html=`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>守护神像 · 五境怪物图鉴</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#163d40;background:#f4f1e4;font:16px/1.55 'Microsoft Yahei',sans-serif}
header{background:#123d41;color:#fff8dd;border-bottom:4px solid #d8a75d}
.wrap,main{max-width:1180px;margin:auto;padding:24px clamp(15px,4vw,46px)}
.kicker{color:#f9cc83;letter-spacing:.26em;font-size:12px;font-weight:bold}h1{font:bold clamp(25px,4vw,36px)/1.3 'STKaiti','KaiTi',serif;margin:8px 0}
p{margin:0}header p{color:#c1dfd5;font-size:14px}nav,.controls{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
nav{margin:0 0 22px;justify-content:space-between}
button,select{font:inherit;cursor:pointer;border:1px solid #a6b9af;border-radius:12px;padding:8px 14px;min-height:44px;background:#fffdf5;color:#164949}
button[aria-pressed=true],button:hover{background:#18585a;color:#fffbe8;border-color:#18585a}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(305px,100%),1fr));gap:20px}
article{position:relative;border-radius:20px;overflow:hidden;background:#fffdf6;box-shadow:0 3px 0 #d5d6be;border:1px solid #d6d8c4}
.stage{background:radial-gradient(ellipse at center,#fbf9e3 4%,#dae7d3 76%,#cad9c6 100%);position:relative;border-bottom:1px solid #dae3c9}
[data-kind=首领] .stage{background:radial-gradient(ellipse at center,#f9fad7,#f3d1ac)}.stage canvas{display:block;margin:auto;width:100%;max-width:360px}
.state,.kind{position:absolute;top:13px;left:14px;color:#245d53;font-weight:bold;font-size:13px}.state{left:auto;right:14px;color:#634c31}
.text{padding:16px 18px 18px}h2{font-size:21px;display:flex;align-items:center;gap:10px;margin:0 0 10px}
h2 canvas{width:43px;height:43px;background:#214748;border-radius:50%;border:2px solid #d29c52}
h2 button{font-size:14px;margin-left:auto;padding:4px 11px;min-height:40px}
.tip{color:#216956;margin:5px 0 0}.foot{font-size:13px;color:#4b6860;padding:26px 0 0}
@media(max-width:530px){.wrap,main{padding:18px 13px}button,select{font-size:14px;padding:7px 10px}nav{gap:14px}.text{font-size:15px}}
</style>
<header><div class="wrap"><div class="kicker">守护神像　/　五境行记</div><h1>十八种新怪物</h1><p>查看步态和出手，辨认特殊动作。点「听音效」可单独试听。</p></div></header>
<main><nav><div class="controls" id="filters"></div><div class="controls"><select id="mode" aria-label="动作"><option value="loop">完整演示</option><option value="walk">移动</option><option value="attack">攻击</option><option value="sequence">招牌动作</option></select><button id="pause">暂停</button><button id="step">下一帧</button></div></nav>
<section></section><p class="foot">演示按动作分段循环。实际战斗由移速、前摇、命中和受控状态决定动作时机。</p></main>
<script>
const sheets=${JSON.stringify(atlases)},data=${JSON.stringify(data)};
for(const s of Object.values(sheets)){s.image=new Image;s.image.src=s.url}
let sound,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,last=performance.now();
const $=s=>document.querySelector(s),mode=$('#mode'),pause=$('#pause');
function draw(canvas,s,i,w,x,y,hop,progress){
 const c=canvas.getContext('2d');c.clearRect(0,0,canvas.width,canvas.height);
 if(!s.image.naturalWidth)return;
 c.save();c.translate(x,y);
 const scale=w/s.w;
 let air=0;
 if(hop){
   const t=hop.flight<0?0:(hop.flight+progress)/8;
   // Follow the ground plane only in flight. The departing mark recedes
   // while the new shadow advances. Grounded frames hold exactly still.
   const follow=t*t*(3-2*t);
   air=4*t*(1-t);
   c.translate(hop.x*scale,-follow*hop.dy*scale);
   if(air>0){
     c.globalAlpha=air*(1-t);
     c.fillStyle='#ae8e5e85';
     for(const side of [-1,1]){
       c.beginPath();c.ellipse(side*30,0,10,6,side*.23,0,Math.PI*2);c.fill();
     }
     c.globalAlpha=1;
   }
   c.translate(t*hop.dx*scale,t*hop.dy*scale);
 }
 if(s!==sheets.castGuide){
   const spread=1-air*.36;
   c.beginPath();c.ellipse(0,0,86*spread,12*spread,0,0,Math.PI*2);c.fillStyle='#42575135';c.fill();
 }
 if(hop){c.translate(0,-air*15*scale);c.scale(hop.facing,1)}
 c.drawImage(s.image,i%s.cols*s.cw+2,Math.floor(i/s.cols)*s.ch+2,s.cw-4,s.ch-4,-s.ox*scale,-s.oy*scale,w,s.h*scale);
 c.restore();
}
for(const [n,u] of data.entries()){
 const el=u.el=document.createElement('article');el.dataset.kind=u.kind;
 el.innerHTML='<div class="stage"><span class="kind">'+String(n+1).padStart(2,'0')+'　'+u.kind+'</span><span class="state"></span><canvas width="720" height="424"></canvas></div><div class="text"><h2><canvas width="108" height="108"></canvas>'+u.name+'<button aria-label="试听'+u.name+'音效">听音效</button></h2><p>'+u.detail+'</p><p class="tip">应对　'+u.tip+'</p></div>';
 $('section').append(el);u.sprite=el.querySelector('canvas');u.caption=el.querySelector('.state');
 el.querySelector('button').onclick=()=>{if(sound)sound.pause();sound=new Audio(u.audio);sound.volume=u.gain;sound.play()};
 u.loop=[...u.walk,...u.walk,...u.attack,...u.sequence];
 u.index=u.elapsed=0;
}
for(const name of ['全部','基础','元素','精英','首领']){
 const btn=document.createElement('button');btn.textContent=name;btn.setAttribute('aria-pressed',name==='全部');
 $('#filters').append(btn);btn.onclick=()=>{
   for(const b of $('#filters').children)b.setAttribute('aria-pressed',b===btn);
   for(const u of data)u.el.hidden=name!=='全部'&&name!==u.kind;
   reset();
 };
}
function reset(){
 last=performance.now();
 for(const u of data){
   u.index=u.elapsed=0;
   draw(u.el.querySelector('h2 canvas'),sheets.castGuide,u.portrait,103,54,54);
 }
 paint(0);
}
function paint(delta,step=false){
 for(const u of data){
   if(u.el.hidden)continue;
   const group=mode.value,seq=u[group],before=u.index;
   u.elapsed=step?seq[before].ms:u.elapsed+delta;
   while(u.elapsed>=seq[u.index].ms){
     u.elapsed-=seq[u.index].ms;
     u.index=(u.index+1)%seq.length;
   }
   const i=u.index,p=seq[i],sheet=sheets[p.sheet];
   if(delta&&before===i&&!p.hop)continue;
   const state=group==='loop'?(i<2*u.walk.length?'walk':i<2*u.walk.length+u.attack.length?'attack':'sequence'):group;
   const scale=u.kind==='首领'?506/sheets.castLeaders.w:473/sheets.castField.w;
   // Keep the attack on the last footprint. Standalone attacks stay centred.
   const landing=group==='loop'&&state==='attack'&&u.walk[0].hop?u.walk[0].hop.x*scale:0;
   draw(u.sprite,sheet,p.index,sheet.w*scale,360+p.x+landing,376+p.y,p.hop,u.elapsed/p.ms);
   const caption=p.hop?u.action:state==='walk'?'移动':state==='attack'?'攻击':u.action;
   if(u.caption.textContent!==caption)u.caption.textContent=caption;
 }
}
function toggle(){pause.textContent=paused?'播放':'暂停'}
pause.onclick=()=>{paused=!paused;toggle()};
$('#step').onclick=()=>{paused=true;toggle();paint(0,true)};
mode.onchange=reset;
function tick(now){if(!paused)paint(Math.max(0,Math.min(220,now-last)));last=now;requestAnimationFrame(tick)}
toggle();Promise.all(Object.values(sheets).map(s=>s.image.decode())).then(()=>{reset();requestAnimationFrame(tick)});
</script></html>`;
fs.writeFileSync(path.join(directory,'18种怪物动作图鉴.html'),html);
console.log('Exported',ids.length,'actors, bytes',Buffer.byteLength(html));
