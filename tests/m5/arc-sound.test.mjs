// Replace the device speaker, keeping the real launch, hit, flush and admission logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import bank from '../../src/creator/assets/resources/audio_bank.json' with {type:'json'};

const assets=new URL('../../src/creator/assets/',import.meta.url);
const source=new URL('BattleSound.ts',assets);
const hooks=registerHooks({resolve(name,ctx,next){
    if(ctx.parentURL===source.href){
        if(name==='./VoiceBudget')return {url:new URL('VoiceBudget.ts',assets).href,shortCircuit:true};
        if(name==='cc')return {url:'data:text/javascript,export class AudioSource{} export class Node{}',shortCircuit:true};
        if(name==='./StageArt')return {url:'data:text/javascript,export class StageArt{} export const layer=(fn,name)=>fn(name)',shortCircuit:true};
    }
    return next(name,ctx);
},load(url,ctx,next){
    if(url!==source.href)return next(url,ctx);
    const code=stripTypeScriptTypes(readFileSync(source,'utf8'),{mode:'transform'});
    return {source:code,format:'module',shortCircuit:true};
}});
const {BattleSound}=await import(source).finally(()=>hooks.deregister());

async function playback(t,mode){
    const profile=structuredClone(bank),clips=profile.clips;
    clips.reel_thunder0=mode==='original'?clips.reel_thunder1:
        {group:'discharge',priority:4,duration:.398,gap:.4,gain:.50};
    const heard=[];
    const sound=new BattleSound(name=>({addComponent:()=>({play(){heard.push(name);},stop(){}})}));
    t.after(()=>sound.dispose());
    await sound.load({bank:async()=>profile,sound:async name=>{
        if(name==='sfx/reel_thunder0'&&mode==='missing')throw Error('Missing test clip');
        return name;
    }});
    sound.sync(false,true);
    return {sound,heard};
}

test('a dedicated discharge plays on the first real target only, even on a critical or paired cast',async t=>{
    const {sound,heard}=await playback(t,'dedicated');
    sound.launch('thunder','body',0,0,'one');sound.flush(0);
    assert.deepEqual(heard,[]);
    for(const id of ['one','two'])sound.hit('thunder',true,.25,.25,id,'chain:0');
    sound.flush(.25);
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.deepEqual(heard,['reel_thunder0']);
    for(let i=1;i<=6;i++){
        const at=.25*(i+1);
        sound.hit('thunder',i%2===1,at,at,'one','chain:'+i);
        sound.flush(at);
        await new Promise(resolve=>setTimeout(resolve,0));
    }
    assert.deepEqual(heard,['reel_thunder0']);
});

test('old banks still alternate basic thunder impacts and keep their launch',async t=>{
    const {sound,heard}=await playback(t,'original');
    sound.launch('thunder','body',0,0);sound.flush(0);
    assert.deepEqual(heard,['reel_lift_thunder']);
    sound.hit('thunder',false,.25,.25,'one','chain:0');sound.flush(.25);
    await new Promise(resolve=>setTimeout(resolve,0));
    sound.hit('thunder',false,1.25,1.25,'two','chain:0');sound.flush(1.25);
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.deepEqual(heard,['reel_lift_thunder','reel_thunder0','reel_thunder1']);
});

test('a failed discharge load falls back to the next authored impact',async t=>{
    const {sound,heard}=await playback(t,'missing');
    sound.launch('thunder','body',0,0);sound.flush(0);
    sound.hit('thunder',false,.25,.25,'one','chain:0');sound.flush(.25);
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.deepEqual(heard,['reel_lift_thunder','reel_thunder1']);
});
