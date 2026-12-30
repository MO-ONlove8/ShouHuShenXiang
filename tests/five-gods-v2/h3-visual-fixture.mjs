// PROTOTYPE - NOT FOR PRODUCTION
// Offline visual coverage only: explicit resources/cards/positions, never a player endpoint.
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {BattleProjection} from '../../prototypes/five-gods-v2/adapter/projection.mjs';
import {ReadinessSlot} from '../../prototypes/five-gods-v2/core/readiness.mjs';
import {pathToFileURL} from 'node:url';

const data = Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async ([key,name]) =>
  [key,JSON.parse(await readFile(new URL(`../../prototypes/five-gods-v2/data/${name}.json`,import.meta.url),'utf8'))])));
const input=structuredClone(data), kinds=Object.keys(input.config.enemies).filter(kind=>!input.config.enemies[kind].boss);
input.config.rules.initial_coins=10000; input.config.rules.initial_capacity=14;
input.config.rules.original_enemy_count=kinds.length*3+1;
for(const enemy of Object.values(input.config.enemies))enemy.health=1000000;
input.config.waves=[{wave:1,boss:'bulwark',batches:[{at_s:0,enemies:[...kinds,...kinds,...kinds]}]}];
input.runtimeConfig.layout.unit_x_by_slot.fill(50);
let battle=new BattleRuntime({...input,seed:11,preference:'wind',runId:'h3-controlled-visual-only'});
battle.advanceTo(0);
for(let n=0;n<14;n++)assert.ok(battle.command({op:'summon',id:`fixture-summon-${n}`}).accepted);
assert.equal(new Set(battle.session.units.map(u=>u.god)).size,5);
const saved=battle.save();saved.choices.acquired=input.cards.cards.map(c=>c.id);saved.choices.earned=input.cards.cards.length;
battle=BattleRuntime.restore(saved);
// Arrange a legal in-bounds near-wall target for real carrier/area contacts, and spread the others for silhouette inspection.
for(const [index,target] of battle.targets.entries()){
  const x=index===0?50:15+(index%6)*14,y=index===0?25:45+Math.floor(index/6)*16+(index%3)*4;
  battle.displace(target,{x:x-target.position.x,y:y-target.position.y},0);
}
battle.abilities.onProgression(0);
for(const record of battle.abilities.records.values()){
  const ready=clock=>ReadinessSlot.restore({version:1,id:clock.id,duration:clock.duration,now:0,remaining:0,lastConsumedAt:null});
  record.core=ready(record.core);record.innate=ready(record.innate);
}
const projection=new BattleProjection(), snapshots={}, observed=new Set();
let revision=0;
function frame(){const s=battle.save();return projection.frame(battle,{generation:1,revision:++revision,runId:s.runId,
  rosterMeta:{capacity:s.roster.capacity,summonCount:s.roster.summonCount,preference:s.roster.preference},config:input.config,cards:input.cards});}
for(let tick=0;tick<=80;tick++){
  battle.advanceTo(tick/20);const f=frame();
  const features=[...f.zones.map(z=>z.kind),...f.projectiles.map(p=>p.synergy??p.kind),...(f.pets.length?['water_pet']:[])];
  for(const feature of features)observed.add(feature);
  if(!snapshots.opening&&f.pets.length&&f.projectiles.some(p=>p.kind==='phoenix'))snapshots.opening=f;
  if(!snapshots.fire_vortex&&f.zones.some(z=>z.kind==='fire_vortex'))snapshots.fire_vortex=f;
  if(!snapshots.thunder_phoenix&&f.projectiles.some(p=>p.synergy==='thunder_phoenix'))snapshots.thunder_phoenix=f;
  if(!snapshots.pet_melee&&f.pets.some(p=>p.position.y>10)&&f.now>=1.5)snapshots.pet_melee=f;
}
for(const name of ['opening','fire_vortex','thunder_phoenix','pet_melee'])assert.ok(snapshots[name],`Missing controlled visual state: ${name}`);
const victoryInput=structuredClone(data);victoryInput.config.rules.original_enemy_count=1;
victoryInput.config.enemies.marcher.health=1;
victoryInput.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:['marcher']}]}];
const winner=new BattleRuntime({...victoryInput,seed:11,preference:'wind',runId:'h3-controlled-single-enemy-victory'});
winner.advanceTo(0);for(let n=0;n<3;n++)assert.ok(winner.command({op:'summon',id:`victory-${n}`}).accepted);
winner.advanceTo(3);assert.equal(winner.session.result.outcome,'victory');
const winnerSaved=winner.save();
snapshots.victory=new BattleProjection().frame(winner,{generation:1,revision:1,runId:winnerSaved.runId,
  rosterMeta:{capacity:winnerSaved.roster.capacity,summonCount:winnerSaved.roster.summonCount,preference:winnerSaved.roster.preference},
  config:victoryInput.config,cards:victoryInput.cards});
const result={scope:'controlled-visual-fixture-not-natural-play',injected:{coins:10000,capacity:14,all_cards:true,enemy_hp:1000000,
  explicit_enemy_positions:true,core_and_innate_initially_ready:true,unit_origin_x:50,enemy_count:input.config.rules.original_enemy_count},observed:[...observed].sort(),snapshots,
  victory_fixture:{original_enemy_count:1,marcher_hp:1,normal_resources:true,natural_damage:true,not_g1_victory:true},
  real_synergy_history:battle.book.instances.filter(i=>i.fire||i.success).map(i=>({id:i.id,kind:i.kind,fire:i.fire,success:i.success})),
  limits:['No player debug controls added','Not H4, balance, victory or probability evidence']};
const output=process.env.H3_EVIDENCE_DIR?pathToFileURL(process.env.H3_EVIDENCE_DIR.replaceAll('\\','/')+'/'):new URL('../../prototypes/five-gods-v2/evidence/h3/',import.meta.url);await mkdir(output,{recursive:true});
await writeFile(new URL('controlled-visual-frames.json',output),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({scope:result.scope,observed:result.observed,snapshots:Object.fromEntries(Object.entries(snapshots).map(([k,f])=>[k,{at:f.now,pets:f.pets.length,enemies:f.enemies.length,projectiles:f.projectiles.length}]))},null,2));
