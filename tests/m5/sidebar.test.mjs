// D365. Real LocalGame and Growth, isolated host, clock and two-slot storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

const assets=new URL('../../src/creator/assets/',import.meta.url);
const hooks=registerHooks({resolve(name,context,next){
    if(context.parentURL?.startsWith(assets.href)&&/^\.\/(Account|Growth|CombatCore)$/.test(name))name+='.ts';
    return next(name,context);
}});
const {LocalGame}=await import(new URL('LocalGame.ts',assets)).finally(()=>hooks.deregister());
const key='tide.campaign.m3.v1';
const morning=Date.parse('2026-12-20T06:00:00+08:00');
function fixture(t){
    let now=morning;
    t.mock.method(Date,'now',()=>now);
    const previous=Object.getOwnPropertyDescriptor(globalThis,'GameGlobal');
    t.after(()=>{if(previous)Object.defineProperty(globalThis,'GameGlobal',previous);else delete globalThis.GameGlobal;});
    const bridge={supported:true,amount:5,visitAt:0,open(){}};
    globalThis.GameGlobal={__m5Sidebar:bridge};
    const disk=new Map();
    const storage={
        get length(){return disk.size;},
        key:i=>[...disk.keys()][i]??null,
        getItem:k=>disk.get(k)??null,
        setItem:(k,v)=>disk.set(k,v)
    };
    const boot=video=>new LocalGame(storage,37,video);
    const active=()=>key+'.'+disk.get(key);
    const save=()=>JSON.parse(disk.get(active()));
    return {bridge,boot,storage,disk,active,save,visit:()=>bridge.visitAt=now,set:v=>now=v};
}

test('unavailable, simulated, expired and ordinary returns never grant energy',t=>{
    const {bridge,boot,visit,save}=fixture(t);
    bridge.supported=false;
    const game=boot();
    assert.equal(game.sidebar(),null);
    assert.equal(game.handle('claimSidebar',{amount:50,visitAt:morning}).accepted,false);
    bridge.supported=true;
    visit();
    assert.equal(boot({native:false}).sidebar(),null);
    assert.equal(game.sidebar().state,'ready');
    for(const stamp of [0,morning-1,morning+1,NaN]){
        bridge.visitAt=stamp;
        assert.equal(game.sidebar().state,'go');
        assert.equal(game.handle('claimSidebar').accepted,false);
    }
    let opens=0,failures=0;
    bridge.open=()=>opens++;
    game.openSidebar(()=>failures++);
    assert.equal(opens,1);
    assert.equal(game.sidebar().state,'go');
    bridge.open=()=>{throw Error('host unavailable');};
    game.openSidebar(()=>failures++);
    assert.equal(failures,1);
    assert.equal(save().version,1);
    assert.equal(save().profile.energy,30);
});

test('daily grant migrates once, survives missing bridge, rejects stale writer and clock rollback',t=>{
    const {bridge,boot,save,visit,set}=fixture(t);
    const game=boot(),stale=boot();
    visit();
    assert.equal(game.handle('claimSidebar',{amount:45}).amount,5);
    assert.equal(game.sidebar().state,'claimed');
    assert.equal(game.handle('claimSidebar').accepted,false);
    assert.equal(stale.handle('claimSidebar').accepted,false);
    assert.equal(stale.profile.energy,30);
    assert.equal(stale.sidebar().state,'blocked');
    const first=save();
    assert.equal(first.version,2);
    assert.equal(first.sidebarDay,first.market.shop.day);
    assert.equal(first.profile.energy,35);
    delete globalThis.GameGlobal.__m5Sidebar;
    const other=boot();
    assert.equal(other.sidebar(),null);
    assert.equal(other.handle('favor',{god:'fire'}).accepted,true);
    assert.equal(save().sidebarDay,first.sidebarDay);
    globalThis.GameGlobal.__m5Sidebar=bridge;
    const current=boot();
    set(morning+86400000-1);
    visit();
    assert.equal(current.sidebar().state,'claimed');
    set(morning+86400000);
    assert.equal(current.handle('claimSidebar').accepted,false);
    visit();
    assert.equal(current.handle('claimSidebar').accepted,true);
    assert.equal(save().sidebarDay,first.sidebarDay+1);
    set(morning);
    visit();
    assert.equal(current.handle('claimSidebar').accepted,false);
    assert.equal(boot().handle('claimSidebar').accepted,false);
    assert.equal(save().profile.energy,40);
});

test('full energy preserves eligibility, 45 grants in full and battle blocks claims',t=>{
    const {boot,visit,save}=fixture(t);
    const game=boot();
    visit();
    for(const energy of [46,50]){
        game.profile.energy=energy;
        game.save();
        assert.equal(game.sidebar().state,'full');
        assert.equal(game.handle('claimSidebar').accepted,false);
        assert.equal(save().version,1);
    }
    assert.equal(game.handle('start').accepted,true);
    assert.equal(game.sidebar(),null);
    assert.equal(game.handle('claimSidebar').accepted,false);
    const resumed=boot();
    assert.equal(resumed.profile.energy,45);
    assert.equal(resumed.handle('claimSidebar').accepted,true);
    assert.equal(save().profile.energy,50);
});

test('natural energy recovers before claim and the month gate requires a new visit after 06:00',t=>{
    const {boot,set,visit,save}=fixture(t);
    const game=boot();
    game.profile.energy=25;
    set(morning+360000);
    visit();
    assert.equal(game.handle('claimSidebar').accepted,true);
    assert.equal(save().profile.energy,31);
    const rollover=Date.parse('2027-01-01T06:00:00+08:00');
    set(rollover-1);
    visit();
    assert.equal(game.handle('claimSidebar').accepted,false);
    assert.equal(game.sidebar().state,'blocked');
    set(rollover);
    assert.equal(game.handle('claimSidebar').accepted,false);
    visit();
    assert.equal(game.handle('claimSidebar').accepted,true);
    assert.equal(boot().profile.energy,36);
});

test('damaged or unversioned reward ledgers cannot be overwritten',t=>{
    const {boot,visit,disk,active,save}=fixture(t);
    const game=boot();
    visit();
    assert.equal(game.handle('claimSidebar').accepted,true);
    const valid=save();
    for(const change of [{version:1},{sidebarDay:undefined},{sidebarDay:-1},{sidebarDay:valid.sidebarDay+1}]){
        const raw=JSON.stringify({...valid,...change});
        disk.set(active(),raw);
        const damaged=boot();
        assert.equal(damaged.sidebar().state,'blocked');
        assert.equal(damaged.handle('claimSidebar').accepted,false);
        assert.equal(disk.get(active()),raw);
    }
});

for(const pointer of [false,true])for(const lost of [false,true]){
    test((pointer?'pointer':'payload')+(lost?' acknowledgement loss':' denial')+' cannot split energy and claim day',t=>{
        const {storage,save,boot,visit}=fixture(t);
        const game=boot();
        visit();
        const write=storage.setItem;
        let faults=0;
        storage.setItem=(k,v)=>{
            if((k===key)!==pointer)return write(k,v);
            faults++;
            if(lost)write(k,v);
            throw Error('storage interrupted');
        };
        const committed=pointer&&lost;
        assert.equal(game.handle('claimSidebar').accepted,committed);
        assert.equal(faults,1);
        assert.equal(game.profile.energy,committed?35:30);
        assert.equal(save().profile.energy,game.profile.energy);
        assert.equal(save().version,committed?2:1);
        storage.setItem=write;
        game.sync(true);
        assert.equal(save().profile.energy,committed?35:30);
        assert.equal(game.handle('claimSidebar').accepted,!committed);
        assert.equal(boot().handle('claimSidebar').accepted,false);
        assert.equal(save().profile.energy,35);
    });
}
