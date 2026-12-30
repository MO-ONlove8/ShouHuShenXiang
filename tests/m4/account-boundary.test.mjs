import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {Store} from '../../src/server/store.mjs';
import {rulesVersion,serviceRules} from '../../src/creator/assets/CombatCore.ts';
const hooks=registerHooks({resolve(id,ctx,next){return next(id==='./CombatCore'?'./CombatCore.ts':id,ctx);}});
const {Account}=await import('../../src/creator/assets/Account.ts').finally(()=>hooks.deregister());

const address={host:'wx',url:'https://game.invalid/m3'};
test('an outstanding command never checks receipts or retries under the next session',async t=>{
    let finish;
    const sent=[];
    setup(t,{request:({fail,header})=>{
        sent.push(header.Authorization);
        if(sent.length===1)finish=fail;
        else fail();
    }});
    const account=new Account();
    const init={revision:1,profile:{season:'sample'},time:1};
    account.accept({...init,token:'first'},true);
    const old=account.send('buy');
    account.accept({...init,token:'second'},true);
    finish();
    await assert.rejects(old,/LOGIN_REQUIRED/);
    assert.deepEqual(sent,['Bearer first']);
});
function setup(t,api){
    for(const [key,value] of Object.entries({wx:api,__m3Service:address,GameGlobal:{}})){
        const before=Object.getOwnPropertyDescriptor(globalThis,key);
        Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
        t.after(()=>{if(before)Object.defineProperty(globalThis,key,before);else delete globalThis[key];});
    }
}
test('a platform service exposed only through GameGlobal never silently becomes an offline game',t=>{
    setup(t,{});
    globalThis.GameGlobal.__m3Service=address;
    globalThis.__m3Service=undefined;
    assert.equal(Account.configured(),true);
    globalThis.__m3Service={...address,host:'tt'};
    assert.throws(()=>new Account(),/INVALID_HOST/);
});
test('a failed HTTP response cannot install a session even with a complete body',async t=>{
    setup(t,{login:({success})=>success({code:'one-use'}),request:({success})=>success({statusCode:503,
        data:{token:'unused',time:1,revision:0,guideKey:'example',writable:true,rules:rulesVersion,profile:{},market:{},runId:null}})});
    await assert.rejects(new Account().login(),/NETWORK/);
});
test('a missing SDK login callback expires and late success never submits a code',async t=>{
    let late,posts=0;
    setup(t,{login:({success})=>{late=success;},request:()=>{posts++;}});
    t.mock.timers.enable({apis:['setTimeout']});
    const result=assert.rejects(new Account().login(),/LOGIN_REQUIRED/);
    t.mock.timers.tick(serviceRules.request_ms+1);
    await result;
    late({code:'late'});
    await Promise.resolve();
    assert.equal(posts,0);
});
test('identity checks never create another account or change a session lease',t=>{
    const s=new Store(':memory:');t.after(()=>s.close());
    const id=['wx','app','A'],session=s.login(id);
    const before=s.db.prepare('SELECT total_changes() AS n').get().n;
    assert.deepEqual(s.verifyIdentity(session.token,id),{verified:true});
    for(const other of [['tt','app','A'],['wx','app','B'],['wx','other','A']])
        assert.throws(()=>s.verifyIdentity(session.token,other),/IDENTITY_CHANGED/);
    assert.throws(()=>s.verifyIdentity('missing',id),/LOGIN_REQUIRED/);
    assert.equal(s.db.prepare('SELECT total_changes() AS n').get().n,before);
});
