// PROTOTYPE - NOT FOR PRODUCTION
// Replays the H4 ledger policy against the frozen build, isolated pacing and current prototype.
// Node 24. Run from project root. Windows tar reads the ZIP, no historic outputs are touched.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {Worker,isMainThread,workerData} from 'node:worker_threads';
import path from 'node:path';

// A3a reuses the exact A2 driver, in a separate evidence directory.
// 'critical' runs the live configuration. 'baseDamage' changes only x1.75 to x1.
const version = workerData?.version ?? process.argv[2] ?? 'critical';
const trial = ['critical', 'baseDamage'].includes(version);
const folder = trial ? 'production/qa/critical-2026-12-15' : 'production/qa/pace-2026-12-14';
const game = 'prototypes/five-gods-v2';
const cases = [
  ['wind',11,true], ['fire',73,true], ['thunder',37,false], ['ice',2026,false], ['water',87,false],
  ...['wind','fire','thunder','ice','water'].flatMap((god,i)=>[[god,311+i,false],[god,411+i,true]])
].map(([preference,seed,allowExpansion])=>({preference,seed,allowExpansion}));
const sha = value=>createHash('sha256').update(value).digest('hex');
const json = x=>JSON.stringify(x,null,2)+'\n';
const policy = {max_battle_seconds:600,decision_interval_battle_seconds:.75};
const old = path.join(workerData?.temp ?? '', game);
// Same runtime for the matched experiment. The archived code was also run
// separately on the original five seeds to verify comparability by snapshot hash.
const base = game;
const tables = workerData?.version === 'before' ? old : game;
const load = file=>import(pathToFileURL(path.resolve(base,'core',file)));
const {BattleRuntime} = await load('combat.mjs');
const {summonCost,choiceCount} = await load('rules.mjs');
const dataNames = {config:'battle_config',runConfig:'run_config',cards:'cards',playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'};
const read = (dir,name)=>JSON.parse(readFileSync(path.join(dir,'data',name+'.json'),'utf8'));
const data = Object.fromEntries(Object.entries(dataNames).map(([key,name])=>[key,read(tables,name)]));
if (!trial && data.playerConfig.critical) throw new Error('Use the archived A2 build for historical pace runs');
if (version === 'baseDamage') data.playerConfig.critical.damage_multiplier = 1;
if(workerData?.version === 'paceOnly'){
  // Old attack cycle but new movement speed. No tuning changes to a live build.
  const tempest = data.actorConfig.enemies.tempest;
  const legacy = read(old,'actor_combat');
  data.actorConfig.schema_version = legacy.schema_version;
  data.actorConfig.enemies.tempest = {...legacy.enemies.tempest,speed:tempest.speed};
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
function run(scenario, resume = false){
  const runId=`h4-headless-${scenario.seed}-${scenario.preference}`; let battle=new BattleRuntime({...data,...scenario,runId});
  let session=battle.session,actions=[],samples=[],blockIntervals=[];let serial=0,capacity=data.config.rules.initial_capacity,blockStart=null;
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
  check('only_one_successful_reward',()=>{assert.ok(saved.roster.expansions.length<=1);assert.equal(saved.roster.expansions.length,actions.filter(a=>a.kind==='local-ad-success').length);if(!scenario.allowExpansion)assert.equal(saved.roster.expansions.length,0);});
  check('actual_xp_threshold_and_fifo_balance',()=>{assert.equal(ledger.choices,choiceCount(data.config,ledger.xp));assert.equal(saved.choices.earned,ledger.choices);assert.equal(session.progression.acquired.length+session.pendingChoices,ledger.choices);});
  const restored = BattleRuntime.restore(JSON.parse(JSON.stringify(saved))).save();
  assert.deepEqual(restored,saved);
  assert.ok(session.result);
  const thirtieth=summons[29]?.result.unit.id;
  const cards=actions.filter(a=>a.kind==='confirm-card');
  const report={...scenario,result:session.result.outcome,time:session.now,...session.totals,
    summons:summons.length,merges:merges.length,spend:expectedSpend,expansion:session.expansionUsed,
    thirtiethAttack:thirtieth ? saved.trace.find(a=>a.kind==='ability-start' && a.role==='body' && a.sourceId===thirtieth)?.at ?? null : null,
    peak,firstCard:cards[0]?.at??null,blocked:Math.max(0,...blockIntervals.map(b=>b.duration)),
    intervals:blockIntervals.map(b=>({...b,cards:cards.filter(c=>c.at>=b.from && c.at<b.to).length})),
    exact:true,invariants,summaryHash:sha(JSON.stringify(saved)),
    decisions:actions.map(a=>[a.at,a.kind,a.cardId??a.sourceId??null,a.targetId??null])};
  if (trial) {
    const hits = saved.trace.filter(e=>e.kind==='resolved-hit');
    const rolls = hits.filter(e=>e.criticalRoll!==null);
    assert.ok(rolls.length);
    assert.ok(hits.every(e=>e.critical === (e.criticalRoll!==null && e.criticalRoll < e.criticalBp)));
    assert.ok(hits.filter(e=>e.attackId.startsWith('overload:')).every(e=>e.criticalRoll===null));
    const chance = Object.create(null);
    for (const hit of rolls) {
      const bucket = chance[hit.criticalBp] ??= {rolls:0,crits:0};
      bucket.rolls++;
      if(hit.critical) bucket.crits++;
    }
    report.critical = {chance,excluded:hits.length-rolls.length,
      multiplier:data.playerConfig.critical.damage_multiplier,
      cardAt:cards.find(a=>a.cardId==='team_critical')?.at??null};
    assert.ok(Object.keys(chance).every(bp=>['300','1000'].includes(bp)));
  }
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
  if(['critical','after'].includes(version) && workerData.i<5){
    assert.deepEqual(run(scenario,true).saved,saved);
    report.resumeAt120=true;
  }
  writeFileSync(workerData.output,json(report));
} else {
  assert.ok(trial || ['before','after','paceOnly'].includes(version));
  const out=path.join(folder,version);
  mkdirSync(out,{recursive:true});
  const temp=mkdtempSync(path.join(folder,'.unpack-'));
  try{
    if (!trial) execFileSync('tar',['-xf',path.join(folder,'before.zip'),'-C',temp,game+'/data',game+'/core']);
    const live=game;
    const hashes=fingerprint(live);
    const archive=sha(readFileSync(path.join(folder,'before.zip')));
    const jobs=cases.map((item,i)=>({item,i})).slice(0,version==='paceOnly'?5:cases.length);
    const list=await Promise.allSettled(Array.from({length:Math.min(jobs.length,5)},async()=>{
      while(jobs.length){
        const {item,i}=jobs.shift();
        const output=path.join(out,item.preference+'-'+item.seed+'.json');
        await new Promise((resolve,reject)=>{
          const w=new Worker(new URL(import.meta.url),{workerData:{i,temp,version,output}});
          const timer=setTimeout(()=>{w.terminate();reject(Error('Replay stalled: '+item.seed));},180000);
          w.once('exit',()=>clearTimeout(timer));
          w.on('error',reject);w.on('exit',code=>code?reject(Error('worker exit '+code)):resolve());
        });
        const r=JSON.parse(readFileSync(output));
        console.log(version,r.preference,r.seed,r.result,r.time,r.summons,r.blocked,r.peak,r.exact);
      }
    }));
    for(const result of list)if(result.status==='rejected')throw result.reason;
    assert.deepEqual(fingerprint(live),hashes);
    writeFileSync(path.join(out,'manifest.json'),json({version,policy,hashes,archive,driver:sha(readFileSync(new URL(import.meta.url)))}));
  }finally{
    // Only remove the temporary directory this process just created under the evidence root.
    assert.equal(path.dirname(path.resolve(temp)),path.resolve(folder));
    assert.ok(path.basename(temp).startsWith('.unpack-'));
    rmSync(temp,{recursive:true,force:true});
  }
}
