import {test} from 'node:test';
import assert from 'node:assert/strict';
import rules from '../../data/m3_growth.json' with {type:'json'};
import {Growth} from '../../src/creator/assets/Growth.ts';

const t = Date.parse('2026-12-05T08:00:00+08:00');
const win = runId => ({runId, result:{outcome:'victory'}, kills:252});
function through(n) {
    const p = new Growth(rules, null, t);
    for (let stage = 1; stage <= n; stage++) {
        const now = t + stage * rules.entry_cost * rules.recovery_ms;
        const id = 'stage-' + stage;
        assert.ok(p.start(id,stage,now));
        p.settle(win(id),now);
        assert.equal(p.passed,stage);
    }
    return p;
}

test('B1 first clear unlocks a chest and replay before claiming pays only the repeat amount',()=>{
    const p = through(1), now = t + rules.entry_cost * rules.recovery_ms;
    assert.equal(p.balance,0);
    assert.equal(p.chestState(1),'pending');
    assert.equal(p.start('invalid',3,now),null);
    assert.equal(p.energy,25);
    assert.ok(p.start('replay',1,now));
    p.settle(win('replay'),now);
    p.settle(win('replay'),now);
    assert.equal(p.balance,5);
    assert.equal(p.claim(1),true);
    const q = new Growth(rules,p.snapshot(),now);
    assert.equal(q.claim(1),false);
    assert.equal(q.balance,55);
});

test('B1-06 repeat boundary and natural defeat use the frozen base and require two waves',()=>{
    const saved = through(21).snapshot(), now = t + 21 * rules.entry_cost * rules.recovery_ms;
    for(const [stage,base,reward] of [[11,5,1],[12,34,4],[22,340,42]]){
        for(const qualified of [true,false]){
            const p = new Growth(rules,saved,now);
            assert.equal(p.start('loss',stage,now).base,base);
            p.settle({runId:'loss',result:{outcome:'defeat'},kills:126,defeatReward:qualified ? 1 : 0},now);
            assert.equal(p.balance,qualified ? reward : 0);
        }
    }
});

test('B5-02 three absent seasons rebuild once, single and batch claims share state',()=>{
    const q = new Growth(rules,through(500).snapshot(), Date.parse('2027-03-01T06:00:00+08:00'));
    assert.equal(q.passed,118);
    assert.equal(q.balance,0);
    assert.ok(q.claim(11));
    assert.equal(q.balance,340);
    assert.equal(q.pendingCount,117);
    assert.equal(q.claimAll(),36880);
    assert.equal(q.claimAll(),0);
    assert.equal(q.balance,37220);
});

test('B5-01 tail victory during maintenance cannot change frozen score or reopen early',()=>{
    const p=through(1), midnight=Date.parse('2027-01-01T00:00:00+08:00');
    assert.ok(p.start('tail',2,midnight-1));
    p.settle(win('tail'),midnight+120_000);
    assert.ok(p.maintenance);
    assert.equal(p.start('too-early',1,midnight+120_001),null);
    p.tick(midnight+6*3600000);
    assert.equal(p.maintenance,false);
    assert.equal(p.passed,0);
    assert.equal(p.energy,30);
    assert.ok(p.start('new',1,midnight+6*3600000));
});

test('M4-01 malformed or already settled active runs cannot be loaded',()=>{
    const p=through(1),now=t+rules.entry_cost*rules.recovery_ms;
    assert.ok(p.start('current',2,now));
    const saved=p.snapshot();
    assert.deepEqual(new Growth(rules,saved,now).snapshot(),saved);
    for(const patch of [
        {stage:0},{stage:3},{runId:44},{runId:'stage-1'},{season:'2020-13'},
        {season:'2020-12'},{passed:2},{version:'constructor'},{preference:'unknown'}
    ]){
        const corrupt={...saved,active:{...saved.active,...patch}};
        assert.throws(()=>new Growth(rules,corrupt,now),/Invalid growth/,JSON.stringify(patch));
    }
});

test('M4-01 a frozen run and its receipt both reload across a season and rules change',()=>{
    const midnight=Date.parse('2027-01-01T00:00:00+08:00');
    const updated=structuredClone(rules);
    updated.calendar.push({from:'2027-01',version:'v2'});
    updated.versions.v2={...rules.versions.v1,first_reward:100};
    const p=through(2);
    p.claimAll();
    assert.equal(p.train('fire'),'');
    assert.ok(p.start('tail',3,midnight-1));

    const frozen=new Growth(updated,p.snapshot(),midnight).snapshot();
    assert.equal(frozen.active.version,'v1');
    assert.equal(frozen.archive[0].version,'v2');
    assert.notEqual(frozen.active.stage,frozen.stage);
    assert.notDeepEqual(frozen.active.counts,frozen.counts);
    const resumed=new Growth(updated,frozen,midnight);
    assert.deepEqual(resumed.snapshot(),frozen);
    const receipt=resumed.settle(win('tail'),midnight);
    const saved=resumed.snapshot();
    assert.deepEqual(saved.archive[0].tail,{runId:'tail',stage:3,first:true,amount:rules.versions.v1.first_reward});
    const restored=new Growth(updated,saved,midnight);
    assert.equal(restored.settle(win('tail'),midnight),receipt);
    assert.deepEqual(restored.snapshot(),saved);
});

test('M4-01 broken archives, claims and tail references are rejected before rollover',()=>{
    const p=through(1),midnight=Date.parse('2027-01-01T00:00:00+08:00');
    assert.ok(p.start('tail',1,midnight-1));
    p.settle(win('tail'),midnight);
    const saved=p.snapshot(),row=saved.archive[0];
    assert.deepEqual(new Growth(rules,saved,midnight).snapshot(),saved);
    for(const entry of [
        null,{...row,next:'2027-03'},{...row,claimed:[1,1]},{...row,h:row.passed+1},
        {...row,counts:null},{...row,tail:null},{...row,tail:{...row.tail,runId:'missing'}},
        {...row,tail:{...row.tail,amount:-1}},{...row,tail:{...row.tail,first:true}}
    ]){
        assert.throws(()=>new Growth(rules,{...saved,archive:[entry]},midnight),/Invalid growth/,JSON.stringify(entry));
    }
});
