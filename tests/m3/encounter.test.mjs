import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Encounter} from '../../src/creator/assets/Encounter.ts';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

function store(missing=null){
    const data=new Map();
    return {
        data,writes:0,
        get length(){return data.size;},
        key(i){return [...data.keys()][i]??null;},
        getItem(key){return data.get(key)??missing;},
        setItem(key,value){this.writes++;data.set(key,value);}
    };
}

test('all 24 campaign types queue in spawn order, once per type and once across seasons',()=>{
    const db=store();
    const guide=new Encounter(db);
    const engine=createEngine(37,'live',{stage:1,identity:()=>'1',training:()=>({}),clock:()=>1700000000000});
    const types=Object.keys(engine.data.config.enemies);
    assert.equal(types.length,24);
    const spawns=types.flatMap(id=>[id,id]);
    guide.update('r1',[],0,true,'p1');
    assert.equal(guide.focus,'');
    for(const [i,id] of types.entries()){
        guide.update('r1',spawns,4*i,true,'p1');
        assert.equal(guide.current,id);
        assert.equal(guide.focus,id);
        assert.equal(db.writes,i);
    }
    guide.update('r1',spawns,4*types.length,true,'p1');
    assert.deepEqual(guide.list,types);
    assert.equal(guide.current,'');
    assert.equal(db.writes,types.length);
    const nextSeason=new Encounter(db);
    nextSeason.update('r2',spawns,0,true,'p1');
    assert.equal(nextSeason.current,'');
    assert.equal(nextSeason.focus,types.at(-1));
    assert.deepEqual(nextSeason.list,types);
});

test('drag, pause and repeated frames suspend teaching while a revived type keeps its place',()=>{
    const db=store(),guide=new Encounter(db);
    const ids=['reviver','healer','reviver'];
    const tick=(now,show=true)=>guide.update('run',ids,now,show,'p');
    tick(0,false);
    assert.deepEqual(guide.list,['reviver','healer']);
    assert.equal(guide.current,'');
    tick(20);
    tick(21);
    tick(21,false);
    tick(80,false);
    assert.equal(guide.current,'');
    assert.equal(guide.focus,'healer');
    tick(100);
    tick(100);
    tick(102.99);
    assert.equal(guide.current,'reviver');
    assert.equal(db.writes,0);
    tick(103);
    assert.equal(guide.current,'healer');
    tick(200);
    ids.push('reviver','charger');
    tick(201);
    assert.equal(guide.current,'charger');
    assert.equal(db.writes,2);
});

test('unread tips survive retries and reloads, each new run starts with an empty guide',()=>{
    const db=store(),guide=new Encounter(db);
    guide.update('a',['charger','runner'],0,true,'p');
    guide.update('a',['charger','runner'],3.9,true,'p');
    guide.update('b',['charger'],0,true,'p');
    guide.update('b',['charger'],1,true,'p');
    assert.deepEqual(guide.list,['charger']);
    assert.equal(guide.current,'charger');
    assert.equal(db.writes,0);
    const retry=new Encounter(db);
    retry.update('c',['charger','runner'],0,true,'p');
    assert.equal(retry.current,'charger');
    retry.update('c',['charger','runner'],50,true,'p');
    assert.equal(retry.current,'runner');
    assert.equal(db.writes,1);
});

test('manual paging confirms only the viewed entries and preserves other tips’ time',()=>{
    const db=store(),guide=new Encounter(db);
    const tick=(t,show=true)=>guide.update('a',['runner','healer','reviver','charger'],t,show,'p');
    tick(0);tick(3);tick(3,false);
    for(const id of ['missing','healer','healer'])guide.read(id);
    assert.equal(db.writes,1);
    tick(10);
    assert.equal(guide.current,'runner');
    tick(11);
    assert.equal(guide.current,'reviver');
    guide.read('reviver');
    assert.equal(guide.current,'charger');
    assert.equal(db.writes,3);
    assert.equal(guide.list.length,4);
});

test('switching profiles with the same run ID isolates seen and pending entries',()=>{
    const db=store(''),guide=new Encounter(db);
    guide.update('r',['runner','charger'],0,true,'online.a');
    guide.read('runner');
    guide.update('r',['runner'],3,true,'online.b');
    assert.equal(guide.current,'runner');
    assert.deepEqual(guide.list,['runner']);
    guide.read('runner');
    guide.update('r',['runner'],4,true,'local');
    assert.equal(guide.current,'runner');
    guide.update('r',['runner','charger'],5,true,'online.a');
    assert.equal(guide.current,'charger');
    assert.equal(db.data.size,2);
});

test('merging a second window’s read items grants the next unseen tip its full time',()=>{
    const db=store(),first=new Encounter(db),second=new Encounter(db);
    const tick=t=>first.update('a',['runner','charger','healer'],t,true,'p');
    tick(0);tick(3);
    second.update('b',['runner'],0,true,'p');
    second.read('runner');
    first.read('charger');
    tick(4);
    assert.equal(first.current,'healer');
    const fresh=new Encounter(db);
    fresh.update('c',['runner','charger','healer'],0,true,'p');
    assert.equal(fresh.current,'healer');
});

test('malformed, empty or incompatible guide records remain untouched while tips work in memory',t=>{
    const warn=t.mock.method(console,'warn',()=>{});
    for(const raw of ['','{','null','{"version":2,"seen":[]}','{"version":1,"seen":["runner",42]}']){
        const db=store(),guide=new Encounter(db);
        db.data.set('tide.encounters.v1.p',raw);
        guide.update('a',['runner','charger'],0,true,'p');
        assert.equal(guide.current,'runner');
        guide.update('a',['runner','charger'],4,true,'p');
        assert.equal(guide.current,'charger');
        guide.read('charger');
        assert.equal(db.writes,0);
        assert.deepEqual([...db.data.values()],[raw]);
    }
    assert.equal(warn.mock.callCount(),5);
});

test('storage exceptions never block play and warn only once per profile session',t=>{
    const warn=t.mock.method(console,'warn',()=>{});
    for(const method of ['getItem','setItem']){
        const db=store(),guide=new Encounter(db);
        db[method]=()=>{throw Error('unavailable');};
        guide.update('a',['runner','charger'],0,true,'p');
        guide.read('runner');
        guide.read('charger');
        guide.update('b',['runner','charger'],0,true,'p');
        assert.equal(guide.current,'');
        assert.equal(db.writes,0);
    }
    assert.equal(warn.mock.callCount(),2);
});

test('a late corrupt record or a silent write failure falls back to memory before the next hint',t=>{
    const warn=t.mock.method(console,'warn',()=>{});
    for(const lateDamage of [true,false]){
        const db=store(),guide=new Encounter(db);
        guide.update('a',['runner','charger'],0,true,'p');
        if(lateDamage)db.data.set('tide.encounters.v1.p','{');
        else db.setItem=()=>{db.writes++;};
        guide.read('runner');
        guide.read('charger');
        assert.equal(db.writes,lateDamage?0:1);
        assert.equal(guide.current,'');
    }
    assert.equal(warn.mock.callCount(),2);
});
