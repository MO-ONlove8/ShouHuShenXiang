// Node 24: node tools/m2/build.mjs web-mobile && node tools/m2/offline.cjs
// Check an existing delivery against the exact Web export: node tools/m2/offline.cjs --check
// Bundle the unmodified Creator web runtime and assets. No server or SDK at play time.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const delivery = require('./delivery.cjs').directory;
const mime = {
  '.js':'text/javascript', '.json':'application/json', '.bin':'application/octet-stream',
  '.png':'image/png', '.mp3':'audio/mpeg', '.wav':'audio/wav', '.ogg':'audio/ogg',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.wasm':'application/wasm',
  '.woff':'font/woff', '.woff2':'font/woff2', '.ttf':'font/ttf'
};

// Runs only in the embedded game's browsing context. Keep logical URLs intact in
// SystemJS. Translate them to local object URLs at the actual I/O boundary.
function mount() {
  const files = parent.offlineAssets;
  const urlFor = value => {
    const u = new URL(value,document.baseURI);
    if (u.protocol === 'blob:' || u.protocol === 'data:') return value;
    u.hash = ''; u.search = '';
    if (!Object.hasOwn(files,u.href)) throw Error('Missing offline resource: '+u.href);
    return files[u.href];
  };
  const fetchFile = window.fetch;
  window.fetch = (value,opts) => fetchFile(urlFor(value instanceof Request ? value.url : value),opts);
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method,url,...options) {
    return open.call(this,method,urlFor(url),...options);
  };
  for (const type of [HTMLScriptElement, HTMLImageElement, HTMLMediaElement]) {
    const proto = type.prototype;
    const prop = Object.getOwnPropertyDescriptor(proto,'src');
    Object.defineProperty(proto,'src',{...prop,set(value) {
      prop.set.call(this,value ? urlFor(value) : value);
    }});
  }
}

function launch(files,html) {
  const urls = window.offlineAssets = Object.create(null);
  for (const [key,type,data] of files) {
    const bytes = typeof Uint8Array.fromBase64 === 'function'
      ? Uint8Array.fromBase64(data) : Uint8Array.from(atob(data), c => c.charCodeAt(0));
    urls[key] = URL.createObjectURL(new Blob([bytes],{type}));
  }
  // Only parser-loaded classic scripts need eager replacement. The import map
  // keeps its original URL so its relative module paths resolve correctly.
  const frame = document.querySelector('iframe');
  frame.addEventListener('load',()=>{
    frame.contentDocument?.getElementById('GameCanvas')?.focus({preventScroll:true});
  });
  frame.srcdoc = html.replace(/src="(src\/[^"]+\.js)"/g,
    (_,name) => 'src="'+urls[new URL(name,'file:///m2/').href]+'"');
}

function pack(root,manifest) {
  const settings = JSON.parse(fs.readFileSync(path.join(root,'src/settings.json'),'utf8'));
  assert.equal(settings.CocosEngine,'3.8.8');
  assert.equal(settings.engine.platform,'web-mobile');
  const files = [];
  const expected = manifest && new Map(manifest.files.map(row=>[row.path,row.sha256]));
  const inputs = {};
  for (const file of fs.readdirSync(root,{recursive:true}).sort()) {
    const full = path.join(root,file);
    const info = fs.lstatSync(full);
    if (info.isDirectory()) continue;
    assert.ok(info.isFile(), 'Unexpected linked input: '+file);
    const key = file.replaceAll('\\','/');
    const bytes = fs.readFileSync(full);
    if (expected) {
      assert.equal(hash(bytes),expected.get(key),'Untracked or changed export: '+key);
      expected.delete(key);
    }
    if (key === 'style.css' || key === 'index.html') {
      inputs[key]=bytes.toString('utf8');
      continue;
    }
    const type = mime[path.extname(file)];
    assert.ok(type, 'Unexpected export file: '+file);
    files.push([new URL(key,'file:///m2/').href,type,bytes.toString('base64')]);
  }
  if (expected) assert.equal(expected.size,0,'Missing exported files: '+Array.from(expected.keys()));
  for (const name of ['index.js','application.js','cocos-js/cc.js','src/system.bundle.js',
    'src/import-map.json','src/polyfills.bundle.js','assets/main/index.js']) {
    assert.ok(files.some(([key]) => key==='file:///m2/'+name),'Incomplete Creator output: '+name);
  }
  const css = inputs['style.css'];
  assert.ok(css && inputs['index.html'],'Missing web shell or stylesheet');
  const html = inputs['index.html']
    .replace(/<link rel="stylesheet"[^>]+href="style.css"[^>]*>/,() => '<style>'+css+'</style>')
    .replace('<head>',()=>'<head><base href="file:///m2/"><script>('+mount.toString()+')()<\/script>');
  assert.ok(html.includes('<base ') && html.includes('<style>') && html.includes('System.import('),
    'Unexpected Web Mobile template');
  const safe = value => JSON.stringify(value).replaceAll('<','\\u003c');
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+
    '<title>守护神像 · 潮膜来袭</title><style>'+
    'body{margin:0;display:grid;place-items:center;height:100vh;height:100dvh;background:#102d2b;overflow:hidden}'+
    'iframe{display:block;border:0;width:min(100%,56.25vh);width:min(100%,56.25dvh);height:100%;background:#102d2b}'+
    '@media(min-aspect-ratio:3/4){iframe{width:46.21vh;width:46.21dvh}}'+
    '</style><body><iframe title="守护神像 · 潮膜来袭" allow="autoplay"></iframe><script>('+
    launch.toString()+')('+safe(files)+','+safe(html)+')<\/script></html>';
}

function hash(data) { return crypto.createHash('sha256').update(data).digest('hex'); }

if (require.main===module) {
  const check = process.argv[2]==='--check';
  assert.ok(process.argv.length===(check?3:2),'Usage: node tools/m2/offline.cjs [--check]');
  const input = path.join(delivery,'build/web-mobile');
  const manifest = JSON.parse(fs.readFileSync(input+'.json','utf8'));
  assert.equal(manifest.target,'web-mobile');
  assert.equal(manifest.scene,'db://assets/Battle.scene');
  const {demo,version,campaign,localOnly}=require('./delivery.cjs');
  if(localOnly){
    const localModule=fs.readFileSync(path.resolve(__dirname,'../m4/local-account.ts'));
    assert.equal(manifest.localAccountSha256,hash(localModule),'Rebuild the local-only Web export');
    const client=fs.readFileSync(path.join(input,'assets/main/index.js'),'utf8');
    assert(client.includes('LOCAL_ONLY_BUILD')&&!client.includes('__m3Service'),'Unexpected account client');
  }
  const packed=pack(input,manifest);
  const primary=['m5pocket','m5reel','m5trio','m5tide','m5frost','m5crest','m5mist','m5arc','m5ice'].includes(version)?packed.replaceAll('#102d2b','#0b1129')
    .replaceAll('守护神像 · 潮膜来袭','守护神像 · 暮色石庭'):packed;
  const pages=[[demo,primary]];
  if(!localOnly&&(version==='m210'||campaign)){
    const anchor='function mount() {';
    assert.equal(primary.split(anchor).length,2);
    pages.push(['内部测试-模拟广告.html',primary.replace(anchor,anchor+'window.__tideTestAds=true;')
      .replace('<title>守护神像','<title>内部模拟 · 守护神像')]);
  }
  for(const [name,html] of pages){
  const output=path.join(delivery,name);
  if (check) {
    assert.equal(hash(fs.readFileSync(output)),hash(html),'Rebuild the offline page');
  } else {
    const temp = output+'.'+crypto.randomUUID()+'.tmp';
    try {
      fs.writeFileSync(temp,html,{flag:'wx'});
      fs.renameSync(temp,output);
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
  }
  console.log(output,Buffer.byteLength(html),'bytes',hash(html));
  }
}
module.exports = {pack};
