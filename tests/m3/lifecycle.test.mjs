// Node 24. Exercise LocalGame and Account against the real in-memory transaction store.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {setImmediate as flush} from 'node:timers/promises';
import {Store} from '../../src/server/store.mjs';
import limits from '../../data/m3_service.json' with {type:'json'};
import {play} from './campaign-smoke.mjs';

// Creator resolves extensionless TypeScript imports. Scope that behavior to this import.
const assets=new URL('../../src/creator/assets/',import.meta.url);
const hooks=registerHooks({resolve(name,context,next){
    if(context.parentURL?.startsWith(assets.href)&&/^\.\/(Account|Growth|CombatCore)$/.test(name))name+='.ts';
    return next(name,context);
}});
const {LocalGame}=await import(new URL('LocalGame.ts',assets)).finally(()=>hooks.deregister());
const noon=Date.parse('2026-12-12T12:00:00+08:00');

function hostGlobal(t,key,value){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
}

function localStorage(bytes=new Map()){
    return {get length(){return bytes.size;},key:i=>[...bytes.keys()][i]??null,
        getItem:k=>bytes.get(k)??null,setItem:(k,v)=>bytes.set(k,v)};
}

// Delay or lose responses only after the server has processed the request.
function online(t,deliver=(_cmd,reply)=>reply()){
    let now=noon;
    t.mock.method(Date,'now',()=>now);
    const store=new Store(':memory:',()=>now,()=>37);
    const commands=[],clients=[];
    t.after(()=>{for(const game of clients)game.dispose();store.close();});
    hostGlobal(t,'__m3Service',{host:'sandbox',url:'/m3'});
    hostGlobal(t,'XMLHttpRequest',class {
        open(){}
        setRequestHeader(key,value){
            if(key==='Authorization')this.token=value.slice('Bearer '.length);
        }
        async send(body){
            const cmd=JSON.parse(body);
            commands.push(cmd);
            const result=cmd.op==='login'?store.login(['sandbox','web','same-player']):
                await store.command(this.token,cmd).catch(e=>({error:e.message}));
            this.responseText=JSON.stringify(result);
            deliver(cmd,()=>this.onload(),()=>this.onerror(),result);
        }
    });
    async function device(){
        const game=new LocalGame(localStorage(),37);
        clients.push(game);
        await game.connect();
        return game;
    }
    return {commands,device,advance:ms=>now+=ms};
}

function offline(t,{miniGame=false,clock=()=>noon}={}){
    t.mock.method(Date,'now',clock);
    hostGlobal(t,'__m3Service',undefined);
    const bytes=new Map(),key='tide.campaign.m3.v1';
    const storage=localStorage(bytes);
    if(miniGame)storage.getItem=name=>bytes.get(name)??'';
    function open(){
        const game=new LocalGame(storage,37);
        t.after(()=>game.dispose());
        return game;
    }
    return {open,storage,bytes,key,active:()=>key+'.'+bytes.get(key)};
}

function assertUnchanged(bytes,before){
    assert.equal(bytes.size,before.size);
    for(const [name,raw] of before)assert.ok(bytes.get(name)===raw,'overwrote '+name);
}

for(const action of ['poll','home','shop']){
    test('M4-12 local result rolls over immediately on '+action,t=>{
        const midnight=Date.parse('2027-01-01T00:00:00+08:00');
        let now=midnight-1;
        const {open}=offline(t,{clock:()=>now});
        const game=open();
        assert.ok(game.handle('favor',{god:'thunder'}).accepted);
        assert.ok(game.handle('start').accepted);
        const e=game.engine;
        for(let i=0;i<800&&!e.battle.session.result;i++){
            play({frame:()=>e.frame(),handle:(op,args)=>game.handle(op,args)});
            e.advance(.75);
        }
        const f=e.frame();
        game.complete(f);
        assert.match(game.reward,/回首页领取/);
        const offer=f.shop.offer;
        now=midnight;
        if(action==='poll')assert.ok(game.poll());
        else assert.ok(game.handle(action,{op:'claim',offerId:offer.id,itemId:offer.counter[0]}).accepted);
        assert.equal(game.reward,action==='home'?'':'上季战果 · 不计入本季');
        assert.ok(game.profile.maintenance);
        assert.equal(game.profile.pendingCount,0);
        assert.equal(game.profile.energy,25);
        const reopened=open();
        assert.equal(reopened.profile.snapshot().archive.length,1);
        assert.equal(reopened.profile.balance,0);
        assert.equal(reopened.handle('start').accepted,false);
    });
}

test('M4-01 an empty mini-game store returning empty strings can save and reopen',t=>{
    const {open,storage}=offline(t,{miniGame:true});
    assert.equal(storage.length,0);
    const first=open();
    assert.equal(first.warning,'');
    assert.ok(first.handle('favor',{god:'thunder'}).accepted);
    first.dispose();

    const reopened=open();
    assert.equal(reopened.warning,'');
    assert.equal(reopened.profile.preference,'thunder');
});

for(const empty of ['',null]){
    test('M4-01 enumerated save keys prevent writes when every read returns '+JSON.stringify(empty),t=>{
        const {open,storage,bytes,key}=offline(t,{miniGame:true});
        bytes.set(key+'.simulation','a');
        const first=open();
        assert.ok(first.handle('start').accepted);
        first.dispose();
        assert.ok(bytes.has(key)&&bytes.has(key+'.a')&&bytes.has(key+'.b'));
        const before=new Map(bytes);
        storage.getItem=()=>empty;
        const writes=t.mock.method(storage,'setItem');

        const reopened=open();
        reopened.handle('favor',{god:'fire'});
        reopened.save();

        assert.equal(writes.mock.callCount(),0);
        assertUnchanged(bytes,before);
        assert.ok(reopened.warning);
    });
}

test('M4-01 an undefined result from an unavailable Cocos store never initializes a save',t=>{
    const {open,storage}=offline(t);
    storage.getItem=()=>undefined;
    const writes=t.mock.method(storage,'setItem',()=>{});

    const game=open();
    game.save();

    assert.equal(writes.mock.callCount(),0);
    assert.ok(game.warning);
});

test('M4-01 all-null reads without an index do not prove an empty store',t=>{
    const {open,storage,bytes}=offline(t);
    assert.ok(open().handle('start').accepted);
    const before=new Map(bytes);
    delete storage.key;
    delete storage.length;
    storage.getItem=()=>null;
    const writes=t.mock.method(storage,'setItem');
    const reopened=open();
    reopened.save();
    assert.ok(reopened.warning);
    assert.equal(writes.mock.callCount(),0);
    assertUnchanged(bytes,before);
});

test('M4-01 missing local pointer preserves both offline slots on restart and save',t=>{
    const {open,bytes,key,active}=offline(t);
    const first=open();
    assert.ok(first.handle('favor',{god:'thunder'}).accepted);
    assert.ok(first.handle('start').accepted);
    first.dispose();
    assert.equal(JSON.parse(bytes.get(active())).profile.energy,25);
    bytes.delete(key);
    const before=new Map(bytes);
    assert.ok(before.has(key+'.a')&&before.has(key+'.b'));

    const reopened=open();
    reopened.save();

    assertUnchanged(bytes,before);
    assert.ok(reopened.warning);
});

test('M4-01 an empty pointer read during play cannot overwrite the committed slot',t=>{
    const {open,storage,bytes,key}=offline(t);
    const game=open(),before=new Map(bytes);
    const read=storage.getItem;
    let empty=true;
    storage.getItem=name=>{
        if(name===key&&empty){empty=false;return null;}
        return read(name);
    };

    game.handle('favor',{god:'thunder'});
    game.save();

    assert.equal(empty,false);
    assertUnchanged(bytes,before);
    assert.ok(game.warning);
});

test('M4-01 a stale writer cannot refund a run even when the slot letter matches again',t=>{
    const {open,bytes,active}=offline(t);
    const stale=open(),original=active(),current=open();
    if(active()===original)assert.ok(current.handle('favor',{god:'fire'}).accepted);
    assert.ok(current.handle('start').accepted);
    assert.equal(active(),original);
    const before=new Map(bytes);

    stale.handle('favor',{god:'thunder'});
    stale.save();

    assertUnchanged(bytes,before);
    assert.ok(stale.warning);
    assert.equal(open().profile.energy,25);
});

test('M4-01 a damaged active slot and its backup survive a live save and a restart',t=>{
    const {open,bytes,active}=offline(t);
    const game=open();
    assert.ok(game.handle('favor',{god:'fire'}).accepted);
    bytes.set(active(),bytes.get(active()).slice(0,-1));
    const before=new Map(bytes);

    game.handle('start');
    assertUnchanged(bytes,before);
    assert.ok(game.warning);
    const reopened=open();
    reopened.handle('favor',{god:'water'});
    assertUnchanged(bytes,before);
    assert.ok(reopened.warning);
});

test('M4-01 corrupt run data is not written back as an abandoned run on restart',t=>{
    const {open,bytes,active,storage}=offline(t);
    const game=open();
    assert.ok(game.handle('start').accepted);
    game.dispose();
    const data=JSON.parse(bytes.get(active()));
    data.profile.active.stage=0;
    bytes.set(active(),JSON.stringify(data));
    const before=new Map(bytes);
    const writes=t.mock.method(storage,'setItem');

    const reopened=open();
    reopened.save();

    assert.equal(writes.mock.callCount(),0);
    assertUnchanged(bytes,before);
    assert.ok(reopened.warning);
});

for(const fault of ['dropped slot','truncated slot','wrong slot readback','dropped pointer']){
    test('M4-01 '+fault+' preserves the prior commit and allows a safe retry',t=>{
        const {open,storage,bytes,key,active}=offline(t);
        const game=open(),original=active(),raw=bytes.get(original);
        const {getItem,setItem}=storage;
        let candidate;
        storage.setItem=(name,value)=>{
            if(name===key){
                if(fault!=='dropped pointer')setItem(name,value);
                return;
            }
            candidate=name;
            if(fault!=='dropped slot')setItem(name,fault==='truncated slot'?value.slice(0,-1):value);
        };
        storage.getItem=name=>fault==='wrong slot readback'&&name===candidate?raw:getItem(name);

        assert.ok(game.handle('start').accepted);
        assert.ok(candidate&&candidate!==original);
        assert.equal(active(),original);
        assert.ok(bytes.get(original)===raw);
        assert.ok(game.warning);

        Object.assign(storage,{getItem,setItem});
        game.save();
        assert.equal(game.warning,'');
        assert.equal(active(),candidate);
        assert.ok(bytes.get(original)===raw);
        assert.equal(open().profile.energy,25);
    });
}

function interruptedFirstSave(t,fault){
    const env=offline(t,{miniGame:true});
    const {storage,bytes,key,open}=env;
    const {getItem,setItem}=storage;
    storage.setItem=(name,value)=>{
        if(fault==='before write')throw Error('quota');
        setItem(name,value);
        if(fault==='after write')throw Error('lost write acknowledgement');
    };
    storage.getItem=name=>{
        if(fault==='readback'&&bytes.has(name))throw Error('read unavailable');
        return getItem(name);
    };
    const game=open();
    Object.assign(storage,{getItem,setItem});
    assert.match(game.warning,/保存失败/);
    assert.equal(bytes.has(key),false);
    assert.equal(bytes.has(key+'.a'),fault!=='before write');
    return {...env,game};
}

for(const fault of ['before write','after write','readback']){
    test('M4 local first save interrupted '+fault+' retries and persists the latest preference',t=>{
        const {game,bytes,key,storage,open}=interruptedFirstSave(t,fault);
        const initial=bytes.get(key+'.a');
        const writes=t.mock.method(storage,'setItem');

        assert.ok(game.handle('favor',{god:'fire'}).accepted);
        assert.equal(game.warning,'');
        if(initial){
            assert.deepEqual(writes.mock.calls.map(c=>c.arguments[0]),[key,key+'.b',key]);
            assert.equal(bytes.get(key+'.a'),initial);
        }
        game.dispose();
        const reopened=open();
        assert.equal(reopened.warning,'');
        assert.equal(reopened.profile.preference,'fire');
    });
}

test('M4 local first save recovers on foreground without rewriting its slot',t=>{
    const {game,storage,key,open}=interruptedFirstSave(t,'readback');
    const writes=t.mock.method(storage,'setItem');

    game.sync(true);

    assert.equal(game.warning,'');
    assert.deepEqual(writes.mock.calls.map(c=>c.arguments),[[key,'a']]);
    assert.equal(open().warning,'');
});

for(const conflict of ['changed slot','new pointer','other slot','cold restart']){
    test('M4 local first save interrupted after write preserves data on '+conflict,t=>{
        const {game,bytes,key,storage,open}=interruptedFirstSave(t,'after write');
        if(conflict==='changed slot'){
            const other=JSON.parse(bytes.get(key+'.a'));
            other.profile.preference='water';
            bytes.set(key+'.a',JSON.stringify(other));
        }
        if(conflict==='new pointer')bytes.set(key,'a');
        if(conflict==='other slot')bytes.set(key+'.b',bytes.get(key+'.a'));
        if(conflict==='cold restart')game.dispose();
        const before=new Map(bytes);
        const writes=t.mock.method(storage,'setItem');

        const player=conflict==='cold restart'?open():game;
        player.handle('favor',{god:'fire'});
        player.save();

        assert.match(player.warning,/临时试玩/);
        assert.equal(writes.mock.callCount(),0);
        assertUnchanged(bytes,before);
    });
}

test('M4-01 a first write without a committed pointer stays untouched after restart',t=>{
    const {open,storage,bytes,key}=offline(t);
    const write=storage.setItem;
    storage.setItem=(name,value)=>{if(name!==key)write(name,value);};
    const first=open();
    assert.ok(first.warning);
    assert.equal(bytes.size,1);
    assert.ok(!bytes.has(key));
    first.dispose();

    storage.setItem=write;
    const before=new Map(bytes),reopened=open();
    reopened.handle('favor',{god:'water'});
    reopened.save();

    assertUnchanged(bytes,before);
    assert.ok(reopened.warning);
});

test('M4-01 a lost pointer readback after commit does not rotate away the backup on retry',t=>{
    const {open,storage,bytes,key,active}=offline(t);
    const game=open(),original=active();
    const {getItem,setItem}=storage;
    let switched=false,failed=false;
    storage.setItem=(name,value)=>{
        setItem(name,value);
        if(name===key)switched=true;
    };
    storage.getItem=name=>{
        if(name===key&&switched&&!failed){failed=true;throw Error('readback');}
        return getItem(name);
    };

    assert.ok(game.handle('start').accepted);
    assert.ok(failed);
    assert.notEqual(active(),original);
    const before=new Map(bytes);
    game.save();

    assertUnchanged(bytes,before);
    assert.equal(open().profile.energy,25);
});

test('M4-01 after a lost acknowledgement a stale pointer must not cause a second slot write',t=>{
    const {open,storage,bytes,key}=offline(t);
    const game=open(),old=bytes.get(key);
    const {getItem,setItem}=storage;
    let switched=false,reads=0;
    storage.setItem=(name,value)=>{
        setItem(name,value);
        if(name===key)switched=true;
    };
    storage.getItem=name=>{
        if(switched&&name===key){
            reads++;
            if(reads===1)throw Error('unconfirmed');
            if(reads===2)return old;
        }
        return getItem(name);
    };
    assert.ok(game.handle('start').accepted);
    const committed=new Map(bytes);
    let writes=0;
    storage.setItem=(name,value)=>{
        if(name!==key){writes++;value=value.slice(0,-2);}
        setItem(name,value);
    };
    game.save();
    assertUnchanged(bytes,committed);
    assert.equal(writes,0);
    assert.equal(game.warning,'');
    assert.equal(open().profile.energy,25);
});

test('B1-07 a late pre-hide heartbeat cannot unlock a new foreground check',async t=>{
    const held=[];
    const host=online(t,(cmd,reply)=>cmd.op==='heartbeat'?held.push(reply):reply());
    const game=await host.device();
    assert.ok(game.handle('start').queued);
    await flush();
    assert.equal(game.engine.frame().phase,'battle');
    game.sync();
    await flush();
    assert.equal(held.length,1);

    host.advance(limits.lease_ms+1);
    game.sync(true);
    assert.equal(game.waiting,true);
    held.shift()();
    await flush();

    assert.equal(game.waiting,true,'the pre-hide response unlocked the battle');
    assert.equal(game.handle('summon').accepted,false);
    assert.equal(held.length,1,'expected a fresh check after resume');
    held.shift()();
    await flush();
    assert.equal(game.waiting,false);
    assert.equal(game.engine.frame().phase,'lobby');
    assert.equal(game.profile.active,null);
    assert.equal(game.profile.energy,25);
});

test('B1-01 alternating lobby heartbeats leave the previous device read-only',async t=>{
    const host=online(t);
    const previous=await host.device(),current=await host.device();
    for(const device of [previous,current,previous,current]){
        host.advance(limits.heartbeat_ms);
        device.sync();
        await flush();
    }

    assert.equal(host.commands.filter(c=>c.op==='heartbeat').length,4);
    assert.equal(host.commands.filter(c=>c.op==='login').length,2,'heartbeat took ownership');
    assert.equal(previous.handle('favor',{god:'fire'}).accepted,false);
    assert.ok(current.handle('favor',{god:'thunder'}).queued);
    await flush();
    previous.sync();
    await flush();
    assert.equal(previous.profile.preference,'thunder');
    assert.equal(previous.handle('start').accepted,false);
});

test('B1-02 lost start response uses the original receipt and enters the charged run once',async t=>{
    let charged;
    const host=online(t,(cmd,reply,lose,result)=>{
        if(cmd.op!=='start')return reply();
        charged=result;
        lose();
    });
    const game=await host.device();
    assert.ok(game.handle('start').queued);
    await flush();

    const starts=host.commands.filter(c=>c.op==='start');
    const checks=host.commands.filter(c=>c.op==='receipt');
    assert.equal(starts.length,1);
    assert.equal(checks.length,1);
    assert.equal(checks[0].args.id,starts[0].id);
    assert.equal(game.waiting,false);
    assert.equal(game.profile.energy,25);
    assert.equal(game.engine.frame().phase,'battle');
    assert.ok(charged?.runId);
    assert.equal(game.engine.frame().runId,charged.runId);
    assert.equal(game.profile.active?.runId,charged.runId);
});

test('M4-01 broken account replies leave the confirmed profile, engine and session together',async t=>{
    t.mock.method(Date,'now',()=>noon);
    const store=new Store(':memory:',()=>noon);
    t.after(()=>store.close());
    const first=store.login(['sandbox','web','A']),other=store.login(['sandbox','web','B']);
    let reply={...first,revision:5};
    hostGlobal(t,'__m3Service',{host:'sandbox',url:'/m3'});
    hostGlobal(t,'XMLHttpRequest',class {
        open(){}
        setRequestHeader(){}
        send(){this.responseText=JSON.stringify(reply);this.onload();}
    });
    let calls=0;
    const game=new LocalGame({getItem(){calls++;return null;},setItem(){calls++;}},37);
    t.after(()=>game.dispose());
    await game.connect();
    const {profile,engine,teachingKey}=game;
    for(const bad of [{market:null},{profile:null},{writable:'false'},{revision:undefined},
        {market:{...other.market,shop:null}},{profile:{...other.profile,energy:-1}}]){
        reply={...other,revision:8,...bad};
        await assert.rejects(game.connect());
        assert.equal(game.profile,profile);
        assert.equal(game.engine,engine);
        assert.equal(game.teachingKey,teachingKey);
        assert.equal(game.account.revision,5);
        assert.ok(game.account.token===first.token);
    }
    reply=first;
    await assert.rejects(game.connect(),/STALE_SAVE/);
    reply=other;
    await game.connect();
    assert.notEqual(game.teachingKey,teachingKey);
    assert.equal(game.account.revision,0);
    assert.ok(game.handle('favor',{god:'fire'}).queued);
    await flush();
    game.save();
    assert.equal(calls,0);
});

test('M4-01 losing an account row cannot reset a charged account to a fresh signup',async t=>{
    const store=new Store(':memory:',()=>noon);
    t.after(()=>store.close());
    const identity=['sandbox','web','missing-row'];
    const user=store.login(identity),actor=store.session(user.token).actor;
    const started=await store.command(user.token,{id:'debit',op:'start',protocol:1,args:{stage:1},
        rules:user.rules,revision:user.revision,season:user.profile.season});
    assert.equal(started.profile.energy,25);
    const receipt=store.receipt(actor,'debit');
    store.db.prepare('DELETE FROM sessions WHERE actor=?').run(actor);
    store.db.prepare('DELETE FROM accounts WHERE actor=?').run(actor);
    assert.throws(()=>store.login(identity),/ACCOUNT_MISSING/);
    assert.deepEqual(store.receipt(actor,'debit'),receipt);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM accounts').get().n,0);
    assert.equal(store.db.prepare('SELECT after_energy FROM ledger WHERE actor=?').get(actor).after_energy,25);
});
