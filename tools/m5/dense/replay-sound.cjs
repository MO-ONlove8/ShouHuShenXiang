// Local micro-reproducer: same loaded Web AudioSource, same three play calls.
// Compare queued operation ids to listeners that remain once playback has drained.
process.env.M2_DELIVERY='m504wx';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {run}=require('../../m2/play.cjs'),local=require('./build.cjs');
const page=path.join(local.dir,local.title),manifest=require(path.join(local.dir,'local-build.json'));
const out=path.join(local.dir,'../../qa/evidence/m506-tail');
const digest=createHash('sha256').update(fs.readFileSync(page)).digest('hex');
assert.equal(digest,manifest.html);
const result={html:digest,cases:[]};

async function replay(spaced){
 const s=inspectM2.b.sound.sources.hit_thunder;
 const field=(obj,name)=>obj[Object.keys(obj).find(k=>k.endsWith(name))];
 const adapter=field(s,'_player'),player=field(adapter,'_player')??adapter;
 const events=field(player,'_eventTarget');
 const pending=()=>Object.keys(field(events,'_callbackTable')).filter(k=>/^\d+$/.test(k));
 const queue=()=>field(player,'_operationQueue');
 const before=pending().length,seen=new Map();
 for(let i=0;i<3;i++){
   if(i&&spaced)await new Promise(r=>requestAnimationFrame(r));
   s.play();
   for(const item of queue())seen.set(String(item.id),item.op);
 }
 await new Promise(r=>setTimeout(r,1200));
 const pendingOps=pending().map(id=>seen.get(id)??'unknown');
 return {spaced,before,observed:[...seen.values()],pendingOps,queueAfter:queue().length};
}

async function main(){
 await run(async open=>{
   for(const spaced of [true,false]){
     const {p,f,errors}=await open(390,844);
     try{
       result.browser=p.context().browser().version();
       await p.touchscreen.tap(195,726);
       await f.waitForFunction(()=>!inspectM2.b.title&&!!inspectM2.b.sound.music.clip);
       const sample=await f.evaluate(replay,spaced);
       const cdp=await p.context().newCDPSession(p);
       await cdp.send('HeapProfiler.collectGarbage');
       const state=(await f.evaluate(require('./sound-stats.cjs'))).find(r=>r.key==='hit_thunder');
       assert.equal(sample.before,0);
       assert.equal(sample.queueAfter,0);
       assert.ok(sample.observed.length>=3&&!sample.pendingOps.includes('unknown'));
       assert.equal(state.active,sample.pendingOps.length);
       assert.deepEqual(errors,[]);
       result.cases.push({...sample,activeAfterGC:state.active});
     }finally{await p.close();}
   }
 },false,pathToFileURL(page).href);
 fs.mkdirSync(out,{recursive:true});
 fs.writeFileSync(path.join(out,'replay-sound.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result.cases));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
