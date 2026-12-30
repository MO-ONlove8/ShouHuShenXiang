// PROTOTYPE - NOT FOR PRODUCTION
// Rebuild H3 evidence without overwriting any historical H0/H1/H2 artifact.
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';

const root=fileURLToPath(new URL('../../',import.meta.url)),prototype=fileURLToPath(new URL('./',import.meta.url));
const output=resolve(prototype,'evidence/h3'),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const summary={schema_version:1,phase:'H3-operation-ui',status:'failed',stage:'initializing',generated_at:new Date().toISOString(),
  runtime:{node:process.version,platform:process.platform,arch:process.arch},checks:{},artifacts:[]};
await mkdir(output,{recursive:true});
const save=()=>writeFile(resolve(output,'h3-summary.json'),JSON.stringify(summary,null,2)+'\n');
await save();
async function command(name,args,env={}){
  summary.stage=name;await save();
  const result=await new Promise((done,reject)=>{
    const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,...env},windowsHide:true});
    let stdout='',stderr='';const timer=setTimeout(()=>{child.kill();reject(new Error(`${name} exceeded 120s`));},120000);
    child.stdout.on('data',bytes=>stdout+=bytes);child.stderr.on('data',bytes=>stderr+=bytes);
    child.on('error',error=>{clearTimeout(timer);reject(error);});
    child.on('exit',(code,signal)=>{clearTimeout(timer);done({code,signal,stdout,stderr});});
  });
  const log=result.stdout+result.stderr,file=`${name}.log`;
  await writeFile(resolve(output,file),log);
  summary.artifacts.push({path:file,sha256:sha(log),authority:'executed-this-verification'});
  if(result.code!==0)throw new Error(`${name} failed (${result.code}): ${log.slice(-2500)}`);
  return result.stdout;
}
async function list(directory,predicate){return (await readdir(resolve(root,directory))).filter(predicate).sort().map(file=>`${directory}/${file}`);}
let server;
try{
  const historical=JSON.parse(await readFile(resolve(prototype,'evidence/h2-summary.json'),'utf8'));
  const mismatches=[];
  for(const item of historical.sources)if(sha(await readFile(resolve(root,item.path)))!==item.sha256)mismatches.push(item.path);
  for(const item of Object.values(historical.artifacts))if(item&&sha(await readFile(resolve(prototype,'evidence',item.path)))!==item.sha256)mismatches.push(item.path);
  if(mismatches.length)throw new Error(`H2 protected source/artifact changed: ${mismatches.join(', ')}`);
  summary.checks.h2_protected={sources:historical.sources.length,artifacts:Object.values(historical.artifacts).filter(Boolean).length,
    build_sha256:historical.build_sha256,status:'unchanged'};
  const syntax=[...await list('prototypes/five-gods-v2/adapter',f=>f.endsWith('.mjs')),
    ...await list('prototypes/five-gods-v2/ui',f=>f.endsWith('.mjs')),'prototypes/five-gods-v2/server.mjs'];
  for(const file of syntax)await command(`syntax-${file.split('/').at(-1)}`,['--check',file]);
  summary.checks.syntax={files:syntax.length,status:'pass'};
  const tests=await list('tests/five-gods-v2',file=>file.endsWith('.test.mjs'));
  const tap=await command('all-tests',['--test','--test-reporter=tap',...tests]);
  const counts=Object.fromEntries(['tests','pass','fail','skipped'].map(key=>[key,Number(tap.match(new RegExp(`^# ${key}\\s+(\\d+)`,'m'))?.[1])]));
  if(!Number.isFinite(counts.tests)||counts.tests===0||counts.pass!==counts.tests||counts.fail!==0||counts.skipped!==0)throw new Error('Incomplete all-tests evidence');
  summary.checks.tests=counts;
  const port=Number(process.env.H3_VERIFY_PORT||8767),url=`http://127.0.0.1:${port}/`;
  server=spawn(process.execPath,['prototypes/five-gods-v2/server.mjs'],{cwd:root,env:{...process.env,H3_PREVIEW_PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((done,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Preview did not start within 10s')),10000);
    const fail=error=>{clearTimeout(timer);reject(error);};server.once('error',fail);server.once('exit',code=>fail(new Error(`Preview exited ${code}`)));
    server.stdout.on('data',bytes=>{if(String(bytes).includes('H3 preview')){clearTimeout(timer);done();}});
  });
  const env={H3_UI_URL:url};
  const browserCases=JSON.parse(await command('ui-browser',['tests/five-gods-v2/h3_ui_browser.cjs'],env));
  if(browserCases.length!==5||browserCases.some(item=>item.status!=='pass'))throw new Error('UI browser regression failed');
  summary.checks.ui_regression={pass:browserCases.length,fail:0,scope:'isolated presentation regressions'};
  await command('recovery-smoke',['tests/five-gods-v2/h3-smoke.cjs'],env);
  const smoke=JSON.parse(await readFile(resolve(output,'recovery-smoke.json'),'utf8'));
  if(smoke.status!=='passed'||smoke.checks.length!==11||smoke.checks.some(item=>item.status!=='pass'))throw new Error('Recovery smoke incomplete');
  summary.checks.real_page_smoke={pass:smoke.checks.length,fail:0,lifecycle:smoke.lifecycle_authority};
  await command('visual-fixture',['tests/five-gods-v2/h3-visual-fixture.mjs']);
  await command('visual-browser',['tests/five-gods-v2/h3-visual-browser.cjs'],env);
  const captures=JSON.parse(await readFile(resolve(output,'controlled-visual-captures.json'),'utf8'));
  if(captures.captures.length!==5||captures.page_errors.length)throw new Error('Visual capture incomplete');
  summary.checks.visual_capture={count:5,page_errors:0,scope:captures.scope,browser:captures.browser};
  const sourcePaths=[...syntax,'prototypes/five-gods-v2/index.html','prototypes/five-gods-v2/style.css','prototypes/five-gods-v2/verify_h3.mjs',
    ...await list('prototypes/five-gods-v2/core',file=>file.endsWith('.mjs')),...await list('prototypes/five-gods-v2/data',file=>file.endsWith('.json')),
    ...await list('tests/five-gods-v2',file=>/\.(mjs|cjs)$/.test(file))].sort();
  summary.sources=await Promise.all(sourcePaths.map(async path=>({path,sha256:sha(await readFile(resolve(root,path)))})));
  summary.build_sha256=sha(JSON.stringify(summary.sources));
  const generated=['recovery-smoke.json','controlled-visual-frames.json','controlled-visual-captures.json',...captures.captures.map(c=>c.file),
    'recovery-background-return.png','recovery-data-error.png','recovery-manual-paused.png','recovery-retry-lobby.png'];
  for(const path of generated)summary.artifacts.push({path,sha256:sha(await readFile(resolve(output,path))),authority:'executed-this-verification'});
  const manual=['layout-metrics-final.json','normal-ui-flow-before-layout-reload.json','natural-empty-result-restart.json',
    'battle-360-final.png','battle-390-final.png','battle-430-final.png','natural-empty-defeat-360.png'];
  for(const path of manual)summary.artifacts.push({path,sha256:sha(await readFile(resolve(output,path))),authority:'earlier-H3-browser-observation-see-QA-scope'});
  summary.evidence_scope={h3_prototype_implemented:true,h4_complete:false,natural_g1_victory:false,real_human_playtest:false,
    physical_touch_gamepad:false,real_host_lifecycle:false,formal_engine:'NOT ASSESSED — unset',sdk:false,performance_gate:false,
    controlled_visual_fixtures_not_natural_play:true,review_verdicts:'See production/ui/h3 and H3 QA; test success does not override review scope'};
  summary.status='passed';summary.stage='complete';await save();
  console.log(JSON.stringify({status:summary.status,checks:summary.checks,build_sha256:summary.build_sha256},null,2));
}catch(error){summary.status='failed';summary.error=String(error);await save();console.error(error);process.exitCode=1;}
finally{server?.kill();}
