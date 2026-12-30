// node tools/m2/revised-run.cjs: generate the M2.5 revision's free thunder run.
// The strategy sees only the current controller projection at 0.75 second intervals.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const report = path.join(require('./delivery.cjs').directory,'qa/revised-run.json');
const source = path.resolve(__dirname,'../../src/creator/assets/CombatCore.ts');
const sha256 = () => createHash('sha256').update(fs.readFileSync(source)).digest('hex');

function choose(frame) {
    const order = ['thunder_core_1','thunder_core_2','wind_core_1','fire_core_1','thunder_5','thunder_dual',
        'thunder_7','ice_core_1','wind_multi','water_core_1','fire_core_2','wind_core_2','ice_core_2',
        'fire_dual','wind_enlarge','ice_dual','water_core_2','team_critical','ice_pierce',
        'fire_speed','wind_attack','fire_attack','ice_attack'];
    const score = id => order.indexOf(id) + (id==='team_critical' ||
        frame.roster.units.some(unit=>id.startsWith(unit.god+'_')) ? 0 : 25);
    return frame.choice.candidates.map(card=>card.id).sort((a,b)=>score(a)-score(b))[0];
}

function play(seed, preference) {
    const engine = require(source).createEngine(seed);
    const decisions = [], waves = [], automatic_slots = [], samples = [];
    let frame, merges = 0;
    function send(op, payload, tuple) {
        const result = engine.handle(op,payload);
        assert.ok(result.accepted, [frame?.now, op, result.reason].join(' '));
        frame = result.frame;
        if (tuple) decisions.push([frame.now,...tuple]);
        if (result.autoOpened) automatic_slots.push([frame.now,result.capacityBefore,result.capacityAfter]);
    }
    send('start',{preference});
    for (let t=0; t<=600; t+=.75) {
        engine.battle.advanceTo(t);
        frame = engine.frame();
        const r = frame.roster;
        if (waves.length < frame.wave.index) {
            waves.push(frame.now);
            console.log({wave:frame.wave.index, at:frame.now, wall:frame.wall.hp, kills:frame.kills, summons:r.summonCount});
        }
        if (frame.phase==='result') break;
        if (frame.wave.index===5 && t%3===0) samples.push([t,frame.enemies.length,frame.enemies.find(e=>e.boss)?.position.y??null]);
        if (frame.pendingChoices) {
            send('openChoices',{},['open-choice']);
            const choiceId = frame.choice.id, cardId = choose(frame);
            assert.ok(cardId);
            send('choice',{choiceId,action:{op:'select',cardId}},['select-card',cardId]);
            send('choice',{choiceId,action:{op:'confirm'}},['confirm-card',cardId]);
        } else if (frame.coins >= r.nextCost && r.units.length<r.capacity) {
            send('summon',{},['summon']);
        } else if (r.units.length>=r.capacity-1) {
            const units = [...r.units].sort((a,b)=>a.tier-b.tier);
            const a = units.find(u=>u.tier<5&&units.some(v=>u.god===v.god&&u.tier===v.tier&&u.id!==v.id));
            if (!a) continue;
            const b = units.find(v=>a.god===v.god&&a.tier===v.tier&&a.id!==v.id);
            send('merge',{sourceId:a.id,targetId:b.id,sourceSlot:a.slot,targetSlot:b.slot},['merge',a.id,b.id]);
            merges++;
        }
    }
    assert.equal(frame.phase,'result');
    const summary = {seed, preference, outcome:frame.result.outcome, time:frame.now,
        wall_hp:frame.wall.hp, kills:frame.kills, summons:frame.roster.summonCount, merges,
        cards:frame.progression.acquired, waves, automatic_slots, samples};
    console.log(summary);
    return {...summary, decisions};
}

if (require.main===module) {
    const engine_sha256 = sha256();
    const track = play(37,'thunder');
    assert.equal(engine_sha256,sha256());
    assert.equal(track.waves.length,5);
    fs.mkdirSync(path.dirname(report),{recursive:true});
    fs.writeFileSync(report,JSON.stringify({engine_sha256,...track},null,2)+'\n');
} else {
    const track = require(report);
    const {prepare}=require('./playthrough.cjs');
    module.exports={prepare,track};
}
