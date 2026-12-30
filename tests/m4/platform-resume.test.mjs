// Exercise the client through the native host callbacks, without a real SDK or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {setImmediate as flush} from 'node:timers/promises';
import {Store} from '../../src/server/store.mjs';
import limits from '../../data/m3_service.json' with {type:'json'};

const assets=new URL('../../src/creator/assets/',import.meta.url);
const hooks=registerHooks({resolve(name,context,next){
    if(context.parentURL?.startsWith(assets.href)&&/^\.\/(Account|Growth|CombatCore)$/.test(name))name+='.ts';
    return next(name,context);
}});
const {LocalGame}=await import(new URL('LocalGame.ts',assets)).finally(()=>hooks.deregister());

function fixture(t,host){
    let now=Date.parse('2026-12-12T12:00:00+08:00');
    t.mock.method(Date,'now',()=>now);
    const store=new Store(':memory:',()=>now,()=>37);
    const clients=[];
    t.after(()=>{for(const game of clients)game.dispose();store.close();});
    for(const key of [host,'__m3Service']){
        const old=Object.getOwnPropertyDescriptor(globalThis,key);
        t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
    }
    globalThis.__m3Service={host,url:'https://example.invalid/m3'};
    async function device(){
        const trace={user:'first',ops:[],updates:[],hold:'',offline:''};
        globalThis[host]={
            login({success}){success({code:trace.user,isLogin:true});},
            async request({data,header,success,fail}){
                const token=header.Authorization.slice(7);
                trace.ops.push(data.op);
                if(trace.offline===data.op)return fail();
                let result;
                try{
                    const identity=[host,'app',data.args.code];
                    if(data.op==='login')result=store.login(identity,token);
                    else if(data.op==='verifyIdentity')result=store.verifyIdentity(token,identity);
                    else result=await store.command(token,data);
                }catch(error){result={error:error.message};}
                const reply=()=>success({statusCode:result.error?400:200,data:result});
                if(trace.hold===data.op){trace.held=reply;trace.hold='';}
                else reply();
            }
        };
        const game=new LocalGame({},37,undefined,()=>trace.updates.push([game.teachingKey,game.waiting]));
        clients.push(game);
        await game.connect();
        return {game,trace};
    }
    return {device,advance:ms=>now+=ms};
}

test('Douyin background recovery never forces another interactive login',async t=>{
    const {device}=fixture(t,'tt');
    const {game,trace}=await device();
    const attempts=[];
    globalThis.tt.login=({force,success})=>{
        attempts.push(force);
        success({isLogin:false});
    };
    game.sync(true);
    await flush();
    assert.ok(game.waiting);
    assert.deepEqual(trace.ops,['login']);
    assert.ok(attempts.length>0&&attempts.every(force=>force===false));
    assert.equal(game.signedOut,true);
    game.sync();
    await flush();
    assert.equal(attempts.length,1);
    globalThis.tt.login=({success})=>success({code:trace.user,isLogin:true});
    game.sync(true);
    await flush();
    assert.equal(game.waiting,false);
    assert.equal(game.signedOut,false);
});
for(const host of ['wx','tt']){
    test(host+' foreground blocks lobby input, retries verification after network loss and replaces a changed account',async t=>{
        const {device,advance}=fixture(t,host);
        const {game,trace}=await device();
        assert.equal(game.platform,true);
        const first=game.teachingKey;
        assert.ok(game.handle('favor',{god:'ice'}).queued);
        await flush();
        trace.user='second';
        trace.offline='verifyIdentity';
        game.sync(true);
        assert.equal(game.waiting,true);
        assert.equal(game.verifyingIdentity,true);
        await flush();
        assert.equal(game.handle('start').accepted,false);
        assert.deepEqual(trace.ops,['login','favor','verifyIdentity']);
        trace.offline='login';
        advance(limits.heartbeat_ms);game.poll();
        await flush();
        assert.equal(game.waiting,true);
        assert.equal(game.handle('start').accepted,false);
        trace.offline='';
        advance(limits.heartbeat_ms);game.poll();
        await flush();
        assert.equal(game.waiting,false);
        assert.equal(game.verifyingIdentity,false);
        assert.notEqual(game.teachingKey,first);
        assert.equal(game.profile.preference,'wind');
        assert.deepEqual(trace.updates.at(-1),[game.teachingKey,false]);
        assert.equal((await device()).game.profile.preference,'ice');
    });

    test(host+' a late verification cannot resume an older battle or renew its lease after switching users',async t=>{
        const {device}=fixture(t,host);
        const {game,trace}=await device();
        assert.ok(game.handle('start').queued);
        await flush();
        assert.equal(game.engine.frame().phase,'battle');
        trace.hold='verifyIdentity';
        game.sync(true);
        await flush();
        assert.equal(game.waiting,true);
        trace.user='second';
        game.sync(true);
        await flush();
        assert.equal(game.engine.frame().phase,'lobby');
        assert.equal(game.profile.active,null);
        const updates=trace.updates.length;
        trace.held();
        await flush();
        assert.equal(trace.updates.length,updates);
        assert.equal(trace.ops.includes('heartbeat'),false);
        assert.equal(game.waiting,false);
    });

    test(host+' an expired read-only device cannot silently reclaim current device write access',async t=>{
        const {device,advance}=fixture(t,host);
        const old=await device();
        advance(120000);
        const current=await device();
        old.game.sync(true);
        await flush();
        assert.equal(old.game.identityExpired,false);
        assert.equal(old.game.handle('start').accepted,false);
        advance(86400000-120000+1);
        old.game.sync();
        await flush();
        old.game.sync(true);
        await flush();
        assert.equal(old.game.identityExpired,true);
        assert.equal(old.trace.ops.filter(op=>op==='login').length,1);
        current.game.sync(true);
        await flush();
        assert.ok(current.game.handle('favor',{god:'ice'}).queued);
        await flush();
        assert.equal(current.game.profile.preference,'ice');
    });
}

test('recovering foreground verification keeps the same battle, clears the warning and unlocks only after heartbeat',async t=>{
    const {device}=fixture(t,'wx');
    const {game,trace}=await device();
    assert.ok(game.handle('start').queued);
    await flush();
    const battle=game.engine;
    trace.offline='verifyIdentity';
    game.sync(true);
    await flush();
    assert.ok(game.warning);
    trace.offline='';
    trace.hold='heartbeat';
    game.sync();
    await flush();
    assert.ok(game.verifyingIdentity);
    assert.equal(game.handle('summon').accepted,false);
    trace.held();
    await flush();
    assert.equal(game.waiting,false);
    assert.equal(game.warning,'');
    assert.equal(game.engine,battle);
    assert.equal(trace.ops.filter(op=>op==='login').length,1);
    assert.deepEqual(trace.updates.at(-1),[game.teachingKey,false]);
});

test('a write already in flight defers foreground verification without unlocking or publishing the old user',async t=>{
    const {device}=fixture(t,'wx');
    const {game,trace}=await device();
    const first=game.teachingKey;
    trace.hold='start';
    assert.ok(game.handle('start').queued);
    await flush();
    trace.user='second';
    game.sync(true);
    trace.held();
    await flush();
    assert.notEqual(game.teachingKey,first);
    assert.equal(game.engine.frame().phase,'lobby');
    assert.deepEqual(trace.updates,[[game.teachingKey,false]]);
});

test('disposing during a failed write discards the late account read',async t=>{
    const {device}=fixture(t,'tt');
    const {game,trace}=await device();
    const profile=game.profile;
    trace.hold='read';
    assert.ok(game.handle('train',{god:'fire'}).queued);
    await flush();
    game.dispose();
    trace.held();
    await flush();
    assert.equal(game.profile,profile);
    assert.deepEqual(trace.updates,[]);
});
