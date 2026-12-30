// Verify socket placement using actual exported node transforms, including short screens.
const {run}=require('./preview.cjs');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
run(async(open,qa)=>{
 const report=[];
 for(const [w,h] of [[390,844],[360,640],[430,932]]){
   const {p,f,errors}=await open(w,h);
   const result=await f.evaluate(()=>{
     const {component,b}=inspectM2;
     component.ready=false;
     const data=b.timeline.data;
     const measures=[];
     const seek=t=>{b.pause(true);b.skip=false;b.update(t)};
     const actor=name=>b.soldiers.find(s=>s.node.active&&s.node.name===name);
     const pos=s=>[s.node.position.x,-s.node.position.y];
     const check=(name,time,a,b,dx,dy)=>measures.push({name,time,error:Math.hypot(a[0]+dx-b[0],a[1]+dy-b[1])});
     for(const a of data.actors.filter(a=>['stone','splash'].includes(a.kind))){
        const stone=a.kind==='stone';
        seek(a.start);
        const obj=actor(a.kind);
        const owner=actor(stone?'thrower':'waterpet');
        const index=owner.sheet.frames.indexOf(owner.sprite.spriteFrame);
        if(index!==(stone?38:39))throw Error('Contact pose '+a.kind+' '+index);
        check(a.kind,a.start,pos(owner),pos(obj),stone?21:40,stone?-17:-22);
        const end=a.track.at(-1)[0];
        if(stone){
          seek(end-.00001);
          const last=pos(actor('stone'));
          seek(end);
          const flash=b.sprites.find(s=>s.node.active&&s.sheet===b.art.sheets.barricade&&Math.abs(s.node.position.x-last[0])<1);
          check('landing',end,last,pos(flash),0,0);
        }else seek(end);
        if(actor(a.kind))throw Error('Late FX '+end);
     }
     for(const t of [15.38,19.22]){
       seek(t);
       const leader=actor('bulwark');
       const flash=b.sprites.find(s=>s.node.active&&s.sheet===b.art.sheets.barricade&&s.node.position.x===177);
       check('trunk',t,pos(leader),pos(flash),0,32);
     }
     seek(21.8);
     if(actor('waterpet'))throw Error('Lingering pet');
     return measures;
   });
   const max=Math.max(...result.map(s=>s.error));
   console.log(w,result.length,max);
   assert.ok(max<.05);assert.equal(result.length,20);
   assert.deepEqual(errors,[]);
   report.push({w,h,max,result});await p.close();
 }
 fs.writeFileSync(path.join(qa,'contacts.json'),JSON.stringify(report,null,2)+'\n');
}).catch(e=>{console.error(e);process.exitCode=1});
