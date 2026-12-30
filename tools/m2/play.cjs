// Inspection only: use the exported engine, without any test bridge in the game.
const fs=require('node:fs'), path=require('node:path'), {pathToFileURL}=require('node:url');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const dir=require('./delivery.cjs').directory;
const qa=path.join(dir,'qa');
const cached=path.join(process.env.LOCALAPPDATA||'', 'ms-playwright/chromium-1254/chrome-win64/chrome.exe');
const url=pathToFileURL(path.join(dir,require('./delivery.cjs').demo)).href;
async function run(fn,gesture=false,entry=url){
 fs.mkdirSync(qa,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(cached)?cached:undefined),
    args:['--enable-unsafe-swiftshader',...(gesture?[]:['--autoplay-policy=no-user-gesture-required'])]});
 try{
  const open=async (width,height,dpr=1,hasTouch=true,init)=>{
   const p=await browser.newPage({viewport:{width,height},hasTouch,deviceScaleFactor:dpr,offline:true});
   const errors=[];
   p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());if(['error','warning'].includes(msg.type())||msg.text().includes('M2_'))console.log(msg.text().slice(0,280))});
   p.on('pageerror',err=>{console.log(err);errors.push(err.message)});
   p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
   const ready=p.waitForEvent('console',{predicate:msg=>msg.text().includes('M2_SCENE_READY'),timeout:16000});
   if(init)await p.addInitScript(init.script,init.arg);
   await p.goto(entry);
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
const mockPage=pathToFileURL(path.join(dir,'内部测试-模拟广告.html')).href;
module.exports={run,runMock:(fn,gesture)=>run(fn,gesture,require('./delivery.cjs').version==='m210'?mockPage:url)};
