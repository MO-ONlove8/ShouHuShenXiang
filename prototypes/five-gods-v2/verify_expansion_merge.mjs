// PROTOTYPE - NOT FOR PRODUCTION
// D332 verification writes only round 6 evidence; earlier observations remain immutable.
import {readFile,writeFile,mkdir,readdir,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';

const root=fileURLToPath(new URL('../../',import.meta.url)),prototype=fileURLToPath(new URL('./',import.meta.url));
const output=resolve(prototype,'evidence/feedback-round6'),started=Date.now();
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const history=[
  ['evidence','h2-summary.json','9c24ce443cec357481bddd901a6c98bbdd4432b9922d086ed0c6ac6f13e1df7b'],
  ['evidence/h3','h3-summary.json','557bc6599539366f5308748e327b45288a298d8f02a16876f007ec8b85f25583'],
  ['evidence/feedback-round1','feedback-summary.json','18b65184c429c6f1d33afc3f90a4b0426fd43a2382e95c67621d16cfb1a2442a'],
  ['evidence/feedback-round2','feedback-summary.json','3e4a8b4a540695a0b691fd574c0f240a6bd847ad50d700489c6a110641538df8'],
  ['evidence/feedback-round3','feedback-summary.json','b7f10733c78e1a74f892095e7981bf506631a01bfc9a669869102e790603d2f4'],
  ['evidence/feedback-round4','feedback-summary.json','e93ae2895dc5201871816d27838b445f5dbdd3bf6524f0daef470c1d80a335be'],
  ['evidence/feedback-round5','summary.json','351473775508f6c33a80fa01a2141da15d72528172745a7648bca8789f381676']
];
const allowed=new Set(['prototypes/five-gods-v2/core/roster.mjs','prototypes/five-gods-v2/data/run_config.json']);
const summary={schema_version:1,phase:'feedback-round6-expansion-merge',status:'failed',stage:'initializing',
  generated_at:new Date(started).toISOString(),runtime:{node:process.version,platform:process.platform},checks:{},artifacts:[]};
await mkdir(output,{recursive:true});
const save=()=>writeFile(resolve(output,'feedback-summary.json'),JSON.stringify(summary,null,2)+'\n');
await save();
async function run(name,args,env={}){
  summary.stage=name;await save();
  const result=await new Promise((done,reject)=>{
    const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,...env},windowsHide:true});
    let stdout='',stderr='';const timer=setTimeout(()=>{child.kill();reject(new Error(`${name} exceeded 120s`));},120000);
    child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
    child.once('error',e=>{clearTimeout(timer);reject(e);});
    child.once('close',code=>{clearTimeout(timer);done({code,stdout,stderr});});
  });
  const log=result.stdout+result.stderr,path=`${name}.log`;
  await writeFile(resolve(output,path),log);summary.artifacts.push({path,sha256:sha(log),authority:'executed-this-verification'});
  if(result.code!==0)throw new Error(`${name} failed (${result.code}): ${log.slice(-2400)}`);
  return result.stdout;
}
async function list(dir,predicate){return(await readdir(resolve(root,dir))).filter(predicate).sort().map(f=>`${dir}/${f}`);}
async function fingerprint(paths){return Promise.all(paths.map(async path=>({path,sha256:sha(await readFile(resolve(root,path)))})));}
async function protect(){
  let artifacts=0;
  for(const [folder,name,anchor]of history){
    const bytes=await readFile(resolve(prototype,folder,name));
    if(sha(bytes)!==anchor)throw new Error(`Historical summary changed: ${folder}/${name}`);
    for(const item of Object.values(JSON.parse(bytes).artifacts).filter(Boolean)){
      if(sha(await readFile(resolve(prototype,folder,item.path)))!==item.sha256)throw new Error(`Historical artifact changed: ${folder}/${item.path}`);
      artifacts++;
    }
  }
  const round4=JSON.parse(await readFile(resolve(prototype,'evidence/feedback-round4/feedback-summary.json'),'utf8'));
  const round5=JSON.parse(await readFile(resolve(prototype,'evidence/feedback-round5/summary.json'),'utf8'));
  const baseline=new Map([...round4.sources,...round5.sources].map(item=>[item.path,item]));
  const unchanged=[...baseline.values()].filter(item=>!allowed.has(item.path));
  for(const item of unchanged)if(sha(await readFile(resolve(root,item.path)))!==item.sha256)throw new Error(`Unrelated source changed: ${item.path}`);
  return{historical_evidence:{status:'unchanged',summaries:history.length,artifacts,
    anchors:history.map(([folder,name,sha256])=>({path:`${folder}/${name}`,sha256}))},
    source_boundary:{status:'pass',unchanged_sources:unchanged.length,allowed_source_paths:[...allowed],
      scope:'round4 inventory with round5 card wording overlay; only roster and run_config may change'},baseline};
}
async function currentJson(path){
  if((await stat(resolve(output,path))).mtimeMs<started)throw new Error(`Stale current evidence: ${path}`);
  return JSON.parse(await readFile(resolve(output,path),'utf8'));
}
let server;
try{
  const protectedStart=await protect();
  const syntax=[...await list('prototypes/five-gods-v2/adapter',f=>f.endsWith('.mjs')),
    ...await list('prototypes/five-gods-v2/ui',f=>f.endsWith('.mjs')),...await list('prototypes/five-gods-v2/core',f=>f.endsWith('.mjs')),
    'prototypes/five-gods-v2/server.mjs','prototypes/five-gods-v2/verify_expansion_merge.mjs'];
  const tests=await list('tests/five-gods-v2',f=>f.endsWith('.test.mjs'));
  if(!tests.includes('tests/five-gods-v2/expansion-merge.test.mjs')||!tests.includes('tests/five-gods-v2/expansion-merge-qa.test.mjs'))throw new Error('Missing expansion regression files');
  const dataPaths=await list('prototypes/five-gods-v2/data',f=>f.endsWith('.json'));
  const sourcePaths=[...new Set([...protectedStart.baseline.keys(),...syntax,...dataPaths,
    ...await list('tests/five-gods-v2',f=>/\.(mjs|cjs)$/.test(f))])].sort();
  const before=await fingerprint(sourcePaths);
  for(const file of syntax)await run(`syntax-${file.split('/').at(-1)}`,['--check',file]);
  summary.checks.syntax={status:'pass',files:syntax.length};
  for(const path of dataPaths)JSON.parse(await readFile(resolve(root,path),'utf8'));
  summary.checks.data_json={status:'pass',files:dataPaths.length};
  const tap=await run('all-tests',['--test','--test-reporter=tap',...tests]);
  const counts=Object.fromEntries(['tests','pass','fail','skipped'].map(key=>[key,Number(tap.match(new RegExp(`^# ${key}\\s+(\\d+)`,'m'))?.[1])]));
  if(!counts.tests||counts.pass!==counts.tests||counts.fail!==0||counts.skipped!==0)throw new Error('Incomplete logical tests');
  summary.checks.tests=counts;
  const port=process.env.FEEDBACK_VERIFY_PORT||'8767',url=`http://127.0.0.1:${port}/`;
  server=spawn(process.execPath,['prototypes/five-gods-v2/server.mjs'],{cwd:root,env:{...process.env,H3_PREVIEW_PORT:port},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((done,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Preview startup exceeded 10s')),10000);
    server.once('error',e=>{clearTimeout(timer);reject(e);});server.once('exit',code=>{clearTimeout(timer);reject(new Error(`Preview exited ${code}`));});
    server.stdout.on('data',b=>{if(String(b).includes('H3 preview')){clearTimeout(timer);done();}});
  });
  const env={H3_UI_URL:url,H3_EVIDENCE_DIR:output,H3_FEEDBACK_SCREENSHOTS:'1',H3_FEEDBACK_SCREENSHOT_DIR:output};
  for(const [name,file,expected]of [['ui-regression','h3_ui_browser.cjs',5],['feedback-ui','feedback-ui.cjs',10],['hud-polish','hud-polish-browser.cjs',7]]){
    const cases=JSON.parse(await run(name,[`tests/five-gods-v2/${file}`],env));
    if(!Array.isArray(cases)||cases.length!==expected||cases.some(c=>c.status!=='pass'))throw new Error(`${name} incomplete`);
    summary.checks[name]={pass:cases.length,fail:0,scope:'controlled presentation/main-client-engine transport; not native Worker'};
  }
  const hud=await currentJson('hud-polish-report.json');
  if(hud.page_errors.length)throw new Error('HUD page errors');
  await run('recovery-smoke',['tests/five-gods-v2/h3-smoke.cjs'],env);
  const smoke=await currentJson('recovery-smoke.json');
  if(smoke.status!=='passed'||smoke.checks.length!==11||smoke.checks.some(c=>c.status!=='pass')||smoke.normal_pageerrors.length)throw new Error('Native Worker smoke incomplete');
  summary.checks.native_worker_smoke={pass:11,fail:0,lifecycle:smoke.lifecycle_authority};
  summary.checks.page_errors={hud:hud.page_errors,normal_worker:smoke.normal_pageerrors,
    scope:'intentional fault-path observations remain separately recorded in recovery-smoke.json'};
  const required=['hud-full-360-640.png','hud-full-430-932.png','cards-long-360-640-large-top.png','cards-long-360-640-large-bottom.png'];
  const current=[];
  for(const path of(await readdir(output)).filter(f=>/\.(json|png)$/.test(f)&&f!=='feedback-summary.json').sort()){
    if((await stat(resolve(output,path))).mtimeMs>=started)current.push(path);
  }
  for(const path of required)if(!current.includes(path))throw new Error(`Missing/stale screenshot: ${path}`);
  for(const path of current)summary.artifacts.push({path,sha256:sha(await readFile(resolve(output,path))),authority:'executed-this-verification'});
  summary.checks.screenshots={count:current.filter(f=>f.endsWith('.png')).length,scope:'UI regression only; no VFX redesign this round'};
  const after=await fingerprint(sourcePaths);
  if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('Sources changed during verification');
  summary.sources=after;summary.build_sha256=sha(JSON.stringify(after));
  const protectedEnd=await protect();
  summary.checks.historical_evidence=protectedEnd.historical_evidence;
  summary.checks.source_boundary=protectedEnd.source_boundary;
  summary.evidence_scope={controlled_expansion_summon_merge:true,new_human_or_h4_evidence:false,
    natural_balance_or_win_rate:false,real_sdk:false,formal_engine:'unset',previous_card_wording_and_visual_sources_unchanged:true};
  summary.status='passed';summary.stage='complete';await save();
  console.log(JSON.stringify({status:summary.status,checks:summary.checks,build_sha256:summary.build_sha256,artifacts:summary.artifacts.length},null,2));
}catch(error){summary.error=String(error);await save();console.error(error);process.exitCode=1;}
finally{if(server&&server.exitCode===null&&!server.killed){server.kill();await new Promise(done=>server.once('exit',done));}}
