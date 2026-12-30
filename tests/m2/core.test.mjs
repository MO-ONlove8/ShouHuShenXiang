// Integration checks. Node 24: node --test tests/m2/core.test.mjs
// Write the four replay fingerprints: node tests/m2/core.test.mjs --evidence
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createEngine, createSession } from '../../src/creator/assets/CombatCore.ts';

const root = new URL('../../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const sha = value => createHash('sha256').update(value).digest('hex');

// Use the same command IDs, checkpoints and advance cadence as T1. New values
// are calculated from the Creator module, never from the M1 source modules.
function replay({name, resume_at_120: resume, operations, auto_opened, expected}) {
    const track = JSON.parse(read('production/qa/m1-auto-slot-2026-12-15/runs/' + name + '.json'));
    const {seed, preference, allowExpansion, decisions} = track;
    assert.equal(expected, track.summaryHash);
    const runId = 'h4-headless-' + seed + '-' + preference;
    const options = {seed, preference, allowExpansion, runId};
    let battle = createSession(options);
    let serial = 0, consumed = 0, choiceId, auto = 0, restored = false;
    const id = () => 'policy-' + (++serial);
    const slot = uid => battle.session.units.find(unit => unit.id === uid).slot;
    battle.advanceTo(0);
    for (let time = 0; time <= 600 && !battle.session.result; time += .75) {
        battle.advanceTo(time);
        if (battle.session.result) break;
        while (decisions[consumed]?.[0] === time) {
            const [, act, value, other] = decisions[consumed++];
            let result;
            switch (act) {
                case 'summon':
                    result = battle.command({op: 'summon', id: id()});
                    if (result.autoOpened) auto++;
                    break;
                case 'merge':
                    result = battle.command({op: 'merge', id: id(), sourceSlot: slot(value), targetSlot: slot(other)});
                    break;
                case 'open-choice':
                    result = battle.command({op: 'openChoices', id: id()});
                    choiceId = result.choice.id;
                    break;
                case 'card-ad-success':
                    result = battle.choiceAction({op: 'entitlement', kind: 'upgrade', runId, choiceId,
                        receiptId: runId + ':upgrade:' + choiceId});
                    break;
                case 'lock-card': result = battle.choiceAction({op: 'lock', cardId: value}); break;
                case 'refresh': result = battle.choiceAction({op: 'refresh'}); break;
                case 'select-card': result = battle.choiceAction({op: 'select', cardId: value}); break;
                case 'confirm-card': result = battle.choiceAction({op: 'confirm'}); break;
                case 'defer-empty': result = battle.choiceAction({op: 'defer'}); break;
                default: assert.fail('Unknown operation ' + act);
            }
            assert.ok(result.accepted, [name, time, act, result.reason].join(' '));
        }
        if (time === 120 && resume) {
            const before = JSON.stringify(battle.save());
            battle = createSession(options, JSON.parse(before));
            assert.equal(sha(JSON.stringify(battle.save())), sha(before), name + ' restore');
            restored = true;
        }
    }
    const actual = sha(JSON.stringify(battle.save()));
    assert.equal(restored, resume);
    assert.equal(consumed, decisions.length);
    assert.equal(consumed, operations);
    assert.equal(auto, auto_opened);
    assert.equal(battle.session.result.outcome, track.result);
    assert.equal(actual, expected, name + ' final state');
    return {name, resume_at_120: restored, operations: consumed, auto_opened: auto,
        outcome: battle.session.result.outcome, expected, actual};
}

function runTrack(scenario) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), {workerData: scenario});
        let result;
        worker.once('message', value => { result = value; });
        worker.once('error', reject);
        worker.once('exit', code => {
            if (code || !result) reject(new Error('Replay worker exited: ' + code));
            else resolve(result);
        });
    });
}

if (!isMainThread) {
    parentPort.postMessage(replay(workerData));
} else {
    test('Creator combat module reproduces all four T1 finals, including automatic slots', async () => {
        const baseline = JSON.parse(read('production/technical/t1-2026-12-15/reuse/evidence.json'));
        assert.equal(baseline.scenarios.length, 4);
        const scenarios = await Promise.all(baseline.scenarios.map(runTrack));
        if (process.argv.includes('--evidence')) {
            const module = 'src/creator/assets/CombatCore.ts';
            const report = {node: process.version, module, sha256: sha(read(module)),
                scope: 'Node replay of generated TypeScript. No Cocos host, device or real ad SDK.',
                scenarios};
            const qa = new URL('production/technical/m25-2026-12-15/qa/', root);
            mkdirSync(qa, {recursive: true});
            writeFileSync(new URL('core-replay.json', qa), JSON.stringify(report, null, 2) + '\n');
        }
    });

    test('controller starts with the requested seed, resumes without time debt and changes seed on replay', () => {
        const engine = createEngine(11);
        assert.equal(engine.frame().phase, 'lobby');
        assert.equal(engine.frame().shop.items.length, engine.data.dailyItems.items.length);
        assert.ok(engine.handle('start', {preference: 'wind'}).accepted);
        assert.equal(engine.battle.save().rng.seed, 11);
        assert.equal(engine.frame().runId, '1');
        assert.ok(engine.handle('summon').accepted);
        assert.ok(engine.advance(.05));
        assert.ok(engine.handle('visibility', {visible: false}).accepted);
        assert.equal(engine.advance(3), false);
        assert.ok(engine.handle('visibility', {visible: true}).accepted);
        assert.equal(engine.battle.session.now, .05);
        if (engine.battle.session.paused) assert.ok(engine.handle('resume').accepted);
        assert.ok(engine.handle('pause').accepted);
        assert.ok(engine.handle('abandon').accepted);
        assert.ok(engine.handle('start', {preference: 'fire'}).accepted);
        assert.equal(engine.frame().runId, '3');
        assert.equal(engine.battle.save().rng.seed, 12);
        assert.equal(engine.battle.session.units.length, 0);
        assert.equal(engine.handle('summon', {}, 1).reason, 'stale-generation');
    });

    test('missing BigInt is detected before a battle is created', () => {
        const integer = globalThis.BigInt;
        try {
            globalThis.BigInt = undefined;
            assert.throws(() => createEngine(11), /BigInt/);
        } finally {
            globalThis.BigInt = integer;
        }
    });

    test('one simulated card receipt permits repeated refreshes and a single two-card confirmation', () => {
        const track = JSON.parse(read('production/qa/m1-auto-slot-2026-12-15/runs/upgrade/thunder-37.json'));
        const engine = createEngine(track.seed, 't1');
        function send(op, payload) {
            const response = engine.handle(op, payload);
            assert.ok(response.accepted, op + ' ' + response.reason);
            return response;
        }
        const {runId} = send('start', {preference: track.preference}).frame;
        const slot = uid => engine.battle.session.units.find(u => u.id === uid).slot;
        for (const [time, action, sourceId, targetId] of track.decisions) {
            engine.advance(time - engine.battle.session.now);
            if (action === 'open-choice') break;
            if (action === 'summon') send('summon');
            else if (action === 'merge') send('merge', {sourceId, targetId, sourceSlot: slot(sourceId), targetSlot: slot(targetId)});
            else assert.fail(action);
        }
        const {id: choiceId, candidates} = send('openChoices').frame.choice;
        const choose = (op, cardId) => send('choice', {choiceId, action: {op, cardId}}).frame;
        const {attemptId} = send('beginChoiceAd', {choiceId});
        const receipt = {scope: 'choice', runId, choiceId, attemptId, outcome: 'success'};
        assert.ok(send('finishAd', receipt).frame.choice.doubleEntitled);
        assert.equal(engine.handle('finishAd', receipt).reason, 'stale-attempt');
        const first = candidates[0].id;
        choose('lock', first);
        for (let i = 1; i <= 5; i++) assert.equal(choose('refresh').choice.refreshCount, i);
        const second = choose('select', first).choice.candidates.find(card => card.id !== first).id;
        assert.deepEqual(choose('select', second).choice.selected, [first, second]);
        assert.equal(choose('confirm').phase, 'battle');
        assert.equal(engine.handle('choice', {choiceId, action: {op: 'confirm'}}).accepted, false);
    });
}
