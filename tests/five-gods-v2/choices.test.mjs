// PROTOTYPE - NOT FOR PRODUCTION
// H1 state fixtures only: no platform proof, skill damage execution, or UI acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import cardData from '../../prototypes/five-gods-v2/data/cards.json' with { type: 'json' };
import runConfig from '../../prototypes/five-gods-v2/data/run_config.json' with { type: 'json' };
import { ChoiceQueue } from '../../prototypes/five-gods-v2/core/choices.mjs';
import { SeededRng } from '../../prototypes/five-gods-v2/core/rng.mjs';

const TYPES = ['wind', 'thunder', 'water', 'fire', 'ice'];
const weights = (cards = cardData.cards) => Object.fromEntries(cards.map((card) => [card.id, 1]));
const wire = (value) => JSON.parse(JSON.stringify(value));
const candidateIds = (view) => view.choice.candidates.map((card) => card.id);
const constantRng = (value = 0) => ({ calls: 0, next() { this.calls += 1; return value; } });
const make = (options = {}) => new ChoiceQueue({ cards: cardData, rng: constantRng(), weights: weights(), ...options });
const grant = (queue, choice, kind, receiptId = `${choice.id}:${kind}`) => queue.grantEntitlement({ choiceId: choice.id, kind, receiptId });
const openOne = (queue, types = TYPES) => { queue.syncEarned(1); return queue.open({ unitTypes: types }); };

test('catalogue has twelve god-specific normals, one team card and ten core growth steps', () => {
  // Arrange
  const normal = cardData.cards.filter((card) => card.kind === 'normal');
  const core = cardData.cards.filter((card) => card.kind === 'core');
  // Act / Assert
  assert.equal(normal.filter(card => TYPES.includes(card.unit_type)).length, 12);
  assert.deepEqual(normal.filter(card => card.unit_type === 'team'), [
    {id:'team_critical', unit_type:'team', kind:'normal', level:1, name:'会心', requires:[]}
  ]);
  assert.equal(core.length, 10);
  assert.equal(new Set(cardData.cards.map((card) => card.id)).size, 23);
  assert.deepEqual(normal.filter((card) => card.requires.length).map(({ id, requires }) => ({ id, requires })), [{ id: 'thunder_7', requires: ['thunder_5'] }]);
  TYPES.forEach((type) => assert.deepEqual(core.filter((card) => card.unit_type === type).map((card) => card.level).sort(), [1, 2]));
});

test('one equally weighted team card joins every nonempty lineup and never counts as a god', () => {
  assert.deepEqual(runConfig.choice_weights, weights());
  for (let mask = 0; mask < 2 ** TYPES.length; mask++) {
    const types = TYPES.filter((_, i) => mask & (1 << i));
    const queue = make({weights:runConfig.choice_weights});
    const opened = openOne(queue, [...types, ...types]);
    const eligible = queue.snapshot().entries[0].eligibleIds;
    assert.equal(eligible.filter(id => id === 'team_critical').length, types.length ? 1 : 0);
    assert.equal(opened.choice.candidates.length, Math.min(3, eligible.length));
    if (types.length === TYPES.length) assert.equal(eligible.length, 17);
  }
  assert.throws(() => openOne(make(), ['team']), /known god/);
  const badCore = {...cardData.cards.find(card => card.id === 'team_critical'), kind:'core'};
  assert.throws(() => make({cards:[badCore]}), /unit_type/);
});

test('team critical takes effect only on confirmation and remains acquired once after restore and lineup changes', () => {
  const queue = make();
  queue.syncEarned(2);
  queue.open({unitTypes:['water']});
  assert.equal(queue.toggleSelect('team_critical').accepted, true);
  queue.defer();
  assert.equal(queue.progression.normal.team_critical, false);
  const resumed = ChoiceQueue.restore(wire(queue.snapshot()), {cards:cardData, rng:constantRng()});
  assert.deepEqual(resumed.open({unitTypes:['water','wind']}).choice.selected, ['team_critical']);
  assert.deepEqual(resumed.confirm().applied, ['team_critical']);
  assert.equal(resumed.confirm().accepted, false);
  const next = ChoiceQueue.restore(wire(resumed.snapshot()), {cards:cardData, rng:constantRng()});
  next.open({unitTypes:TYPES});
  assert.equal(next.progression.normal.team_critical, true);
  assert.deepEqual(next.progression.acquired, ['team_critical']);
  assert.equal(next.snapshot().entries[0].eligibleIds.includes('team_critical'), false);
  assert.equal(next.toggleSelect('team_critical').reason, 'card_not_current');
  assert.equal(make().progression.normal.team_critical, false);
});

test('earning opportunities creates a FIFO ledger without opening or drawing any candidates', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  // Act
  assert.equal(queue.syncEarned(3).added, 3);
  assert.equal(queue.syncEarned(3).added, 0);
  assert.equal(queue.syncEarned(1).added, 0);
  // Assert
  assert.equal(queue.pendingCount, 3);
  assert.equal(queue.isOpen, false);
  assert.equal(rng.calls, 0);
  assert.deepEqual(queue.snapshot().entries.map((entry) => [entry.id, entry.generated, entry.slots.length]), [['choice-1', false, 0], ['choice-2', false, 0], ['choice-3', false, 0]]);
});

test('first manual opening uses current types with distinct candidate cards and no summon preference weighting', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  queue.syncEarned(2);
  // Act
  const opened = queue.open({ unitTypes: ['fire', 'fire'] });
  // Assert
  assert.equal(opened.accepted, true);
  assert.equal(queue.isOpen, true);
  assert.equal(opened.choice.candidates.length, 3);
  assert.equal(new Set(candidateIds(opened)).size, 3);
  assert.ok(opened.choice.candidates.every((card) => card.unit_type === 'fire'));
  assert.equal(rng.calls, 3);
  assert.equal(queue.snapshot().entries[1].generated, false);
  assert.equal(queue.open({ unitTypes: TYPES }).reason, 'already_open');
});

test('defer and reopen preserve current candidates selections locks and acquired local entitlements without RNG', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  const first = openOne(queue).choice;
  queue.toggleSelect(first.candidates[0].id);
  queue.toggleLock(first.candidates[0].id);
  grant(queue, first, 'upgrade');
  queue.toggleSelect(first.candidates[1].id);
  const before = queue.snapshot();
  const calls = rng.calls;
  // Act
  queue.defer();
  queue.syncEarned(3);
  const reopened = queue.open({ unitTypes: TYPES }).choice;
  // Assert
  assert.deepEqual(reopened.candidates.map((card) => card.id), before.entries[0].slots.filter(Boolean));
  assert.deepEqual(reopened.selected, before.entries[0].selected);
  assert.deepEqual(reopened.locked, before.entries[0].locked);
  assert.equal(reopened.double_entitled, true);
  assert.equal(reopened.refresh_entitled, true);
  assert.equal(queue.pendingCount, 3);
  assert.equal(rng.calls, calls);
});

test('zero candidates preserve the head and later opportunities and only fill when a type really becomes available', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  queue.syncEarned(2);
  const empty = queue.open({ unitTypes: [] });
  // Act
  assert.equal(queue.confirm().reason, 'selection_required');
  queue.defer();
  const emptyAgain = queue.open({ unitTypes: [] });
  queue.defer();
  const filled = queue.open({ unitTypes: ['water'] });
  // Assert
  assert.equal(empty.reason, 'no_candidates');
  assert.equal(emptyAgain.reason, 'no_candidates');
  assert.equal(filled.choice.id, empty.choice.id);
  assert.deepEqual(candidateIds(filled), ['team_critical', 'water_core_1']);
  assert.equal(queue.pendingCount, 2);
  assert.equal(rng.calls, 2);
  assert.equal(queue.snapshot().entries[1].generated, false);
});

test('one or two genuine legal candidates are displayed and existing cards are kept while filling real new slots', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  const initial = openOne(queue, ['water']).choice;
  queue.toggleSelect('water_core_1');
  queue.toggleLock('water_core_1');
  // Act
  queue.defer();
  const expanded = queue.open({ unitTypes: ['water', 'wind'] }).choice;
  // Assert
  assert.equal(initial.candidates.length, 2);
  assert.equal(expanded.candidates.length, 3);
  assert.deepEqual(expanded.candidates.slice(0,2), initial.candidates);
  assert.deepEqual(expanded.selected, ['water_core_1']);
  assert.deepEqual(expanded.locked, ['water_core_1']);
  assert.equal(rng.calls, 3);
});

test('core learning and its single upgrade happen in different completed opportunities and share one type-level record', () => {
  // Arrange
  const queue = make();
  queue.syncEarned(3);
  const first = queue.open({ unitTypes: ['water'] });
  // Act
  queue.toggleSelect('water_core_1');
  const learned = queue.confirm();
  const second = queue.open({ unitTypes: ['water', 'water'] });
  queue.toggleSelect('water_core_2');
  const upgraded = queue.confirm();
  const third = queue.open({ unitTypes: ['water'] });
  // Assert
  assert.deepEqual(candidateIds(first), ['team_critical', 'water_core_1']);
  assert.deepEqual(learned.applied, ['water_core_1']);
  assert.deepEqual(candidateIds(second), ['team_critical', 'water_core_2']);
  assert.deepEqual(upgraded.applied, ['water_core_2']);
  assert.deepEqual(candidateIds(third), ['team_critical']);
  assert.equal(queue.progression.core.water, 2);
  assert.equal(queue.progression.acquired.length, 2);
});

test('thunder seven stays absent while five is merely selected and appears only after confirming five in a prior group', () => {
  // Arrange
  const queue = make();
  queue.syncEarned(2);
  const first = queue.open({ unitTypes: ['thunder'] });
  // Act
  queue.toggleSelect('thunder_5');
  queue.defer();
  const reopened = queue.open({ unitTypes: ['thunder'] });
  const chosen = queue.confirm();
  const next = queue.open({ unitTypes: ['thunder'] });
  // Assert
  assert.equal(candidateIds(first).includes('thunder_7'), false);
  assert.deepEqual(candidateIds(reopened), candidateIds(first));
  assert.deepEqual(chosen.applied, ['thunder_5']);
  assert.equal(candidateIds(next).includes('thunder_7'), true);
  assert.equal(candidateIds(next).includes('thunder_5'), false);
});

test('growth is committed once for the type and later same-type units or merges do not mint new cards', () => {
  // Arrange
  const queue = make();
  queue.syncEarned(2);
  const initial = queue.open({ unitTypes: ['fire'] });
  queue.toggleSelect('fire_attack');
  queue.confirm();
  const growth = queue.progression;
  // Act
  const later = queue.open({ unitTypes: ['fire', 'fire', 'fire'] });
  // Assert
  assert.equal(candidateIds(initial).includes('fire_attack'), true);
  assert.equal(candidateIds(later).includes('fire_attack'), false);
  assert.equal(growth.normal.fire_attack, true);
  assert.equal(growth.acquired.filter((id) => id === 'fire_attack').length, 1);
  assert.deepEqual(queue.progression, growth);
});

test('confirm closes only one opportunity and never opens or generates the next group', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  queue.syncEarned(2);
  const head = queue.open({ unitTypes: ['fire'] }).choice;
  queue.toggleSelect(head.candidates[0].id);
  // Act
  const result = queue.confirm();
  const repeated = queue.confirm();
  // Assert
  assert.equal(result.accepted, true);
  assert.equal(result.pendingCount, 1);
  assert.equal(repeated.reason, 'not_open');
  assert.equal(queue.isOpen, false);
  assert.equal(queue.snapshot().entries[0].generated, false);
  assert.equal(rng.calls, 3);
});

test('base choice selects one while a local upgrade permits two submitted atomically', () => {
  // Arrange
  const queue = make();
  const choice = openOne(queue).choice;
  queue.toggleSelect(choice.candidates[0].id);
  // Act
  const noGrant = queue.toggleSelect(choice.candidates[1].id);
  const granted = grant(queue, choice, 'upgrade');
  assert.deepEqual(queue.snapshot().entries[0].selected,[choice.candidates[0].id]);
  assert.deepEqual(queue.progression.acquired,[]);
  queue.toggleSelect(choice.candidates[1].id);
  const tooMany = queue.toggleSelect(choice.candidates[2].id);
  const confirmed = queue.confirm();
  // Assert
  assert.equal(noGrant.reason, 'double_not_entitled');
  assert.equal(granted.adapter, 'local');
  assert.equal(tooMany.reason, 'selection_limit');
  assert.equal(confirmed.applied.length, 2);
  assert.equal(queue.progression.acquired.length, 2);
});

test('insufficient candidates and unavailable refresh entry grant no receipt no entitlement and consume no RNG', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  queue.syncEarned(2);
  queue.open({unitTypes:['water']});
  queue.toggleSelect('team_critical');
  assert.equal(queue.confirm().accepted, true);
  const calls = rng.calls;
  const choice = queue.open({unitTypes:['water']}).choice;
  queue.toggleLock('water_core_1');
  const before = queue.snapshot();
  // Act
  const upgrade = grant(queue, choice, 'upgrade');
  const refreshing = queue.refresh();
  // Assert
  assert.equal(upgrade.reason, 'insufficient_candidates');
  assert.equal(before.entries[0].refreshReason, 'no_replaceable_slot');
  assert.equal(refreshing.reason, 'refresh_not_entitled');
  assert.deepEqual(queue.snapshot(), before);
  assert.equal(rng.calls - calls, 1);
});

for (const lockedCount of [1, 2]) {
  test(`locking ${lockedCount} preserves exact positions while each refresh replaces all other current cards`, () => {
    // Arrange
    const rng = constantRng();
    const queue = make({ rng });
    const choice = openOne(queue).choice;
    grant(queue, choice, 'upgrade');
    queue.toggleSelect(choice.candidates[0].id);
    queue.toggleSelect(choice.candidates[2].id);
    const locked = choice.candidates.slice(0, lockedCount);
    locked.forEach((card) => queue.toggleLock(card.id));
    // Act
    const refreshed = queue.refresh();
    const repeat = queue.refresh();
    // Assert
    assert.equal(refreshed.accepted, true);
    const nextIds = candidateIds(refreshed);
    locked.forEach((card) => {
      assert.equal(nextIds[card.slot_index], card.id);
      assert.equal(refreshed.choice.candidates.find((entry) => entry.id === card.id).slot_index, card.slot_index);
    });
    choice.candidates.slice(lockedCount).forEach((card) => assert.equal(nextIds.includes(card.id), false));
    assert.deepEqual(refreshed.choice.selected, [choice.candidates[0].id]);
    assert.equal(rng.calls, 3 + 2 * (3 - lockedCount));
    assert.equal(repeat.accepted, true);
    assert.deepEqual(candidateIds(repeat).slice(0,lockedCount),nextIds.slice(0,lockedCount));
    assert.ok(candidateIds(repeat).slice(lockedCount).every(id => !nextIds.includes(id)));
  });
}

test('short replacement pool changes only available replacements and keeps other valid candidates on reopening', () => {
  // Thunder plus the team card offer four initial legal cards, leaving one replacement.
  const rng = constantRng();
  const queue = make({ rng });
  const first = openOne(queue, ['thunder']).choice;
  queue.toggleLock(first.candidates[2].id);
  grant(queue, first, 'upgrade');
  // Act
  const refreshed = queue.refresh();
  queue.defer();
  const reopened = queue.open({ unitTypes: ['thunder'] });
  // Assert
  assert.equal(refreshed.accepted, true);
  assert.equal(refreshed.choice.candidates.length, 3);
  assert.notEqual(refreshed.choice.candidates[0].id, first.candidates[0].id);
  assert.equal(refreshed.choice.candidates[1].id, first.candidates[1].id);
  assert.equal(refreshed.choice.candidates.find((card) => card.id === first.candidates[2].id).slot_index, 2);
  assert.deepEqual(queue.snapshot().entries[0].retiredIds, [first.candidates[0].id]);
  assert.deepEqual(reopened.choice, refreshed.choice);
  assert.equal(rng.calls, 4);
});

test('a later genuine type addition cannot reroll retained full candidates after a short-pool refresh', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({rng});
  const first = openOne(queue, ['thunder']).choice;
  queue.toggleLock(first.candidates[2].id);
  grant(queue, first, 'upgrade');
  const refreshed = queue.refresh();
  const retired = queue.snapshot().entries[0].retiredIds;
  const calls = rng.calls;
  // Act
  queue.defer();
  const reopened = queue.open({ unitTypes: ['thunder', 'water'] });
  // Assert
  assert.equal(reopened.choice.candidates.length, 3);
  assert.deepEqual(reopened.choice, refreshed.choice);
  assert.equal(rng.calls, calls);
  assert.ok(retired.every((id) => !candidateIds(reopened).includes(id)));
});

test('a single upgrade allows repeated full rotations after unlocking every candidate', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  const choice = openOne(queue).choice;
  const lockedId = choice.candidates[0].id;
  queue.toggleLock(lockedId);
  grant(queue, choice, 'upgrade');
  queue.toggleLock(lockedId);
  const calls = rng.calls;
  // Act
  const result = queue.refresh();
  // Assert
  assert.equal(result.accepted, true);
  assert.deepEqual(result.choice.locked, []);
  assert.equal(result.choice.refresh_used, true);
  assert.ok(candidateIds(result).every(id => !choice.candidates.some(card => card.id === id)));
  assert.equal(rng.calls, calls + 3);
  assert.equal(queue.refresh().choice.refresh_count, 2);
  assert.equal(rng.calls, calls + 6);
  assert.equal(queue.snapshot().receipts.length,1);
});

test('receipt IDs are globally unique across completed groups and late grants cannot target the next group', () => {
  // Arrange
  const queue = make();
  queue.syncEarned(2);
  const first = queue.open({ unitTypes: TYPES }).choice;
  const receipt = 'local:receipt-1';
  grant(queue, first, 'upgrade', receipt);
  first.candidates.slice(0, 2).forEach((card) => queue.toggleSelect(card.id));
  queue.confirm();
  const second = queue.open({ unitTypes: TYPES }).choice;
  const before = queue.snapshot();
  // Act
  const repeated = grant(queue, second, 'upgrade', receipt);
  const stale = grant(queue, first, 'upgrade', 'new-but-stale');
  // Assert
  assert.equal(repeated.reason, 'duplicate_receipt');
  assert.equal(stale.reason, 'choice_mismatch');
  assert.deepEqual(queue.snapshot(), before);
  assert.throws(() => queue.grantEntitlement({ receiptId: 'unbound', kind: 'upgrade' }), /choiceId/);
});

test('loss of all types reports every invalid card but preserves the head upgrade until the lineup recovers', () => {
  // Arrange
  const queue = make();
  const first = openOne(queue).choice;
  grant(queue, first, 'upgrade');
  queue.toggleLock(first.candidates[0].id);
  first.candidates.slice(0, 2).forEach((card) => queue.toggleSelect(card.id));
  queue.defer();
  const before = queue.snapshot();
  // Act
  const invalid = queue.open({ unitTypes: [] });
  // Assert
  assert.equal(invalid.reason, 'no_candidates');
  assert.equal(queue.isOpen, true);
  assert.deepEqual(invalid.invalid,before.entries[0].slots);
  assert.deepEqual(invalid.choice.locked,[]);
  assert.deepEqual(invalid.choice.selected,[]);
  assert.equal(invalid.choice.double_entitled, true);
  assert.equal(queue.confirm().reason,'selection_required');
  queue.defer();
  const recovered = queue.open({unitTypes:TYPES});
  assert.equal(recovered.choice.id,first.id);
  assert.equal(recovered.choice.refresh_entitled,true);
  assert.ok(queue.refresh().accepted);
});

test('all twenty-three growth acquisitions can complete once while every remaining zero-card opportunity stays queued', () => {
  // Arrange
  const queue = make();
  queue.syncEarned(25);
  const acquired = [];
  // Act
  for (let index = 0; index < 23; index += 1) {
    const opened = queue.open({ unitTypes: TYPES });
    assert.ok(opened.choice.candidates.length > 0);
    const card = opened.choice.candidates[0];
    queue.toggleSelect(card.id);
    acquired.push(...queue.confirm().applied);
  }
  const empty = queue.open({ unitTypes: TYPES });
  // Assert
  assert.equal(new Set(acquired).size, 23);
  assert.equal(empty.reason, 'no_candidates');
  assert.equal(queue.pendingCount, 2);
  TYPES.forEach((type) => assert.equal(queue.progression.core[type], 2));
  assert.ok(Object.values(queue.progression.normal).every(Boolean));
});

test('seeded choice RNG and mid-choice JSON restore reproduce selection refresh and following group exactly', () => {
  // Arrange
  const rng = new SeededRng({ seed: 401 });
  const queue = make({ rng });
  queue.syncEarned(3);
  const choice = queue.open({ unitTypes: TYPES }).choice;
  queue.toggleLock(choice.candidates[0].id);
  grant(queue, choice, 'upgrade');
  const savedQueue = wire(queue.snapshot());
  const savedRng = wire(rng.snapshot());
  const restoredRng = SeededRng.restore(savedRng);
  const restored = ChoiceQueue.restore(savedQueue, { cards: cardData, rng: restoredRng });
  const finish = (instance) => {
    const next = instance.refresh();
    next.choice.candidates.slice(0, 2).forEach((card) => instance.toggleSelect(card.id));
    instance.confirm();
    instance.open({ unitTypes: TYPES });
    return instance.snapshot();
  };
  // Act
  const direct = finish(queue);
  const resumed = finish(restored);
  // Assert
  assert.deepEqual(resumed, direct);
  assert.deepEqual(restoredRng.snapshot(), rng.snapshot());
  assert.equal(Object.hasOwn(savedQueue, 'rng'), false);
  assert.deepEqual(savedQueue, ChoiceQueue.restore(savedQueue, { cards: cardData, rng: SeededRng.restore(savedRng) }).snapshot());
});

test('candidate card weights are explicit and sampling ignores source catalogue permutation', () => {
  // Arrange
  const first = make({ rng: new SeededRng({ seed: 8 }) });
  const second = make({ cards: { ...cardData, cards: [...cardData.cards].reverse() }, rng: new SeededRng({ seed: 8 }) });
  // Act
  const firstChoice = openOne(first);
  const secondChoice = openOne(second);
  // Assert
  assert.deepEqual(firstChoice, secondChoice);
  assert.throws(() => new ChoiceQueue({ cards: cardData, rng: constantRng() }), /weights/);
  assert.throws(() => make({ weights: { ...weights(), wind_enlarge: 0 } }), /positive weight/);
});

test('returned growth and candidate views cannot mutate the queue and invalid requests leave state intact', () => {
  // Arrange
  const queue = make();
  const opened = openOne(queue);
  const before = queue.snapshot();
  // Act
  opened.choice.candidates[0].name = 'changed outside';
  opened.choice.selected.push('outside');
  queue.progression.core.water = 2;
  assert.equal(queue.toggleSelect('absent').reason, 'card_not_current');
  assert.equal(queue.toggleLock('absent').reason, 'card_not_current');
  assert.equal(queue.confirm().reason, 'selection_required');
  // Assert
  assert.deepEqual(queue.snapshot(), before);
  assert.throws(() => queue.syncEarned(-1), /nonnegative/);
  assert.throws(() => make({ rng: {} }), /rng/);
});

test('same-build restore rejects inconsistent catalogue progression and pre-generated future groups', () => {
  // Arrange
  const queue = make();
  queue.syncEarned(2);
  queue.open({ unitTypes: TYPES });
  const saved = queue.snapshot();
  const invalidCases = [
    (copy) => { copy.catalogue = 'wrong'; },
    (copy) => { copy.entries[1] = { ...copy.entries[0], id: 'choice-2' }; },
    (copy) => { copy.acquired = ['thunder_7']; },
    (copy) => { copy.entries[0].selected = ['absent']; },
    (copy) => { copy.receipts = ['dup', 'dup']; },
  ];
  // Act / Assert
  invalidCases.forEach((mutate) => {
    const corrupted = wire(saved);
    mutate(corrupted);
    assert.throws(() => ChoiceQueue.restore(corrupted, { cards: cardData, rng: constantRng() }));
  });
});

test('an actual two-card pool preserves an acquired double right and both selections across defer and restore', () => {
  // Arrange — fixture exposes only wind and water learning steps, no invented filler.
  const cards = cardData.cards.filter((card) => card.id === 'wind_core_1' || card.id === 'water_core_1');
  const rng = constantRng();
  const queue = make({ cards, weights: weights(cards), rng });
  const choice = openOne(queue, ['wind', 'water']).choice;
  assert.equal(choice.candidates.length, 2);
  assert.equal(grant(queue, choice, 'upgrade').accepted, true);
  queue.toggleSelect('wind_core_1');
  assert.deepEqual(queue.snapshot().entries[0].selected,['wind_core_1']);
  // Act
  queue.defer();
  const restored = ChoiceQueue.restore(wire(queue.snapshot()), { cards, rng });
  restored.open({ unitTypes: ['wind', 'water'] });
  restored.toggleSelect('water_core_1');
  const confirmed = restored.confirm();
  // Assert
  assert.equal(confirmed.accepted, true);
  assert.deepEqual(confirmed.applied, ['wind_core_1', 'water_core_1']);
  assert.deepEqual(restored.progression.core, { wind: 1, thunder: 0, water: 1, fire: 0, ice: 0 });
});

test('a three-card pool with no external card can unlock two picks and refuses refresh without consuming RNG', () => {
  // Arrange
  const rng = constantRng();
  const queue = make({ rng });
  queue.syncEarned(2);
  queue.open({unitTypes:['thunder']});
  queue.toggleSelect('team_critical');
  assert.equal(queue.confirm().accepted, true);
  const calls = rng.calls;
  const choice = queue.open({unitTypes:['thunder']}).choice;
  queue.toggleLock(choice.candidates[0].id);
  assert.equal(choice.refresh_reason, 'no_legal_replacements');
  assert.ok(grant(queue, choice, 'upgrade').accepted);
  const before = queue.snapshot();
  // Act
  const result = queue.refresh();
  // Assert
  assert.equal(result.reason, 'no_legal_replacements');
  assert.deepEqual(queue.snapshot(), before);
  assert.equal(rng.calls - calls, 3);
});

test('a rotation never excludes its offscreen candidates from the next opportunity', () => {
  // Arrange
  const queue = make();
  queue.syncEarned(2);
  const choice = queue.open({ unitTypes: ['wind'] }).choice;
  queue.toggleLock(choice.candidates[2].id);
  grant(queue, choice, 'upgrade');
  const refreshed = queue.refresh();
  const retired = queue.snapshot().entries[0].retiredIds;
  queue.toggleSelect(refreshed.choice.candidates[0].id);
  queue.confirm();
  // Act
  const next = queue.open({ unitTypes: ['wind'] });
  // Assert
  assert.ok(retired.some((id) => candidateIds(next).includes(id)));
  assert.equal(next.choice.refresh_used, false);
  assert.equal(next.choice.refresh_entitled, false);
  assert.equal(next.choice.double_entitled, false);
});

test('weighted candidate sampling uses external per-card mass rather than equal god buckets', () => {
  // Arrange — sorted pool water then wind; 0.2 passes water's 1/(1+9) mass into wind.
  const cards = cardData.cards.filter((card) => ['water_core_1', 'wind_core_1'].includes(card.id));
  const queue = make({ cards, weights: { water_core_1: 1, wind_core_1: 9 }, rng: constantRng(0.2) });
  // Act
  const choice = openOne(queue, ['water', 'wind']).choice;
  // Assert
  assert.equal(choice.candidates[0].id, 'wind_core_1');
  assert.deepEqual(new Set(choice.candidates.map((card) => card.id)), new Set(['water_core_1', 'wind_core_1']));
});

test('null stale or unknown card IDs cannot be toggled and global receipts cannot switch entitlement kinds', () => {
  // Arrange
  const queue = make();
  const choice = openOne(queue).choice;
  queue.toggleLock(choice.candidates[0].id);
  grant(queue, choice, 'upgrade', 'shared-receipt');
  const before = queue.snapshot();
  // Act
  const crossKind = grant(queue, choice, 'refresh', 'shared-receipt');
  const nullSelect = queue.toggleSelect(null);
  const nullLock = queue.toggleLock(null);
  // Assert
  assert.equal(crossKind.reason, 'duplicate_receipt');
  assert.equal(nullSelect.reason, 'card_not_current');
  assert.equal(nullLock.reason, 'card_not_current');
  assert.deepEqual(queue.snapshot(), before);
});

test('every initial RNG is validated and an out-of-range draw leaves opportunity candidates ungenerated', () => {
  // Arrange
  const queue = make({ rng: constantRng(1) });
  queue.syncEarned(1);
  const before = queue.snapshot();
  // Act / Assert
  assert.throws(() => queue.open({ unitTypes: TYPES }), /\[0, 1\)/);
  assert.deepEqual(queue.snapshot(), before);
});
