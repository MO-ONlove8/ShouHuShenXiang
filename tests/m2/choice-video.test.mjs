import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChoiceVideo} from '../../src/creator/assets/ChoiceVideo.ts';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(provider='wx',unit='choice-test'){
  const handlers={};
  const calls=[],results=[];
  const ad={
    load:async()=>{calls.push('load');},
    show:async()=>{calls.push('show');}
  };
  for(const key of ['Close','Load','Error']){
    ad['on'+key]=fn=>{handlers[key]=fn};
    ad['off'+key]=fn=>{assert.equal(handlers[key],fn);delete handlers[key]};
  }
  const host={createRewardedVideoAd(options){calls.push(options);return ad;}};
  const video=new ChoiceVideo(true,{provider,unit,host});
  function play(id='a'){
    video.play({id,choiceId:'c',runId:'r',external:true,status:'pending'},(t,o)=>results.push([t.id,o]));
  }
  return {video,play,calls,results,handlers,ad};
}
test('native packages cannot fall back to simulation, including raw exports and empty IDs',()=>{
  const v=new ChoiceVideo(true);
  assert.equal(v.native,true);assert.equal(v.available,false);
  assert.equal(new ChoiceVideo(false).native,true);
  assert.equal(new ChoiceVideo(false,undefined,true).native,false);
  const s=setup('wx','');s.play();
  assert.deepEqual(s.calls,[]);assert.deepEqual(s.results,[['a','failed']]);
});
for(const provider of ['wx','tt']){
 test(provider+' grants only a strict complete close, removes handlers and ignores stale listeners',async()=>{
   const {video,play,calls,results,handlers}=setup(provider);
   play();const old=handlers.Close;old({isEnded:true});
   await tick();
   assert.deepEqual(calls,[provider==='wx'?{adUnitId:'choice-test',disableFallbackSharePage:true}:{adUnitId:'choice-test'},'load','show']);
   assert.deepEqual(results,[]);assert.equal(video.available,false);
   old({isEnded:false});assert.deepEqual(handlers,{});
   play('b');await tick();old({isEnded:true});
   assert.deepEqual(results,[['a','cancel']]);
   const close=handlers.Close;
   close({isEnded:true,count:3});close({isEnded:true});
   assert.deepEqual(results,[['a','cancel'],['b','success']]);
   assert.deepEqual(handlers,{});assert.equal(video.available,true);
 });
 test(provider+' timeout before display fails, timeout after display only waits for the original result',async t=>{
   t.mock.timers.enable({apis:['setTimeout']});
   const {ad,video,play,calls,results,handlers}=setup(provider);
   let release;
   ad.load=()=>new Promise(resolve=>{release=resolve});
   play();t.mock.timers.tick(16000);release();await tick();
   assert.deepEqual(results,[['a','failed']]);assert.ok(!calls.includes('show'));
   play('b');release();await tick();
   t.mock.timers.tick(95000);
   assert.deepEqual(results.at(-1),['b','unknown']);
   handlers.Close(undefined);handlers.Close({isEnded:1});
   assert.equal(results.length,2);assert.equal(video.available,false);
   handlers.Close({isEnded:true});assert.deepEqual(results.at(-1),['b','success']);
 });
}
test('share fallback never counts, suspended loads never show, destruction detaches',async()=>{
  const {video,play,calls,results,handlers}=setup();
  play();handlers.Load({useFallbackSharePage:true});await tick();
  play('b');video.suspend(true);video.suspend(false);await tick();
  assert.ok(!calls.includes('show'));assert.deepEqual(results,[['a','failed'],['b','failed']]);
  play('c');await tick();const old=handlers.Close;video.dispose();old({isEnded:true});
  assert.equal(results.length,2);assert.deepEqual(handlers,{});
});
test('no fill, synchronous exception, show rejection and overlapping error settle once',async()=>{
  const {ad,play,handlers,results}=setup('tt');
  play();handlers.Error();await tick();
  ad.show=async()=>{throw Error('no fill')};play('b');await tick();
  ad.load=()=>{throw Error('disabled')};play('c');await tick();
  assert.deepEqual(results,[['a','failed'],['b','failed'],['c','failed']]);
  assert.deepEqual(handlers,{});
});

for(const value of [undefined,{isEnded:true}])test('show rejection beats a close before display acknowledgement '+JSON.stringify(value),async()=>{
  const {video,ad,play,results,handlers}=setup('tt');
  let reject;
  ad.show=()=>new Promise((_,no)=>{reject=no;});
  play();await tick();
  handlers.Close(value);reject(Error('display rejected'));await tick();
  assert.deepEqual(results,[['a','failed']]);assert.equal(video.available,true);
});
test('early complete callback waits for show confirmation',async()=>{
  const {ad,play,results,handlers}=setup();
  let shown;
  ad.show=()=>new Promise(ok=>{shown=ok;});
  play();await tick();handlers.Close({isEnded:true});
  assert.deepEqual(results,[]);shown();await tick();
  assert.deepEqual(results,[['a','success']]);
});
test('an unresolved singleton cannot be reassigned to a new round',async()=>{
  const {video,play,results,handlers}=setup('tt');
  play();await tick();const close=handlers.Close;close(undefined);
  video.reset();assert.equal(video.available,false);
  close({isEnded:true});assert.deepEqual(results,[['a','unknown']]);
});
