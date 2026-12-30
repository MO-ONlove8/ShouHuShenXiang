// Logic · tests/m5/wx505-preload.test.mjs · BLOCKING
import test from 'node:test';
import assert from 'node:assert/strict';
import {installBattlePreload} from '../../tools/m5/wx505-preload.mjs';

function fixture(t,host) {
  t.mock.timers.enable({apis:['setTimeout']});
  const target={}, calls=[], events=[];
  installBattlePreload(host ?? {loadSubpackage:options=>calls.push(options)},target);
  const load=name=>target.__loadArena(()=>events.push(name+' ok'),()=>events.push(name+' fail'),name);
  const request=name=>calls.findLast(call=>call.name===name);
  return {target,load,calls,request,events,names:()=>calls.map(c=>c.name).sort()};
}

test('M505WX waits for the lobby, preloads only arena and foes once, and reuses both offline',t=>{
  const {target,load,calls,events,names}=fixture(t);
  assert.deepEqual(names(),[]);
  target.__prefetchArena();
  target.__prefetchArena();
  assert.deepEqual(names(),['arena','foes']);
  for(const call of calls) call.success({});
  assert.deepEqual(events,[]);

  load('arena');
  load('foes');
  target.__prefetchArena();
  assert.deepEqual(events,['arena ok','foes ok']);
  assert.deepEqual(names(),['arena','foes']);
});

test('M505WX concurrent clicks and prefetch share a pending pack in either order',t=>{
  const {target,load,events,names,request}=fixture(t);
  load('arena');
  target.__prefetchArena();
  load('arena');
  load('foes');
  assert.deepEqual(names(),['arena','foes']);
  assert.deepEqual(events,[]);

  request('foes').success({});
  request('arena').success({});
  request('arena').fail({});
  request('arena').success({});
  t.mock.timers.tick(30001);
  assert.deepEqual(events,['foes ok','arena ok','arena ok']);
});

test('M505WX a silent preload failure retries only on demand and retains its successful sibling',t=>{
  const {target,load,request,events,names}=fixture(t);
  target.__prefetchArena();
  const old=request('foes');
  old.fail({errMsg:'offline'});
  request('arena').success({});
  target.__prefetchArena();
  assert.deepEqual(names(),['arena','foes']);
  assert.deepEqual(events,[]);

  load('arena');
  load('foes');
  old.success({});
  old.fail({});
  assert.deepEqual(events,['arena ok']);
  assert.deepEqual(names(),['arena','foes','foes']);
  request('foes').success({});
  assert.deepEqual(events,['arena ok','foes ok']);
});

test('M505WX timeout at 30 seconds rejects current waiters once and ignores late callbacks after retry',t=>{
  const {target,load,request,events,names}=fixture(t);
  target.__prefetchArena();
  const old=request('arena');
  request('foes').success({});
  t.mock.timers.tick(1000);
  load('arena');
  load('arena');
  t.mock.timers.tick(28999);
  assert.deepEqual(events,[]);
  t.mock.timers.tick(1);
  assert.deepEqual(events,['arena fail','arena fail']);

  load('arena');
  old.success({});
  old.fail({});
  load('arena');
  assert.deepEqual(events,['arena fail','arena fail']);
  assert.deepEqual(names(),['arena','arena','foes']);
  request('arena').success({});
  t.mock.timers.tick(30000);
  assert.deepEqual(events,['arena fail','arena fail','arena ok','arena ok']);
});

test('M505WX an idle lobby never retries in the background after both preload requests time out',t=>{
  const {target,load,calls,events,names}=fixture(t);
  target.__prefetchArena();
  t.mock.timers.tick(90000);
  target.__prefetchArena();
  assert.deepEqual(names(),['arena','foes']);
  assert.deepEqual(events,[]);

  load('arena');
  load('foes');
  assert.deepEqual(names(),['arena','arena','foes','foes']);
  calls[0].success({});
  calls[1].success({});
  assert.deepEqual(events,[]);
  calls[2].success({});
  calls[3].success({});
  assert.deepEqual(events,['arena ok','foes ok']);
});

test('M505WX chapters remain on demand, retry on failure and reject unrelated pack names',t=>{
  const {load,request,events,names}=fixture(t);
  for(const name of ['homeResources','__proto__','constructor','other']) load(name);
  assert.deepEqual(names(),[]);
  assert.deepEqual(events,['homeResources fail','__proto__ fail','constructor fail','other fail']);

  load('chapters');
  request('chapters').fail({});
  load('chapters');
  request('chapters').success({});
  load('chapters');
  assert.deepEqual(names(),['chapters','chapters']);
  assert.deepEqual(events.slice(4),['chapters fail','chapters ok','chapters ok']);
});

test('M505WX missing host API and synchronous exceptions fail safely without poisoning retries',t=>{
  const host={};
  const {target,load,events}=fixture(t,host);
  target.__prefetchArena();
  load('arena');
  assert.deepEqual(events,['arena fail']);

  host.loadSubpackage=()=>{throw Error('offline');};
  load('arena');
  host.loadSubpackage=options=>options.success({});
  load('arena');
  t.mock.timers.tick(30000);
  assert.deepEqual(events,['arena fail','arena fail','arena ok']);
});

test('M505WX a real click cancels queued prefetch and host error details stay private on immediate retry',t=>{
  const {target,load,request,names,events}=fixture(t);
  const failures=[];
  target.__loadArena(assert.fail,error=>{
    failures.push(error);
    load('arena');
  },'arena');
  target.__prefetchArena();
  const old=request('arena');
  old.fail({errMsg:'mock-only://private/failure'});
  old.success({});

  assert.deepEqual(names(),['arena','arena']);
  assert.equal(failures.length,1);
  assert.equal(failures[0].kind,'download');
  assert.doesNotMatch(String(failures[0])+JSON.stringify(failures[0]),/private/);
  assert.deepEqual(events,[]);
  request('arena').success({});
  assert.deepEqual(events,['arena ok']);
});

test('M505WX callback errors propagate after notifying siblings and never masquerade as a pack failure',t=>{
  const boom=Error('synthetic scene exception');
  const onMounted=()=>{throw boom;};
  const host={};
  const {target,load,events}=fixture(t,host);
  let pending;
  host.loadSubpackage=options=>{pending=options;};
  target.__loadArena(onMounted,assert.fail,'arena');
  load('arena');
  assert.throws(()=>pending.success({}),error=>error===boom);
  pending.fail({});
  assert.deepEqual(events,['arena ok']);

  host.loadSubpackage=options=>options.success({});
  assert.throws(()=>target.__loadArena(onMounted,assert.fail,'foes'),error=>error===boom);
  load('foes');
  assert.deepEqual(events,['arena ok','foes ok']);
});

test('M505WX leaving during silent prefetch releases pending work and retains already mounted packs',t=>{
  const {target,load,request,names,events}=fixture(t);
  target.__prefetchArena();
  const old=request('foes');
  request('arena').success({});
  target.__cancelArena();
  target.__cancelArena();
  old.success({});
  t.mock.timers.tick(30001);
  assert.deepEqual(events,[]);

  load('arena');
  load('foes');
  assert.deepEqual(names(),['arena','foes','foes']);
  assert.deepEqual(events,['arena ok']);
  request('foes').success({});
  assert.deepEqual(events,['arena ok','foes ok']);
});

test('M505WX closing after a click detaches all waiters and old callbacks cannot settle new requests',t=>{
  const {target,load,request,names,events,calls}=fixture(t);
  target.__prefetchArena();
  load('arena');
  load('arena');
  load('foes');
  load('chapters');
  const old=calls.slice();
  t.mock.timers.tick(5000);
  target.__cancelArena();
  assert.deepEqual(events,[]);

  for(const name of ['arena','foes','chapters']) load(name);
  assert.deepEqual(names(),['arena','arena','chapters','chapters','foes','foes']);
  for(const call of old) {
    call.fail({});
    call.success({});
  }
  t.mock.timers.tick(25001);
  assert.deepEqual(events,[]);
  for(const name of ['arena','foes','chapters']) request(name).success({});
  t.mock.timers.tick(5000);
  assert.deepEqual(events,['arena ok','foes ok','chapters ok']);
});
