// Node 24. Run with node tools/m4/host-visibility.mjs. No SDK, device or player disk.
// Tests the selected local scene from the Creator event boundary, not the native event bridge.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import delivery from '../m2/delivery.cjs';
import {device} from './m4-local-restart.mjs';

assert.ok(delivery.localOnly);
const root=path.resolve(import.meta.dirname,'../..');
const packages='production/technical/'+delivery.folder+'/packages';
const evidence=path.join(root,'production/qa/evidence',delivery.version==='m404'?'m405-2026-12-19':delivery.folder+'/fixed','host-visibility.json');
const time='2026-12-19T09:00:00+08:00';
const repetitions=60;
const gap=10,frame=.1;

function creator(){
    const listeners=new Map();
    const game={
        on(event,callback,owner){
            assert.ok(!listeners.has(event),'Duplicate scene subscription');
            listeners.set(event,{callback,owner});
        },
        off(event,callback,owner){
            assert.deepEqual(listeners.get(event),{callback,owner});
            listeners.delete(event);
        },
        emit(event){
            const {callback,owner}=listeners.get(event);
            callback.call(owner);
        }
    };
    const cc={
        cclegacy:{_RF:{push(){},pop(){}}},_decorator:{ccclass:()=>type=>type},
        Component:function(){this.enabledInHierarchy=true;},
        Color:class{},Node:class{addChild(){} destroy(){}},
        game,Game:{EVENT_HIDE:'game_on_hide',EVENT_SHOW:'game_on_show'},
        input:{off(){}},Input:{EventType:{}}
    };
    return {cc,listeners,hide:()=>game.emit(cc.Game.EVENT_HIDE),show:()=>game.emit(cc.Game.EVENT_SHOW)};
}

// Real Battle and BattleEntry methods. Bypass the asynchronous display tree, provide
// a deferred arena load, and observe the audio requests without playing any audio.
function scene(cc,{game,video,load}){
    const {BattleEntry}=load('BattleEntry.ts'),{Battle}=load('Battle.ts');
    const entry=new BattleEntry(),battle=new Battle(new cc.Node());
    const arena=Promise.withResolvers(),loading=[],audio=[];
    battle.art.openArena=()=>arena.promise;
    Object.assign(battle,{
        local:game,video,frame:game.engine.frame(),width:390,screenH:844,
        ready:{loading:state=>loading.push(state),show(){},hide(){}},
        guide:{hit(){},hide(){}},hud:{drag(){},toast(){},show(){},focus(){}},
        shop:{hide(){}},shelf:{hide(){}},panels:{show(){}},
        combat:{layout(){},reset(){},show(){},animateFire(){}},
        damage:{update(){},dispose(){}},sound:{sync:(...args)=>audio.push(args),dispose(){}},
        resize:()=>false,syncGuide(){},loadAudio(){}
    });
    entry.onLoad();
    entry.battle=battle;
    entry.ready=true;
    return {entry,battle,arena,loading,audio};
}

async function check(target,api){
    const host=device(target,api,path.join(root,packages));
    const {cc,listeners,hide,show}=creator();
    const boot=await host.boot(time,{cc});
    const {entry,battle,arena,loading,audio}=scene(cc,boot);
    const clock=()=>battle.engine.battle.session.now;
    const energy=()=>battle.local.profile.energy;
    const units=()=>battle.frame.roster.units.length;
    const summon={getID:()=>4,getUILocation:()=>({x:334,y:264})};
    const tap=()=>{battle.down(summon);battle.up(summon);};

    // A backgrounded first tap must not cause a delayed debit on load or return.
    const pending=battle.prepare();
    assert.ok(battle.startRequested);
    hide();hide();
    arena.resolve();
    await pending;
    show();show();
    assert.deepEqual(loading,['pending','clear']);
    assert.ok(battle.arenaReady&&!battle.startRequested);
    assert.equal(battle.frame.phase,'lobby');
    const before=energy();
    assert.equal(before,30);

    // Start explicitly, then lose focus between a second touch-down and touch-up.
    assert.ok(battle.send('start').accepted);
    assert.equal(battle.frame.phase,'battle');
    const run=battle.frame.runId;
    assert.ok(run);
    assert.equal(energy(),25);
    tap();
    assert.equal(units(),1);
    entry.update(frame);entry.update(frame);
    const frozen=clock();
    assert.ok(frozen>0);
    battle.down(summon);
    assert.ok(battle.gesture);
    hide();hide();
    assert.deepEqual(audio.at(-1),[false,false]);
    assert.ok(battle.suspended&&!battle.gesture&&!battle.pointers.size);
    entry.update(gap);
    assert.equal(clock(),frozen);
    show();show();
    assert.deepEqual(audio.at(-1),[true,true]);
    entry.update(gap);
    assert.equal(clock(),frozen);
    battle.up(summon);
    assert.equal(units(),1);
    assert.equal(battle.frame.runId,run);
    assert.equal(energy(),25);
    entry.update(frame);
    assert.ok(clock()>frozen);
    tap();
    assert.equal(units(),2);

    // Manual pause must survive foregrounding. Only the next explicit resume restarts it.
    const after=clock();
    assert.ok(battle.send('pause').accepted);
    hide();show();
    entry.update(frame);entry.update(frame);
    assert.equal(battle.frame.phase,'paused');
    assert.equal(clock(),after);
    assert.ok(battle.send('resume').accepted);
    for(let i=1;i<=repetitions;i++){
        hide();entry.update(gap);show();entry.update(gap);entry.update(frame);
        assert.ok(Math.abs(clock()-(after+i*frame))<1e-8,'Only foreground time should advance combat');
        assert.equal(battle.frame.runId,run);
        assert.equal(energy(),25);
        assert.equal(battle.local.warning,'');
    }
    assert.equal(battle.frame.phase,'battle');
    assert.equal(units(),2);
    const result={...host.results(),pass:true,loading,energy_before:before,energy_after:energy(),
        run_id:run,units_after:units(),manual_pause_preserved:true,stale_touch_ignored:true,
        audio_requests_checked:true,frozen_at_s:frozen,final_combat_s:Number(clock().toFixed(6))};
    entry.onDestroy();
    assert.equal(listeners.size,0);
    return result;
}

const report={packages,time,simulated:['SDK','Creator events','rendering','audio','touch','clock','local storage'],
    cycles:repetitions,hidden_and_first_frame_dt_s:gap,normal_frame_dt_s:frame,targets:[]};
for(const [target,api] of [['wechatgame','wx'],['bytedance-mini-game','tt']]){
    try{
        const result=await check(target,api);
        report.targets.push(result);
        console.log('PASS',target,repetitions,'simulated resumes, energy',result.energy_after,'combat seconds',result.final_combat_s);
    }catch(error){
        report.targets.push({target,pass:false,reason:error.message});
        console.error('FAIL',target,error);
        process.exitCode=1;
    }
}
fs.mkdirSync(path.dirname(evidence),{recursive:true});
fs.writeFileSync(evidence,JSON.stringify(report,null,2)+'\n');
