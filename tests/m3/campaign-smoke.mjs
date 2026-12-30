// Long-running runtime exercise: node tests/m3/campaign-smoke.mjs [--untrained] [stage ...]
// Equal high training is a diagnostic fixture. It proves no difficulty/clear-rate target.
import assert from 'node:assert/strict';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

const untrained=process.argv.includes('--untrained');
const level=untrained?0:2000;
const selected=process.argv.slice(2).filter(x=>x!=='--untrained').map(Number);
// M2.10 no-ad policy. Choose a useful card for this roster, merge only under slot pressure.
const priority=['thunder_core_1','thunder_core_2','wind_core_1','fire_core_1','thunder_5','thunder_dual',
  'thunder_7','ice_core_1','wind_multi','water_core_1','fire_core_2','wind_core_2','ice_core_2',
  'fire_dual','wind_enlarge','ice_dual','water_core_2','team_critical','ice_pierce',
  'fire_speed','wind_attack','fire_attack','ice_attack'];
export function play(engine) {
  const send=(op,payload)=>{
    const reply=engine.handle(op,payload);
    assert.ok(reply.accepted,op+': '+reply.reason);
    return reply.frame;
  };
  const {pendingChoices,roster,coins}=engine.frame();
  const {units,capacity,nextCost}=roster;
  if (pendingChoices) {
    const {choice}=send('openChoices');
    const score=id=>priority.indexOf(id)+(id==='team_critical'||units.some(u=>id.startsWith(u.god+'_'))?0:25);
    const cardId=choice.candidates.map(card=>card.id).sort((a,b)=>score(a)-score(b))[0];
    send('choice',{choiceId:choice.id,action:{op:'select',cardId}});
    send('choice',{choiceId:choice.id,action:{op:'confirm'}});
  } else if(coins>=nextCost && units.length<capacity)send('summon');
  else if(units.length>=capacity-1){
    const sorted=units.slice().sort((a,b)=>a.tier-b.tier);
    for(const u of sorted){
      const v=sorted.find(t=>t.god===u.god&&t.tier===u.tier&&t.id!==u.id&&t.tier<5);
      if(!v)continue;
      send('merge',{sourceId:u.id,targetId:v.id,sourceSlot:u.slot,targetSlot:v.slot});
      break;
    }
  }
}
if(import.meta.main)for (const stage of selected.length ? selected : [1,2,3,7,15,51,100,200]) {
  let serial=0;
  const engine=createEngine(37,'live',{
    stage,identity:()=>String(++serial),clock:()=>1700000000000,
    training:()=>({fire:level,wind:level,water:level,thunder:level,ice:level}),
  });
  const preference=untrained?'thunder':'fire';
  assert.equal(engine.handle('start',{preference}).accepted,true);
  const step=untrained?.75:3;
  for(let elapsed=0;elapsed<=600 && !engine.battle.session.result;elapsed+=step) {
    if(untrained)play(engine);
    else for(let x=0;x<6;x++)if(!engine.handle('summon').accepted)break;
    engine.advance(step);
  }
  const state=engine.battle.save().ledger;
  const revived=state.enemies.filter(row=>row.revived).length;
  const expected=engine.data.config.waves.flatMap(w=>w.batches.flatMap(b=>b.enemies)).filter(id=>id==='reviver').length;
  assert.ok(state.result,'unresolved stage '+stage);
  assert.equal(new Set(state.rewards.map(row=>row.originalId)).size,state.rewards.length);
  if(!untrained||state.result.outcome==='victory'){
    assert.equal(state.result.outcome,'victory','stage '+stage);
    assert.equal(state.rewards.length,252);
    assert.equal(revived,expected);
  }
  console.log(JSON.stringify({stage,seed:37,preference,trainingPerGod:level,revived,originals:state.rewards.length,wall:state.wallHp,...state.result}));
}
