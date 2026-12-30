// PROTOTYPE - NOT FOR PRODUCTION
// Verify the feedback build separately; H2/H3 artifacts remain historical evidence.
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';

const root=fileURLToPath(new URL('../../',import.meta.url)),prototype=fileURLToPath(new URL('./',import.meta.url));
const output=resolve(prototype,'evidence/feedback-round1'),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const summary={schema_version:1,phase:'feedback-round1',status:'failed',stage:'initializing',generated_at:new Date().toISOString(),
  runtime:{node:process.version,platform:process.platform,arch:process.arch},checks:{},artifacts:[]};
await mkdir(output,{recursive:true});const save=()=>writeFile(resolve(output,'feedback-summary.json'),JSON.stringify(summary,null,2)+'\n');await save();
async function command(name,args,env={}){
  summary.stage=name;await save();
  const result=await new Promise((done,reject)=>{
    const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,...env},windowsHide:true});
    let stdout='',stderr='';const timer=setTimeout(()=>{child.kill();reject(new Error(`${name} exceeded 120s`));},120000);
    child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
    child.on('error',error=>{clearTimeout(timer);reject(error);});child.on('close',(code,signal)=>{clearTimeout(timer);done({code,signal,stdout,stderr});});
  });
  const log=result.stdout+result.stderr,path=`${name}.log`;await writeFile(resolve(output,path),log);
  summary.artifacts.push({path,sha256:sha(log),authority:'executed-this-verification'});
  if(result.code!==0)throw new Error(`${name} failed (${result.code}): ${log.slice(-2500)}`);return result.stdout;
}
async function list(dir,predicate){return(await readdir(resolve(root,dir))).filter(predicate).sort().map(file=>`${dir}/${file}`);}
async function historicalArtifacts(){
  const h2=JSON.parse(await readFile(resolve(prototype,'evidence/h2-summary.json'),'utf8'));
  const h3=JSON.parse(await readFile(resolve(prototype,'evidence/h3/h3-summary.json'),'utf8'));
  const inputs=[...Object.values(h2.artifacts).filter(Boolean).map(x=>({...x,path:resolve(prototype,'evidence',x.path)})),
    ...h3.artifacts.map(x=>({...x,path:resolve(prototype,'evidence/h3',x.path)}))];
  for(const item of inputs)if(sha(await readFile(item.path))!==item.sha256)throw new Error(`Historical evidence changed: ${item.path}`);
  return{status:'unchanged',h2_artifacts:Object.values(h2.artifacts).filter(Boolean).length,h3_artifacts:h3.artifacts.length,
    h2_build:h2.build_sha256,h3_build:h3.build_sha256,scope:'artifact bytes only; authorized core/data changes supersede historical source hashes'};
}
let server;
try{
  summary.checks.historical_evidence=await historicalArtifacts();
  const syntax=[...await list('prototypes/five-gods-v2/adapter',f=>f.endsWith('.mjs')),...await list('prototypes/five-gods-v2/ui',f=>f.endsWith('.mjs')),
    ...await list('prototypes/five-gods-v2/core',f=>f.endsWith('.mjs')),'prototypes/five-gods-v2/server.mjs','prototypes/five-gods-v2/verify_feedback.mjs'];
  for(const file of syntax)await command(`syntax-${file.split('/').at(-1)}`,['--check',file]);summary.checks.syntax={status:'pass',files:syntax.length};
  const dataPaths=await list('prototypes/five-gods-v2/data',f=>f.endsWith('.json'));
  for(const path of dataPaths)JSON.parse(await readFile(resolve(root,path),'utf8'));summary.checks.data_json={files:dataPaths.length,status:'pass'};
  const tests=await list('tests/five-gods-v2',f=>f.endsWith('.test.mjs'));
  const tap=await command('all-tests',['--test','--test-reporter=tap',...tests]);
  const counts=Object.fromEntries(['tests','pass','fail','skipped'].map(key=>[key,Number(tap.match(new RegExp(`^# ${key}\\s+(\\d+)`,'m'))?.[1])]));
  if(!Number.isFinite(counts.tests)||counts.tests===0||counts.pass!==counts.tests||counts.fail!==0||counts.skipped!==0)throw new Error('Incomplete logical test evidence');summary.checks.tests=counts;
  const port=Number(process.env.FEEDBACK_VERIFY_PORT||8767),url=`http://127.0.0.1:${port}/`;
  server=spawn(process.execPath,['prototypes/five-gods-v2/server.mjs'],{cwd:root,env:{...process.env,H3_PREVIEW_PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((done,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Preview startup exceeded 10s')),10000),fail=e=>{clearTimeout(timer);reject(e);};
    server.once('error',fail);server.once('exit',code=>fail(new Error(`Preview exited ${code}`)));
    server.stdout.on('data',bytes=>{if(String(bytes).includes('H3 preview')){clearTimeout(timer);done();}});
  });
  const env={H3_UI_URL:url,H3_EVIDENCE_DIR:output,H3_FEEDBACK_SCREENSHOTS:'0'};
  for(const [name,file,minimum]of [['ui-regression','h3_ui_browser.cjs',5],['feedback-ui','feedback-ui.cjs',8]]){
    const cases=JSON.parse(await command(name,[`tests/five-gods-v2/${file}`],env));
    if(cases.length<minimum||cases.some(c=>c.status!=='pass'))throw new Error(`${name} incomplete`);
    summary.checks[name]={pass:cases.length,fail:0,scope:name==='feedback-ui'?'isolated main/client/Engine controlled transport plus presentation; not native Worker':'isolated presentation regression'};
  }
  await command('recovery-smoke',['tests/five-gods-v2/h3-smoke.cjs'],env);
  const smoke=JSON.parse(await readFile(resolve(output,'recovery-smoke.json'),'utf8'));
  if(smoke.status!=='passed'||smoke.checks.length!==11||smoke.checks.some(c=>c.status!=='pass'))throw new Error('Native Worker smoke incomplete');
  summary.checks.native_worker_smoke={pass:11,fail:0,lifecycle:smoke.lifecycle_authority};
  await command('visual-fixture',['tests/five-gods-v2/h3-visual-fixture.mjs'],env);
  await command('visual-browser',['tests/five-gods-v2/h3-visual-browser.cjs'],env);
  const captures=JSON.parse(await readFile(resolve(output,'controlled-visual-captures.json'),'utf8'));
  if(captures.captures.length!==5||captures.page_errors.length)throw new Error('Controlled visual captures incomplete');
  await command('feedback-visual-fixture',['tests/five-gods-v2/feedback-visual-fixture.mjs'],env);
  await command('feedback-visual-browser',['tests/five-gods-v2/feedback-visual-browser.cjs'],env);
  const blasts=JSON.parse(await readFile(resolve(output,'feedback-combat-captures.json'),'utf8'));
  if(blasts.captures.length!==2||blasts.page_errors.length)throw new Error('Automatic attack visual captures incomplete');
  summary.checks.visual_capture={count:7,page_errors:0,scope:[captures.scope,blasts.scope],browser:captures.browser};
  const generated=['recovery-smoke.json','controlled-visual-frames.json','controlled-visual-captures.json','feedback-combat-visual.json','feedback-combat-captures.json',
    ...captures.captures.map(c=>c.file),...blasts.captures.map(c=>c.file),
    'recovery-background-return.png','recovery-data-error.png','recovery-manual-paused.png','recovery-retry-lobby.png'];
  for(const path of generated)summary.artifacts.push({path,sha256:sha(await readFile(resolve(output,path))),authority:'executed-this-verification'});
  const sourcePaths=[...syntax,...dataPaths,'prototypes/five-gods-v2/index.html','prototypes/five-gods-v2/style.css',
    ...await list('tests/five-gods-v2',f=>/\.(mjs|cjs)$/.test(f))].sort();
  summary.sources=await Promise.all(sourcePaths.map(async path=>({path,sha256:sha(await readFile(resolve(root,path)))})));
  summary.build_sha256=sha(JSON.stringify(summary.sources));
  summary.checks.historical_evidence=await historicalArtifacts();
  summary.evidence_scope={five_feedback_changes_implemented:true,h4_complete:false,natural_g1_victory:false,human_playtest:false,
    physical_device_or_gamepad:false,real_host_lifecycle:false,sdk:false,performance_or_balance_gate:false,formal_engine:'unset',
    reviews:'See production/ui/h3/feedback-*-review.md and current QA; these tests do not certify the full product'};
  summary.status='passed';summary.stage='complete';await save();console.log(JSON.stringify({status:summary.status,checks:summary.checks,build_sha256:summary.build_sha256},null,2));
}catch(error){summary.status='failed';summary.error=String(error);await save();console.error(error);process.exitCode=1;}
finally{if(server){server.kill();await new Promise(done=>server.exitCode!==null?done():server.once('exit',done));}}
