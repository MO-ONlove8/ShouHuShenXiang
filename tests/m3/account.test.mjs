import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Store} from '../../src/server/store.mjs';
import {makeServer} from '../../src/server/http.mjs';
import {createEngine,rulesVersion} from '../../src/creator/assets/CombatCore.ts';
import {play} from './campaign-smoke.mjs';

function game(t){
 const dir=mkdtempSync(path.join(tmpdir(),'m3-test-'));
 let now=Date.parse('2026-12-10T10:00:00+08:00'),store;
 const clock=()=>now;
 const db=()=>new Store(path.join(dir,'test.sqlite'),clock,()=>37);
 store=db();
 t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 const login=(id='A',provider='wx')=>store.login([provider,'app',id]);
 const send=(user,id,op,args={},revision=user.revision)=>store.command(user.token,
     {protocol:1,id,op,args,rules:rulesVersion,season:user.profile.season,revision});
 return {login,send,store,advance:n=>now+=n,reopen:()=>{store.close();store=db();}};
}

test('B1 service identity isolation, one debit, one active session, expiry and replacement',async t=>{
 const {login,send,advance}=game(t),a=login();
 const start=await send(a,'first','start',{stage:1});
 assert.equal(start.profile.energy,25);
 assert.deepEqual((await send(a,'first','start',{stage:1})).result,start.result);
 await assert.rejects(send(a,'first','start',{stage:2}),/ID_REUSE/);
 assert.equal(login().writable,false);
 assert.equal(login('B').profile.energy,30);
 assert.equal(login('A','tt').profile.energy,30);
 advance(300001);
 const b=login();
 assert.equal(b.writable,true);assert.equal(b.runId,null);assert.equal(b.profile.energy,25);
 await assert.rejects(send(a,'stale','claimAll'),/SESSION_STALE/);
 assert.equal(b.market.shop.queue.length,0);
});

test('B1 free win replay, interrupted claim, restart, second device, old receipt and merchant',async t=>{
 const {send,login,advance,reopen}=game(t);
 const a=login();
 const f=await send(a,'f','favor',{god:'thunder'});
 const start=await send(a,'s','start',{stage:1},f.revision);
 const run=start.result.start;
 const events=[];
 let serial=0;
 const engine=createEngine(run.seed,'live',{stage:run.stage,training:()=>run.counts,clock:()=>run.started,
     identity:()=>serial++?run.runId+'-'+serial:run.runId});
 engine.frozenInventory=run.inventory;
 assert.ok(engine.handle('start',{preference:run.preference}).accepted);
 const client={frame:()=>engine.frame(),handle:(op,payload={})=>{
     events.push([engine.battle.session.now,op,payload]);return engine.handle(op,payload);}};
 while(!engine.battle.session.result&&engine.battle.session.now<500){play(client);engine.advance(.75);}
 const end=engine.frame().now;
 assert.equal(engine.frame().result.outcome,'victory');
 advance(Math.ceil(end*1000));
 const args={runId:run.runId,events,end};
 const result=await send(a,'settle','settle',args,start.revision);
 assert.equal(result.profile.passed,1);assert.equal(result.profile.balance,0);
 assert.equal(result.market.shop.queue.length,1);
 assert.equal((await send(a,'settle','settle',args,start.revision)).revision,result.revision);
 await assert.rejects(send(a,'other','settle',args,result.revision),/RUN_CLOSED/);
 const award=await send(a,'c','claimChest',{stage:1},result.revision);
 assert.equal(award.profile.balance,50);
 reopen();
 const b=login();
 assert.equal(b.profile.balance,50);
 await assert.rejects(send(b,'batch','claimAll'),/CLAIM_REJECTED/);
 const offer=b.market.shop.queue[0];
 const claim=await send(b,'take','shop',{op:'claim',offerId:offer.id,itemId:offer.counter[0]});
 assert.equal(claim.market.shop.queue.length,0);
 const old=await send(a,'c','claimChest',{stage:1},result.revision);
 assert.equal(old.originalRevision,award.revision);assert.equal(old.revision,claim.revision);
 assert.equal(old.profile.balance,50);
 const check=await send(b,'lookup','receipt',{id:'c'});
 assert.equal(check.result.amount,50);
});

test('B1 forged victory never credits. An abandoned run cannot settle',async t=>{
 const {send,login}=game(t);const a=login();
 const r=await send(a,'start','start',{stage:1});
 await assert.rejects(send(a,'fake','settle',{runId:r.runId,end:0,events:[],outcome:'victory'},1),/INVALID_REPLAY/);
 const dropped=await send(a,'end','abandon',{runId:r.runId},1);
 assert.equal(dropped.profile.passed,0);assert.equal(dropped.profile.energy,25);
 assert.equal(dropped.market.shop.queue.length,0);
 await assert.rejects(send(a,'late','settle',{runId:r.runId},2),/RUN_CLOSED/);
});

test('HTTP local account is gated. No platform secrets required to test the sandbox',async t=>{
 const {store}=game(t);
 for(const sandbox of [false,true]){
  const server=makeServer(store,{sandbox});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const res=await fetch('http://127.0.0.1:'+server.address().port+'/m3',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({protocol:1,op:'login',args:{host:'sandbox'}})});
   const v=await res.json();assert.equal(res.ok,sandbox);assert.equal(!!v.token,sandbox);
  }finally{await new Promise(resolve=>server.close(resolve));}
 }
});
