import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

function first(){
    let now=1000;
    const e=createEngine(37,'live',{clock:()=>now});
    const send=(op,payload)=>{const r=e.handle(op,payload);assert.ok(r.accepted,r.reason);return r.frame;};
    send('start',{preference:'thunder'});
    for(const [at,sourceId,targetId] of [[0],[.75],[1.5],[18.75],[19.5],[20.25,'unit:4','unit:1'],[27.75],[28.5,'unit:5','unit:3']]){
        e.advance(at-e.frame().now);
        if(!sourceId)send('summon');
        else{
            const slot=id=>e.frame().roster.units.find(u=>u.id===id).slot;
            send('merge',{sourceId,targetId,sourceSlot:slot(sourceId),targetSlot:slot(targetId)});
        }
    }
    e.advance(38.25-e.frame().now);
    const c=send('openChoices').choice,choiceId=c.id;
    const choice=(op,cardId)=>send('choice',{choiceId,action:{op,cardId}}).choice;
    choice('select',c.candidates[0].id);
    const before=choice('lock',c.candidates[0].id);
    const a=send('beginChoiceAd',{choiceId,external:true}).choice.attempt;
    const payload={scope:'choice',choiceId,attemptId:a.id,runId:a.runId};
    return {e,before,choice,send,payload,finish:outcome=>e.handle('finishAd',{...payload,outcome}),
        later:()=>{now+=60000;e.poll();return e.frame().choice;}};
}
test('a real unknown close never becomes a mock reward, even after time passes',()=>{
    const {e,before,choice,finish,later,send,payload}=first();
    assert.ok(finish('unknown').accepted);
    const after=later();
    assert.equal(after.doubleEntitled,false);
    assert.equal(after.attempt.status,'unknown');
    assert.equal(e.handle('choice',{choiceId:payload.choiceId,action:{op:'confirm'}}).accepted,false);
    assert.equal(e.handle('finishAd',{...payload,attemptId:'other',outcome:'success'}).accepted,false);
    choice('defer');
    assert.ok(finish('success').accepted);
    send('openChoices');
    const c=later();
    assert.ok(c.doubleEntitled&&c.refreshEntitled);
    for(const k of ['selected','locked','candidates'])assert.deepEqual(c[k],before[k]);
    assert.equal(finish('success').accepted,false);
    assert.equal(e.handle('beginChoiceAd',{choiceId:c.id,external:true}).accepted,false);
});
for(const outcome of ['cancel','failed'])test(outcome+' preserves free confirmation and locks',()=>{
    const {before,choice,finish,later}=first();
    assert.ok(finish(outcome).accepted);
    assert.equal(finish('success').accepted,false);
    const c=later();
    assert.equal(c.doubleEntitled,false);
    for(const k of ['selected','locked','candidates'])assert.deepEqual(c[k],before[k]);
    choice('confirm');
});
