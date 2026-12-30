// Controlled projection in the exported Web build, distinct from the player replay.
// Test the real contact ledger before and after a miss and a hit.
const {run}=require('./play.cjs');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844,2);
 const samples=await f.evaluate(()=>{
    const {b,component,cc}=window.inspectM2;
    component.ready=false;
    b.send('start',{preference:'ice'});
    cc.game.pause();
    const {book,field}=b.engine.battle;
    const carrier={id:'controlled-phoenix',kind:'phoenix',sourceId:'controlled-source',spawnOrder:1,
      bornAt:0,endAt:10,attackSnapshot:10,origin:{x:50,y:50},direction:{x:0,y:1},speed:10,halfWidth:10};
    field.addCrossSection(carrier);
    book.registerCarrier(carrier);
    const samples=[];
    for(const [i,name] of ['ordinary','miss','contact'].entries()){
      let count=0;
      if(i){
        const id='probe-'+i;
        book.registerThunder({id,spawnOrder:i+1,bornAt:0,endAt:1,attackSnapshot:10,strikeTimes:[0]});
        count=book.probeThunder({thunderId:id,center:{x:i===1?10:50,y:50},radius:9,time:0}).length;
      }
      b.refresh();
      cc.game.step();
      const active=key=>b.combat.fx.list.filter(piece=>piece.node.active&&piece.sheet===b.combat.art.sheets[key]).length;
      samples.push({name,count,phoenix:active('crystalWing'),charge:active('chargedWing'),boss:active('peng'),
        image:cc.game.canvas.toDataURL().split(',')[1]});
    }
    return samples;
 });
 for(const sample of samples){
   fs.writeFileSync(path.join(qa,'fixture-'+sample.name+'.png'),Buffer.from(sample.image,'base64'));
   delete sample.image;
 }
 console.log(samples);
 assert.deepEqual(samples.map(s=>[s.count,s.phoenix,s.charge,s.boss]),[[0,1,0,0],[0,1,0,0],[1,1,1,0]]);
 assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(qa,'wing-check.json'),JSON.stringify({scope:'controlled carrier and two probes',samples,errors},null,2)+'\n');
 await p.close();
}).catch(e=>{console.error(e);process.exitCode=1});
