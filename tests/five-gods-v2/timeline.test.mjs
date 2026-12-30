// PROTOTYPE - NOT FOR PRODUCTION
// Component fixtures simulate handlers; they are not full BC gameplay acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleTimeline, EVENT_STAGES, S4_ORDER } from '../../prototypes/five-gods-v2/core/timeline.mjs';

const event = (id, changes = {}) => ({ id, time: 6, round: 0, stage: 'S4', order: [0], type: 'record', payload: null, ...changes });
const record = (entry, { state }) => state.trace.push(entry.id);
const makeTimeline = (handlers = {}) => new BattleTimeline({ state: { trace: [] }, handlers: { record, ...handlers } });
const wireCopy = (value) => JSON.parse(JSON.stringify(value));

test('different real times inside one frame execute at 5.95 then 6.05', () => {
  // Arrange
  const timeline = makeTimeline({ record: (entry, context) => context.state.trace.push([entry.id, context.timeline.now]) });
  timeline.schedule(event('later', { time: 6.05, stage: 'S0' }));
  timeline.schedule(event('earlier', { time: 5.95, stage: 'S8' }));
  // Act
  timeline.runUntil(6.1);
  // Assert
  assert.deepEqual(timeline.state.trace, [['earlier', 5.95], ['later', 6.05]]);
  assert.equal(timeline.now, 6.1);
});

test('stage and S4 terminal-contact-hit prefixes keep their fixed order', () => {
  // Arrange
  const timeline = makeTimeline();
  const entries = EVENT_STAGES.filter((stage) => stage !== 'S4').map((stage) => event(stage, { stage }));
  entries.push(event('hit', { order: [S4_ORDER.HIT] }), event('contact', { order: [S4_ORDER.CONTACT] }), event('normal-final', { order: [S4_ORDER.FINAL_SEGMENT] }));
  entries.reverse().forEach((entry) => timeline.schedule(entry));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.deepEqual(timeline.state.trace, ['S0', 'S1', 'S2', 'S3', 'normal-final', 'contact', 'hit', 'S5', 'S6', 'S7', 'S8']);
});

test('third thunder contact probe fixture empowers phoenix before its ground-hit handler', () => {
  // Arrange — fixture checks ordering, not the real phoenix or thunder implementation.
  const timeline = new BattleTimeline({ state: { empowered: false, observedAtHit: null }, handlers: {
    probe: (_, { state }) => { state.empowered = true; },
    groundHit: (_, { state }) => { state.observedAtHit = state.empowered; },
  } });
  timeline.schedule(event('thunder-3-ground', { type: 'groundHit', order: [S4_ORDER.HIT, 3] }));
  timeline.schedule(event('thunder-3-probe', { type: 'probe', order: [S4_ORDER.CONTACT, 3] }));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.equal(timeline.state.observedAtHit, true);
});

test('reordering input preserves round-stage-order-id output including numeric array prefixes', () => {
  // Arrange
  const entries = [event('z', { order: [2] }), event('b', { order: [1, 2] }), event('a', { order: [1, 2] }), event('prefix', { order: [1] }), event('new-round', { round: 1, stage: 'S0' })];
  const permutations = [entries, [...entries].reverse(), [...entries.slice(2), ...entries.slice(0, 2)]];
  // Act
  const outputs = permutations.map((list) => {
    const timeline = makeTimeline();
    list.forEach((entry) => timeline.schedule(entry));
    timeline.runUntil(6);
    return timeline.state.trace;
  });
  // Assert
  outputs.forEach((output) => assert.deepEqual(output, ['prefix', 'a', 'b', 'z', 'new-round']));
});

test('S3 handlers publish all new instances before S4 begins', () => {
  // Arrange
  const timeline = new BattleTimeline({ state: { published: [], observed: [] }, handlers: {
    publish: (entry, { state, timeline: clock }) => {
      state.published.push(entry.id);
      clock.schedule(event(`${entry.id}-hit`, { order: [S4_ORDER.HIT, entry.order[0]], type: 'hit' }));
    },
    hit: (_, { state }) => state.observed.push([...state.published]),
  } });
  timeline.schedule(event('second', { stage: 'S3', order: [1], type: 'publish' }));
  timeline.schedule(event('first', { stage: 'S3', order: [0], type: 'publish' }));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.deepEqual(timeline.state.observed, [['first', 'second'], ['first', 'second']]);
});

test('finite local children and their descendants close before the next independent event', () => {
  // Arrange
  const timeline = makeTimeline({ parent: (entry, context) => {
    record(entry, context);
    context.emitChild(event('child-b', { order: [S4_ORDER.HIT, 2], type: 'record' }));
    context.emitChild(event('child-a', { order: [S4_ORDER.HIT, 1], type: 'branch' }));
  }, branch: (entry, context) => {
    record(entry, context);
    assert.equal(entry.parentId, 'parent');
    context.emitChild(event('grandchild', { order: [S4_ORDER.HIT, 9] }));
  } });
  timeline.schedule(event('parent', { order: [S4_ORDER.HIT, 10], type: 'parent' }));
  timeline.schedule(event('independent', { order: [S4_ORDER.HIT, 11] }));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.deepEqual(timeline.state.trace, ['parent', 'child-a', 'grandchild', 'child-b', 'independent']);
  assert.equal(timeline.snapshot().consumedIds.length, 5);
});

test('S2 atomic damage fixture completes before the next command rechecks its target', () => {
  // Arrange — only the command/child sequencing component is exercised.
  const timeline = new BattleTimeline({ state: { alive: true, focusAccepted: null, damageCount: 0 }, handlers: {
    punishment: (_, context) => context.emitChild(event('instant-damage', { stage: 'S2', type: 'damage' })),
    damage: (_, { state }) => { state.alive = false; state.damageCount += 1; },
    focus: (_, { state }) => { state.focusAccepted = state.alive; },
  } });
  timeline.schedule(event('punishment-command', { stage: 'S2', order: [0], type: 'punishment' }));
  timeline.schedule(event('focus-command', { stage: 'S2', order: [1], type: 'focus' }));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.deepEqual(timeline.state, { alive: false, focusAccepted: false, damageCount: 1 });
  assert.equal(timeline.schedule(event('instant-damage', { type: 'damage' })), false);
});

test('pause inside a command preserves children and resumes without replay or offline catchup', () => {
  // Arrange
  const handlers = { record, pauseCommand: (entry, context) => {
    record(entry, context);
    context.emitChild(event('local-b', { time: 1, stage: 'S2', order: [2] }));
    context.emitChild(event('local-a', { time: 1, stage: 'S2', order: [1] }));
    context.timeline.pause();
  } };
  const timeline = makeTimeline(handlers);
  timeline.schedule(event('expire', { time: 1, stage: 'S0' }));
  timeline.schedule(event('choose-card', { time: 1, stage: 'S2', type: 'pauseCommand' }));
  timeline.schedule(event('auto', { time: 1, stage: 'S3' }));
  timeline.schedule(event('future', { time: 2 }));
  // Act
  timeline.runUntil(100);
  const saved = wireCopy(timeline.snapshot());
  const restored = BattleTimeline.restore(saved, { handlers });
  restored.runUntil(100);
  restored.resume();
  assert.equal(restored.now, 1);
  restored.runUntil(1);
  // Assert
  assert.equal(saved.now, 1);
  assert.equal(saved.position.id, 'choose-card');
  assert.deepEqual(saved.consumedIds, ['choose-card', 'expire']);
  assert.deepEqual(restored.state.trace, ['expire', 'choose-card', 'local-a', 'local-b', 'auto']);
  assert.equal(restored.pendingCount, 1);
  assert.equal(restored.schedule(event('choose-card', { time: 1, stage: 'S2' })), false);
  assert.equal(restored.schedule(event('future', { time: 2 })), false);
  assert.equal(restored.now, 1);
});

test('pause inside a child saves descendants ahead of remaining siblings', () => {
  // Arrange
  const handlers = { record, parent: (_, context) => {
    context.emitChild(event('child', { type: 'pauseChild', order: [S4_ORDER.HIT, 0] }));
    context.emitChild(event('sibling', { order: [S4_ORDER.HIT, 1] }));
  }, pauseChild: (entry, context) => {
    record(entry, context);
    context.emitChild(event('descendant', { order: [S4_ORDER.HIT, 10] }));
    context.timeline.pause();
  } };
  const timeline = makeTimeline(handlers);
  timeline.schedule(event('parent', { type: 'parent', order: [S4_ORDER.HIT, 0] }));
  timeline.schedule(event('next', { order: [S4_ORDER.HIT, 1] }));
  // Act
  timeline.runUntil(6);
  const restored = BattleTimeline.restore(wireCopy(timeline.snapshot()), { handlers });
  restored.resume();
  restored.runUntil(6);
  // Assert
  assert.deepEqual(restored.state.trace, ['child', 'descendant', 'sibling', 'next']);
  assert.equal(restored.position.id, 'next');
});

test('round plus one can reenter S1 without repeating consumed events from the old round', () => {
  // Arrange
  const timeline = makeTimeline({ nextWave: (entry, context) => {
    record(entry, context);
    context.timeline.schedule(event('new-wave', { round: 1, stage: 'S1' }));
  } });
  timeline.schedule(event('old-hit'));
  timeline.schedule(event('wave-end', { stage: 'S8', type: 'nextWave' }));
  // Act
  timeline.runUntil(6);
  timeline.runUntil(6);
  // Assert
  assert.deepEqual(timeline.state.trace, ['old-hit', 'wave-end', 'new-wave']);
  assert.equal(timeline.position.round, 1);
  assert.throws(() => timeline.schedule(event('old-round', { stage: 'S8' })), /behind/);
});

test('result lock from a hit immediately stops queued children and same-time and future events', () => {
  // Arrange
  const timeline = makeTimeline({ lethal: (entry, context) => {
    record(entry, context);
    context.emitChild(event('unresolved-child'));
    assert.equal(context.timeline.lockResult({ outcome: 'defeat', cause: entry.id }), true);
    assert.equal(context.emitChild(event('late-child')), false);
  } });
  timeline.schedule(event('wall-zero', { type: 'lethal' }));
  timeline.schedule(event('later-same-time', { stage: 'S8' }));
  timeline.schedule(event('future', { time: 7 }));
  // Act
  timeline.runUntil(10);
  const restored = BattleTimeline.restore(wireCopy(timeline.snapshot()), { handlers: { record } });
  restored.resume();
  restored.runUntil(10);
  // Assert
  assert.deepEqual(restored.state.trace, ['wall-zero']);
  assert.equal(restored.now, 6);
  assert.equal(restored.pendingCount, 3);
  assert.deepEqual(restored.result, { outcome: 'defeat', cause: 'wall-zero' });
  assert.equal(restored.lockResult({ outcome: 'victory' }), false);
  assert.equal(restored.schedule(event('forbidden', { time: 20 })), false);
});

test('result lock in a local child also stops its next sibling', () => {
  // Arrange
  const timeline = makeTimeline({ parent: (_, context) => {
    context.emitChild(event('lethal-child', { order: [S4_ORDER.HIT, 0], type: 'lock' }));
    context.emitChild(event('sibling', { order: [S4_ORDER.HIT, 1] }));
  }, lock: (entry, context) => { record(entry, context); context.timeline.lockResult('defeat'); } });
  timeline.schedule(event('parent', { type: 'parent', order: [S4_ORDER.HIT, 0] }));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.deepEqual(timeline.state.trace, ['lethal-child']);
  assert.equal(timeline.pendingCount, 1);
});

test('known IDs deduplicate both pending and consumed events across JSON restore', () => {
  // Arrange
  const timeline = makeTimeline();
  assert.equal(timeline.schedule(event('one')), true);
  assert.equal(timeline.schedule(event('one')), false);
  // Act
  timeline.runUntil(6);
  const restored = BattleTimeline.restore(wireCopy(timeline.snapshot()), { handlers: { record } });
  const accepted = restored.schedule(event('one', { time: 20 }));
  restored.runUntil(20);
  // Assert
  assert.equal(accepted, false);
  assert.deepEqual(restored.state.trace, ['one']);
});

test('backward time stage round and stable-key scheduling are rejected', () => {
  // Arrange
  const timeline = makeTimeline();
  timeline.schedule(event('cursor', { stage: 'S3', order: [3] }));
  timeline.runUntil(6);
  // Act / Assert
  for (const entry of [event('past', { time: 5 }), event('early-stage', { stage: 'S2' }), event('early-key', { stage: 'S3', order: [2] })]) {
    assert.throws(() => timeline.schedule(entry), /behind/);
  }
  assert.throws(() => timeline.runUntil(5), /backwards/);
  assert.equal(timeline.schedule(event('next-round', { round: 1, stage: 'S0' })), true);
});

test('local children cannot reenter earlier stages or use a different round or time', () => {
  // Arrange
  const timeline = makeTimeline({ check: (_, context) => {
    for (const changes of [{ stage: 'S3' }, { round: 1 }, { time: 7 }]) {
      assert.throws(() => context.emitChild(event('invalid', changes)), /parent time/);
    }
    assert.equal(context.emitChild(event('valid')), true);
    assert.equal(context.emitChild(event('valid')), false);
  } });
  timeline.schedule(event('parent', { type: 'check' }));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.deepEqual(timeline.state.trace, ['valid']);
});

test('malformed event coordinates and non-JSON payloads are rejected before admission', () => {
  // Arrange
  const timeline = makeTimeline();
  const cycle = {}; cycle.self = cycle;
  const invalid = [{ time: -1 }, { time: NaN }, { time: Infinity }, { round: -1 }, { round: 1.2 }, { round: Number.MAX_SAFE_INTEGER + 1 }, { stage: 'S9' }, { stage: 4 }, { order: null }, { order: [NaN] }, { order: Array(1) }, { id: '' }, { type: '' }, { payload: { method() {} } }, { payload: cycle }];
  // Act / Assert
  invalid.forEach((changes, index) => assert.throws(() => timeline.schedule(event('invalid', changes)), undefined, `invalid input ${index}`));
  assert.equal(timeline.pendingCount, 0);
  assert.throws(() => new BattleTimeline({ startTime: -1 }), /startTime/);
  assert.throws(() => timeline.runUntil(NaN), /targetTime/);
});

test('snapshots retain only JSON data and detach caller data from immutable event inputs', () => {
  // Arrange
  const payload = { amount: 2 };
  const timeline = makeTimeline({ inspect: (entry, context) => {
    assert.throws(() => { entry.order[0] = 99; }, TypeError);
    assert.throws(() => { entry.payload.amount = 99; }, TypeError);
    context.state.trace.push(entry.payload.amount);
  } });
  timeline.schedule(event('read', { type: 'inspect', payload }));
  payload.amount = 20;
  // Act
  timeline.runUntil(6);
  const saved = wireCopy(timeline.snapshot());
  saved.state.trace.push('outside');
  // Assert
  assert.deepEqual(timeline.state.trace, [2]);
  assert.equal(JSON.stringify(saved).includes('inspect:'), false);
  timeline.state.bad = () => {};
  assert.throws(() => timeline.snapshot(), /JSON/);
});

test('invalid restore ledgers and queues fail instead of silently replaying or discarding work', () => {
  // Arrange
  const timeline = makeTimeline();
  timeline.schedule(event('done'));
  timeline.schedule(event('queued', { time: 7 }));
  timeline.runUntil(6);
  const saved = timeline.snapshot();
  const corruptions = [
    (copy) => copy.knownIds.push('done'),
    (copy) => { copy.knownIds = ['queued']; },
    (copy) => copy.consumedIds.push('queued'),
    (copy) => { copy.pending[0].time = 5; },
    (copy) => copy.knownIds.push('orphan'),
    (copy) => { copy.local = [{ ...copy.pending[0], parentId: 'absent' }]; copy.pending = []; },
  ];
  // Act / Assert
  corruptions.forEach((corrupt) => {
    const copy = wireCopy(saved);
    corrupt(copy);
    assert.throws(() => BattleTimeline.restore(copy, { handlers: { record } }));
  });
});

test('a handler failure pauses after consumption and never replays partially committed state', () => {
  // Arrange
  const handlers = { record, fail: (entry, context) => { record(entry, context); throw new Error('fixture failure'); } };
  const timeline = makeTimeline(handlers);
  timeline.schedule(event('failed', { type: 'fail' }));
  timeline.schedule(event('next', { order: [1] }));
  // Act
  assert.throws(() => timeline.runUntil(6), /fixture failure/);
  const restored = BattleTimeline.restore(wireCopy(timeline.snapshot()), { handlers });
  restored.resume();
  restored.runUntil(6);
  // Assert
  assert.deepEqual(restored.state.trace, ['failed', 'next']);
  assert.equal(restored.snapshot().consumedIds.length, 2);
});

test('a missing handler leaves the event unconsumed and execution cannot reenter a callback', () => {
  // Arrange
  const timeline = makeTimeline({ reenter: (_, context) => assert.throws(() => context.timeline.runUntil(6), /reentered/) });
  timeline.schedule(event('reentrant', { type: 'reenter' }));
  timeline.schedule(event('missing', { order: [1], type: 'missing' }));
  // Act
  assert.throws(() => timeline.runUntil(6), /Missing handler/);
  // Assert
  assert.deepEqual(timeline.snapshot().consumedIds, ['reentrant']);
  assert.equal(timeline.pendingCount, 1);
});

test('escaped child emitters cannot attach new effects to a later unrelated parent', () => {
  // Arrange
  let escaped;
  const timeline = makeTimeline({ capture: (_, context) => { escaped = context.emitChild; }, later: () => {
    assert.throws(() => escaped(event('wrong-parent')), /parent handler/);
  } });
  timeline.schedule(event('original', { type: 'capture' }));
  timeline.schedule(event('unrelated', { order: [1], type: 'later' }));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.equal(timeline.pendingCount, 0);
  assert.deepEqual(timeline.state.trace, []);
});

test('restore refuses a missing consumed cursor and a child whose parent has not executed', () => {
  // Arrange
  const timeline = makeTimeline({ pause: (entry, context) => {
    record(entry, context);
    context.emitChild(event('child'));
    context.timeline.pause();
  } });
  timeline.schedule(event('parent', { type: 'pause' }));
  timeline.schedule(event('not-yet-parent', { order: [1] }));
  timeline.runUntil(6);
  const saved = timeline.snapshot();
  const noCursor = wireCopy(saved);
  noCursor.position = null;
  noCursor.local = [];
  noCursor.knownIds = noCursor.knownIds.filter((id) => id !== 'child');
  const unexecutedParent = wireCopy(saved);
  unexecutedParent.local[0].parentId = 'not-yet-parent';
  // Act
  const rejected = [noCursor, unexecutedParent].map((copy) => {
    try { BattleTimeline.restore(copy); return false; }
    catch { return true; }
  });
  // Assert
  assert.deepEqual(rejected, [true, true]);
});

test('asynchronous handlers and mid-handler snapshots are rejected explicitly', () => {
  // Arrange
  const timeline = makeTimeline({ asyncHandler: (_, context) => {
    assert.throws(() => context.timeline.snapshot(), /handler has returned/);
    return Promise.resolve();
  } });
  timeline.schedule(event('async', { type: 'asyncHandler' }));
  // Act
  assert.throws(() => timeline.runUntil(6), /synchronous/);
  // Assert
  assert.equal(timeline.paused, true);
  assert.deepEqual(timeline.snapshot().consumedIds, ['async']);
});

test('S4 hit children keep their parent segment and cannot rescan contact or final segments', () => {
  // Arrange
  const timeline = makeTimeline({ chain: (entry, context) => {
    record(entry, context);
    assert.throws(() => context.emitChild(event('rescan-contact', { order: [S4_ORDER.CONTACT] })), /S4.*segment/);
    assert.throws(() => context.emitChild(event('rescan-final', { order: [S4_ORDER.FINAL_SEGMENT] })), /S4.*segment/);
    context.emitChild(event('local-hit', { order: [S4_ORDER.HIT, 0] }));
  } });
  timeline.schedule(event('original-hit', { type: 'chain', order: [S4_ORDER.HIT, 10] }));
  timeline.schedule(event('next-hit', { order: [S4_ORDER.HIT, 11] }));
  // Act
  timeline.runUntil(6);
  // Assert
  assert.deepEqual(timeline.state.trace, ['original-hit', 'local-hit', 'next-hit']);
});

test('restored local S4 children cannot be forged into earlier contact or final segments', () => {
  // Arrange
  const timeline = makeTimeline({ pause: (_, context) => {
    context.emitChild(event('child', { order: [S4_ORDER.HIT, 0] }));
    context.timeline.pause();
  } });
  timeline.schedule(event('parent-hit', { type: 'pause', order: [S4_ORDER.HIT, 10] }));
  timeline.runUntil(6);
  const saved = timeline.snapshot();
  // Act / Assert
  for (const prefix of [S4_ORDER.CONTACT, S4_ORDER.FINAL_SEGMENT]) {
    const forged = wireCopy(saved);
    forged.local[0].order[0] = prefix;
    assert.throws(() => BattleTimeline.restore(forged), /S4.*segment/);
  }
});
