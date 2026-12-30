import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createEngine,rulesVersion} from '../../src/creator/assets/CombatCore.ts';
import {Store} from '../../src/server/store.mjs';
import {exchange} from '../../src/server/http.mjs';
import limits from '../../data/m3_service.json' with {type:'json'};

test('B1 both platform code exchanges take verified top-level identity only',async t=>{
 const env={...process.env,WX_APP_ID:'wx-test',WX_APP_SECRET:'secret',TT_APP_ID:'tt-test',TT_APP_SECRET:'secret'};
 t.mock.property(process,'env',env);
 let response;
 t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.headers['Content-Type'],'application/json');
    assert.equal(url.searchParams.get(url.host==='api.weixin.qq.com'?'js_code':'code'),'ticket');
    return {ok:true,json:async()=>response};
 });
 for(const host of ['tt','wx']){
    const request={host,code:'ticket',openid:'ignored'};
    response={openid:'user',session_key:'private',...(host==='tt'?{error:0}:{})};
    assert.deepEqual(await exchange(request),[host,host+'-test','user']);
    response.errcode=-1;
    await assert.rejects(exchange(request),/LOGIN_REQUIRED/);
    response={error:0,data:{openid:'user'}};
    await assert.rejects(exchange(request),/LOGIN_REQUIRED/);
 }
 response={error:-1,openid:'user'};
 await assert.rejects(exchange({host:'tt',code:'ticket'}),/LOGIN_REQUIRED/);
});

test('B5 lazy season rollover invalidates previous revision once, including active runs',async t=>{
 let now=Date.parse('2026-12-31T23:59:59+08:00');
 const db=new Store(':memory:',()=>now,()=>37);
 t.after(()=>db.close());
 const a=db.login(['a']),b=db.login(['b']);
 const cmd={protocol:1,id:'start',op:'start',args:{stage:1},revision:0,season:a.profile.season,rules:rulesVersion};
 const start=await db.command(b.token,cmd);
 now+=2000;
 for(const [token,revision] of [[a.token,1],[b.token,start.revision+1]]){
    const read=()=>db.command(token,{protocol:1,id:'lookup',op:'read'});
    const state=await read();
    assert.equal(state.revision,revision);
    assert.equal((await read()).revision,revision);
    assert.equal(state.profile.season,'2027-01');
    if(state.runId)assert.equal(state.profile.active.season,'2026-12');
 }
 await assert.rejects(db.command(a.token,cmd),/CONFLICT/);
});

test('B1 durable verification survives lease expiry, competing writes and a restarted process',async t=>{
 const dir=mkdtempSync(path.join(tmpdir(),'m3-crash-'));
 let now=Date.parse('2026-12-17T12:00:00+08:00');
 const open=()=>new Store(path.join(dir,'db.sqlite'),()=>now,()=>37);
 let db=open();
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
 const a=db.login(['one']);
 const command=(id,op,args={})=>({id,op,args,revision:0,protocol:1,rules:rulesVersion,season:a.profile.season});
 const send=(...args)=>db.command(a.token,command(...args));
 const start=await send('start','start',{stage:1});
 const e=createEngine(37,'live',{stage:1,identity:()=>start.runId});
 e.handle('start',{preference:start.profile.preference});
 e.advance(290);
 assert.equal(e.frame().result.outcome,'defeat');
 now+=limits.lease_ms-50;
 const input={runId:start.runId,events:[],end:e.frame().now};
 const work=send('settle','settle',input);
 const pending=db.db.prepare('SELECT * FROM pending').get();
 assert.ok(pending);
 now+=60;
 assert.equal((await send('query','receipt',{id:'settle'})).status,'PENDING');
 await assert.rejects(send('abandon','abandon',{runId:start.runId}),/VERIFY_PENDING/);
 const before=db.db.prepare('SELECT * FROM accounts').get();
 const result=await work;
 assert.equal(result.market.shop.queue.length,1);
 assert.equal(result.result.outcome,'defeat');
 // Re-create the committed database immediately before the worker delivered its result.
 db.atomic(()=>{
   db.db.exec("DELETE FROM receipts WHERE id='settle'; DELETE FROM terminals; DELETE FROM ledger WHERE id='settle'");
   db.db.prepare('UPDATE accounts SET revision=?,body=? WHERE actor=?').run(before.revision,before.body,before.actor);
   db.db.prepare('INSERT INTO pending VALUES(?,?,?,?,?,?)').run(...Object.values(pending));
 });
 db.close();db=open();
 await db.resumePending();
 const restored=await send('query','receipt',{id:'settle'});
 assert.deepEqual(restored.result,result.result);
 assert.equal(restored.market.shop.queue.length,1);
 assert.equal(restored.runId,null);
 assert.equal(db.db.prepare('SELECT count(*) AS n FROM pending').get().n,0);
});

test('B1 worker checks the original input prefix, discards mismatch, and drops abandoned runs',async t=>{
 let now=Date.parse('2026-12-17T12:00:00+08:00');
 const db=new Store(':memory:',()=>now,()=>37);
 t.after(()=>db.close());
 const a=db.login(['warm']);
 const send=(id,op,args,revision=0)=>db.command(a.token,
    {id,op,args,revision,protocol:1,rules:rulesVersion,season:a.profile.season});
 const start=await send('s','start',{stage:1});
 const run=start.result.start,runId=run.runId;
 now+=2000;
 const progress={events:[[0,'summon',{}]],end:2};
 await send('h1','heartbeat',{runId,progress});
 assert.equal(db.cache.runs.size,1);
 const check=await db.cache.finish([run,{events:[],end:2},now]);
 assert.equal(check,null);
 assert.equal(db.cache.runs.size,0);
 await send('h2','heartbeat',{runId,progress});
 await send('a','abandon',{runId},1);
 assert.equal(db.cache.runs.size,0);
 assert.equal((await send('r','read',{})).market.shop.queue.length,0);
});
