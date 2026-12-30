// PROTOTYPE - NOT FOR PRODUCTION
// Usage and evidence boundaries: production/technical/t2-2026-12-15/build/README.md
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectCompatibility} from './CompatibilityProbe.ts';
import vm from 'node:vm';
import http from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {isDeepStrictEqual} from 'node:util';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'../..');
const dest=path.join(root,'production/technical/t2-2026-12-15/build');
const source=path.join(root,'prototypes/cocos-platform-spike-2026-12-09-boundaries/project');
const t1=path.join(root,'production/technical/t1-2026-12-15/build/run-ZwU240');
const exe=process.env.CREATOR_388 || 'E:/softstore/editors/Creator/3.8.8/CocosCreator.exe';
const additions={
  'CompatibilityProbe.ts':path.join(here,'CompatibilityProbe.ts'),
  'T2Scene.ts':path.join(here,'T2Scene.ts'),
  'resources/march.png':path.join(root,'production/ui/five-realms-v3/assets/march.png'),
  'resources/actor_combat.json':path.join(root,'prototypes/five-gods-v2/data/actor_combat.json')
};
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const describe=(name,file)=>({path:name,bytes:fs.statSync(file).size,sha256:hash(file)});
function files(base,dir=base){
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    const file=path.join(dir,entry.name);
    assert.ok(!entry.isSymbolicLink());
    return entry.isDirectory()?files(base,file):[describe(path.relative(base,file).replaceAll('\\','/'),file)];
  }).sort((a,b)=>a.path.localeCompare(b.path));
}

function runFolder(id) {
  assert.match(id,/^run-[A-Za-z0-9]{6}$/);
  const folder=path.join(dest,id);
  assert.equal(fs.realpathSync(folder),folder);
  return folder;
}
const table=read(additions['resources/actor_combat.json']);
const png=fs.readFileSync(additions['resources/march.png']);
const size={width:png.readUInt32BE(16),height:png.readUInt32BE(20)};
const fingerprint=()=>Object.entries(additions).map(([name,file])=>describe(name,file));
const baseline=read(path.join(t1,'baseline.json'));
const debugExit = / - debug: Error: Exit process with code:null, signal:SIGTERM in task build-script$/;
const scene='db://assets/PlatformSpike.scene';
const targets=['wechatgame','bytedance-mini-game','web-mobile'];
const save=(folder,name,obj)=>fs.writeFileSync(path.join(folder,name+'.json'),JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
function prepare(area,target) {
  const project=path.join(area,'project');
  for(const name of ['assets','settings','.creator','tsconfig.json','package.json','.gitignore']) {
    fs.cpSync(path.join(source,name),path.join(project,name),{recursive:true,errorOnExist:true,force:false});
  }
  assert.equal(read(path.join(project,'package.json')).creator.version,'3.8.8');
  const modulesPath=path.join(project,'settings/v2/packages/engine.json');
  const engine=read(modulesPath);
  const mods=engine.modules.configs[engine.modules.globalConfigKey];
  assert.ok(mods.cache.spine._value && mods.cache['spine-3.8']._value && !mods.cache['spine-4.2']._value);
  mods.cache.spine._value=false;
  mods.cache['spine-3.8']._value=false;
  mods.includeModules=mods.includeModules.filter(m=>m!=='spine-3.8');
  fs.writeFileSync(modulesPath,JSON.stringify(engine,null,2)+'\n','utf8');
  const expected=read(path.join(t1,'wechatgame-compact-modules.json'));
  assert.equal(hash(modulesPath),expected.settingsSha256);
  for(const [name,original] of Object.entries(additions)) {
    fs.copyFileSync(original,path.join(project,'assets',name),fs.constants.COPYFILE_EXCL);
  }
  const component=path.join(project,'assets/PlatformSpike.ts');
  const original=fs.readFileSync(component,'utf8');
  const hook='    start(): void {';
  assert.equal(original.split(hook).length,2);
  fs.writeFileSync(component,"import {runT2Scene} from './T2Scene';\n"+original.replace(hook,hook+'\n        runT2Scene();'));
  const uuid=read(path.join(project,'assets/PlatformSpike.scene.meta')).uuid;
  const conf=path.join(area,'target.json');
  const placeholder=target==='wechatgame'?'wx'+'0'.repeat(16):'tt'+'0'.repeat(18);
  const recipe={name:target,platform:target,buildPath:path.join(area,'packages').replaceAll('\\','/'),outputName:target,
    debug:false,sourceMaps:false,md5Cache:false,scenes:[{url:scene,uuid}],startScene:uuid,
    packages:{[target]:target==='web-mobile'?{orientation:'portrait'}:{appid:placeholder,orientation:'portrait'}}};
  fs.writeFileSync(conf,JSON.stringify(recipe,null,2),'utf8');
  return {project,conf};
}
async function build(folder,target,location=folder){
  const area=path.join(location,'work',target);
  const {project,conf}=prepare(area,target);
  const start=Date.now();
  const child=spawn(exe,['--project',project,'--build','configPath='+conf],{cwd:area,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log='';
  for (const stream of [child.stdout,child.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data',chunk=>log+=chunk);
  }
  const [code,signal]=await new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',(exit,sig)=>resolve([exit,sig]));
  });
  const importer=log.split('\n').filter(l=>l.includes('Importer exec failed'));
  const diagnostic={missingClasses:(log.match(/Missing class/gi)||[]).length,
    importerFailures:importer.length,importFbx:importer.some(l=>l.includes('primitives.fbx')),
    importHdr:importer.some(l=>l.includes('default_skybox.hdr')),
    newImporterFailures:importer.filter(l=>!l.includes('primitives.fbx')&&!l.includes('default_skybox.hdr')).length,
    errors:log.split('\n').filter(l=>/\berror\b/i.test(l)).length,
    warnings:log.split('\n').filter(l=>/\bwarn(?:ing)?\b/i.test(l)).length};
  if (location !== folder) {
    const scrub = line => line.replaceAll(area, '<scratch>').replaceAll(root, '<root>')
      .replaceAll(process.env.USERPROFILE || os.homedir(), '<home>')
      .replace(/(?:wx|tt)[a-zA-Z0-9]{12,}/g,'<platform-id>').slice(0,400);
    const matches = log.split('\n').filter(l=>/\berror\b/i.test(l)).map(scrub);
    const lines = matches.map(line => line.split('\r')[0]);
    save(folder, target+'-editor', {errorMatches: lines});
    assert.ok(lines.every(line => debugExit.test(line)), 'Unexpected editor error, inspect the run log');
  }
  const dir=path.join(area,'packages',target);
  const entries=fs.existsSync(dir)?files(dir):[];
  const rawBytes=entries.reduce((sum,row)=>sum+row.bytes,0);
  const result={target,code,signal,debug:false,sourceMaps:false,md5Cache:false,spine:false,
    elapsedSec:(Date.now()-start)/1000,diagnostic,rawBytes,fileCount:entries.length,files:entries};
  save(folder,target,result);
  console.log(target,code,result.elapsedSec,rawBytes,diagnostic);
  if(code!==36) process.exitCode=1;
}
// Stage disposable editor input under an ASCII temp path. A Windows junction
// is not equivalent: Creator may lose component registrations through it.
async function stageBuild(folder,target) {
  const parent = fs.realpathSync(os.tmpdir());
  assert.match(parent, /^[\x20-\x7e]+$/, 'ASCII TEMP directory required');
  const scratch = fs.mkdtempSync(path.join(parent,'creator-t2-'));
  const original = fs.statSync(scratch, {bigint:true});
  try {
    await build(folder,target,scratch);
    const input = path.join(scratch,'work',target);
    const output = path.join(folder,'work',target);
    for (const part of ['project/assets','project/settings','target.json','packages']) {
      fs.cpSync(path.join(input,part),path.join(output,part),{
        recursive:true,errorOnExist:true,force:false,
        filter:entry => { assert.ok(!fs.lstatSync(entry).isSymbolicLink()); return true; }
      });
    }
    const diag = read(path.join(folder,target+'.json')).diagnostic;
    assert.ok(!diag.missingClasses && !diag.importerFailures,
      'Staged build requires clean import and component registration');
  } finally {
    assert.equal(path.dirname(fs.realpathSync(scratch)), parent);
    assert.match(path.basename(scratch), /^creator-t2-[A-Za-z0-9]{6}$/);
    const now = fs.lstatSync(scratch, {bigint:true});
    assert.ok(now.isDirectory() && now.ino===original.ino && now.dev===original.dev);
    fs.rmSync(scratch,{recursive:true,maxRetries:4,retryDelay:300});
  }
}
async function runBuild(shortPath=false){
  fs.mkdirSync(dest,{recursive:true});
  const executableSha256=hash(exe);
  assert.equal(executableSha256,baseline.executableSha256);
  assert.deepEqual(files(path.join(source,'assets')),baseline.assets);
  const inputs=fingerprint();
  const direct=inspectCompatibility(table);
  assert.ok(direct.pass);
  const folder=fs.mkdtempSync(path.join(dest,'run-'));
  console.log(path.basename(folder),'cold builds starting');
  save(folder,'inputs',{executableSha256,creator:'3.8.8',node:process.version,
    assets:baseline.assets,inputs,size,direct,modulesSha256:read(path.join(t1,'wechatgame-compact-modules.json')).settingsSha256});
  if (shortPath) {
    save(folder,'path-mode',{mode:'temporary-ascii-directory',workspaceMoved:false});
    for(const target of targets) await stageBuild(folder,target);
  } else {
    for(const target of targets) await build(folder,target);
  }
  assert.deepEqual(files(path.join(source,'assets')),baseline.assets);
  assert.deepEqual(fingerprint(),inputs);
}

// Execute only the pure TS module from the built System.register bundle.
// Cocos's module registration bookends are inert in this experiment.
function exerciseBundle(code,imported,options={}){
  const registry=new Map();
  const sandbox={structuredClone,System:{register:(id,deps,factory)=>registry.set(id,{deps,factory})},...options};
  vm.runInNewContext(code,sandbox,{timeout:3000});
  const module=registry.get('chunks:///_virtual/CompatibilityProbe.ts');
  assert.deepEqual(Array.from(module.deps),['cc']);
  const exports={};
  const register=module.factory((k,v)=>{exports[k]=v;});
  register.setters[0]({cclegacy:{_RF:{push(){},pop(){}}}});
  register.execute();
  // Input belongs to the Node realm, not the module's VM realm.
  return JSON.parse(JSON.stringify(exports.inspectCompatibility(imported)));
}
function validate(folder,target) {
  const area=path.join(folder,'work',target);
  const project=path.join(area,'project');
  const pkg=path.join(area,'packages',target);
  const readPkg=rel=>read(path.join(pkg,rel));
  const web=target==='web-mobile';
  const inputs=read(path.join(folder,'inputs.json'));
  const report=read(path.join(folder,target+'.json'));
  const manifest=readPkg('assets/resources/config.json');
  const mapped=(path,type)=>Object.values(manifest.paths).some(row=>row[0]===path&&manifest.types[row[1]]===type);
  const runtime=readPkg('src/settings.json');
  const entries=files(pkg);
  const nativeFile=entries.filter(f=>f.path.startsWith('assets/resources/native/')&&f.path.endsWith('.png'));
  const tableRows=entries.filter(f=>f.path.startsWith('assets/resources/import/')&&f.path.endsWith('.json'))
    .map(f=>readPkg(f.path)[5]?.[0]).filter(row=>row?.[1]==='actor_combat');
  assert.equal(tableRows.length,1);
  const data=tableRows[0][2];
  assert.deepEqual(data,table);
  const module=fs.readFileSync(path.join(pkg,'assets/main/index.js'),'utf8');
  const native=exerciseBundle(module,data);
  const manual=exerciseBundle(module,data,{structuredClone:undefined});
  const thrown=exerciseBundle(module,data,{structuredClone(){throw new Error('Unavailable');}});
  const noExact=exerciseBundle(module,data,{BigInt:undefined});
  const imprecise=exerciseBundle(module,data,{BigInt:Number});
  const aliased=exerciseBundle(module,data,{structuredClone:x=>x});
  const reduced=structuredClone(data);
  delete reduced.enemies.runner;
  const incomplete=exerciseBundle(module,reduced);
  const expected=inputs.direct;
  const fallback={...expected,method:'fields'};
  const config=read(path.join(area,'target.json'));
  const expectedId=target==='wechatgame'?'wx'+'0'.repeat(16):'tt'+'0'.repeat(18);
  const checks={
    success:report.code===36&&!report.signal,
    settings:!config.debug&&!config.sourceMaps&&!config.md5Cache&&!entries.some(e=>e.path.endsWith('.map')),
    modules:hash(path.join(project,'settings/v2/packages/engine.json'))===inputs.modulesSha256&&
      !entries.some(e=>e.path.toLowerCase().includes('spine')),
    sourceAssets:inputs.inputs.every(f=>hash(path.join(project,'assets',f.path))===f.sha256),
    unchangedFiles:JSON.stringify(entries)===JSON.stringify(report.files),
    totalBytes:entries.reduce((sum,f)=>sum+f.bytes,0)===report.rawBytes,
    launch:runtime.launch.launchScene===scene&&Object.hasOwn(readPkg('assets/main/config.json').scenes,scene),
    platform:runtime.engine.platform===target&&runtime.engine.debug===false,
    packageEntry:web?fs.existsSync(path.join(pkg,'index.html')):
      fs.existsSync(path.join(pkg,'game.js'))&&readPkg('game.json').deviceOrientation==='portrait'&&
      JSON.stringify(readPkg('project.config.json')).includes(expectedId),
    resources:mapped('march','cc.ImageAsset')&&mapped('actor_combat','cc.JsonAsset')&&mapped('available','cc.JsonAsset'),
    originalPNG:nativeFile.length===1&&nativeFile[0].sha256===hash(additions['resources/march.png']),
    originalConfig:isDeepStrictEqual(data,table),
    component:module.includes('T2_DIAGNOSTIC')&&module.includes('T2Scene.ts')&&module.includes('PlatformSpike.ts'),
    noExtraImporterErrors:report.diagnostic.newImporterFailures===0&&report.diagnostic.missingClasses===0,
    crossRealmAndExact:JSON.stringify(native)===JSON.stringify(expected)&&native.pass&&native.exact&&native.isolated,
    missingClone:JSON.stringify(manual)===JSON.stringify(fallback)&&manual.pass,
    throwingClone:JSON.stringify(thrown)===JSON.stringify(fallback)&&thrown.pass,
    missingBigIntRejected:!noExact.pass&&!noExact.exact,
    impreciseMathRejected:!imprecise.pass&&!imprecise.exact,
    aliasRejected:!aliased.pass&&!aliased.isolated,
    missingEnemyRejected:!incomplete.pass&&!incomplete.valid
  };
  const rawBytes=report.rawBytes;
  const t1Bytes=web?null:read(path.join(t1,target+'-compact.json')).rawBytes;
  const result={target,rawBytes,t1Bytes,deltaBytes:web?null:rawBytes-t1Bytes,fileCount:entries.length,
    elapsedSec:report.elapsedSec,diagnostic:report.diagnostic,code:report.code,
    checks,pass:Object.values(checks).every(Boolean),vm:{native,manual}};
  console.log(target,rawBytes,result.deltaBytes,Object.keys(checks).filter(k=>!checks[k]));
  return result;
}
if(process.argv.length===2) await runBuild();
if(process.argv[2]==='--short-path') await runBuild(true);

if(process.argv[2]==='--verify') {
  const folder=runFolder(process.argv[3]);
  const inputs=read(path.join(folder,'inputs.json'));
  assert.deepEqual(inputs.assets,files(path.join(source,'assets')));
  assert.deepEqual(inputs.inputs,fingerprint());
  assert.equal(inputs.executableSha256,baseline.executableSha256);
  assert.equal(inputs.modulesSha256,read(path.join(t1,'wechatgame-compact-modules.json')).settingsSha256);
  const results=targets.map(t=>validate(folder,t));
  if(!results.every(row=>row.pass))process.exitCode=1;
  else save(folder,'verified',results);
}

// Loopback-only web-mobile smoke test. No platform apps, third-party packages,
// or changes to the exported files. A new profile is used for each attempt.
async function browserProbe(folder){
  const area=path.join(folder,'work/web-mobile');
  const pkg=path.join(area,'packages/web-mobile');
  const original=read(path.join(folder,'web-mobile.json'));
  assert.deepEqual(files(pkg),original.files);
  const available=new Set(original.files.map(f=>f.path));
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css',
    '.png':'image/png','.json':'application/json','.wasm':'application/wasm'};
  const server=http.createServer((request,response)=>{
    const url=new URL(request.url,'http://127.0.0.1/');
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(!available.has(file)){response.writeHead(404);response.end();return;}
    response.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
    fs.createReadStream(path.join(pkg,file)).pipe(response);
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const profile=fs.mkdtempSync(path.join(area,'profile-'));
  const browser=process.env.T2_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const flags=['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions',
    '--disable-background-networking','--disable-sync','--disable-component-update','--disable-default-apps',
    '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,
    '--window-size=390,844','about:blank'];
  const child=spawn(browser,flags,{cwd:area,windowsHide:true,stdio:'ignore'});
  let socket,launchFailed=false;
  child.on('error',()=>{launchFailed=true;});
  const portFile=path.join(profile,'DevToolsActivePort');
  const send=(id,method,params={})=>socket.send(JSON.stringify({id,method,params}));
  try{
    for(let i=0;i<160&&!fs.existsSync(portFile)&&child.exitCode===null&&!launchFailed;i++)await delay(100);
    const port=Number(fs.readFileSync(portFile,'utf8').split('\n')[0]);
    assert.ok(Number.isInteger(port)&&port>0);
    const address='http://127.0.0.1:'+port;
    const version=(await (await fetch(address+'/json/version')).json()).Browser;
    const tabs=await (await fetch(address+'/json/list')).json();
    const endpoint=tabs.find(tab=>tab.type==='page'&&tab.url==='about:blank').webSocketDebuggerUrl;
    assert.equal(new URL(endpoint).host,'127.0.0.1:'+port);
    socket=new WebSocket(endpoint);
    let exceptions=0,errors=0;
    const payload=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('No web diagnostic, exceptions='+exceptions+', error calls='+errors)),35000);
      timer.unref();
      socket.onopen=()=>{
        send(1,'Runtime.enable');
        send(2,'Page.enable');
        send(3,'Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
      };
      socket.onmessage=e=>{
        const message=JSON.parse(e.data);
        if(message.method==='Runtime.exceptionThrown')exceptions++;
        if(message.method!=='Runtime.consoleAPICalled')return;
        if(message.params.type==='error')errors++;
        const arg=message.params.args[0]?.value;
        if(typeof arg==='string'&&arg.startsWith('T2_DIAGNOSTIC ')){
          clearTimeout(timer);
          resolve(JSON.parse(arg.slice('T2_DIAGNOSTIC '.length)));
        }
      };
      socket.onerror=()=>reject(new Error('Browser event stream unavailable'));
    });
    const inputs=read(path.join(folder,'inputs.json'));
    const pass=payload.pass&&payload.width===size.width&&payload.height===size.height&&
      isDeepStrictEqual(payload.probe,inputs.direct)&&exceptions===0;
    console.log('web-mobile',version,{exceptions,errors},payload);
    assert.ok(pass);
    save(folder,'browser',{pass,version,exceptions,consoleErrorCallsBeforeResult:errors,payload});
  } finally {
    if(socket?.readyState===1){send(4,'Browser.close');await delay(500);socket.close();}
    server.closeAllConnections();
    server.close();
    if(child.exitCode===null&&!launchFailed)child.kill();
  }
}
if(process.argv[2]==='--browser')await browserProbe(runFolder(process.argv[3]));

function aggregate(folder) {
  const inputs=read(path.join(folder,'inputs.json'));
  const browser=read(path.join(folder,'browser.json'));
  const verified=read(path.join(folder,'verified.json'));
  assert.deepEqual(verified.map(row=>row.target),targets);
  assert.deepEqual(inputs.inputs,fingerprint());
  assert.deepEqual(inputs.assets,files(path.join(source,'assets')));
  assert.equal(inputs.executableSha256,baseline.executableSha256);
  assert.equal(inputs.modulesSha256,read(path.join(t1,'wechatgame-compact-modules.json')).settingsSha256);
  assert.deepEqual(inputs.direct,inspectCompatibility(table));
  assert.ok(browser.pass&&browser.payload.pass&&browser.exceptions===0);
  assert.deepEqual(browser.payload.probe,inputs.direct);
  assert.deepEqual({width:browser.payload.width,height:browser.payload.height},size);
  const staged=fs.existsSync(path.join(folder,'path-mode.json'));
  if (staged) assert.equal(read(path.join(folder,'path-mode.json')).mode,'temporary-ascii-directory');
  const results=verified.map(({vm,...entry})=>{
    const report=read(path.join(folder,entry.target+'.json'));
    assert.ok(entry.pass&&entry.code===36&&report.code===36&&report.target===entry.target);
    assert.ok(Object.keys(entry.checks).length===21&&Object.values(entry.checks).every(value=>value===true));
    assert.ok(!report.debug&&!report.sourceMaps&&!report.spine&&!report.md5Cache);
    assert.deepEqual(vm.native,inputs.direct);
    assert.deepEqual(vm.manual,{...inputs.direct,method:'fields'});
    assert.equal(report.files.length,entry.fileCount);
    assert.equal(report.files.reduce((sum,f)=>sum+f.bytes,0),entry.rawBytes);
    assert.equal(report.rawBytes,entry.rawBytes);
    assert.deepEqual(report.diagnostic,entry.diagnostic);
    if (staged) {
      const {errorMatches} = read(path.join(folder,entry.target+'-editor.json'));
      assert.equal(errorMatches.length, report.diagnostic.errors);
      assert.ok(errorMatches.every(line => debugExit.test(line)));
      assert.equal(report.diagnostic.importerFailures,0);
      assert.equal(report.diagnostic.missingClasses,0);
    }
    assert.ok(report.files.some(f=>f.sha256===hash(additions['resources/march.png'])));
    if(entry.target!=='web-mobile'){
      assert.equal(entry.t1Bytes,read(path.join(t1,entry.target+'-compact.json')).rawBytes);
      assert.equal(entry.deltaBytes,entry.rawBytes-entry.t1Bytes);
    }
    return entry;
  });
  return {run:path.basename(folder),pass:true,scope:'Three local exports, static checks, isolated JS and Edge WebGL smoke test only',
    creator:inputs.creator,executableSha256:inputs.executableSha256,node:inputs.node,results,browser,
    platformRuntimeTested:false,phoneTested:false,officialPackageSizeMeasured:false};
}
if(process.argv[2]==='--summary'){
  const folder=runFolder(process.argv[3]);
  save(folder,'summary',aggregate(folder));
}
if(process.argv[2]==='--archive-check'){
  const archived=read(path.join(dest,'summary.json'));
  const folder=runFolder(archived.run);
  assert.deepEqual(archived,read(path.join(folder,'summary.json')));
  assert.deepEqual(archived,aggregate(folder));
  const control=runFolder('run-cJ7pGd');
  assert.deepEqual(read(path.join(control,'summary.json')),aggregate(control));
  assert.deepEqual(read(path.join(control,'inputs.json')),read(path.join(folder,'inputs.json')));
  console.log(archived.run,'archive verified with direct-path control');
}
if(process.argv.length>2)assert.ok(['--summary','--archive-check','--verify','--browser','--short-path'].includes(process.argv[2]));
