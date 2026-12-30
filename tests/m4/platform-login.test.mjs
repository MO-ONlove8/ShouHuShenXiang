import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {exchange,makeServer} from '../../src/server/http.mjs';
import {Store} from '../../src/server/store.mjs';

// Only the loopback server uses real HTTP. All platform responses and credentials are synthetic.
const localFetch=globalThis.fetch;
function platforms(t,respond){
    const env={...process.env,WX_APP_ID:'wx-test',WX_APP_SECRET:'test-wx',
        TT_APP_ID:'tt-test',TT_APP_SECRET:'test-tt'};
    t.mock.property(process,'env',env);
    return t.mock.method(globalThis,'fetch',respond);
}
const verified={openid:'test-player',session_key:'test-platform-key'};

test('wx and tt use their own game login query and only the server account namespace',async t=>{
    const remote=platforms(t,async url=>Response.json(url.hostname==='api.weixin.qq.com'?
        verified:{...verified,error:0,anonymous_openid:'device'}));
    for(const host of ['wx','tt']){
        const code='one+time/=';
        const id=await exchange({host,code,openid:'ignored',appid:'ignored',secret:'ignored',anonymous_code:'ignored'});
        assert.deepEqual(id,[host,host+'-test',verified.openid]);
        const [url,options]=remote.mock.calls.at(-1).arguments;
        const wx=host==='wx';
        assert.equal(url.origin+url.pathname,wx?'https://api.weixin.qq.com/sns/jscode2session':
            'https://minigame.zijieapi.com/mgplatform/api/apps/jscode2session');
        assert.deepEqual(Object.fromEntries(url.searchParams),{appid:host+'-test',secret:'test-'+host,
            ...(wx?{js_code:code,grant_type:'authorization_code'}:{code})});
        assert.equal(options.method??'GET','GET');
        assert.equal(options.redirect,'error');
        assert.ok(options.signal instanceof AbortSignal);
        assert.equal(options.headers['Content-Type'],'application/json');
    }
    assert.equal(remote.mock.callCount(),2);
});

test('sandbox and platform logins cannot enter each other’s store or spend platform codes',async t=>{
    const remote=platforms(t,async()=>Response.json(verified));
    assert.deepEqual(await exchange({host:'sandbox'},true),['sandbox','web','integration-account']);
    await assert.rejects(exchange({host:'sandbox'}),/LOGIN_REQUIRED/);
    await assert.rejects(exchange({host:'wx',code:'ticket'},true),/LOGIN_REQUIRED/);
    assert.equal(remote.mock.callCount(),0);
});

test('missing login, anonymous state and unusable server configuration never send a request',async t=>{
    const remote=platforms(t,async()=>Response.json(verified));
    for(const args of [null,{}, {host:'tt',anonymous_code:'device'}, {host:'wx',code:'   '},
        {host:'tt',code:'x'.repeat(513)}, {host:'wx',code:1}]){
        await assert.rejects(exchange(args),/LOGIN_REQUIRED/);
    }
    process.env.WX_APP_SECRET=' ';
    delete process.env.TT_APP_ID;
    for(const host of ['wx','tt'])await assert.rejects(exchange({host,code:'ticket'}),/PLATFORM_DISABLED/);
    assert.equal(remote.mock.callCount(),0);
});

test('failed, anonymous or incomplete identity responses create neither game sessions nor saves',async t=>{
    let response;
    platforms(t,async()=>Response.json(response));
    const store=new Store(':memory:');
    const server=makeServer(store);
    t.after(async()=>{
        await new Promise(resolve=>server.close(resolve));
        store.close();
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    for(const [host,body] of [
        ['tt',{error:0,anonymous_openid:'device',unionid:'ignored'}], ['tt',verified],
        ['tt',{...verified,error:40018}], ['tt',{...verified,error:0,errcode:40018}],
        ['wx',{...verified,errcode:40029}], ['wx',{...verified,openid:' '}],
        ['wx',{openid:'test-player'}], ['tt',{...verified,error:0,session_key:''}]
    ]){
        response=body;
        const r=await localFetch('http://127.0.0.1:'+server.address().port+'/m3',{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({protocol:1,op:'login',args:{host,code:'ticket',openid:'ignored'}})
        });
        assert.equal(r.status,400);
        assert.deepEqual(await r.json(),{error:'LOGIN_REQUIRED'});
        for(const table of ['accounts','sessions'])assert.equal(store.db.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
    }
});

test('timeout, upstream outage and malformed replies are opaque and never retry a one-use code',async t=>{
    let reply;
    const remote=platforms(t,async()=>reply());
    for(const fail of [
        ()=>{throw new DOMException('private-provider-context','TimeoutError')},
        ()=>{throw Error('PRIVATE_PROVIDER_CONTEXT')},
        ()=>Response.json(verified,{status:503}),()=>new Response('broken JSON')
    ]){
        reply=fail;
        await assert.rejects(exchange({host:'wx',code:'ticket'}),{message:'UNAVAILABLE'});
    }
    assert.equal(remote.mock.callCount(),4);
});
