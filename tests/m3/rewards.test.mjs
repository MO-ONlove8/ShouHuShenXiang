import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../../src/server/store.mjs';
import {Rewards,replayGrant} from '../../src/server/rewards.mjs';
import {createEngine,rulesVersion} from '../../src/creator/assets/CombatCore.ts';

const identity=['wx','fixture','user1'];
const other=['wx','fixture','user2'];
function fixture(t){
 let now=Date.parse('2026-12-10T05:59:58+08:00');
 const store=new Store(':memory:',()=>now,()=>37);
 t.after(()=>store.close());
 const user=store.login(identity);
 const reward=new Rewards(store,{enabled:()=>true,verify:async event=>event});
 const read=()=>store.command(user.token,{op:'read',id:'read',protocol:1});
 const edit=fn=>store.atomic(()=>{
     const s=store.load(store.session(user.token).actor,now);
     fn(s,now);
     s.revision++;
     store.write(s);
 });
 return {store,user,read,edit,reward,advance:delta=>now+=delta};
}

test('B3-02/03 trusted proof has one owner, one attempt, one effect, no public grant',async t=>{
 const {store,user,reward,read}=fixture(t);
 store.login(other);
 const event={identity,attempt:'a',status:'pending',scope:'energy',target:'request'};
 const done={...event,status:'success',proof:'once'};
 await assert.rejects(new Rewards(store).receive(event),/DISABLED/);
 await assert.rejects(reward.receive(done),/DISABLED/);
 await assert.rejects(store.command(user.token,{id:'forged',op:'finishAd',args:done,protocol:1,
   revision:0,season:user.profile.season,rules:rulesVersion}),/DISABLED/);
 await reward.receive(event);
 assert.equal((await read()).profile.energy,30);
 await assert.rejects(reward.receive({...done,identity:other}),/INVALID_PROOF/);
 await reward.receive(done);
 assert.equal((await reward.receive(done)).duplicate,true);
 assert.equal((await read()).profile.energy,40);
 await reward.receive({...event,identity:other,attempt:'b'});
 await assert.rejects(reward.receive({...done,identity:other,attempt:'b'}),/PROOF_USED/);
 await reward.receive({...done,identity:other,attempt:'b',status:'cancel',proof:'cancel-b'});
 assert.equal(store.login(other).profile.energy,30);
});

test('B3-01 two resets keep only the verified pending merchant and allow one unlocked pick',async t=>{
 const {read,reward,edit,advance,user,store}=fixture(t);
 const offer=runId=>edit((s,now)=>{
    assert.ok(s.market.settle({runId,result:{outcome:'victory'},kills:252,wave:{index:5},now:270,
        roster:{summonCount:25},progression:{acquired:[]}},now,0).accepted);
 });
 offer('A');
 const target=(await read()).market.shop.queue[0].id;
 const event={identity,attempt:'ad-a',scope:'shop',target,status:'pending'};
 await reward.receive(event);
 offer('B');
 assert.equal((await read()).market.shop.queue.length,2);
 advance(86400000+5000);user.token=store.login(identity).token;
 let state=(await read()).market.shop;
 assert.equal(state.queue.length,1);
 assert.ok(state.queue[0].carried);
 assert.deepEqual(state.queue[0].counter,[]);
 const done={...event,status:'success',proof:'paid'};
 await reward.receive(done);await reward.receive(done);
 state=(await read()).market.shop;
 assert.equal(state.queue.length,1);assert.equal(state.queue[0].unlocked,true);
 advance(86400000);user.token=store.login(identity).token;
 assert.equal((await read()).market.shop.queue.length,0);
});

test('B3-02 expansion grants are bound to a full roster and cannot repeat',()=>{
 const engine=createEngine(37,'live',{stage:1,identity:(()=>{let n=0;return ()=>String(++n);})()});
 engine.handle('start',{preference:'thunder'});
 for(const at of [0,.75,1.5,18.75,19.5,31]){
    engine.advance(at-engine.frame().now);
    assert.ok(engine.handle('summon').accepted);
 }
 const f=engine.frame();
 assert.equal(f.roster.units.length,f.roster.capacity);
 const grants=new Map([['ad',{scope:'expand',target:f.runId}]]);
 const result=replayGrant(engine,grants,'ad');
 assert.ok(result.accepted);assert.ok(result.frame.roster.capacity>f.roster.capacity);
 assert.throws(()=>replayGrant(engine,grants,'ad'),/MISSING_GRANT/);
});

test('B1-05 training debit is idempotent and a gap rejection costs nothing',async t=>{
 const {store,user,read,edit}=fixture(t);
 edit(s=>{s.p.balance=500;});
 const train=(id,revision)=>store.command(user.token,{protocol:1,op:'train',id,revision,rules:rulesVersion,
     args:{god:'fire'},season:user.profile.season});
 const r=await train('first',1);
 assert.equal((await train('first',1)).profile.balance,400);
 const a=await train('second',r.revision),b=await train('third',a.revision);
 await assert.rejects(train('fourth',b.revision),/TRAIN_REJECTED/);
 assert.equal((await read()).profile.counts.fire,3);
 assert.equal((await read()).profile.balance,200);
});
