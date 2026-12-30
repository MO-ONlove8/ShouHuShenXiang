// PROTOTYPE - NOT FOR PRODUCTION
// M1 paired economy audit, derived from pace-compare.mjs. Run from the project root.
// Automated normal-resource play. No UI, SDK, daily effects or real ad elapsed time.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {summonCost,choiceCount} from '../../prototypes/five-gods-v2/core/rules.mjs';
import {Worker,isMainThread,workerData} from 'node:worker_threads';
import path from 'node:path';

const folder='production/qa/m1-2026-12-15/runs';
const version=workerData?.version;
const game = 'prototypes/five-gods-v2';
const cases = [
  ['wind',11,true], ['fire',73,true], ['thunder',37,false], ['ice',2026,false], ['water',87,false],
  ...['wind','fire','thunder','ice','water'].flatMap((god,i)=>[[god,311+i,false],[god,411+i,true]])
].map(([preference,seed,allowExpansion])=>({preference,seed,allowExpansion}));
const sha = value=>createHash('sha256').update(value).digest('hex');
const json = x=>JSON.stringify(x,null,2)+'\n';
const policy = {max_battle_seconds:600,decision_interval_battle_seconds:.75};
const dataNames = {config:'battle_config',dailyItems:'daily_items',runConfig:'run_config',cards:'cards',playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'};
const read = (dir,name)=>JSON.parse(readFileSync(path.join(dir,'data',name+'.json'),'utf8'));
const data = Object.fromEntries(Object.entries(dataNames).map(([key,name])=>[key,read(game,name)]));
function legalPairs(units){
  const pairs=[];
  for(let i=0;i<units.length;i++)for(let j=i+1;j<units.length;j++){
    const [a,b]=[units[i],units[j]];
    if(a.god!==b.god||a.tier!==b.tier||a.tier>=data.config.rules.max_merge_tier)continue;
    const [target,source]=a.spawnOrder<b.spawnOrder?[a,b]:[b,a];pairs.push({target,source});
  }
  return pairs.sort((a,b)=>a.target.tier-b.target.tier||a.target.spawnOrder-b.target.spawnOrder||a.source.spawnOrder-b.source.spawnOrder);
}
function run(scenario, resume = false){
  const runId=`h4-headless-${scenario.seed}-${scenario.preference}`; let battle=new BattleRuntime({...data,...scenario,runId});
  let session=battle.session,actions=[],blockIntervals=[];let serial=0,capacity=data.config.rules.initial_capacity,blockStart=null;
  const record=(kind,result,extra={})=>{assert.equal(result.accepted,true,`${kind} rejected: ${result.reason}`);actions.push({at:session.now,kind,...extra,result});};
  const decision=()=>{
    const units=session.units,totals=session.totals,pairs=legalPairs(units),blocked=units.length===capacity&&!pairs.length;
    if(blocked&&blockStart===null)blockStart=session.now;
    if(!blocked&&blockStart!==null){blockIntervals.push({from:blockStart,to:session.now,duration:session.now-blockStart});blockStart=null;}
    if(session.pendingChoices){
      const opened=battle.command({op:'openChoices',id:`policy-${++serial}`});record('open-choice',opened);
      // Preserve the H4 first pick, lock it once and apply the same ranking to the second pick.
      const rank=pool=>pool.find(card=>card.kind==='core')??pool[0];
      const picked=[],{id,candidates}=opened.choice,card=rank(candidates);
      assert.equal(opened.choice.double_entitled,false);
      if(card)picked.push(card);
      if(version==='upgrade' && candidates.length>=2){
        const receiptId=runId+':upgrade:'+id;
        record('card-ad-success',battle.choiceAction({op:'entitlement',kind:'upgrade',runId,receiptId,choiceId:id}),{choiceId:id});
        record('lock-card',battle.choiceAction({op:'lock',cardId:card.id}),{cardId:card.id});
        let pool=candidates;
        if(!session.choiceState.entries[0].refreshReason){
          const refreshed=battle.choiceAction({op:'refresh'});
          record('refresh',refreshed,{choiceId:id});
          pool=refreshed.choice.candidates;
          assert.equal(pool[card.slot_index]?.id,card.id);
        }
        picked.push(rank(pool.filter(x=>x.id!==card.id)));
      }
      if(card){
        const ids=picked.map(x=>x.id);
        for(const cardId of ids)record('select-card',battle.choiceAction({op:'select',cardId}),{cardId});
        const confirmed=battle.choiceAction({op:'confirm'});
        record('confirm-card',confirmed,{cardId:card.id,ids});
        assert.deepEqual(confirmed.applied,ids);
      }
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
  };
  let peak = 0;
  battle.advanceTo(0);
  for(let time=0;time<=policy.max_battle_seconds&&!session.result;time+=policy.decision_interval_battle_seconds){
    battle.advanceTo(time);
    peak = Math.max(peak, session.targets.filter(t=>t.alive).length);
    if(!session.result)decision();
    if(resume && time === 120 && !session.result){
      const snap = battle.save();
      battle = BattleRuntime.restore(JSON.parse(JSON.stringify(snap)));
      assert.deepEqual(battle.save(),snap);
      session = battle.session;
    }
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
  check('only_one_successful_expansion',()=>{assert.ok(saved.roster.expansions.length<=1);assert.equal(saved.roster.expansions.length,actions.filter(a=>a.kind==='local-ad-success').length);if(!scenario.allowExpansion)assert.equal(saved.roster.expansions.length,0);});
  const picks=actions.filter(a=>a.kind==='confirm-card'),grants=actions.filter(a=>a.kind==='card-ad-success');
  check('progression_matches_confirmations',()=>{
    const ids=picks.flatMap(a=>a.ids);
    assert.equal(new Set(ids).size,ids.length);
    assert.deepEqual([...ids].sort(),session.progression.acquired);
    assert.equal(new Set(grants.map(a=>a.choiceId)).size,grants.length);
    assert.equal(grants.length,picks.filter(a=>a.ids.length===2).length);
    assert.equal(picks.length+grants.length,ids.length);
    assert.ok(ids.length<=20);
  });
  check('actual_xp_threshold_and_fifo_balance',()=>{assert.equal(ledger.choices,choiceCount(data.config,ledger.xp));assert.equal(saved.choices.earned,ledger.choices);assert.equal(picks.length+session.pendingChoices,ledger.choices);});
  const restored = BattleRuntime.restore(JSON.parse(JSON.stringify(saved))).save();
  assert.deepEqual(restored,saved);
  assert.ok(session.result);
  const thirtieth=summons[29]?.result.unit.id;
  const cards=actions.filter(a=>a.kind==='confirm-card');
  const report={...scenario,result:session.result.outcome,time:session.now,...session.totals,
    mode:version,upgradeCount:grants.length,refreshCount:actions.filter(a=>a.kind==='refresh').length,
    awards:session.progression.acquired.length,offers:picks.length,emptyOpens:actions.filter(a=>a.kind==='defer-empty').length,
    pendingChoices:session.pendingChoices,initial:data.config.rules.initial_coins,rewardsGold,
    summons:summons.length,merges:merges.length,spend:expectedSpend,expansion:session.expansionUsed,
    thirtiethAttack:thirtieth ? saved.trace.find(a=>a.kind==='ability-start' && a.role==='body' && a.sourceId===thirtieth)?.at ?? null : null,
    peak,firstCard:cards[0]?.at??null,blocked:Math.max(0,...blockIntervals.map(b=>b.duration)),
    intervals:blockIntervals.map(b=>({...b,cards:cards.filter(c=>c.at>=b.from && c.at<b.to).length})),
    exact:true,invariants,summaryHash:sha(JSON.stringify(saved)),
    decisions:actions.map(a=>[a.at,a.kind,a.cardId??a.sourceId??null,a.targetId??null])};
  return {saved,report};
}

function fingerprint(dir){
  return Object.fromEntries(['data','core'].flatMap(sub=>readdirSync(path.join(dir,sub)).map(name=>{
    const file=sub+'/'+name;
    return [file,sha(readFileSync(path.join(dir,file)))];
  })));
}
if(!isMainThread){
  const scenario=cases[workerData.i];
  const start = performance.now();
  const {saved,report}=run(scenario);
  report.runSeconds=(performance.now()-start)/1000;
  if(workerData.i<5){
    assert.deepEqual(run(scenario,true).saved,saved);
    report.resumeAt120=true;
  }
  writeFileSync(workerData.output,json(report),{flag:'wx'});
} else {
  const hashes=fingerprint(game);
  const variants=['free','upgrade'];
  const runFolder=existsSync(folder)?path.join(folder,'repeat-'+Date.now()):folder;
  for(const variant of variants)mkdirSync(path.join(runFolder,variant),{recursive:true});
  const jobs=cases.flatMap((scenario,i)=>variants.map(version=>({scenario,i,version})));
  const errors=[];
  await Promise.all(Array.from({length:8},async()=>{
    while(jobs.length){
      const {scenario,i,version}=jobs.shift();
      const output=path.join(runFolder,version,scenario.preference+'-'+scenario.seed+'.json');
      try{
        await new Promise((resolve,reject)=>{
          const w=new Worker(new URL(import.meta.url),{workerData:{i,version,output}});
          const timer=setTimeout(()=>{w.terminate();reject(Error('Replay stalled: '+output))},240000);
          w.once('error',reject);
          w.once('exit',code=>{clearTimeout(timer);code?reject(Error('worker exit '+code)):resolve()});
        });
        const r=JSON.parse(readFileSync(output));
        console.log(version,r.preference,r.seed,r.result,r.summons,r.upgradeCount,r.awards,r.emptyOpens);
      }catch(error){console.error(output,String(error).slice(0,350));errors.push(error)}
    }
  }));
  if(errors.length)throw Error(errors.length+' replays failed');
  const finalHashes=fingerprint(game);
  const changed=Object.keys(hashes).filter(file=>hashes[file]!==finalHashes[file]);
  writeFileSync(path.join(runFolder,'manifest.json'),json({cases,variants,policy,hashes,changed,finalHashes,driver:sha(readFileSync(new URL(import.meta.url)))}),{flag:'wx'});
  assert.deepEqual(changed,[],'Game artifacts changed while the comparison was running');
}
