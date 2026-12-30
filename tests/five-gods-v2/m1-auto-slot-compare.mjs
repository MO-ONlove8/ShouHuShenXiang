// PROTOTYPE - NOT FOR PRODUCTION
// Run from the project root. Reuse M1's existing normal-wallet policy as a
// worker so that it writes only to this audit's output, never the baseline.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {Roster} from '../../prototypes/five-gods-v2/core/roster.mjs';
import {SeededRng} from '../../prototypes/five-gods-v2/core/rng.mjs';

const base='production/qa/m1-2026-12-15/runs/repeat-1797306143405';
const root='production/qa/m1-auto-slot-2026-12-15/runs';
const out=existsSync(root)?root+'/repeat-'+Date.now():root;
const game='prototypes/five-gods-v2';
const driver=new URL('./m1-comparison.mjs',import.meta.url);
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const write=(name,object)=>writeFileSync(out+'/'+name+'.json',JSON.stringify(object,null,2)+'\n',{flag:'wx'});
const baseline=read(base+'/manifest.json');
const {cases,variants,policy}=baseline;
assert.deepEqual(baseline.changed,[]);
assert.equal(sha(driver),baseline.driver);
const fingerprints=()=>Object.fromEntries(Object.keys(baseline.hashes).map(name=>[name,sha(game+'/'+name)]));
const hashes=fingerprints();
const config=read(game+'/data/battle_config.json'),runConfig=read(game+'/data/run_config.json');
const cap=config.rules.max_capacity;
assert.equal(cap,14);
for(const mode of variants)mkdirSync(out+'/'+mode,{recursive:true});
const jobs=cases.flatMap(({preference,seed},i)=>variants.map(version=>({i,version,name:version+'/'+preference+'-'+seed+'.json'})));
const files=jobs.map(j=>j.name);
await Promise.all(Array.from({length:8},async()=>{
  while(jobs.length){
    const {i,version,name}=jobs.shift();
    await new Promise((resolve,reject)=>{
      const worker=new Worker(driver,{workerData:{i,version,output:out+'/'+name}});
      const timer=setTimeout(()=>{worker.terminate();reject(Error(name+' timed out'))},240000);
      worker.once('error',reject);
      worker.once('exit',code=>{clearTimeout(timer);code?reject(Error(name+' exited '+code)):resolve()});
    });
    const record=read(out+'/'+name);
    console.log(name,record.result,record.summons,record.blocked);
  }
}));
const finalHashes=fingerprints();
const changed=Object.keys(hashes).filter(key=>hashes[key]!==finalHashes[key]);
const delta=Object.keys(hashes).filter(key=>hashes[key]!==baseline.hashes[key]);
write('manifest',{base,cases,variants,policy,hashes,finalHashes,changed,delta,driver:sha(driver),audit:sha(new URL(import.meta.url))});
assert.deepEqual(changed,[]);
assert.equal(sha(driver),baseline.driver);

// No replay instrumentation in the battle worker. For slot counts only, walk
// the accepted roster commands using the independent original summon stream.
// The actual availability of each purchase was checked by the battle ledger.
function slotAudit(row){
  const roster=new Roster({config,runConfig,rng:new SeededRng({seed:row.seed}),preference:row.preference});
  let serial=0,spent=0,natural=0,fullWithPair=0;
  const openings=[],atCapNoPair=[];
  for(const [now,kind,source,target] of row.decisions){
    const commandId='audit-'+(++serial);
    if(kind==='merge'){
      const slot=id=>roster.units.find(u=>u.id===id).slot;
      assert(roster.merge({now,commandId,sourceSlot:slot(source),targetSlot:slot(target)}).accepted);
    }
    if(kind==='local-ad-success')assert(roster.expand({now,receiptId:commandId}).accepted);
    if(kind!=='summon')continue;
    const before=roster.capacity,wasUsed=roster.expansionUsed;
    const result=roster.summon({now,commandId,coins:row.spend-spent});
    assert(result.accepted);
    spent+=result.cost;
    const after=roster.capacity,units=roster.units;
    const pair=units.some((a,i)=>a.tier<config.rules.max_merge_tier &&
      units.some((b,j)=>j>i&&a.god===b.god&&a.tier===b.tier));
    assert(after<=cap&&after>=before&&after<=before+1);
    assert.equal(roster.expansionUsed,wasUsed);
    assert.equal(typeof result.autoOpened,'boolean');
    if(result.autoOpened){
      assert.equal(units.length,before);
      assert(!pair);
      assert.equal(after,before+1);
      openings.push({now,before,after,summon:roster.summonCount});
    }else if(after>before)natural++;
    if(units.length===after){
      if(pair)fullWithPair++;
      else {assert.equal(after,cap);atCapNoPair.push(now)}
    }
  }
  assert.equal(roster.summonCount,row.summons);
  assert.equal(roster.expansionUsed,row.expansion);
  assert.equal(spent,row.spend);
  assert.equal(row.coins,row.initial+row.rewardsGold-spent);
  if(row.blocked>0)assert(atCapNoPair.length>0);
  return {openings,natural,fullWithPair,atCapNoPair,finalCapacity:roster.capacity};
}
const summary=row=>Object.fromEntries(['result','time','summons','blocked','expansion','spend','coins','rewardsGold','upgradeCount','thirtiethAttack'].map(k=>[k,row[k]]));
const audit=files.map(file=>{
  const old=read(base+'/'+file),now=read(out+'/'+file);
  for(const k of ['mode','seed','preference','allowExpansion'])assert.equal(now[k],old[k]);
  return {file,mode:old.mode,allowExpansion:old.allowExpansion,old:summary(old),now:summary(now),...slotAudit(now)};
});
write('comparison',audit);
console.log('Audit passed',out);
