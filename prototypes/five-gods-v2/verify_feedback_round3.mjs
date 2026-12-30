// PROTOTYPE - NOT FOR PRODUCTION
// Date: 2026-12-08. Presentation polish and numeric cards; gameplay bytes stay at round 2.
import {readFile,writeFile,mkdir,readdir,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';

const root=fileURLToPath(new URL('../../',import.meta.url)),prototype=fileURLToPath(new URL('./',import.meta.url));
const output=resolve(prototype,'evidence/feedback-round3'),sha=bytes=>createHash('sha256').update(bytes).digest('hex'),started=Date.now();
const summary={schema_version:1,phase:'feedback-round3',status:'failed',stage:'initializing',generated_at:new Date(started).toISOString(),
  runtime:{node:process.version,platform:process.platform,arch:process.arch},checks:{},artifacts:[]};
const history=[
  ['evidence','h2-summary.json','9c24ce443cec357481bddd901a6c98bbdd4432b9922d086ed0c6ac6f13e1df7b'],
  ['evidence/h3','h3-summary.json','557bc6599539366f5308748e327b45288a298d8f02a16876f007ec8b85f25583'],
  ['evidence/feedback-round1','feedback-summary.json','18b65184c429c6f1d33afc3f90a4b0426fd43a2382e95c67621d16cfb1a2442a'],
  ['evidence/feedback-round2','feedback-summary.json','3e4a8b4a540695a0b691fd574c0f240a6bd847ad50d700489c6a110641538df8']];
await mkdir(output,{recursive:true});
const save=()=>writeFile(resolve(output,'feedback-summary.json'),JSON.stringify(summary,null,2)+'\n');
await save();
async function command(name,args,env={}){
  summary.stage=name;await save();
  const result=await new Promise((done,reject)=>{
    const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,...env},windowsHide:true});
    let stdout='',stderr='';const timer=setTimeout(()=>{child.kill();reject(new Error(`${name} exceeded 120s`));},120000);
    child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
    child.on('error',error=>{clearTimeout(timer);reject(error);});
    child.on('close',(code,signal)=>{clearTimeout(timer);done({code,signal,stdout,stderr});});
  });
  const log=result.stdout+result.stderr,path=`${name}.log`;await writeFile(resolve(output,path),log);
  summary.artifacts.push({path,sha256:sha(log),authority:'executed-this-verification'});
  if(result.code!==0)throw new Error(`${name} failed (${result.code}): ${log.slice(-2500)}`);
  return result.stdout;
}
async function list(dir,predicate){return(await readdir(resolve(root,dir))).filter(predicate).sort().map(file=>`${dir}/${file}`);}
async function historicalArtifacts(){
  let count=0;
  for(const [folder,name,anchor]of history){
    const bytes=await readFile(resolve(prototype,folder,name));
    if(sha(bytes)!==anchor)throw new Error(`Historical summary changed: ${folder}/${name}`);
    const saved=JSON.parse(bytes);
    for(const item of Object.values(saved.artifacts).filter(Boolean)){
      if(sha(await readFile(resolve(prototype,folder,item.path)))!==item.sha256)throw new Error(`Historical artifact changed: ${folder}/${item.path}`);
      count++;
    }
  }
  return{status:'unchanged',summaries:history.length,artifacts:count,summary_anchors:history.map(([folder,name,sha256])=>({path:`${folder}/${name}`,sha256})),
    scope:'H2, H3, round1 and round2 fixed summary bytes and every recorded artifact'};
}
async function gameplayBytes(){
  const round2=JSON.parse(await readFile(resolve(prototype,'evidence/feedback-round2/feedback-summary.json'),'utf8'));
  const sources=round2.sources.filter(item=>/^prototypes\/five-gods-v2\/(core\/.*\.mjs|data\/.*\.json)$/.test(item.path));
  if(!sources.some(item=>item.path.includes('/core/'))||!sources.some(item=>item.path.includes('/data/')))throw new Error('Round2 gameplay source inventory missing');
  for(const item of sources)if(sha(await readFile(resolve(root,item.path)))!==item.sha256)throw new Error(`Gameplay byte change outside round3 scope: ${item.path}`);
  return{status:'unchanged',files:sources.length,scope:'all round2 core/*.mjs and data/*.json source SHA-256; authorized UI/adapter changes excluded'};
}
async function currentJson(path){
  const file=resolve(output,path);if((await stat(file)).mtimeMs<started)throw new Error(`Stale current evidence: ${path}`);
  return JSON.parse(await readFile(file,'utf8'));
}
let server;
try{
  summary.checks.historical_evidence=await historicalArtifacts();
  summary.checks.gameplay_source_bytes=await gameplayBytes();
  const syntax=[...await list('prototypes/five-gods-v2/adapter',f=>f.endsWith('.mjs')),
    ...await list('prototypes/five-gods-v2/ui',f=>f.endsWith('.mjs')),...await list('prototypes/five-gods-v2/core',f=>f.endsWith('.mjs')),
    'prototypes/five-gods-v2/server.mjs','prototypes/five-gods-v2/verify_feedback_round3.mjs'];
  for(const file of syntax)await command(`syntax-${file.split('/').at(-1)}`,['--check',file]);
  summary.checks.syntax={status:'pass',files:syntax.length};
  const dataPaths=await list('prototypes/five-gods-v2/data',f=>f.endsWith('.json'));
  for(const path of dataPaths)JSON.parse(await readFile(resolve(root,path),'utf8'));
  summary.checks.data_json={status:'pass',files:dataPaths.length};
  const tests=await list('tests/five-gods-v2',f=>f.endsWith('.test.mjs'));
  const tap=await command('all-tests',['--test','--test-reporter=tap',...tests]);
  const counts=Object.fromEntries(['tests','pass','fail','skipped'].map(key=>[key,Number(tap.match(new RegExp(`^# ${key}\\s+(\\d+)`,'m'))?.[1])]));
  if(!Number.isFinite(counts.tests)||counts.tests===0||counts.pass!==counts.tests||counts.fail!==0||counts.skipped!==0)throw new Error('Incomplete logical test evidence');
  summary.checks.tests=counts;
  const port=Number(process.env.FEEDBACK_VERIFY_PORT||8767),url=`http://127.0.0.1:${port}/`;
  server=spawn(process.execPath,['prototypes/five-gods-v2/server.mjs'],{cwd:root,env:{...process.env,H3_PREVIEW_PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((done,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Preview startup exceeded 10s')),10000),fail=e=>{clearTimeout(timer);reject(e);};
    server.once('error',fail);server.once('exit',code=>fail(new Error(`Preview exited ${code}`)));
    server.stdout.on('data',bytes=>{if(String(bytes).includes('H3 preview')){clearTimeout(timer);done();}});
  });
  const env={H3_UI_URL:url,H3_EVIDENCE_DIR:output,H3_FEEDBACK_SCREENSHOTS:'1',H3_FEEDBACK_SCREENSHOT_DIR:output};
  for(const [name,file,minimum]of [['ui-regression','h3_ui_browser.cjs',5],['feedback-ui','feedback-ui.cjs',10],['hud-polish','hud-polish-browser.cjs',7]]){
    const cases=JSON.parse(await command(name,[`tests/five-gods-v2/${file}`],env));
    if(!Array.isArray(cases)||cases.length<minimum||cases.some(c=>c.status!=='pass'))throw new Error(`${name} incomplete`);
    summary.checks[name]={pass:cases.length,fail:0,scope:'presentation / controlled main-client-engine transport; not native Worker'};
  }
  const hud=await currentJson('hud-polish-report.json');
  if(hud.page_errors.length!==0)throw new Error('HUD page errors');
  await command('recovery-smoke',['tests/five-gods-v2/h3-smoke.cjs'],env);
  const smoke=await currentJson('recovery-smoke.json');
  if(smoke.status!=='passed'||smoke.checks.length!==11||smoke.checks.some(c=>c.status!=='pass'))throw new Error('Native Worker smoke incomplete');
  summary.checks.native_worker_smoke={pass:11,fail:0,lifecycle:smoke.lifecycle_authority};
  await command('controlled-visual-fixture',['tests/five-gods-v2/h3-visual-fixture.mjs'],env);
  await command('controlled-visual-browser',['tests/five-gods-v2/h3-visual-browser.cjs'],env);
  await command('feedback-combat-fixture',['tests/five-gods-v2/feedback-visual-fixture.mjs'],env);
  await command('feedback-combat-browser',['tests/five-gods-v2/feedback-visual-browser.cjs'],env);
  await command('polish-visual-browser',['tests/five-gods-v2/polish-visual-browser.cjs'],env);
  const required=new Set(['hud-full-360-640.png','hud-full-360-800.png','hud-full-390-844.png','hud-full-430-932.png','hud-pending-390.png',
    'cards-numeric-390.png','cards-long-360-640-large-top.png','cards-long-360-640-large-bottom.png','hud-gamepad-choices-390-large.png']);
  for(const [reportName,count]of [['controlled-visual-captures.json',5],['feedback-combat-captures.json',2],['polish-visual-captures.json',14]]){
    const report=await currentJson(reportName);
    if(report.captures.length!==count||report.page_errors.length!==0)throw new Error(`Incomplete visual evidence: ${reportName}`);
    for(const capture of report.captures)required.add(capture.file);
  }
  const current=[];
  for(const path of (await readdir(output)).filter(file=>/\.(png|json)$/.test(file)&&file!=='feedback-summary.json').sort()){
    if((await stat(resolve(output,path))).mtimeMs<started)continue;
    current.push(path);
  }
  for(const path of required)if(!current.includes(path))throw new Error(`Missing or stale current screenshot: ${path}`);
  for(const path of current)summary.artifacts.push({path,sha256:sha(await readFile(resolve(output,path))),authority:'executed-this-verification'});
  summary.checks.visual_capture={count:current.filter(p=>p.endsWith('.png')).length,required:required.size,
    scope:'current HUD/numeric cards; normal-resource automatic attacks in controlled positions; explicit dense skills; normal and reduced-motion alternate palette; human review recorded separately'};
  const sourcePaths=[...syntax,...dataPaths,'prototypes/five-gods-v2/index.html','prototypes/five-gods-v2/style.css',
    ...await list('tests/five-gods-v2',f=>/\.(mjs|cjs)$/.test(f))].sort();
  summary.sources=await Promise.all(sourcePaths.map(async path=>({path,sha256:sha(await readFile(resolve(root,path)))})));
  summary.build_sha256=sha(JSON.stringify(summary.sources));
  summary.checks.historical_evidence=await historicalArtifacts();summary.checks.gameplay_source_bytes=await gameplayBytes();
  summary.evidence_scope={three_feedback_changes_implemented:true,presentation_and_read_only_card_values:true,gameplay_core_and_data_bytes_unchanged:true,
    h4_complete:false,human_playtest:false,physical_device_or_gamepad:false,real_host_lifecycle:false,sdk:false,performance_or_balance_gate:false,formal_engine:'unset'};
  summary.status='passed';summary.stage='complete';await save();
  console.log(JSON.stringify({status:summary.status,checks:summary.checks,build_sha256:summary.build_sha256},null,2));
}catch(error){summary.status='failed';summary.error=String(error);await save();console.error(error);process.exitCode=1;}
finally{if(server){server.kill();await new Promise(done=>server.exitCode!==null?done():server.once('exit',done));}}
