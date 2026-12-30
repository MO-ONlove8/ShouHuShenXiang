// PROTOTYPE - NOT FOR PRODUCTION
// Numeric card copy only. Preserve round 3 evidence and every unrelated runtime source.
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';

const root=fileURLToPath(new URL('../../',import.meta.url)),prototype=fileURLToPath(new URL('./',import.meta.url));
const output=resolve(prototype,'evidence/feedback-round4'),sha=b=>createHash('sha256').update(b).digest('hex');
const anchor='b7f10733c78e1a74f892095e7981bf506631a01bfc9a669869102e790603d2f4';
const allowed=new Set(['prototypes/five-gods-v2/ui/card-details.mjs','tests/five-gods-v2/card-details.test.mjs','tests/five-gods-v2/hud-polish-browser.cjs']);
const summary={phase:'feedback-round4-card-copy',status:'failed',stage:'initializing',generated_at:new Date().toISOString(),checks:{},artifacts:[]};
await mkdir(output,{recursive:true});
const save=()=>writeFile(resolve(output,'feedback-summary.json'),JSON.stringify(summary,null,2)+'\n');
await save();
let server;
async function run(name,args,env={}){
  summary.stage=name;await save();
  const result=await new Promise((done,reject)=>{
    const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,...env},windowsHide:true});
    let stdout='',stderr='';const timer=setTimeout(()=>{child.kill();reject(new Error(`${name} timeout`));},120000);
    child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
    child.once('error',e=>{clearTimeout(timer);reject(e);});
    child.once('close',code=>{clearTimeout(timer);done({code,stdout,stderr});});
  });
  const log=result.stdout+result.stderr,path=name+'.log';await writeFile(resolve(output,path),log);
  summary.artifacts.push({path,sha256:sha(log)});
  if(result.code!==0)throw new Error(`${name} failed: ${log.slice(-2000)}`);
  return result.stdout;
}
async function protect(){
  const bytes=await readFile(resolve(prototype,'evidence/feedback-round3/feedback-summary.json'));
  if(sha(bytes)!==anchor)throw new Error('Round 3 summary changed');
  const previous=JSON.parse(bytes);
  for(const item of previous.artifacts)if(sha(await readFile(resolve(prototype,'evidence/feedback-round3',item.path)))!==item.sha256)throw new Error('Historical artifact changed: '+item.path);
  const unchanged=previous.sources.filter(item=>!allowed.has(item.path));
  for(const item of unchanged)if(sha(await readFile(resolve(root,item.path)))!==item.sha256)throw new Error('Unrelated source changed: '+item.path);
  summary.checks.protected={historical_summary_sha256:anchor,historical_artifacts:previous.artifacts.length,unchanged_sources:unchanged.length,scope:'all round3 sources except card copy and its two existing tests; core/data unchanged'};
  return previous;
}
try{
  const previous=await protect();
  await run('syntax-card-details',['--check','prototypes/five-gods-v2/ui/card-details.mjs']);
  await run('syntax-verifier',['--check','prototypes/five-gods-v2/verify_card_copy.mjs']);
  const tests=(await readdir(resolve(root,'tests/five-gods-v2'))).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>'tests/five-gods-v2/'+f);
  const tap=await run('all-tests',['--test','--test-reporter=tap',...tests]);
  const counts=Object.fromEntries(['tests','pass','fail','skipped'].map(key=>[key,Number(tap.match(new RegExp(`^# ${key}\\s+(\\d+)`,'m'))?.[1])]));
  if(!counts.tests||counts.pass!==counts.tests||counts.fail||counts.skipped)throw new Error('Incomplete test run');
  summary.checks.tests=counts;
  const port=process.env.FEEDBACK_VERIFY_PORT||'8767',url=`http://127.0.0.1:${port}/`;
  server=spawn(process.execPath,['prototypes/five-gods-v2/server.mjs'],{cwd:root,env:{...process.env,H3_PREVIEW_PORT:port},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((done,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Preview startup timeout')),10000);
    server.once('error',e=>{clearTimeout(timer);reject(e);});server.once('exit',code=>{clearTimeout(timer);reject(new Error('Preview exited '+code));});
    server.stdout.on('data',bytes=>{if(String(bytes).includes('H3 preview')){clearTimeout(timer);done();}});
  });
  const env={H3_UI_URL:url,H3_EVIDENCE_DIR:output,H3_FEEDBACK_SCREENSHOTS:'1',H3_FEEDBACK_SCREENSHOT_DIR:output};
  const cases=JSON.parse(await run('hud-card-copy',['tests/five-gods-v2/hud-polish-browser.cjs'],env));
  if(cases.length!==7||cases.some(c=>c.status!=='pass'))throw new Error('HUD checks incomplete');
  const report=JSON.parse(await readFile(resolve(output,'hud-polish-report.json'),'utf8'));
  if(report.page_errors.length)throw new Error('Browser page error');
  summary.checks.hud={pass:cases.length,page_errors:report.page_errors};
  for(const path of (await readdir(output)).filter(f=>f.endsWith('.png')||f==='hud-polish-report.json').sort())summary.artifacts.push({path,sha256:sha(await readFile(resolve(output,path)))});
  const paths=[...previous.sources.map(item=>item.path),'prototypes/five-gods-v2/verify_card_copy.mjs'].sort();
  summary.sources=await Promise.all(paths.map(async path=>({path,sha256:sha(await readFile(resolve(root,path)))})));
  summary.build_sha256=sha(JSON.stringify(summary.sources));
  await protect();
  summary.scope={only_card_copy_changed:true,actual_effects_unchanged:true,new_human_or_h4_evidence:false,worker_and_renderer_regressions:'unchanged source bytes; round3 historical evidence retained'};
  summary.status='passed';summary.stage='complete';await save();
  console.log(JSON.stringify({status:summary.status,checks:summary.checks,build_sha256:summary.build_sha256,artifacts:summary.artifacts.length},null,2));
}catch(error){summary.error=String(error);await save();console.error(error);process.exitCode=1;}
finally{if(server){server.kill();await new Promise(done=>server.exitCode!==null?done():server.once('exit',done));}}
