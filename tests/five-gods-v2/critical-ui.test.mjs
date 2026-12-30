// PROTOTYPE - NOT FOR PRODUCTION
// D340 controlled view fixtures. Combat math and live frame checks run separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleProjection} from '../../prototypes/five-gods-v2/adapter/projection.mjs';
import {BattleRenderer} from '../../prototypes/five-gods-v2/ui/renderer.mjs';
import {BattleView} from '../../prototypes/five-gods-v2/ui/view.mjs';
import {GODS} from '../../prototypes/five-gods-v2/ui/strings.mjs';

function fixture() {
  const entries = [], projection = new BattleProjection();
  const session = {now:2, paused:false, units:[], waveStarts:[0], totals:{choices:0},
    traceSince:cursor=>({entries:entries.slice(cursor), nextCursor:entries.length}),
    choiceState:{entries:[]}, progression:{normal:{}}};
  const rates = {wind:300, thunder:305, water:550, fire:1495, ice:1500};
  const battle = {session, criticalProfile:god=>({criticalBp:rates[god], criticalMultiplier:1.75}),
    targets:[{originalId:'enemy', position:{x:25,y:30}, hp:0, alive:false}],
    actors:{projectiles:new Map(), activePets:()=>[]}, field:{instances:[]}, book:{instances:[]},
    abilities:{instances:new Map(),config:{gods:Object.fromEntries(GODS.map(g=>[g,{}]))}}};
  const config={rules:{summon_first_cost:5, summon_cost_step:1, summon_cost_band:2, xp_curve_offset:5, xp_threshold_multiplier:1},waves:[]};
  const frame=()=>projection.frame(battle,{cards:{cards:[]},config,rosterMeta:{summonCount:0}});
  return {entries,projection,session,frame};
}

test('the pause panel shows each god’s current crit rate, including hundredths, and the shared multiplier',()=>{
  const {session,frame}=fixture();
  session.paused=true;
  const markup=BattleView.prototype.dialogMarkup('paused',{frame:frame()});
  assert.match(markup,/暴击率/);
  for(const label of ['3%','3.05%','5.5%','14.95%','15%','1.75']) assert.ok(markup.includes(label),label);
  assert.match(markup,/data-action="resume"/);
});

test('only positive critical hits display actual HP loss once, even on a killing blow and amid crowded flashes',()=>{
  const {entries,projection,frame,session}=fixture();
  const hit={action:'combat',kind:'resolved-hit',at:2,targetId:'enemy',hpLoss:12.6,rawDamage:75,critical:true};
  entries.push(hit,{...hit,critical:false},{...hit,hpLoss:0},{...hit,action:'ignored'},
    {action:'combat',kind:'overload-explosion',at:2,center:{x:25,y:30},radius:2});
  for(let i=0;i<10;i++)projection.effect({kind:'hit',position:{x:i,y:i}},session.now);
  const {fx}=frame();
  assert.equal(fx.length,6);
  assert.ok(fx.some(effect=>effect.kind==='overload'));
  const labels=fx.filter(effect=>effect.kind==='critical');
  assert.equal(labels.length,1);
  assert.equal(labels[0].hpLoss,12.6);
  assert.deepEqual(labels[0].position,{x:25,y:30});
  assert.deepEqual(frame().fx,fx);
  session.now+=1;
  assert.equal(frame().fx.length,0);
});

test('critical text stays on screen and static with reduced motion',()=>{
  const calls=[];
  const ctx={save(){},restore(){},strokeText(){},measureText:()=>({width:58}),fillText:(...args)=>calls.push(args)};
  const renderer={reduced:true,largeText:true,w:360,h:410,point:()=>({x:5,y:10})};
  const effect={kind:'critical',hpLoss:12.6,at:2,duration:.5,position:{x:1,y:99}};
  for(const now of [2,2.25])BattleRenderer.prototype.effect.call(renderer,ctx,effect,now);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0],calls[1]);
  assert.match(calls[0][0],/暴.*12\.6/);
  assert.ok(calls[0][1]>=29&&calls[0][2]>44);
});

test('the team card is labeled as team-wide and its bonus is readable in the accessible name',()=>{
  const candidates=[{id:'team_critical',unit_type:'team',kind:'normal',level:1,name:'会心',stats:{criticalBonusBp:700}}];
  const markup=BattleView.prototype.dialogMarkup('choices',{frame:{choice:{candidates}}});
  assert.match(markup,/全队强化/);
  assert.match(markup,/aria-label="会心，全队暴击率 \+7 个百分点"/);
  assert.doesNotMatch(markup,/普攻强化/);
});

test('only the lobby settings expose training preview, including the replay lobby after a result',()=>{
  for(const phase of ['lobby','result','paused']){
    const settingsBack=phase==='paused'?'paused':'lobby';
    const markup=BattleView.prototype.dialogMarkup('settings',{settingsBack,frame:{phase,trainingPreviews:[0,20,100]}});
    if(phase==='paused')assert.doesNotMatch(markup,/training-preview/);
    else{
      assert.deepEqual([...markup.matchAll(/data-count="(\d+)"/g)].map(m=>m[1]),['0','20','100']);
      assert.match(markup,/仅本局/);
      assert.doesNotMatch(markup,/不改变战斗规则/);
    }
  }
  const paused=BattleView.prototype.dialogMarkup('settings',{settingsBack:'lobby',frame:{phase:'paused',trainingPreviews:[0,20,100]}});
  assert.doesNotMatch(paused,/training-preview/);
});
