// M4-02. Real LocalGame/Account, JSON over loopback, and the non-sandbox SQLite service.
// Only the platform login, host transport and code exchange are test doubles.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {registerHooks} from 'node:module';
import {makeServer} from '../../src/server/http.mjs';
import {Store} from '../../src/server/store.mjs';
import limits from '../../data/m3_service.json' with {type:'json'};

const assets=new URL('../../src/creator/assets/',import.meta.url);
const hooks=registerHooks({resolve(name,context,next){
    if(context.parentURL?.startsWith(assets.href)&&/^\.\/(Account|Growth|CombatCore)$/.test(name))name+='.ts';
    return next(name,context);
}});
const {LocalGame}=await import(new URL('LocalGame.ts',assets)).finally(()=>hooks.deregister());

async function fixture(t){
    const localFetch=globalThis.fetch;
    const config={WX_APP_ID:'wx-test',TT_APP_ID:'tt-test',WX_APP_SECRET:'wx-fixture',TT_APP_SECRET:'tt-fixture'};
    t.mock.property(process,'env',config);
    const codes=new Map(),clients=[];
    let sequence=0,now=Date.parse('2026-12-12T12:00:00+08:00');
    const storage={getItem:t.mock.fn(()=>null),setItem:t.mock.fn()};
    const store=new Store(':memory:',()=>now,()=>37);
    const server=makeServer(store);
    t.after(async()=>{
        for(const game of clients)game.dispose();
        server.closeAllConnections();
        await new Promise(resolve=>server.close(resolve));
        store.close();
        assert.equal(storage.getItem.mock.callCount(),0,'account mode read a local save');
        assert.equal(storage.setItem.mock.callCount(),0,'account mode wrote a local save');
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const endpoint='http://127.0.0.1:'+server.address().port+'/m3';
    t.mock.method(globalThis,'fetch',async input=>{
        const params=new URL(input).searchParams;
        const code=params.get('js_code')??params.get('code');
        const user=codes.get(code);
        codes.delete(code);
        const tt=params.has('code');
        if(!user)return Response.json(tt?{error:1}:{errcode:1});
        return Response.json({...(tt?{error:0}:{}),openid:user,session_key:'not-a-real-key'});
    });

    for(const key of ['wx','tt','__m3Service']){
        const before=Object.getOwnPropertyDescriptor(globalThis,key);
        t.after(()=>{if(before)Object.defineProperty(globalThis,key,before);else delete globalThis[key];});
    }
    function device(host,user='one'){
        const url='https://'+host+'.invalid/m3';
        const trace=[];
        const mode={user,failLogin:false,failNetwork:false,anonymous:false,drop:null};
        const forces=[];
        let replayDropped;
        globalThis.__m3Service={host,url};
        globalThis[host]={
            login({success,fail,force}){
                forces.push(force);
                if(mode.failLogin)return fail({errMsg:'login:fail private-sdk-detail',detail:'private-sdk-detail'});
                const code='test-'+(++sequence);
                codes.set(code,mode.user);
                success(host==='tt'?{code:mode.anonymous==='only'?undefined:code,
                    isLogin:!mode.anonymous,anonymousCode:'anonymous-device'}:{code});
            },
            request({url:target,method,data,header,success,fail}){
                assert.equal(target,url);
                assert.equal(method,'POST');
                assert.equal(data.protocol,1);
                if(['login','verifyIdentity'].includes(data.op))assert.equal(data.args.host,host);
                const event={op:data.op,id:data.id,receipt:data.args?.id};
                trace.push(event);
                if(mode.failNetwork)return fail();
                // Never dereference the supplied HTTPS destination. Only call the ephemeral loopback port.
                const body=JSON.stringify(data);
                const send=()=>localFetch(endpoint,{method,headers:header,body,redirect:'error'});
                void send().then(async res=>{
                    const reply=await res.json();
                    event.status=res.status;
                    event.error=reply.error;
                    if(res.ok&&mode.drop===data.op){
                        replayDropped=()=>send().then(copy=>copy.json());
                        mode.drop=null;
                        return fail();
                    }
                    success({statusCode:res.status,data:reply});
                },fail);
            }
        };
        const game=new LocalGame(storage,37);
        clients.push(game);
        async function write(op,args){
            assert.equal(game.handle(op,args).queued,true,op);
            await t.waitFor(()=>assert.equal(game.busy,false),{timeout:5000,interval:5});
        }
        async function sync(){
            game.sync(true);
            await t.waitFor(()=>assert.equal(game.syncing,false),{timeout:5000,interval:5});
        }
        return {game,write,sync,trace,mode,forces,replay:()=>replayDropped()};
    }
    return {device,config,store,advance:ms=>now+=ms};
}

for(const host of ['wx','tt']){
    test(host+' a sleeping device with an expired token cannot evict a newer writer on first foreground',async t=>{
        const {device,advance}=await fixture(t);
        const asleep=device(host);
        await asleep.game.connect();
        advance(120000);
        const current=device(host);
        await current.game.connect();
        advance(86400000-120000+1);
        // A slept through the handover. It never saw a single read-only heartbeat.
        await asleep.sync();
        assert.equal(asleep.game.handle('favor',{god:'ice'}).accepted,false);
        await current.sync();
        await current.write('favor',{god:'fire'});
        await asleep.sync();
        assert.equal(asleep.game.profile.preference,'fire');
        assert.equal(asleep.game.viewOnly,true);
    });
    test(host+' same identity restores progress while another account, application or platform starts separately',async t=>{
        const {device,config,store}=await fixture(t);
        const original=device(host);
        await original.game.connect();
        await original.write('favor',{god:'fire'});
        const next=device(host);
        await next.game.connect();
        assert.equal(next.game.teachingKey,original.game.teachingKey);
        assert.equal(next.game.profile.preference,'fire');
        await original.write('favor',{god:'water'});
        assert.equal(original.trace.find(c=>c.error)?.error,'SESSION_STALE');
        assert.equal(original.game.profile.preference,'fire');
        assert.equal(original.game.handle('start').accepted,false);

        const ids=new Set([next.game.teachingKey]);
        for(const [platform,user] of [[host,'two'],[host==='wx'?'tt':'wx','one'],[host,'one']]){
            if(platform===host&&user==='one')config[host.toUpperCase()+'_APP_ID']+='-other';
            const other=device(platform,user);
            await other.game.connect();
            assert.equal(other.game.profile.preference,'wind');
            ids.add(other.game.teachingKey);
        }
        assert.equal(ids.size,4);
        assert.equal(store.db.prepare('SELECT COUNT(*) n FROM accounts').get().n,4);
    });

    test(host+' a foreground identity check never claims write access or creates a switched account',async t=>{
        const {device,store}=await fixture(t);
        const old=device(host);
        await old.game.connect();
        const current=device(host);
        await current.game.connect();
        const snapshot=()=>store.db.prepare('SELECT actor,epoch,revision FROM accounts ORDER BY actor').all();
        const before=snapshot();

        await old.game.account.verifyIdentity();
        assert.deepEqual(snapshot(),before);
        old.mode.user='another-player';
        await assert.rejects(old.game.account.verifyIdentity(),{message:'IDENTITY_CHANGED'});
        assert.deepEqual(old.trace.map(c=>c.op),['login','verifyIdentity','verifyIdentity']);
        if(host==='tt')assert.deepEqual(old.forces,[true,false,false]);
        assert.deepEqual(snapshot(),before);
        assert.equal(store.db.prepare('SELECT COUNT(*) n FROM sessions').get().n,2);
        await current.write('favor',{god:'thunder'});
        assert.equal(current.game.profile.preference,'thunder');
    });

    test(host+' lost start reply charges once, active battle stays on the first device until the lease expires',async t=>{
        const {device,store,advance}=await fixture(t);
        const first=device(host);
        await first.game.connect();
        first.mode.drop='start';
        await first.write('start');
        assert.equal(first.game.engine.frame().phase,'battle');
        assert.deepEqual(first.trace.map(c=>c.op),['login','start','receipt']);
        assert.equal(first.trace[2].receipt,first.trace[1].id);
        const second=device(host);
        await second.game.connect();
        assert.equal(second.game.profile.energy,25);
        assert.equal(second.game.engine.frame().phase,'lobby');
        assert.equal(second.game.handle('start').accepted,false);
        assert.equal(second.game.handle('abandon').accepted,false);
        advance(limits.lease_ms+1);
        await second.sync();
        assert.equal(second.game.profile.active,null);
        await second.write('favor',{god:'ice'});
        await first.sync();
        assert.equal(first.game.engine.frame().phase,'lobby');
        assert.equal(first.game.profile.preference,'ice');
        assert.equal(first.game.handle('start').accepted,false);
        assert.equal(store.db.prepare('SELECT COUNT(*) n FROM ledger WHERE before_energy>after_energy').get().n,1);
        assert.equal(store.db.prepare("SELECT COUNT(*) n FROM terminals WHERE status='expired'").get().n,1);
    });

    test(host+' a previous spectator heartbeat never takes write access from a third device',async t=>{
        const {device}=await fixture(t);
        const owner=device(host);
        await owner.game.connect();
        await owner.write('start');
        const viewer=device(host);
        await viewer.game.connect();
        assert.equal(viewer.game.handle('favor',{god:'fire'}).accepted,false);
        await owner.write('abandon');
        assert.equal(owner.game.profile.active,null);

        const current=device(host);
        await current.game.connect();
        await current.write('favor',{god:'ice'});
        await viewer.sync();
        assert.equal(viewer.game.profile.preference,'ice');
        const change=viewer.game.handle('favor',{god:'fire'});
        if(change.queued)await t.waitFor(()=>assert.equal(viewer.game.busy,false),{timeout:5000,interval:5});
        await current.sync();
        assert.equal(current.game.profile.preference,'ice','viewer overwrote the newer owner');
        assert.equal(change.accepted,false);
        await current.write('favor',{god:'thunder'});
        assert.equal(current.game.profile.preference,'thunder');
        await viewer.sync();
        assert.equal(viewer.game.profile.preference,'thunder');
        assert.equal(viewer.game.handle('start').accepted,false);
    });

    test(host+' first chest survives a lost reply and a new device without a second credit',async t=>{
        const {device,store}=await fixture(t);
        const first=device(host);
        await first.game.connect();
        // Seed just the unlocked chest. The complete battle/settlement path is exercised by tests/m3/account.
        store.atomic(()=>{
            const {actor}=store.db.prepare('SELECT actor FROM accounts').get();
            const state=store.load(actor,store.clock());
            state.p.passed=1;
            assert.ok(state.p.select(2));
            state.revision++;
            store.write(state);
        });
        await first.sync();
        assert.equal(first.game.profile.chestState(1),'pending');
        first.mode.drop='claimChest';
        await first.write('claimChest',{stage:1});
        const last=first.trace.slice(-2);
        assert.deepEqual(last.map(c=>c.op),['claimChest','receipt']);
        assert.equal(last[0].id,last[1].receipt);
        assert.equal(first.game.profile.balance,50);
        const next=device(host);
        await next.game.connect();
        assert.equal(next.game.profile.stage,2);
        assert.equal(next.game.profile.chestState(1),'claimed');
        assert.equal(next.game.profile.balance,50);
        await next.write('favor',{god:'thunder'});
        const repeated=await first.replay();
        assert.equal(repeated.result.amount,50);
        assert.equal(repeated.writable,false);
        assert.ok(repeated.originalRevision<repeated.revision);
        assert.equal(repeated.profile.preference,'thunder');
        assert.equal(repeated.profile.balance,50);
        await next.write('claimChest',{stage:1});
        assert.equal(next.trace.find(c=>c.error)?.error,'CLAIM_REJECTED');
        await first.write('claimChest',{stage:1});
        assert.equal(first.trace.find(c=>c.error)?.error,'SESSION_STALE');
        assert.equal(first.game.profile.balance,50);
        assert.equal(store.db.prepare('SELECT COUNT(*) n FROM ledger WHERE after_balance>before_balance').get().n,1);
    });

    test(host+' login denial, failed exchange and network loss never fall back to a local account',async t=>{
        const {device,store}=await fixture(t);
        for(const failure of ['failLogin','exchange','failNetwork']){
            const client=device(host,failure==='exchange'?'':'one');
            if(failure!=='exchange')client.mode[failure]=true;
            await assert.rejects(client.game.connect(),error=>{
                if(failure==='failLogin'){
                    assert.doesNotMatch(String(error)+JSON.stringify(error),/private-sdk-detail/);
                    assert.ok(error instanceof Error);
                }
                return true;
            });
            assert.equal(client.trace.length,failure==='failLogin'?0:1);
            if(failure==='exchange'){
                assert.equal(client.trace[0].status,400);
                assert.equal(client.trace[0].error,'LOGIN_REQUIRED');
            }
            assert.equal(client.game.online,true);
            assert.equal(client.game.teachingKey,'');
            client.game.save();
            assert.equal(store.db.prepare('SELECT COUNT(*) n FROM accounts').get().n,0);
        }
    });
}

test('tt an explicitly logged-out device cannot open an account even if the callback includes a code',async t=>{
    const {device,store}=await fixture(t);
    for(const anonymous of ['only','with-code']){
        const client=device('tt');
        client.mode.anonymous=anonymous;
        await assert.rejects(client.game.connect());
        assert.equal(client.trace.length,0);
    }
    assert.equal(store.db.prepare('SELECT COUNT(*) n FROM accounts').get().n,0);
});
