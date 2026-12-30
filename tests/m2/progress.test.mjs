import {test} from 'node:test';
import assert from 'node:assert/strict';
import rules from '../../data/m26_profile.json' with {type:'json'};
import battle from '../../prototypes/five-gods-v2/data/battle_config.json' with {type:'json'};
import player from '../../prototypes/five-gods-v2/data/player_combat.json' with {type:'json'};
import {Progress} from '../../src/creator/assets/Progress.ts';
import {criticalProfile} from '../../prototypes/five-gods-v2/core/critical.mjs';
import {trainOnce} from '../../prototypes/five-gods-v2/core/training.mjs';

const start = 1700000000000;
const interval = rules.recovery_ms;
const profile = (options={}) => new Progress({...rules,...options},null,start);
const load = (save,now=start) => new Progress(rules,JSON.parse(JSON.stringify(save)),now);
const win = id => ({runId:id,result:{outcome:'victory'},kills:rules.enemy_count});
const loss = (id,kills,defeatReward) => ({runId:id,result:{outcome:'defeat'},kills,defeatReward});

test('M2.6 spends only available energy and preserves partial intervals across loading and spending',()=>{
    const p=profile();
    assert.equal(p.energy,30);
    assert.equal(p.remaining(start),0);
    const later=start+100*interval;
    assert.ok(p.spend(later)); // No stored recovery while capped
    assert.equal(p.energy,25);
    assert.equal(p.remaining(later),360);
    assert.equal(p.tick(later+interval-1),false);
    assert.equal(p.remaining(later+interval-1),1);
    assert.ok(p.spend(later+interval-1));
    assert.equal(p.energy,20);
    const q=load(p.snapshot(),later+2.5*interval);
    assert.equal(q.energy,22);
    assert.equal(q.remaining(later+2.5*interval),180);
    assert.equal(q.tick(later),false);
    for(let i=0;i<4;i++)assert.ok(q.spend(later+2.5*interval));
    assert.equal(q.energy,2);
    assert.equal(q.spend(later+2.5*interval),false);
    assert.equal(q.energy,2);
    assert.equal(q.tick(later+99*interval),true);
    assert.equal(q.energy,30);
    assert.equal(q.remaining(later+99*interval),0);
});

test('M2.6 credits the full +10 ad grant only when it fits and restarts recovery below 30',()=>{
    const p=profile();
    assert.ok(p.topUp(start));
    assert.ok(p.topUp(start));
    assert.equal(p.energy,50);
    assert.equal(p.topUp(start),false);
    const q=load(p.snapshot(),start+100*interval);
    assert.equal(q.energy,50);
    assert.ok(q.spend(start+100*interval));
    assert.equal(q.topUp(start+100*interval),false);
    assert.equal(q.energy,45);
    for(let i=0;i<4;i++)assert.ok(q.spend(start+101*interval));
    assert.equal(q.energy,25);
    assert.equal(q.remaining(start+101*interval),360);
});

test('M2.6 first clear reserves one claim, replay grants five even before claim, reopening never pays twice',()=>{
    const p=profile();
    assert.equal(p.claim(),false);
    assert.equal(p.settle({...win('stale'),reopened:true}),'');
    assert.equal(p.settle({runId:'dropped',result:{outcome:'abandon'}}),'');
    assert.equal(p.cleared,false);
    const pending=p.settle(win('run1'));
    assert.match(pending,/50/);
    assert.equal(p.cleared,true);
    assert.equal(p.chest,true);
    assert.equal(p.balance,50);
    assert.equal(p.settle(win('run1')),pending);
    assert.match(p.settle(win('run2')),/\+5$/);
    assert.equal(p.balance,55);
    const q=load(p.snapshot());
    assert.equal(q.settle({...win('run1'),reopened:true}),pending);
    assert.equal(q.claim(),true);
    assert.equal(q.claim(),false);
    assert.equal(q.balance,105);
    const r=load(q.snapshot());
    assert.equal(r.claim(),false);
    assert.match(r.settle(win('run1')),/已领取/);
    r.settle(win('run2'));
    assert.equal(r.balance,105);
    r.settle(win('run3'));
    assert.equal(r.balance,110);
    assert.equal(r.chest,false);
});

test('M2.6 uses the ledger gate, original enemy denominator and pre/post-clear defeat bases',()=>{
    assert.equal(rules.enemy_count,battle.rules.original_enemy_count);
    assert.equal(rules.defeat_divisor,battle.defeat_preview.divisor);
    assert.equal(rules.first_reward,battle.defeat_preview.base);
    const p=profile();
    p.settle(loss('a',150,0)); // Unfinished enemy in first two waves
    assert.equal(p.balance,50);
    p.settle(loss('b',150,7));
    assert.equal(p.balance,57);
    p.settle(loss('c',252,12));
    assert.equal(p.balance,69);
    p.settle(win('d'));
    p.settle(loss('e',150,7)); // M1 preview would still say 7
    assert.equal(p.balance,70);
    assert.match(p.settle(loss('b',150,7)),/\+7$/);
    assert.equal(p.balance,70);
    assert.equal(p.chest,true);
});

test('M2.6 sample completes the earn, claim, train, reopen loop and keeps training per god',()=>{
    const p=profile();
    p.serial=12;
    p.preference='ice';
    assert.ok(p.spend(start));
    p.settle(win('12'));
    assert.ok(p.train('ice',battle));
    assert.equal(p.counts.ice,0);
    assert.ok(p.claim());
    assert.equal(p.train('ice',battle),'');
    assert.equal(p.balance,0);
    const snapshot=p.snapshot(),q=load(snapshot);
    snapshot.counts.ice=30;
    snapshot.receipts[0][1].amount=0;
    assert.equal(q.serial,12);
    assert.equal(q.preference,'ice');
    assert.equal(q.counts.ice,1);
    assert.equal(p.counts.ice,1);
    assert.match(q.settle(win('12')),/50/);
    assert.ok(q.spend(start));
    assert.equal(q.energy,20);
    assert.deepEqual(criticalProfile(player,q.counts,'ice',null,battle),
        {criticalBp:305,criticalMultiplier:1.75,attackBonus:1});
    assert.equal(criticalProfile(player,q.counts,'wind',null,battle).criticalBp,300);
});

test('M2.6 training matches the existing per-god gap rule and keeps attack growth beyond the crit cap',()=>{
    const p=profile({initial_balance:100000});
    assert.ok(p.train('unknown',battle));
    for(let i=0;i<4;i++){
        const reference=trainOnce(battle,p.snapshot(),'wind');
        const error=p.train('wind',battle);
        assert.equal(!error,reference.accepted);
    }
    assert.equal(p.counts.wind,3);
    assert.equal(p.balance,99700);
    for(let i=0;i<101;i++)for(const god of Object.keys(p.counts)){
        if(p.counts[god]===i)assert.equal(p.train(god,battle),'');
    }
    const ice=criticalProfile(player,p.counts,'ice',null,battle);
    assert.equal(ice.criticalBp,800);
    assert.equal(ice.attackBonus,101);
});

test('M2.6 rejects unknown and corrupt saves without mutating the original',()=>{
    const p=profile();
    const original=p.snapshot();
    for(const change of [{version:2},{energy:51},{balance:-1},{serial:1.5},{preference:'bad'},
        {chest:true},{receipts:[['run',{kind:'bad',amount:0}]]},{counts:{wind:3}}]){
        assert.throws(()=>load({...original,...change}),TypeError);
    }
    assert.deepEqual(p.snapshot(),original);
});
