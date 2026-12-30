const $=s=>document.querySelector(s);
const gods=['wind','thunder','water','fire','ice'];
const glyphs=new Set(['item-007','summon']);
const img=(name,cls='')=>`<img draggable="false" class="${cls}" alt="" src="${glyphs.has(name)?`icons/${name}.svg`:`assets/${name}.png`}">`;
const icon=(name,cls,label)=>`<div class="${cls}" role="img" aria-label="${label}">${img(name)}</div>`;
const stars=n=>'<span class="stars">'+img('star').repeat(n)+'</span>';
function home(d,j,g){
 const e='element'+j;
 return `${img('home'+j,'land')}<div class="light"></div>
 <div class="resources"><div>${img('item-012')}<b>18<small> / 50</small></b></div><div>${img('item-003')}<b>500</b></div></div>
 <div class="selector">
 <div class="chapter"><span>第 <b>${g}</b> 关</span><div class="record" role="img" aria-label="通关记录">${img('record')}</div></div>
 ${icon('arrow','previous','上一关')}<div class="title">${img('banner')}<h2>${d.title}</h2></div>${icon('arrow','next','下一关')}</div>
 <div class="air">${img('peng')}</div>
 <div class="ground left">${img('march')}</div><div class="ground right">${img(e)}</div>
 <div class="team">${img('dais','terrace')}<div>${gods.map(n=>img(n,n)).join('')}</div></div>
 <div class="begin">${img('gold','gold')}<strong>开 战</strong><span class="cost">${img('item-012')}5</span></div>
 <div class="chest" role="img" aria-label="首通宝箱，尚未通关">${img('item-004')}${img('padlock','tiny')}<span>首通宝箱</span></div>
 <div class="tabs"><div class="active">${img('cross')}<b>战斗</b></div><i></i><div>${img('bloom')}<b>五神培养</b></div></div>`;
}
function battle(d,j,g){
 const e='element'+j;
 const foe=(id,x,y,w,life=0)=>`<div class="foe" style="left:${x}%;top:${y}%;width:${w}%">${life?'<i style="--life:'+life+'%"></i>':''}${img(id)}</div>`;
 return `${img('battle'+j,'land')}<div class="light"></div>
 <div class="battleLevel">第 ${g} 关</div>
 <div class="timer"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>01:12</div>
 <div class="wave"><label>第 <b>2</b> / 5 波</label><div class="line"><i></i><i></i><i></i><i></i><i></i></div></div>
 <div class="pause" role="img" aria-label="暂停"><i></i><i></i></div>
 ${icon('stats','stats','查看伤害统计')}
 <div class="portraits">${[e,...gods].map((n,i)=>`<div role="img" aria-label="${i?['风','雷','水','火','冰'][i-1]+'神已选词条 '+[1,0,0,0,0][i-1]:'本关怪物信息'}">${img(i?'portrait-'+n:e)}${i?'<b>'+[1,0,0,0,0][i-1]+'</b>':''}</div>`).join('')}</div>
 ${foe('march',34,22,11.7,84)}${foe(e,58,27,12.8,75)}${foe('march',21,34,11.4)}
 ${foe('march',45,40,12,52)}${foe(e,73,39,11.6)}${foe('run',29,50,12.6,34)}${foe(e,58,52,12.4,57)}${foe('march',75,58,11.2,29)}
 <div class="hit">128</div>${img('vfx-012','fx gust')}${img('vfx-004','fx thunderbolt')}${img('vfx-001','fx fireball')}
 <div class="keep">
 <div class="funds">${img('item-007')}85</div>
 <div class="hp">${img('shield')}<div class="track"><span></span></div><strong>${Math.round((3000+500*(g-1)/49)*.82).toLocaleString('en-US')}</strong></div>
 <div class="summon" role="img" aria-label="召唤，消耗 35 金币">${img('summon','shine')}<b>35</b></div>
 ${img('rampart','wall')}
 <div class="grid">${Array.from({length:14},(_,i)=>`<div class="slot ${i<5?'occupied':i===5?'vacant':'locked'}">${i<5?img('seat','base')+img(gods[i],'unit')+stars(1):i===5?'<span></span>':img('padlock','lock')}</div>`).join('')}</div>
 <div class="tools">
 <div class="skill ready" role="img" aria-label="升星灵符，已就绪">${img('relic')}${img('item-010','spell')}</div>
 <div class="idol" role="img" aria-label="开卡神像，待选 1 份">${img('idol')}<b>1</b></div>
 <div class="skill cooldown" role="img" aria-label="集火令，冷却 28 秒">${img('relic')}${img('item-013','spell')}<span>28</span></div>
 </div></div>`;
}
function render(j){
 const d=themes[j],g=d.stage+6;
 $('#home').innerHTML=home(d,j,g);$('#battle').innerHTML=battle(d,j,g);
 [...document.querySelectorAll('nav button')].forEach((b,i)=>{b.setAttribute('aria-pressed',i===j)});
 document.querySelectorAll('figcaption').forEach((f,i)=>{f.innerHTML='<a href="screens/'+(i?'battle':'home')+'-'+d.id+'.png">'+(i?'对局界面':'关卡首页')+'　↗</a>'});
}
themes.forEach((d,i)=>{const b=document.createElement('button');b.textContent=d.title;b.onclick=()=>render(i);$('nav').append(b)});
render(0);
