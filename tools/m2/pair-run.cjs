// node tools/m2/pair-run.cjs · D152, D154 and D352. Only public player commands.
// Replay the same 0.75 second steps as playthrough.cjs up to the cut, then
// switch to the 20 Hz presentation clock used by record-play.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const report = path.join(require('./delivery.cjs').directory,'qa/pair-run.json');
const source = path.resolve(__dirname, '../../src/creator/assets/CombatCore.ts');
const hash = () => createHash('sha256').update(fs.readFileSync(source)).digest('hex');

function record() {
    const seed = 20, preference = 'ice', start = 57, duration = 8;
    const engine = require(source).createEngine(seed);
    const decisions = [];
    function send(op, payload, tuple) {
        const result = engine.handle(op, payload);
        assert.ok(result.accepted, [op, result.reason].join(' '));
        if (tuple) decisions.push([result.frame.now, ...tuple]);
        return result.frame;
    }
    send('start', {preference});
    for (let t = 0; t <= start; t += .75) {
        engine.battle.advanceTo(t);
        const frame = engine.frame();
        const r = frame.roster;
        if (t === 37.5) {
            const source = r.units.find(u => u.slot === 0);
            const target = r.units.find(u => u.slot === 1);
            assert.equal(source.god, 'ice');
            assert.equal(target.god, 'ice');
            send('merge', {
                sourceId: source.id, targetId: target.id, sourceSlot: source.slot, targetSlot: target.slot
            }, ['merge', source.id, target.id]);
        } else if (frame.pendingChoices && !frame.progression.acquired.length) {
            const {choice} = send('openChoices', {}, ['open-choice']);
            const cardId = 'ice_core_1';
            assert.ok(choice.candidates.some(c => c.id === cardId));
            send('choice', {choiceId:choice.id, action:{op:'select',cardId}}, ['select-card',cardId]);
            send('choice', {choiceId:choice.id, action:{op:'confirm'}}, ['confirm-card',cardId]);
        } else if (t < 37.5 && frame.coins >= r.nextCost && r.units.length < r.capacity) {
            send('summon', {}, ['summon']);
        }
    }
    const roster = engine.frame().roster.units.map(({slot, god, tier}) => ({slot, god, tier}));
    const samples = [];
    for (let i = 0; i < duration * 20; i++) {
        const f = engine.frame();
        assert.equal(f.phase, 'battle');
        const kinds = f.projectiles.map(p => p.kind);
        const bird = f.projectiles.find(p => p.kind === 'phoenix');
        if (bird) {
            assert.equal(kinds.filter(id => id === 'phoenix').length, 1);
            samples.push({time:+f.now.toFixed(2), born:bird.bornAt,
                thunder:kinds.includes('thunder'), ice_ball:kinds.includes('ice_ball')});
        }
        engine.advance(.05);
    }
    const hops = engine.battle.session.traceSince(0).entries.filter(e => e.kind === 'resolved-hit' &&
        e.at >= start && e.at < start + duration && e.segmentId?.startsWith('chain:'));
    const joint = samples.filter(s => s.thunder && s.ice_ball);
    assert.ok(joint.length > 0 && hops.some(e => e.segmentId === 'chain:2'));
    return {seed, preference, start, duration, decisions, roster, phoenix_born:samples[0].born,
        phoenix_visible:[samples[0].time, samples.at(-1).time], simultaneous_frames:joint.map(s=>s.time),
        chain_contacts:hops.length};
}

if (require.main === module) {
    const engine_sha256 = hash();
    const track = record();
    assert.equal(hash(), engine_sha256);
    fs.mkdirSync(path.dirname(report), {recursive:true});
    fs.writeFileSync(report, JSON.stringify({engine_sha256, ...track}, null, 2) + '\n');
    console.log(track);
} else {
    const track = require(report);
    assert.equal(track.engine_sha256, hash(), 'Regenerate the pair run for the current engine');
    const {prepare} = require('./playthrough.cjs');
    module.exports = {prepare, track};
}
