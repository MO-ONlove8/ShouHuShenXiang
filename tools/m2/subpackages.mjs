// node tools/m2/subpackages.mjs [--baseline] [--check]
// Package Creator 3.8.8 exports offline. Never edit the source build or its manifests.
import delivery from './delivery.cjs';
import {installSidebar} from '../m5/sidebar.mjs';
import local from '../m4/platform-check.cjs';
import {rewardConfig} from './reward-config.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const args = process.argv.slice(2);
assert(args.every(x => ['--baseline','--check','--account-wx','--account-tt','--simulate-accounts','--local-preview'].includes(x)));
const baseline = args.includes('--baseline');
const check = args.includes('--check');
const simulate=args.includes('--simulate-accounts');
const preview=args.includes('--local-preview');
const selected=args.find(x=>x.startsWith('--account-'))?.slice(-2);
assert(args.filter(x=>x!=='--check').length<=1,'Choose one package mode');
if(selected||simulate)assert.equal(delivery.version,'m402','Use the M4-02 build');
if(preview)assert(delivery.localOnly,'A local preview requires a local-only build');
const technical = fileURLToPath(new URL('../../production/technical/', import.meta.url));
const current = baseline?'m26-2026-12-15':delivery.folder;
const source = baseline ? 'm25ice11-2026-12-15' : current;
const build = path.join(technical, source, 'build');
const out = preview ? path.resolve(technical,'../local',delivery.version,'preview') :
  selected ? path.join(local.work,'account',selected) : simulate ? path.join(local.work,'simulation') :
  path.join(technical, current, 'packages', baseline ? 'baseline' : '');
const startup = { name: baseline ? 'battleResources' : 'homeResources', root: 'assets/resources/' };
const arena = { name: 'arena', root: 'assets/arena/' };
const foes = { name:'foes',root:'assets/foes/' };
const chapters={name:'chapters',root:'assets/chapters/'};
const hasChapters=!baseline&&delivery.compact;
const split = !baseline && delivery.split;
const packs = baseline ? [startup] : split?[startup,arena,foes,...(hasChapters?[chapters]:[])]:[startup,arena];
const targets = [
  { target: 'wechatgame', api: 'wx', field: 'subpackages', totalLimit: 30_000_000 },
  { target: 'bytedance-mini-game', api: 'tt', field: 'subPackages', totalLimit: 20_000_000 }
];
const hash = data => createHash('sha256').update(data).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const stringify = data => JSON.stringify(data, null, 2) + '\n';
const size = files => files.reduce((n, file) => n + file.bytes, 0);

// Both targets share the bootstrap. Only the baseline keeps the original labels.
// Cocos must require the bundle scripts itself after installing SystemJS.
function loadBattleResources(host, name, start) {
  if (typeof host.loadSubpackage !== 'function') {
    console.error('当前版本不支持分包加载，请更新客户端。');
    host.showModal({ title: '需要更新', content: '请更新客户端后重新打开游戏。', showCancel: false });
    return;
  }
  function attempt() {
    var pending = true;
    var timer = setTimeout(function () { failed('下载超时'); }, 60000);
    function finish() {
      if (!pending) return false;
      pending = false;
      clearTimeout(timer);
      if (host.hideLoading) host.hideLoading({});
      return true;
    }
    function failed(error) {
      if (!finish()) return;
      console.error('战斗资源加载失败', name, error);
      var retried = false;
      host.showModal({
        title: '战斗资源加载失败',
        content: '请检查网络连接后重试。',
        showCancel: false,
        confirmText: '重试',
        success: function (res) {
          if (res.confirm && !retried) {
            retried = true;
            attempt();
          }
        }
      });
    }
    if (host.showLoading) host.showLoading({ title: '加载战斗资源', mask: true });
    try {
      host.loadSubpackage({
        name: name,
        success: function () { if (finish()) start(); },
        fail: failed
      });
    } catch (error) {
      if (!pending) throw error;
      failed(error);
    }
  }
  attempt();
}

// Only the packaged game installs this bridge. Raw Creator exports load the local
// bundle directly. Leave readiness, retries and stale battle attempts to the game.
function installArenaLoader(host, name) {
  function loadArena(success, fail) {
    return host.loadSubpackage({ name: name, success: success, fail: fail });
  }
  if (typeof globalThis !== 'undefined') globalThis.__loadArena = loadArena;
  if (typeof GameGlobal !== 'undefined') GameGlobal.__loadArena = loadArena;
}

function installPackLoaders(host) {
  function load(success, fail, name) {
    if (name !== 'arena' && name !== 'foes') return fail(new Error('Unknown battle pack'));
    return host.loadSubpackage({name:name,success:success,fail:fail});
  }
  if (typeof globalThis !== 'undefined') globalThis.__loadArena = load;
  if (typeof GameGlobal !== 'undefined') GameGlobal.__loadArena = load;
}

function installChapterLoaders(host) {
  function load(success, fail, name) {
    if (name !== 'arena' && name !== 'foes' && name !== 'chapters') return fail(new Error('Unknown battle pack'));
    return host.loadSubpackage({name:name,success:success,fail:fail});
  }
  if (typeof globalThis !== 'undefined') globalThis.__loadArena = load;
  if (typeof GameGlobal !== 'undefined') GameGlobal.__loadArena = load;
}

const rewards=(!baseline&&(delivery.version==='m210'||delivery.campaign))
  ?rewardConfig(read(fileURLToPath(new URL('../../data/m210_rewarded.json',import.meta.url)))):null;
// M2.9: inject only the current platform's public placement. Never load or display an ad at boot.
const nativeChoice=!baseline&&delivery.version==='m29';
const placements=nativeChoice?read(fileURLToPath(new URL('../../data/m29_rewarded.json',import.meta.url))):null;
if(placements){
  assert.deepEqual(Object.keys(placements).sort(),['tt','wx']);
  for(const api of ['wx','tt']){
    assert.deepEqual(Object.keys(placements[api]),['choice']);
    const id=placements[api].choice;
    assert(typeof id==='string'&&(!id||(/^[A-Za-z0-9_-]{3,128}$/.test(id)&&!/^(wx|tt)[a-f0-9]{16,20}$/i.test(id))),
      api+' requires an ad unit ID, not an app ID');
  }
}
function installChoiceVideo(host,provider,unit) {
  // 微信基础库 3.7.7 才支持关闭分享兜底，无法确认版本时保留免费选卡。
  if (provider === 'wx' && unit) {
    try {
      var info = host.getAppBaseInfo ? host.getAppBaseInfo() : host.getSystemInfoSync();
      var parts = info.SDKVersion.split('.').map(Number);
      if (!(parts[0]>3 || (parts[0]===3 && (parts[1]>7 || (parts[1]===7 && parts[2]>=7))))) unit='';
    } catch (_) { unit=''; }
  }
  var placement = {host:host, provider:provider, unit:unit};
  if (typeof globalThis !== 'undefined') globalThis.__tideChoiceVideo = placement;
  if (typeof GameGlobal !== 'undefined') GameGlobal.__tideChoiceVideo = placement;
}

// Test bridge gating without including a fixture ID in any package.
if(nativeChoice||rewards){
  for(const [provider,sdk,enabled] of [['wx','3.7.6',false],['wx','3.7.7',true],['wx','3.18.2',true],
      ['wx',null,false],['tt','2.74.0',true]]){
    const host={getAppBaseInfo:()=>({SDKVersion:sdk})};
    const globals={host,GameGlobal:{},provider,unit:'offline-fixture'};
    vm.runInNewContext('('+installChoiceVideo+')(host,provider,unit)',globals);
    assert.equal(globals.__tideChoiceVideo.unit,enabled?globals.unit:'');
    assert.equal(globals.__tideChoiceVideo.host,host);
  }
}

function account(api) {
  // Only explicit M4-02 account tests may consume private service configuration.
  if (!selected&&!simulate) return null;
  const url=simulate?'https://'+api+'.invalid/m3':process.env['M3_'+api.toUpperCase()+'_URL'];
  if(selected)assert(url,'Set M3_'+api.toUpperCase()+'_URL for this preview');
  if (!url) return null;
  assert(URL.canParse(url),'Expected https://host/m3');
  const parsed=new URL(url);
  assert(parsed.protocol==='https:' && parsed.origin+'/m3'===url, 'Expected https://host/m3');
  if(selected)assert(/^[a-z0-9.-]+\.[a-z]{2,}$/.test(parsed.hostname)&&!/(?:\.invalid|\.test|\.localhost|\.example)$/.test(parsed.hostname),'Set the actual service domain');
  assert.equal(rewards[api].scopes.length,0,'Service rewards require server-side verification');
  return {host:api,url};
}
function installAccount(service){
  if(typeof globalThis!=='undefined')globalThis.__m3Service=service;
  if(typeof GameGlobal!=='undefined')GameGlobal.__m3Service=service;
}
function patchBoot(original, api) {
  const service=account(api);
  const inject=service?'('+installAccount+')('+JSON.stringify(service)+');\n':'';
  const wx = api === 'wx';
  const launch = wx ? '__initApp' : 'loadCC';
  // Preserve the original baseline bootstrap byte-for-byte.
  const loader = baseline ? 'loadBattleResources' : 'loadHomeResources';
  const bridge = rewards ? '('+installChoiceVideo+')('+api+','+JSON.stringify(api)+','+
    JSON.stringify(rewards[api].unit)+');\n'+
    '(typeof globalThis!=="undefined"?globalThis:GameGlobal).__tideChoiceVideo.scopes='+JSON.stringify(rewards[api].scopes)+';\n' : nativeChoice ? '('+installChoiceVideo+')('+api+','+JSON.stringify(api)+','+
    JSON.stringify(placements[api].choice)+');\n' : '';
  const prelude = baseline ? loadBattleResources + '\n'
    : inject + bridge + loadBattleResources.toString().replace('loadBattleResources', loader).replaceAll('战斗资源', '首页资源')
      + '\n(' + (hasChapters?installChapterLoaders:split?installPackLoaders:installArenaLoader) + ')(' + api + ', ' + JSON.stringify(arena.name) + ');\n';
  const call = loader + '(' + api + ', ' + JSON.stringify(startup.name) + ', ' + launch + ');';
  const marker = launch + '();';
  assert.equal(original.split(marker).length, 2, 'Unexpected game.js entry');
  assert(original.includes('function ' + launch), 'Missing Creator initialization');
  const boot = original.replace(marker, call);
  if (!wx) {
    if (!baseline && delivery.version==='m502') {
      const rules = read(fileURLToPath(new URL('../../data/m5_sidebar.json', import.meta.url)));
      assert.equal(rules.schema_version, 1);
      assert.ok(Number.isSafeInteger(rules.energy) && rules.energy > 0);
      return '(' + installSidebar + ')(tt,' + rules.energy + ');\n' + prelude + boot;
    }
    return prelude + boot;
  }
  const android = 'GameGlobal.requestAnimationFrame (__initApp);';
  assert(boot.includes(android), 'Missing WeChat Android frame delay');
  return prelude + boot.replace(android,
    'GameGlobal.requestAnimationFrame (function () { ' + call + ' });');
}

function inventory(dir, prefix = '') {
  assert(!fs.lstatSync(dir).isSymbolicLink(), 'Linked directory: ' + dir);
  return fs.readdirSync(dir).sort().flatMap(name => {
    const file = path.join(dir, name);
    const info = fs.lstatSync(file);
    if (info.isDirectory()) return inventory(file, prefix + name + '/');
    assert(info.isFile(), 'Unexpected file type: ' + file);
    return [{ path: prefix + name, bytes: info.size, sha256: hash(fs.readFileSync(file)) }];
  });
}

// Execute the actual generated game.js with a host stub. Stop at Creator's first require.
function testBoot(dir, api, platform) {
  const code = fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
  const booted = new Error('Reached web-adapter');
  const requests = [], dialogs = [], frames = [], timers = new Set();
  let starts = 0, loading = 0;
  const host = {
    getSystemInfoSync: () => ({ platform,SDKVersion:'3.18.2' }),
    showLoading: () => loading++,
    hideLoading: () => loading--,
    showModal: dialog => dialogs.push(dialog),
    loadSubpackage: request => requests.push(request)
  };
  const context = {
    [api]: host, GameGlobal: { requestAnimationFrame: fn => frames.push(fn) },
    setTimeout: fn => { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn),
    console: { error() {} },
    require(id) { assert.equal(id, './web-adapter'); starts++; throw booted; }
  };
  const run = (sandbox = { ...context }) => vm.runInNewContext(code, sandbox, { filename: 'game.js', timeout: 1000 });
  const first = { ...context };
  run(first);
  assert.equal(first.__m3Service,first.GameGlobal.__m3Service);
  assert.equal(JSON.stringify(first.__m3Service??null),JSON.stringify(account(api)));
  if (api === 'wx' && platform === 'android') {
    assert.equal(requests.length, 0);
    frames.shift()();
  }
  assert.equal(starts, 0);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].name, startup.name);
  requests[0].fail({ errMsg: 'offline' });
  assert.equal(loading, 0);
  assert.equal(dialogs[0].title, baseline ? '战斗资源加载失败' : '首页资源加载失败');
  assert.equal(dialogs[0].confirmText, '重试');
  dialogs[0].success({ confirm: true });
  dialogs[0].success({ confirm: true });
  assert.equal(requests.length, 2);
  requests[0].success();
  assert.equal(timers.size, 1);
  [...timers][0]();
  dialogs[1].success({ confirm: true });
  requests[1].success();
  assert.equal(starts, 0);
  const runEntry = pack => vm.runInNewContext(fs.readFileSync(path.join(dir, pack.root, 'game.js'), 'utf8'), {}, { timeout: 1000 });
  runEntry(startup);
  assert.throws(() => requests[2].success(), err => err === booted);
  requests[2].success();
  requests[2].fail();
  assert.equal(starts, 1);
  assert.equal(loading, 0);
  assert.equal(timers.size, 0);
  assert.equal(dialogs.length, 2);
  assert.deepEqual(requests.map(r => r.name), [startup.name, startup.name, startup.name]);
  if (!baseline) {
    if(nativeChoice||rewards){
      const ad=first.__tideChoiceVideo;
      assert.equal(ad,first.GameGlobal.__tideChoiceVideo);
      assert.equal(ad.host,host);
      assert.equal(ad.provider,api);
      assert.equal(ad.unit,rewards?rewards[api].unit:placements[api].choice);
      if(rewards)assert.deepEqual(Array.from(ad.scopes),rewards[api].scopes);
    }
    assert.equal(typeof first.__loadArena, 'function');
    assert.equal(first.GameGlobal.__loadArena, first.__loadArena);
    const calls = [];
    const load = () => first.__loadArena(data => calls.push(['success', data]), error => calls.push(['fail', error]),arena.name);
    load();
    assert.equal(requests.length, 4);
    assert.equal(requests[3].name, arena.name);
    requests[3].fail('offline');
    assert.deepEqual(calls, [['fail', 'offline']]);
    load();
    assert.equal(requests.length, 5);
    assert.equal(requests[4].name, arena.name);
    runEntry(arena);
    requests[4].success('ready');
    assert.deepEqual(calls, [['fail', 'offline'], ['success', 'ready']]);
    if(split){
      first.__loadArena(result=>calls.push(result),assert.fail,foes.name);
      assert.equal(requests[5].name,foes.name);
      runEntry(foes);
      requests[5].success('foes ready');
      assert.equal(calls[2],'foes ready');
      if(hasChapters){
        first.__loadArena(result=>calls.push(result),assert.fail,chapters.name);
        assert.equal(requests[6].name,chapters.name);
        runEntry(chapters);
        requests[6].success('chapters ready');
        assert.equal(calls[3],'chapters ready');
      }
    }
    assert.equal(starts, 1);
  }
  // A clean first attempt must work too, even if the host completes synchronously.
  host.loadSubpackage = request => {
    assert.equal(request.name, startup.name);
    request.success();
  };
  assert.throws(() => {
    run();
    if (frames.length) frames.shift()();
  }, err => err === booted);
  assert.equal(starts, 2);
  delete host.loadSubpackage;
  run();
  if (frames.length) frames.shift()();
  assert.equal(dialogs[2].title, '需要更新');
  assert.equal(starts, 2);
  assert.equal(loading, 0);
  assert.equal(timers.size, 0);
}

function prepare({ target, api, field, totalLimit }) {
  const from = path.join(build, target);
  const manifest = read(from + '.json');
  assert.equal(manifest.target, target);
  assert.equal(manifest.creator, '3.8.8');
  assert.equal(manifest.diagnostic.errors, 0);
  assert.equal(manifest.bytes, size(manifest.files));
  assert.deepEqual(inventory(from), manifest.files, 'Input inventory mismatch: ' + target);
  if(!baseline&&delivery.localOnly){
    const stub=fs.readFileSync(fileURLToPath(new URL('../m4/local-account.ts',import.meta.url)));
    assert.equal(manifest.localAccountSha256,hash(stub),'Rebuild the local-only export');
    const client=fs.readFileSync(path.join(from,'assets/main/index.js'),'utf8');
    assert(client.includes('LOCAL_ONLY_BUILD')&&!client.includes('__m3Service'),'Account client in local build');
    assert.equal(rewards[api].scopes.length,0,'Real ads are disabled for the local test');
  }
  const settings = read(path.join(from, 'src/settings.json'));
  assert.equal(settings.CocosEngine, '3.8.8');
  assert.equal(settings.engine.platform, target);
  assert.deepEqual(settings.assets.subpackages, []);
  assert(settings.assets.preloadBundles.some(item => item.bundle === 'resources'));
  if (!baseline) {
    if(split){
      assert(settings.assets.projectBundles.includes(foes.name));
      assert(!settings.assets.remoteBundles.includes(foes.name));
      assert(!settings.assets.preloadBundles.some(item=>item.bundle===foes.name));
      for(const key of settings.assets.projectBundles.filter(key=>key!==foes.name)){
        assert(!read(path.join(from,'assets',key,'config.json')).deps.includes(foes.name));
      }
    }
    if(hasChapters){
      assert(settings.assets.projectBundles.includes(chapters.name));
      assert(!settings.assets.remoteBundles.includes(chapters.name));
      assert(!settings.assets.preloadBundles.some(item=>item.bundle===chapters.name));
      for(const key of settings.assets.projectBundles.filter(key=>key!==chapters.name)){
        assert(!read(path.join(from,'assets',key,'config.json')).deps.includes(chapters.name));
      }
    }
    assert(settings.assets.projectBundles.includes(arena.name), 'Re-export with the arena bundle: ' + target);
    assert(!settings.assets.remoteBundles.includes(arena.name), 'arena must be a local bundle');
    assert(!settings.assets.preloadBundles.some(item => item.bundle === arena.name), 'arena must load on demand');
    for (const name of settings.assets.projectBundles) {
      if (name === arena.name) continue;
      const bundle = read(path.join(from, 'assets', name, 'config.json'));
      assert(!bundle.deps.includes(arena.name), name + ' must not depend on arena');
    }
  }
  const config = read(path.join(from, 'game.json'));
  assert(!config.subpackages && !config.subPackages);
  config[field] = packs;
  const changes = new Map([
    ['game.json', stringify(config)],
    ['game.js', patchBoot(fs.readFileSync(path.join(from, 'game.js'), 'utf8'), api)]
  ]);
  if(selected||simulate||preview){
    const cfg=read(path.join(from,'project.config.json'));
    if(selected||preview)cfg.appid=local.project(api).appid;
    cfg.projectname=preview?delivery.version.toUpperCase()+'-'+api+'-local':'M402-'+api+(selected?'-account':'-simulation');
    cfg.setting={...cfg.setting,urlCheck:true};
    changes.set('project.config.json',stringify(cfg));
  }
  for (const {root} of packs) {
    const bundle = path.posix.basename(root);
    for (const file of ['config.json', 'index.js', 'import', 'native']) {
      assert(fs.existsSync(path.join(from, root, file)), 'Missing ' + root + file);
    }
    assert.equal(read(path.join(from, root, 'config.json')).name, bundle);
    assert(!fs.existsSync(path.join(from, root, 'game.js')), 'Existing subpackage entry: ' + root);
    changes.set(root + 'game.js', '// Loaded by the platform. Creator will register ' + bundle + '/index.js after SystemJS starts.\n');
  }
  // Editor-only build snapshots have no role in the game. Keep them out of the preview.
  const excluded = !baseline&&delivery.localOnly ? '.runtime-bridge' : null;
  const files = manifest.files.filter(f => !changes.has(f.path)&&!(excluded&&f.path.startsWith(excluded+'/')));
  for (const [file, data] of changes) files.push({path: file, bytes: Buffer.byteLength(data), sha256: hash(data)});
  files.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const totalBytes = size(files);
  const bytesIn = prefix => size(files.filter(f => f.path.startsWith(prefix)));
  const startupSubpackageBytes = bytesIn(startup.root);
  const arenaBytes = baseline ? 0 : bytesIn(arena.root);
  const foesBytes=split?bytesIn(foes.root):0;
  const battleBytes=arenaBytes+foesBytes;
  const laterBytes=hasChapters?bytesIn(chapters.root):0;
  const subpackageBytes = startupSubpackageBytes + battleBytes + laterBytes;
  const mainBytes = totalBytes - subpackageBytes;
  assert.equal(mainBytes,size(files.filter(f=>!packs.some(pack=>f.path.startsWith(pack.root)))));
  assert(mainBytes <= 4_000_000 && totalBytes <= totalLimit, 'Raw package exceeds local size guard');
  const result = {
    ...(!baseline?{buildMode:manifest.diagnostic.mode??(manifest.diagnostic.code===36?'creator':'unknown')}:{}),
    ...(!baseline&&delivery.campaign?{accountService:account(api)}:{}),
    ...(rewards?{rewardedPlacements:rewards[api].scopes,choiceAdConfigured:rewards[api].scopes.includes('choice')}:{}),
    ...(nativeChoice?{choiceAdConfigured:!!placements[api].choice}:{}),
    target, field, inputBytes: size(manifest.files), mainBytes, subpackageBytes, totalBytes,
    ...(baseline ? {} : { startupSubpackageBytes, arenaBytes, coldStartBytes: mainBytes + startupSubpackageBytes }),
    ...(split?{foesBytes,battleBytes}:{}),
    ...(hasChapters?{laterBytes,allBattleBytes:battleBytes+laterBytes}:{}),
    nativeBytes: packs.reduce((bytes, pack) => bytes + bytesIn(pack.root + 'native/'), 0),
    importBytes: packs.reduce((bytes, pack) => bytes + bytesIn(pack.root + 'import/'), 0),
    t1MainWithin3500KB: mainBytes <= 3_500_000, t1TotalWithin16MB: totalBytes <= 16_000_000,
    t1StartupSubpackagesWithin3MB: startupSubpackageBytes <= 3_000_000,
    ...(baseline ? {} : { t1BattleSubpackagesWithin3MB: battleBytes <= 3_000_000 }),
    unchangedFiles: files.length - changes.size, sha256: hash(stringify(files)),
    bootStubPlatforms: api === 'wx' ? ['android', 'ios'] : ['android']
  };
  function verify(dir) {
    assert.deepEqual(inventory(dir), files, 'Package inventory mismatch: ' + target);
    assert.deepEqual(read(path.join(dir, 'game.json'))[field], packs);
    for (const platform of result.bootStubPlatforms) testBoot(dir, api, platform);
    assert.deepEqual(inventory(from), manifest.files, 'Source changed during packaging: ' + target);
  }
  function write(dir) {
    fs.cpSync(from, dir, { recursive: true, errorOnExist: true, force: false,
      filter:src=>!excluded||path.relative(from,src)!==excluded });
    for (const [file, data] of changes) fs.writeFileSync(path.join(dir, file), data);
    verify(dir);
  }
  return {result, write, verify};
}

const jobs = targets.filter(({api})=>baseline || (delivery.wechatOnly ? api==='wx' : !selected||api===selected)).map(prepare);
const report = {
  source: source + '/build', creator: '3.8.8', ...(baseline ? { pack: startup } : { packs }),
  scope: 'Local uncompressed file bytes, SHA-256 and host callback simulation only. No IDE or device validation.',
  checks: ['cold start', 'offline', 'retry', 'timeout', 'late callbacks', 'single start', 'unsupported host', 'Android frame delay (wx)',
    ...(baseline ? [] : ['no arena preload or startup dependency', 'arena bridge failure and retry']),
    ...(split?['independent foes bridge and package']:[]),...(hasChapters?['chapters on demand after stage one']:[])],
  targets: jobs.map(job => job.result)
};
const reportPath = path.join(out, 'report.json');
if (!check) {
  fs.mkdirSync(out, {recursive: true});
  assert.equal(fs.realpathSync(out), out);
  const previous = fs.existsSync(reportPath) ? read(reportPath) : null;
  // Keep the last verified copies when rebuilding. Never overwrite an IDE-edited export.
  const changed = jobs.filter(({ result }) => {
    const dir = path.join(out, result.target);
    if (!fs.existsSync(dir)) return true;
    assert.equal(fs.realpathSync(dir), dir);
    const prior = previous?.targets?.find(t => t.target === result.target);
    assert.equal(hash(stringify(inventory(dir))), prior?.sha256, 'Modified previous package: ' + dir);
    return prior.sha256 !== result.sha256;
  });
  if (changed.length) {
    const stage = fs.mkdtempSync(path.join(out, '.staging-'));
    for (const job of changed) job.write(path.join(stage, job.result.target));
    const archive = previous && fs.mkdtempSync(path.join(out, '.previous-'));
    if (archive) fs.copyFileSync(reportPath, path.join(archive, 'report.json'));
    for (const {result} of changed) {
      const dir = path.join(out, result.target);
      if (archive && fs.existsSync(dir)) fs.renameSync(dir, path.join(archive, result.target));
      fs.renameSync(path.join(stage, result.target), dir);
    }
    fs.rmdirSync(stage);
  }
  assert(!previous || fs.lstatSync(reportPath).isFile());
  fs.writeFileSync(reportPath, stringify(report));
}
for (const job of jobs) job.verify(path.join(out, job.result.target));
assert.deepEqual(read(reportPath), report);
console.table(report.targets.map(({target, inputBytes, mainBytes, subpackageBytes, startupSubpackageBytes, arenaBytes, foesBytes, battleBytes, totalBytes}) =>
  ({target, inputBytes, mainBytes, startupSubpackageBytes: startupSubpackageBytes ?? subpackageBytes, arenaBytes: arenaBytes ?? 0,foesBytes,battleBytes, totalBytes})));
console.log('Verified', reportPath);
