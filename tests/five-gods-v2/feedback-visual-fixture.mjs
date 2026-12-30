// PROTOTYPE - NOT FOR PRODUCTION
// A controlled layout observes real automatic attacks; it is not natural-play evidence.
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {BattleProjection} from '../../prototypes/five-gods-v2/adapter/projection.mjs';

const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([key,file])=>
  [key,JSON.parse(await readFile(new URL(`../../prototypes/five-gods-v2/data/${file}.json`,import.meta.url),'utf8'))])));
const input=structuredClone(data);
input.config.rules.original_enemy_count=3;input.config.enemies.marcher.health=1000000;
input.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:['marcher','marcher','marcher']}]}];
input.runtimeConfig.layout.unit_x_by_slot.fill(50);
let battle,seed;
// Select a reproducible fire/thunder pair without changing their ordinary weights.
for(seed=0;seed<1000;seed++){
  const candidate=new BattleRuntime({...input,seed,preference:'fire',runId:'feedback-controlled-overload'});candidate.advanceTo(0);
  for(let n=0;n<2;n++)assert.ok(candidate.command({op:'summon',id:`fixture-${n}`}).accepted);
  const gods=new Set(candidate.session.units.map(u=>u.god));
  if(gods.has('fire')&&gods.has('thunder')){battle=candidate;break;}
}
assert.ok(battle,'No deterministic pair found');
for(const [i,target]of battle.targets.entries()){
  const position={x:50+i,y:35};battle.displace(target,{x:position.x-target.position.x,y:position.y-target.position.y},0);
}
const projection=new BattleProjection();let frame,blast;
for(let tick=0;tick<=1200;tick++){
  battle.advanceTo(tick/120);const saved=battle.save();
  frame=projection.frame(battle,{generation:1,revision:tick+1,runId:saved.runId,
    rosterMeta:{capacity:saved.roster.capacity,summonCount:saved.roster.summonCount,preference:saved.roster.preference},config:input.config,cards:input.cards});
  blast=battle.session.trace.find(e=>e.kind==='overload-explosion');
  if(blast&&frame.fx.some(f=>f.kind==='overload'))break;
}
assert.ok(blast,'Automatic attacks did not produce overload');
assert.equal(blast.radius,2);assert.equal(blast.rawDamage,.75*blast.sourceAttack);
assert.ok(frame.fx.some(f=>f.kind==='overload'&&f.radius===2));
const report={scope:'controlled-layout-real-automatic-fire-thunder-hits-not-H4',seed,
  injected:{enemy_hp:1000000,enemy_positions:true,unit_origin_x:50},
  normal_resources:true,normal_summon_weights:true,no_cards:true,no_direct_damage_injection:true,
  units:battle.session.units,blast,trace:battle.session.trace.filter(e=>e.action==='combat'),frame};
const output=process.env.H3_EVIDENCE_DIR||resolve('prototypes/five-gods-v2/evidence/feedback-round1');await mkdir(output,{recursive:true});
await writeFile(resolve(output,'feedback-combat-visual.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({scope:report.scope,seed,at:frame.now,blast}));
