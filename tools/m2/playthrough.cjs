// node tools/m2/playthrough.cjs
// M2.5 revision offline Creator export. Reproduce the thunder run with a controlled
// simulation clock, retaining the scene's dispatch, projection and rendering.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {run} = require('./play.cjs');
const fixture='qa/revised-run.json';

function prepare({seed, preference, decisions}) {
    const {component, b} = window.inspectM2;
    component.ready = false;
    b.engine.seed = () => seed;
    const auto = [], waves = new Set(), types = new Set(), operations = {};
    function send(op, payload) {
        const result = b.send(op, payload);
        if (!result.accepted) throw Error([b.frame.now, op, result.reason].join(' '));
        if (op !== 'start') operations[op] = (operations[op] ?? 0) + 1;
        if (result.autoOpened) {
            const {capacityBefore: before, capacityAfter: after} = result;
            const r = result.frame.roster;
            if (before !== r.units.length || after !== before + 1 || after !== r.capacity || after > 14)
                throw Error('Invalid automatic slot at ' + result.frame.now);
            auto.push({time:result.frame.now, before, after});
        }
        return result;
    }
    send('start', {preference});
    if (b.engine.battle.save().rng.seed !== seed) throw Error('Incorrect seed');
    let index = 0, time = 0;
    const slot = id => b.frame.roster.units.find(u => u.id === id).slot;
    function perform([at, act, first, second]) {
        switch (act) {
            case 'summon': return send('summon');
            case 'merge': return send('merge', {
                sourceId:first, targetId:second, sourceSlot:slot(first), targetSlot:slot(second)
            });
            case 'open-choice': return send('openChoices');
            case 'select-card': return send('choice', {
                choiceId:b.frame.choice.id, action:{op:'select', cardId:first}
            });
            case 'confirm-card': return send('choice', {
                choiceId:b.frame.choice.id, action:{op:'confirm'}
            });
            default: throw Error('Unrecognized decision ' + at + ' ' + act);
        }
    }
    // Keep test hooks confined to this isolated browser context.
    window.advanceTrack = limit => {
        while (time <= limit && b.frame.phase !== 'result') {
            b.damage.update(time-b.frame.now);
            b.engine.battle.advanceTo(time);
            b.refresh();
            const {enemies, wave} = b.frame;
            for (const enemy of enemies) types.add(enemy.type);
            waves.add(wave.index);
            while (decisions[index]?.[0] === time) perform(decisions[index++]);
            const f = b.frame;
            if (f.phase !== 'result' && (f.phase !== 'battle' || Math.abs(f.now-time)>1e-6))
                throw Error('Unexpected state at ' + time + ': ' + f.phase + ' ' + f.now);
            if (f.roster.capacity > 14 || f.roster.units.length > f.roster.capacity)
                throw Error('Invalid roster at ' + time);
            time += .75;
        }
        const f = b.frame;
        return {
            seconds:f.now, phase:f.phase, waves:[...waves], enemies:[...types],
            outcome:f.result?.outcome, operations, consumed:index, automatic_slots:auto,
            coins:f.coins, kills:f.kills, xp:f.xp, wall_hp:f.wall.hp,
            summons:f.roster.summonCount, capacity:f.roster.capacity, cards:f.progression.acquired.length
        };
    };
}

// The seven front-row gods must never hide wall HP or the cost of summoning.
function hudClearance() {
    const {cc, b} = window.inspectM2;
    const bounds = child => child.node.getComponent(cc.UITransform).getBoundingBoxToWorld();
    const front = b.hud.slots.slice(0,7).map(s => s.unit).filter(u => u.node.active);
    if (!front.length) throw Error('No front-row god available for HUD check');
    const top = Math.max(...front.map(u => bounds(u).yMax));
    return Math.min(bounds(b.hud.wall).yMin, bounds(b.hud.price).yMin) - top;
}

function verify(report,track) {
    assert.equal(report.phase, 'result');
    assert.deepEqual(report.waves, [1,2,3,4,5]);
    assert.equal(report.outcome, 'victory');
    assert.equal(report.outcome, track.result);
    assert.equal(report.consumed, track.decisions.length);
    assert.equal(report.automatic_slots.length,track.automatic_slots.length);
    assert.deepEqual(report.operations, {
        summon:track.summons, merge:track.merges, openChoices:track.choices, choice:track.choices * 2
    });
    assert.ok(Math.abs(report.seconds-track.time)<1e-6);
    assert.equal(report.wall_hp, track.wallHp);
    assert.equal(report.cards, track.awards);
    for (const key of ['kills','xp','summons']) assert.equal(report[key], track[key], key);
}

if (require.main === module) run(async (open, qa) => {
    const {track:source}=require('./revised-run.cjs');
    const track={...source,result:source.outcome,awards:source.cards.length,choices:source.cards.length,wallHp:source.wall_hp,xp:source.kills};
    const {p,f,errors} = await open(390,844,2);
    const sha = createHash('sha256').update(fs.readFileSync(new URL(p.url()))).digest('hex');
    await f.evaluate(prepare, {seed:track.seed, preference:track.preference, decisions:track.decisions});
    const images = [];
    let report;
    for (const [limit, name] of [[39,'normal'],[126,'mid'],[234,'late'],[600,'victory']]) {
        report = await f.evaluate(end => window.advanceTrack(end), limit);
        console.log(report);
        await f.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.deepEqual(errors, []);
        const file = 'playthrough-' + name + '.png';
        await p.screenshot({path:path.join(qa, file)});
        if(name==='late'||name==='normal'){
            const state=await f.evaluate(()=>{
                const {b}=inspectM2;
                return {visible:b.hud.visible,counts:b.hud.badge.map(l=>l.node.active?Number(l.string):0),y:b.hud.side};
            });
            assert.equal(state.counts[1],name==='late'?4:1);
            assert.ok(!state.visible.includes(4));
            await p.touchscreen.tap(359,state.y+48*state.visible.indexOf(1));
            await p.waitForTimeout(150);
            assert.equal(await f.evaluate(()=>inspectM2.b.showing),'thunder');
            await p.screenshot({path:path.join(qa,'owned-'+name+'.png')});
            await p.touchscreen.tap(160,384);
            assert.equal(await f.evaluate(()=>inspectM2.b.showing),'');
        }
        const clearance = await f.evaluate(hudClearance);
        assert.ok(clearance > 0, 'Front rank covers HP or cost by ' + (-clearance) + ' canvas units');
        images.push({file, seconds:report.seconds, phase:report.phase, hud_clearance:clearance});
    }
    verify(report,track);
    if(require('./delivery.cjs').version==='m210'){
        const offer=await f.evaluate(()=>inspectM2.b.frame.shop.offer);
        assert.equal(offer.counter.length,3);
        await p.touchscreen.tap(85,262);
        await p.touchscreen.tap(195,721);
        const received=await f.evaluate(()=>inspectM2.b.frame.shop.received);
        assert.equal(received,offer.counter[0]);
        report.freeCounterClaim=received;
    }
    const summary = {
        scope:'Offline Chromium, Creator Web Mobile, scene commands at M1 replay cadence (0.75 s). No device or real-time input.',
        html_sha256:sha, fixture, seed:track.seed, ...report, images, errors
    };
    fs.writeFileSync(path.join(qa, 'playthrough.json'), JSON.stringify(summary, null, 2) + '\n');
}).catch(error => {console.error(error); process.exitCode = 1;});

module.exports={prepare};
