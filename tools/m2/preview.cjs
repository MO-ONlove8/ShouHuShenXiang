// Inspection only: use the exported engine, without any test bridge in the game.
const fs=require('node:fs'), path=require('node:path'), {pathToFileURL}=require('node:url');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const dir=path.resolve(__dirname,'../../production/technical/m24-2026-12-15');
const qa=path.join(dir,'qa');
const cached=path.join(process.env.LOCALAPPDATA||'', 'ms-playwright/chromium-1254/chrome-win64/chrome.exe');
const url=pathToFileURL(path.join(dir,'守护神像-M24音画.html')).href;
async function run(fn,gesture=false){
 fs.mkdirSync(qa,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined),
    args:['--enable-unsafe-swiftshader',...(gesture?[]:['--autoplay-policy=no-user-gesture-required'])]});
 try{
  const open=async (width,height,dpr=1)=>{
   const p=await browser.newPage({viewport:{width,height},hasTouch:true,deviceScaleFactor:dpr,offline:true});
   const errors=[];
   p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());if(['error','warning'].includes(msg.type())||msg.text().includes('M2_'))console.log(msg.text().slice(0,280))});
   p.on('pageerror',err=>{console.log(err);errors.push(err.message)});
   p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
   const ready=p.waitForEvent('console',{predicate:msg=>msg.text().includes('M2_SCENE_READY'),timeout:16000});
   await p.goto(url);
   await ready;
   const f=p.frames()[1];
   await f.evaluate(async()=>{
     const cc=await System.import('cc');
     const component=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry');
     window.inspectM2={cc,component,b:component.battle};
   });
   return {p,f,errors};
  };
  await fn(open,qa);
 } finally {await browser.close()}
}
module.exports={run};
if(require.main===module)run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844);
 await p.waitForTimeout(1050);
 await p.screenshot({path:path.join(qa,'live.png')});
 console.log(errors,await f.evaluate(()=>[inspectM2.b.timeline.time,inspectM2.b.height]));
 await p.touchscreen.tap(28,43);await p.waitForTimeout(340);
 await p.screenshot({path:path.join(qa,'menu.png')});
}).catch(e=>{console.error(e);process.exitCode=1});
