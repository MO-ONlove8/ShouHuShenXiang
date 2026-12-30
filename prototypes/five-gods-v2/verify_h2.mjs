// PROTOTYPE - NOT FOR PRODUCTION
// Fail closed before loading game modules. H0/H1 evidence remains historical.
import {readFile,writeFile,mkdir,readdir,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../../',import.meta.url));
const output=fileURLToPath(new URL('./evidence/',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const summary={schema_version:1,phase:'H2-headless-combat',status:'failed',stage:'initializing',
  generated_at:new Date().toISOString(),runtime:{node:process.version,platform:process.platform,arch:process.arch},
  artifacts:{test_output:null,natural_runs:null}};
await mkdir(output,{recursive:true});
const save=()=>writeFile(resolve(output,'h2-summary.json'),JSON.stringify(summary,null,2)+'\n','utf8');
await save();await rm(resolve(output,'h2-natural-runs.json'),{force:true});
try {
  const tests=(await readdir(resolve(root,'tests/five-gods-v2'))).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>`tests/five-gods-v2/${f}`);
  const args=['--test','--test-reporter=tap',...tests];
  summary.command=`node ${args.join(' ')}`;
  const run=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
  const log=`${run.stdout??''}${run.stderr??''}`;
  await writeFile(resolve(output,'h2-test-output.tap'),log,'utf8');
  summary.artifacts.test_output={path:'h2-test-output.tap',sha256:sha(log)};
  summary.exit_code=run.status;
  summary.test_counts=Object.fromEntries(['tests','pass','fail','skipped'].map(key=>[key,Number(log.match(new RegExp(`^# ${key}\\s+(\\d+)`,'m'))?.[1]??NaN)]));
  summary.stage='tests-complete';await save();
  if (run.error || run.status!==0) throw run.error??new Error(log);
  summary.stage='natural-runs';await save();
  const {runH2Natural}=await import('../../tests/five-gods-v2/h2-replays.mjs');
  const data=Object.fromEntries(await Promise.all([
    ['config','battle_config'],['runConfig','run_config'],['cards','cards'],['playerConfig','player_combat'],['actorConfig','actor_combat'],['runtimeConfig','runtime_config'],
  ].map(async([key,name])=>[key,JSON.parse(await readFile(new URL(`./data/${name}.json`,import.meta.url),'utf8'))])));
  const runs=[runH2Natural(data,{seed:11}),runH2Natural(data,{seed:73,preference:'water',runId:'h2-natural-73'})];
  if(runs.some(run=>!run.result || run.injected_damage || run.injected_cards || run.injected_coins)) throw new Error('Natural run failed to reach a real result within its limit');
  const serialized=JSON.stringify(runs,null,2)+'\n';
  await writeFile(resolve(output,'h2-natural-runs.json'),serialized,'utf8');
  summary.artifacts.natural_runs={path:'h2-natural-runs.json',sha256:sha(serialized)};
  const paths=[
    'design/quick-specs/v2-h2-combat-runtime-2026-12-07.md','design/combat-execution-rules.md',
    'prototypes/five-gods-v2/verify_h2.mjs',
    ...(await readdir(new URL('./core/',import.meta.url))).filter(f=>f.endsWith('.mjs')).map(f=>`prototypes/five-gods-v2/core/${f}`),
    ...(await readdir(new URL('./data/',import.meta.url))).filter(f=>f.endsWith('.json')).map(f=>`prototypes/five-gods-v2/data/${f}`),
    ...(await readdir(resolve(root,'tests/five-gods-v2'))).filter(f=>f.endsWith('.mjs')).map(f=>`tests/five-gods-v2/${f}`),
  ].sort();
  summary.sources=await Promise.all(paths.map(async path=>({path,sha256:sha(await readFile(resolve(root,path)))})));
  summary.build_sha256=sha(JSON.stringify(summary.sources));
  summary.natural_runs=runs.map(({seed,result,totals,wave_starts,accepted_hits})=>({seed,result,totals,wave_starts,accepted_hits}));
  summary.evidence_scope={headless:true,natural_player_playtest:false,complete_bc_passed:false,h3_hud_completed:false,h4_acceptance_completed:false,
    engine_validation:'NOT ASSESSED — no engine configured',sdk_verified:false};
  summary.status='passed';summary.stage='complete';await save();
  process.stdout.write(JSON.stringify({status:summary.status,tests:summary.test_counts,build_sha256:summary.build_sha256,natural_runs:summary.natural_runs},null,2)+'\n');
} catch(error) {
  summary.status='failed';summary.error=String(error);summary.artifacts.natural_runs=null;await save();
  await rm(resolve(output,'h2-natural-runs.json'),{force:true});
  process.stderr.write(String(error)+'\n');process.exitCode=1;
}
