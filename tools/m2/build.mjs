// Local Creator 3.8.8 export. Usage: node tools/m2/build.mjs [web-mobile | wechatgame | bytedance-mini-game]...
import delivery from './delivery.cjs';
import mobile from '../m4/mobile-textures.cjs';
import {editorFailures} from './editor-log.mjs';
import updateScripts from './script-update.cjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const project = path.join(root, 'src/creator');
const output = path.join(delivery.directory,'build');
const compact=delivery.compact;
const localAccount = path.join(root,'tools/m4/local-account.ts');
const editor = process.env.CREATOR_388 || 'E:/softstore/editors/Creator/3.8.8/CocosCreator.exe';
const editorSha256 = '801334988540fa826a3016f21f8b7b039c855238e8f48bfa59b8bae393c11cb5';
const scene = 'db://assets/Battle.scene';
const platforms = ['m5pocket','m5reel','m5trio','m5tide','m5frost','m5crest','m5mist','m5arc','m5ice'].includes(delivery.version) ? ['web-mobile'] :
  delivery.wechatOnly ? ['web-mobile','wechatgame'] : ['web-mobile','wechatgame','bytedance-mini-game'];
const inputs = ['.creator','settings','assets','package.json','tsconfig.json'];
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file,data) => fs.writeFileSync(file, JSON.stringify(data, null, 2)+'\n');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function inventory(base, names = fs.readdirSync(base), folder = '') {
  const result = [];
  for (const name of names.sort()) {
    const rel = folder + name;
    const file = path.join(base, rel);
    const info = fs.lstatSync(file);
    assert.ok(!info.isSymbolicLink(), 'Refusing linked input: '+file);
    if (info.isDirectory()) result.push(...inventory(base, fs.readdirSync(file), rel+'/'));
    else result.push({path:rel, bytes:info.size, sha256:hash(file)});
  }
  return result;
}

function checkScene() {
  const read = name => json(path.join(project, name));
  assert.equal(read('package.json').creator.version, '3.8.8');
  assert.deepEqual(read('settings/v2/packages/project.json').general.designResolution,
    { width:390, height:844, fitWidth:true, fitHeight:false });
  const graph = read('assets/Battle.scene');
  const uuid = read('assets/Battle.scene.meta').uuid;
  assert.equal(graph[graph[0].scene.__id__]._id, uuid);
  const key = read('assets/BattleEntry.ts.meta').uuid.replaceAll('-','');
  const script = key.slice(0,5)+Buffer.from('000'+key.slice(5),'hex').toString('base64').slice(2);
  const canvas = graph.find(node => node.__type__ === 'cc.Canvas');
  const attached = graph[canvas.node.__id__]._components.map(ref => graph[ref.__id__]);
  assert.ok(attached.some(c => c.__type__===script && c.node.__id__===canvas.node.__id__ && c._enabled));
  return uuid;
}

function syncNewMeta(staged, before) {
  // Only adopt new Creator-generated metadata when neither the source nor its existing UUIDs changed.
  assert.deepEqual(inventory(project, inputs), before, 'Source changed during build. Run again.');
  const known = new Set(before.map(f => f.path));
  const files = inventory(staged, ['assets']);
  const metas = files.filter(f => f.path.endsWith('.meta') && !known.has(f.path) &&
    fs.existsSync(path.join(project, f.path.slice(0,-5))));
  for (const f of metas) {
    const source = path.join(staged,f.path);
    assert.ok(json(source).uuid, f.path);
    fs.copyFileSync(source, path.join(project,f.path), fs.constants.COPYFILE_EXCL);
  }
  // Creator refreshes derived sprite rectangles when a sheet changes dimensions.
  // Adopt that update only if its UUID and sub-asset identities are unchanged.
  for (const f of files.filter(f=>!compact && f.path.endsWith('.png.meta') && known.has(f.path))) {
    const dest=path.join(project,f.path), src=path.join(staged,f.path);
    const old=json(dest), updated=json(src);
    const size=m=>Object.values(m.subMetas).find(s=>s.importer==='sprite-frame')?.userData;
    if (size(old)?.rawWidth===size(updated)?.rawWidth && size(old)?.rawHeight===size(updated)?.rawHeight)continue;
    assert.equal(updated.uuid,old.uuid);
    for (const [id,meta] of Object.entries(old.subMetas))assert.equal(updated.subMetas[id].uuid,meta.uuid);
    fs.copyFileSync(src,dest);
  }
  return metas.length;
}

// Only in the miniature game staging project. Keep artist paths and UUIDs intact.
function splitForHost(staged) {
  const assets = path.join(staged,'assets');
  const src = path.join(assets,'resources');
  const dest = path.join(assets,'arena');
  const home = ['frontHome','march','tide','run','shadow','down','chargeTip','chargeHit','filament',
    ...[0,1,2,3,4].map(i=>'spark'+i), ...[0,2,3,4].flatMap(i=>['hit'+i,'shot'+i])];
  const ui = path.join(src,'play_ui.json');
  const info = json(ui);
  assert.ok(home.every(key=>info.strips[key]));
  const split=delivery.split;
  const obsolete=split?['zone','barricade','boltline','bolt','bless','hit5','shot5','spark5']:[];
  const later=compact?['frontLeaders','castLeaders','castField']:[];
  const foes=split?['frontField','frontLeaders','armored','fold','unsealed','peng','thrower','stone',...Object.keys(info.strips).filter(k=>k.startsWith('cast'))].filter(k=>!later.includes(k)):[];
  for(const key of [...foes,...obsolete])assert.ok(info.strips[key]&&!home.includes(key),key);
  for(const key of obsolete)delete info.strips[key];
  save(ui,{...info,homeStrips:home,...(split?{foeStrips:foes}:{}),...(compact?{laterStrips:later}:{})});
  const meta = json(src+'.meta');
  meta.uuid='4bc9dac8-cb64-4983-8959-4a08a7962729';
  meta.userData.bundleName='arena';
  meta.userData.priority=2;
  fs.mkdirSync(dest);
  save(dest+'.meta',meta);
  // These four files are offline composition inputs, never requested by Battle.
  const extra = path.join(staged,'art-only');
  fs.mkdirSync(extra);
  const move = (name,dir)=>{
    for(const file of [name,name+'.meta'])fs.renameSync(path.join(src,file),path.join(dir,file));
  };
  for(const name of ['stage.json','ensemble.json','hud.png','wall.png'])move(name,extra);
  for(const key of obsolete)move(key+'.png',extra);
  if(split){
    const folder=path.join(assets,'foes');
    fs.mkdirSync(folder);
    save(folder+'.meta',{...meta,uuid:'522203a7-69a9-44f9-8485-a1ca4a985428',userData:{...meta.userData,bundleName:'foes'}});
    for(const key of foes)move(key+'.png',folder);
  }
  let valleys=[1,2,3,4].map(i=>'valley'+i+'.jpg');
  if(compact){
    const folder=path.join(assets,'chapters');
    fs.mkdirSync(folder);
    save(folder+'.meta',{...meta,uuid:'4755317e-31aa-4d3a-96ba-e7dc70b56da9',userData:{...meta.userData,bundleName:'chapters'}});
    for(const name of [...later.map(k=>k+'.png'),...valleys])move(name,folder);
    valleys=[];
  }
  const arena = Object.keys(info.strips).filter(key=>!home.includes(key)&&!foes.includes(key)&&!later.includes(key)).map(key=>key+'.png');
  for(const name of [...arena,'reel_strokes.png','reel_special.png','offer_atlas.png','trio_vfx.png','tide_vfx.png','surge_vfx.png',
    'sfx','audio_bank.json','soundtrack.mp3','valley.jpg',...valleys])move(name,dest);
  assert.deepEqual(fs.readdirSync(src).filter(n=>!n.endsWith('.meta')).sort(),
    ['home.jpg',...[1,2,3,4].map(i=>'home'+i+'.jpg'),'play_ui.png','play_ui.json',...home.map(key=>key+'.png'),
      ...(fs.existsSync(path.join(src,'title.jpg'))?['title.jpg']:[])].sort());
}

async function runEditor(area, staged, config, target) {
  const limit=Number(process.env.CREATOR_TIMEOUT_SECONDS??900);
  assert(Number.isSafeInteger(limit)&&limit>0&&limit<=86400,'Invalid CREATOR_TIMEOUT_SECONDS');
  const child = spawn(editor, ['--project',staged,'--build','configPath='+config],
    { cwd:area, windowsHide:true, stdio:['ignore','pipe','pipe'] });
  let stdout='',stderr='',timedOut=false;
  child.stdout.setEncoding('utf8').on('data', text => stdout += text);
  child.stderr.setEncoding('utf8').on('data', text => stderr += text);
  const progress=()=>{
    const phase=fs.existsSync(path.join(area,'packages',target))?'export':
      fs.existsSync(path.join(staged,'library'))?'asset-import':'before-import';
    const login=/Failed to connect to login server/i.test(stdout+stderr);
    return {target,phase,loginConnectionFailed:login};
  };
  const watch=setInterval(()=>console.log('Creator still running',progress()),60000);
  // Only stop the editor we spawned, including its renderer processes. Never match by executable name.
  const deadline=setTimeout(()=>{
    if(!child.pid||child.exitCode!==null||child.signalCode!==null)return;
    timedOut=true;
    console.error('Creator timeout',limit,progress());
    if(process.platform==='win32'){
      const killer=spawn(path.join(process.env.SystemRoot,'System32','taskkill.exe'),
        ['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
      killer.on('error',err=>console.error('Could not stop Creator process tree',err.message));
      killer.on('exit',status=>{if(status)console.error('Creator process tree exit',status);});
    }else child.kill('SIGKILL');
  },limit*1000);
  let code;
  try{
    code=await new Promise((resolve,reject)=>{
      child.once('error',reject);
      child.once('close',resolve);
    });
  }finally{
    clearTimeout(deadline);
    clearInterval(watch);
  }
  if(timedOut)throw Error(target+' exceeded '+limit+'s. Previous export retained.');
  const log = (stdout+'\n'+stderr).split(/\r?\n/);
  const failures = editorFailures(log,code);
  if (code!==36 || failures.length) {
    console.error((failures.length ? failures : log.slice(-12)).slice(0,12).join('\n').replaceAll(area,'<scratch>'));
    throw new Error(target+' editor exit '+code+', error lines '+failures.length);
  }
  return { code, loginConnectionFailed:progress().loginConnectionFailed,
    statisticsTransportWarnings:log.filter(line=>line.includes('[RB] Build statistics diagnostic.')&&line.includes('reason=transport')).length,
    warnings:log.filter(l => /\bwarn(ing)?\b/i.test(l)).length, errors:0 };
}

function validate(folder, target, appid) {
  const load = name => json(path.join(folder,name));
  const settings = load('src/settings.json');
  assert.equal(settings.engine.platform, target);
  assert.equal(settings.engine.debug, false);
  assert.equal(settings.launch.launchScene,scene);
  assert.ok(Object.hasOwn(load('assets/main/config.json').scenes,scene));
  const main = fs.readFileSync(path.join(folder,'assets/main/index.js'),'utf8');
  assert.match(main,/BattleEntry\.ts/);
  assert.match(main,/Battle\.ts/);
  assert.doesNotMatch(main,/PlatformSpike|T2_DIAGNOSTIC/);
  if(delivery.localOnly){
    assert.ok(main.includes('LOCAL_ONLY_BUILD')&&!main.includes('__m3Service'),'Unexpected account client in local build');
  }
  if (target==='web-mobile') assert.ok(fs.existsSync(path.join(folder,'index.html')));
  else {
    if(delivery.split){
      assert.equal(load('assets/foes/config.json').name,'foes');
      assert.ok(!JSON.stringify(settings.assets.preloadBundles).includes('foes'));
    }
    assert.equal(load('assets/arena/config.json').name,'arena');
    assert.ok(!JSON.stringify(settings.assets.preloadBundles).includes('arena'));
    assert.ok(fs.existsSync(path.join(folder,'game.js')));
    assert.equal(load('game.json').deviceOrientation,'portrait');
    assert.ok(JSON.stringify(load('project.config.json')).includes(appid));
  }
  const files = inventory(folder);
  assert.ok(!files.some(f => f.path.endsWith('.map')));
  return files;
}

function install(pkg, target, manifest) {
  fs.mkdirSync(output,{recursive:true});
  const destination = path.join(output,target);
  const record = path.join(output,target+'.json');
  const stage = fs.mkdtempSync(path.join(output,'.staging-'));
  const copy = path.join(stage,target);
  fs.cpSync(pkg,copy,{recursive:true});
  assert.deepEqual(inventory(copy),manifest.files);
  if (fs.existsSync(destination)) {
    assert.equal(fs.realpathSync(destination),destination);
    assert.deepEqual(inventory(destination),json(record).files, 'Modified previous export. Move it before rebuilding.');
    const old = fs.mkdtempSync(path.join(output,'.previous-'));
    fs.renameSync(destination,path.join(old,target));
    fs.renameSync(record,path.join(old,target+'.json'));
  }
  fs.renameSync(copy,destination);
  save(record,manifest);
  fs.rmdirSync(stage);
}

async function build(target, uuid) {
  const start = Date.now();
  const before = inventory(project,inputs);
  const temp = fs.realpathSync(os.tmpdir());
  assert.match(temp,/^[\x20-\x7e]+$/, 'Set TEMP to an ASCII path');
  const area = fs.mkdtempSync(path.join(temp,'creator-m2-'));
  const stat = fs.statSync(area,{bigint:true});
  try {
    const staged = path.join(area,'project');
    for (const name of inputs) fs.cpSync(path.join(project,name),path.join(staged,name),{recursive:true});
    assert.deepEqual(inventory(staged,inputs),before);
    // Preserve the account client and its UUID in source. Only swap the module in this export.
    const localAccountSha256 = delivery.localOnly ? hash(localAccount) : undefined;
    if(delivery.localOnly){
      const dest=path.join(staged,'assets/Account.ts');
      fs.copyFileSync(localAccount,dest);
      assert.equal(hash(dest),localAccountSha256);
    }
    const mobileDigest=compact?mobile.check(staged):undefined;
    if(target==='bytedance-mini-game'){
      for(const name of ['title.jpg','title.jpg.meta']){
        const file=path.join(staged,'assets/resources',name);
        if(fs.existsSync(file))fs.renameSync(file,path.join(area,name));
      }
    }
    if (target!=='web-mobile') splitForHost(staged);
    const appid = target==='wechatgame' ? 'wx'+'0'.repeat(16) : 'tt'+'0'.repeat(18);
    const config = path.join(area,'config.json');
    const buildPath = path.join(area,'packages').replaceAll('\\','/');
    save(config,{name:target,platform:target,buildPath,outputName:target,debug:false,sourceMaps:false,md5Cache:false,
      scenes:[{url:scene,uuid}],startScene:uuid,
      packages:{[target]:target==='web-mobile'?{orientation:'portrait'}:{appid,orientation:'portrait'}}});
    console.log(target,'building...');
    const diagnostic = await runEditor(area,staged,config,target);
    const pkg = path.join(buildPath,target);
    const files = validate(pkg,target,appid);
    const newMeta = syncNewMeta(staged,before);
    const source = inventory(project,inputs);
    const bytes = files.reduce((n,f)=>n+f.bytes,0);
    const seconds = (Date.now()-start)/1000;
    install(pkg,target,{target,scene,uuid,editorSha256,localAccountSha256,mobileDigest,creator:'3.8.8',diagnostic,seconds,newMeta,bytes,source,files});
    console.log(target,'PASS',seconds+'s',bytes,'bytes',newMeta,'new meta files');
  } finally {
    // Delete only the exact disposable build folder created above.
    const current = fs.lstatSync(area,{bigint:true});
    assert.ok(current.isDirectory() && current.dev===stat.dev && current.ino===stat.ino);
    assert.equal(path.dirname(fs.realpathSync(area)),temp);
    assert.match(path.basename(area),/^creator-m2-[A-Za-z0-9]{6}$/);
    fs.rmSync(area,{recursive:true,maxRetries:5,retryDelay:300});
  }
}

// Script-only build for a verified 3.8.8 export. Never refresh scenes, metadata or assets here.
function rebuildScripts(target,uuid){
  const folder=path.join(output,target);
  const base=json(folder+'.json');
  if(compact)assert.equal(base.mobileDigest,mobile.check());
  assert.equal(base.editorSha256,editorSha256);
  assert.equal(base.localAccountSha256,delivery.localOnly?hash(localAccount):undefined);
  assert.equal(base.uuid,uuid);
  assert.deepEqual(inventory(folder),base.files);
  const source=inventory(project,inputs);
  assert.deepEqual(source.map(f=>f.path),base.source.map(f=>f.path));
  const changes=source.filter((f,i)=>f.sha256!==base.source[i].sha256).map(f=>f.path);
  if(!changes.length)return;
  const stage=fs.mkdtempSync(path.join(output,'.scripts-'));
  const stat=fs.statSync(stage,{bigint:true});
  try{
    const pkg=path.join(stage,target);
    fs.cpSync(folder,pkg,{recursive:true});
    const compiler=updateScripts(editor,project,pkg,changes);
    const appid=target==='wechatgame'?'wx'+'0'.repeat(16):'tt'+'0'.repeat(18);
    const files=validate(pkg,target,appid);
    assert.deepEqual(files.filter(f=>f.path!=='assets/main/index.js'),base.files.filter(f=>f.path!=='assets/main/index.js'));
    assert.deepEqual(inventory(project,inputs),source);
    const diagnostic={mode:'script-only',compiler,changes,baseManifest:hash(folder+'.json'),errors:0};
    install(pkg,target,{target,scene,uuid,editorSha256,localAccountSha256:base.localAccountSha256,mobileDigest:base.mobileDigest,creator:'3.8.8',diagnostic,bytes:files.reduce((s,f)=>s+f.bytes,0),source,files});
    console.log(target,'script-only',compiler,changes);
  }finally{
    const current=fs.lstatSync(stage,{bigint:true});
    assert.ok(current.isDirectory()&&current.ino===stat.ino&&current.dev===stat.dev);
    assert.equal(path.dirname(fs.realpathSync(stage)),fs.realpathSync(output));
    fs.rmSync(stage,{recursive:true,maxRetries:3});
  }
}

const uuid = checkScene();
const args = process.argv.slice(2);
if(args[0]==='--scripts'){
  assert.equal(hash(editor),editorSha256);
  for(const target of args.length>1?args.slice(1):platforms){
    assert(platforms.includes(target));
    rebuildScripts(target,uuid);
  }
}else if (args.length===1 && ['--check','--check-full'].includes(args[0])) {
  const source = inventory(project,inputs);
  for (const target of platforms) {
    const log = json(path.join(output,target+'.json'));
    if(compact)assert.equal(log.mobileDigest,mobile.check());
    assert.equal(log.localAccountSha256,delivery.localOnly?hash(localAccount):undefined);
    assert.equal(log.editorSha256,editorSha256);
    assert.deepEqual(log.source,source,target+' source out of date');
    assert.deepEqual(log.files,inventory(path.join(output,target)),target+' export changed');
    const mode=log.diagnostic.mode??(log.diagnostic.code===36?'creator':'unknown');
    assert.equal(log.target,target);
    assert.equal(log.creator,'3.8.8');
    assert.equal(log.diagnostic.errors,0);
    assert.equal(log.bytes,log.files.reduce((sum,f)=>sum+f.bytes,0));
    if(args[0]==='--check-full'){
      assert.equal(mode,'creator',target+' requires a full Creator build, found '+mode);
      assert.equal(log.diagnostic.code,36);
      assert.equal(log.uuid,uuid);
    }
    console.log(target,'verified',mode,log.bytes,'bytes');
  }
} else {
  assert.ok(args.every(target => platforms.includes(target)), 'Use web-mobile, wechatgame or bytedance-mini-game');
  assert.equal(hash(editor),editorSha256);
  assert.ok(fs.existsSync(path.join(project,'assets/Battle.ts')), 'Battle.ts missing');
  for (const target of args.length ? new Set(args) : platforms) await build(target,uuid);
}
