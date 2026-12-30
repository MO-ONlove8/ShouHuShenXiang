// PROTOTYPE - NOT FOR PRODUCTION
// H4 supporting headless natural-resource evidence. Separate from browser/Worker player-flow runs.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {summonCost,choiceCount} from '../../prototypes/five-gods-v2/core/rules.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const output=path.join(root,'production/qa/evidence/h4-natural-2026-12-08/headless');
const round6Path='prototypes/five-gods-v2/evidence/feedback-round6/feedback-summary.json';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=value=>JSON.stringify(value,null,2)+'\n';
const policy={decision_interval_battle_seconds:.75,max_battle_seconds:600,
  priority:['oldest pending choice: first offered legal core, otherwise first offered card; select+confirm form one decision group',
    'lowest tier legal same-god same-tier pair; older spawn is target; ties oldest target then source',
    'ordinary affordable summon into a free existing slot',
    'if full and no legal pair and allowed, grant one explicit local simulated ad expansion success',
    'otherwise wait until next decision'],refresh:false,double:false,
  future_seed_peeking:false,command_burst:false,damage_or_resource_injection:false};
const dataNames={config:'battle_config',runConfig:'run_config',cards:'cards',playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'};
const data=Object.fromEntries(await Promise.all(Object.entries(dataNames).map(async([key,name])=>[key,JSON.parse(await readFile(path.join(root,`prototypes/five-gods-v2/data/${name}.json`),'utf8'))])));
const scenarios=[{seed:11,preference:'wind',allowExpansion:true},{seed:73,preference:'fire',allowExpansion:true},{seed:2026,preference:'ice',allowExpansion:false}];
const manifest=JSON.parse(await readFile(path.join(root,round6Path),'utf8'));
async function sourceBoundary(){
  const rows=await Promise.all(manifest.sources.map(async source=>{const actual=sha(await readFile(path.join(root,source.path)));return {...source,actual_sha256:actual,unchanged:actual===source.sha256};}));
  assert.ok(rows.every(row=>row.unchanged),'round6 source boundary changed');
  return {checked:rows.length,unchanged:rows.every(row=>row.unchanged),sources:rows};
}
function legalPairs(units){
  const pairs=[];
  for(let i=0;i<units.length;i++)for(let j=i+1;j<units.length;j++){
    const [a,b]=[units[i],units[j]];
    if(a.god!==b.god||a.tier!==b.tier||a.tier>=data.config.rules.max_merge_tier)continue;
    const [target,source]=a.spawnOrder<b.spawnOrder?[a,b]:[b,a];pairs.push({target,source});
  }
  return pairs.sort((a,b)=>a.target.tier-b.target.tier||a.target.spawnOrder-b.target.spawnOrder||a.source.spawnOrder-b.source.spawnOrder);
}
async function run(scenario){
  const started=performance.now(),runId=`h4-headless-${scenario.seed}-${scenario.preference}`,battle=new BattleRuntime({...data,...scenario,runId});
  const session=battle.session,actions=[],samples=[],blockIntervals=[];let serial=0,capacity=data.config.rules.initial_capacity,blockStart=null;
  const record=(kind,result,extra={})=>{assert.equal(result.accepted,true,`${kind} rejected: ${result.reason}`);actions.push({at:session.now,kind,...extra,result});};
  const decision=()=>{
    const units=session.units,totals=session.totals,pairs=legalPairs(units),blocked=units.length===capacity&&!pairs.length;
    if(blocked&&blockStart===null)blockStart=session.now;
    if(!blocked&&blockStart!==null){blockIntervals.push({from:blockStart,to:session.now,duration:session.now-blockStart});blockStart=null;}
    if(session.pendingChoices){
      const opened=battle.command({op:'openChoices',id:`policy-${++serial}`});record('open-choice',opened);
      const card=opened.choice.candidates.find(card=>card.kind==='core')??opened.choice.candidates[0];
      if(card){record('select-card',battle.choiceAction({op:'select',cardId:card.id}),{cardId:card.id});record('confirm-card',battle.choiceAction({op:'confirm'}),{cardId:card.id});}
      else record('defer-empty',battle.choiceAction({op:'defer'}));
      return;
    }
    if(pairs.length){const {source,target}=pairs[0];record('merge',battle.command({op:'merge',id:`policy-${++serial}`,sourceSlot:source.slot,targetSlot:target.slot}),{sourceId:source.id,targetId:target.id});return;}
    const summons=actions.filter(row=>row.kind==='summon').length;
    if(units.length<capacity&&totals.coins>=summonCost(data.config,summons+1)){
      const result=battle.command({op:'summon',id:`policy-${++serial}`});record('summon',result);capacity=result.capacityAfter;return;
    }
    if(blocked&&scenario.allowExpansion&&!session.expansionUsed&&capacity<data.config.rules.max_capacity){
      assert.equal(session.pause('local-adapter'),true);
      const result=session.grantLocalExpansion({runId,receiptId:`${runId}:ad:1`});record('local-ad-success',result,{kindOfReward:'ad',adapter:'local-simulation'});
      capacity=result.capacityAfter;assert.equal(session.resume(),true);return;
    }
    samples.push({at:session.now,kind:'wait',coins:totals.coins,units:units.length,capacity,blocked,pendingChoices:session.pendingChoices});
  };
  battle.advanceTo(0);
  for(let time=0;time<=policy.max_battle_seconds&&!session.result;time+=policy.decision_interval_battle_seconds){
    battle.advanceTo(time);if(!session.result)decision();
  }
  if(blockStart!==null)blockIntervals.push({from:blockStart,to:session.now,duration:session.now-blockStart,endedWithResult:!!session.result});
  const saved=battle.save(),summons=actions.filter(a=>a.kind==='summon'),merges=actions.filter(a=>a.kind==='merge'),ledger=saved.ledger;
  const expectedSpend=summons.reduce((sum,row,index)=>{assert.equal(row.result.cost,summonCost(data.config,index+1));return sum+row.result.cost;},0);
  const rewardsGold=ledger.rewards.reduce((sum,reward)=>sum+reward.gold,0),rewardsXp=ledger.rewards.reduce((sum,reward)=>sum+reward.xp,0);
  const invariants={};
  const check=(name,fn)=>{fn();invariants[name]='pass';};
  check('original_reward_identity_unique',()=>assert.equal(new Set(ledger.rewards.map(r=>r.originalId)).size,ledger.rewards.length));
  check('kills_rewards_xp_agree',()=>{assert.equal(session.totals.kills,ledger.rewards.length);assert.equal(session.totals.xp,rewardsXp);assert.equal(rewardsXp,ledger.rewards.length*data.config.rules.xp_per_original_enemy);});
  check('normal_wallet_conserves',()=>assert.equal(ledger.coins,data.config.rules.initial_coins+rewardsGold-expectedSpend));
  check('summon_units_and_merge_mass_conserve',()=>{assert.equal(saved.roster.summonCount,summons.length);assert.equal(saved.roster.commands.filter(c=>c.kind==='merge').length,merges.length);assert.equal(session.units.reduce((sum,u)=>sum+2**(u.tier-1),0),summons.length);assert.equal(session.units.length,summons.length-merges.length);});
  check('only_one_successful_reward',()=>{assert.ok(saved.roster.expansions.length<=1);assert.equal(saved.roster.expansions.length,actions.filter(a=>a.kind==='local-ad-success').length);if(!scenario.allowExpansion)assert.equal(saved.roster.expansions.length,0);});
  check('actual_xp_threshold_and_fifo_balance',()=>{assert.equal(ledger.choices,choiceCount(data.config,ledger.xp));assert.equal(saved.choices.earned,ledger.choices);assert.equal(session.progression.acquired.length+session.pendingChoices,ledger.choices);});
  check('json_restore_matches_terminal_state',()=>assert.deepEqual(BattleRuntime.restore(JSON.parse(JSON.stringify(saved))).save(),saved));
  if(session.result){
    check('late_commands_cannot_change_result_or_ledger',()=>{assert.equal(battle.command({op:'summon',id:'late-summon'}).accepted,false);assert.equal(battle.choiceAction({op:'confirm'}).accepted,false);battle.advanceTo(session.now+10);assert.deepEqual(battle.save(),saved);});
    check('restart_resets_normal_run_resources_and_rights',()=>{const fresh=battle.restart({seed:scenario.seed,preference:scenario.preference,runId:`${runId}:restart`}).save();assert.equal(fresh.roster.capacity,5);assert.equal(fresh.ledger.coins,45);assert.equal(fresh.ledger.wallHp,3000);assert.equal(fresh.roster.summonCount,0);assert.equal(fresh.roster.expansions.length,0);assert.equal(fresh.choices.earned,0);assert.equal(fresh.roster.units.length,0);});
  }
  const trace=saved.trace,abilityStarts=trace.filter(t=>t.kind==='ability-start'),counts={};
  for(const row of abilityStarts){const key=`${row.god}:${row.role}`;counts[key]=(counts[key]??0)+1;}
  const report={scenario,runId,status:session.result?'completed-natural-result':'incomplete-at-observation-limit',result:session.result,simulation_time:session.now,
    totals:session.totals,wave_starts:session.waveStarts,summons:summons.length,merges:merges.length,spend:expectedSpend,reward_gold:rewardsGold,
    reward_count:ledger.rewards.length,earned_choices:ledger.choices,completed_choices:session.progression.acquired.length,pending_choices:session.pendingChoices,
    acquired_cards:session.progression.acquired,expansions:saved.roster.expansions,roster:session.units,
    merge_protection_branches:summons.reduce((map,row)=>{const branch=row.result.mergeProtection??'legacy';map[branch]=(map[branch]??0)+1;return map;},{}),
    sampled_full_no_pair_intervals:blockIntervals,interval_precision:'observed at each0.75battle-second decision; not subframe exact',
    actual_ability_starts:counts,actual_fusions:saved.combat.book.conversions,
    reactions:trace.filter(t=>t.kind==='resolved-hit'&&t.reaction).reduce((map,row)=>{map[row.reaction]=(map[row.reaction]??0)+1;return map;},{}),
    invariants,wall_elapsed_seconds:(performance.now()-started)/1000,
    limitations:['Headless automatic policy; separate from UI/Worker runs and human play','No account training/daily buffs/platform SDK','No performance or win-rate conclusion','Only one fixed public strategy per declared seed; natural losses remain normal outcomes','Zero observed fusion is uncovered, not a passed natural fusion case']};
  const snapshotName=`seed-${scenario.seed}-${scenario.preference}-snapshot.json`,commandsName=`seed-${scenario.seed}-${scenario.preference}-commands.json`;
  await writeFile(path.join(output,snapshotName),json(saved));await writeFile(path.join(output,commandsName),json({policy,actions,wait_samples:samples}));
  report.snapshot={path:snapshotName,sha256:sha(await readFile(path.join(output,snapshotName)))};
  report.commands={path:commandsName,sha256:sha(await readFile(path.join(output,commandsName)))};
  await writeFile(path.join(output,`seed-${scenario.seed}-${scenario.preference}-report.json`),json(report));
  console.log(json({seed:scenario.seed,preference:scenario.preference,result:report.result,time:report.simulation_time,totals:report.totals,summons:report.summons,merges:report.merges,
    cards:report.completed_choices,expansions:report.expansions.length,fusions:report.actual_fusions.length,invariants:Object.keys(invariants).length}));
  return report;
}

await mkdir(output,{recursive:true});
const sourceBefore=await sourceBoundary();await writeFile(path.join(output,'source-before.json'),json(sourceBefore));
const reports=[];
for(const scenario of scenarios)reports.push(await run(scenario));
const sourceAfter=await sourceBoundary();await writeFile(path.join(output,'source-after.json'),json(sourceAfter));
const summary={schema_version:1,scope:'H4 supporting headless normal-resource automatic play; separate from native Worker browser runs',
  status:'passed-observed-invariants',generated_at:new Date().toISOString(),round6_build_sha256:manifest.build_sha256,
  policy,script:{path:'tests/five-gods-v2/h4-natural-ledger.mjs',sha256:sha(await readFile(fileURLToPath(import.meta.url)))},
  config_hashes:await Promise.all(Object.entries(dataNames).map(async([key,name])=>({key,path:`prototypes/five-gods-v2/data/${name}.json`,sha256:sha(await readFile(path.join(root,`prototypes/five-gods-v2/data/${name}.json`)))}))),
  source_boundary:{before:sourceBefore.checked,after:sourceAfter.checked,all_unchanged:true},reports};
await writeFile(path.join(output,'summary.json'),json(summary));console.log('H4 supporting headless evidence complete.');
