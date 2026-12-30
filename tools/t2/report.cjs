// Run in the workspace after editing the report or the project navigation.
const path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const local=process.env.USERPROFILE??process.env.HOME;
const installed=path.join(local,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const {chromium}=require(fs.existsSync(installed)?installed:'playwright');
const cached=path.join(process.env.LOCALAPPDATA||'', 'ms-playwright/chromium-1254/chrome-win64/chrome.exe');
const folder=path.resolve(__dirname,'../../production/technical/t2-2026-12-15');
const url=file=>pathToFileURL(path.resolve(folder,file)).href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined)});
 try{
  const p=await browser.newPage({offline:true,viewport:{width:390,height:844}});
  p.setDefaultTimeout(4800);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      [...document.images].every(i=>i.complete&&i.naturalWidth>0)),p.url());
  await p.goto(url('../../roadmap.html'));
  const nav=p.locator('nav button');
  assert.equal(await nav.count(),5);
  for(const i of [1,2,3,4,0]){
    await nav.nth(i).click();assert(await p.locator('.section').nth(i).isVisible());await fit();
  }
  await p.screenshot({path:path.join(folder,'roadmap.png')});
  await p.locator('.deliveryLinks a[href="technical/t2-2026-12-15/index.html"]').click();
  assert.equal(p.url(),url('index.html'));
  for(const width of [320,390,768,1200]){
    await p.setViewportSize({width,height:840});await fit();
    if(width===390||width===1200)await p.screenshot({path:path.join(folder,'report-'+width+'.png'),fullPage:true});
  }
  for(const k of ['cast','hit','storm']){
    await p.locator('[data-file="audio/'+k+'.wav"]').click();
    await p.waitForFunction(()=>document.querySelector('#notice').textContent.startsWith('已播放'));
  }
  await p.locator('a.go').click();await p.locator('#A01').waitFor();
  await p.goto(url('index.html'));await p.locator('header a').click();
  assert.equal(p.url(),url('../../roadmap.html'));
  await p.locator('.deliveryLinks a[href*="/ux/lab/"]').click();await p.locator('#A03').waitFor();
  await p.goto(url('../../roadmap.html'));await p.locator('.deliveryLinks a[href*="M1"]').click();
  await p.locator('[data-action="preference"]').first().waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS offline roadmap tabs, T2 at four widths, three audio previews, practice and M1 links');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
