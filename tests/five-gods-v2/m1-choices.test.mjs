// PROTOTYPE - NOT FOR PRODUCTION
// D341, FR-459/460, C04/C05. Local validated receipts only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ChoiceQueue } from '../../prototypes/five-gods-v2/core/choices.mjs';
import { SeededRng } from '../../prototypes/five-gods-v2/core/rng.mjs';
import cards from '../../prototypes/five-gods-v2/data/cards.json' with { type:'json' };
import config from '../../prototypes/five-gods-v2/data/run_config.json' with { type:'json' };

const all = ['fire', 'ice', 'thunder', 'wind', 'water'];
const ids = choice => choice.candidates.map(card => card.id);
const wire = value => JSON.parse(JSON.stringify(value));
function fixture(unitTypes=all, seed=41) {
  const rng = new SeededRng({seed});
  const queue = new ChoiceQueue({cards, rng, weights:config.choice_weights});
  queue.syncEarned(2);
  const {choice} = queue.open({unitTypes});
  const receipt = {receiptId:'ad-1', choiceId:choice.id, kind:'upgrade'};
  return {queue, rng, choice, receipt};
}

for (const lockCount of [0, 1, 2]) {
  test('one ad permits 100 rotations with ' + lockCount + ' locks, preserving the current screen and RNG on resume', () => {
    const {queue,rng,choice,receipt} = fixture();
    const fixed = ids(choice).slice(0,lockCount);
    for (const id of fixed) queue.toggleLock(id);
    queue.toggleSelect(ids(choice)[0]);
    const before = queue.snapshot().entries[0], draw = rng.snapshot();
    assert.ok(queue.grantEntitlement(receipt).accepted);
    const upgraded = queue.snapshot().entries[0];
    for (const key of ['slots','selected','locked']) assert.deepEqual(upgraded[key],before[key]);
    assert.deepEqual(rng.snapshot(),draw);
    assert.equal(queue.grantEntitlement(receipt).reason,'duplicate_receipt');
    assert.equal(queue.grantEntitlement({...receipt,receiptId:'another'}).reason,'already_entitled');
    queue.toggleSelect(ids(choice)[2]);
    let last = choice;
    for (let i=1; i<=100; i++) {
      const rotation = queue.refresh();
      assert.ok(rotation.accepted);
      const current = rotation.choice;
      assert.deepEqual(ids(current).slice(0,lockCount),fixed);
      assert.ok(ids(current).slice(lockCount).every(id => !ids(last).includes(id)));
      assert.deepEqual(current.selected, fixed.slice(0,1));
      assert.equal(new Set(ids(current)).size,3);
      assert.equal(current.refresh_count, i);
      last = current;
    }
    assert.equal(rng.snapshot().draws-draw.draws,100*(3-lockCount));
    queue.defer();
    const resumedRng = SeededRng.restore(wire(rng.snapshot()));
    const restored = ChoiceQueue.restore(wire(queue.snapshot()), {cards,rng:resumedRng});
    for (const candidate of [queue,restored]) assert.deepEqual(candidate.open({unitTypes:all}).choice,last);
    assert.deepEqual(restored.refresh(),queue.refresh());
    assert.deepEqual(restored.snapshot(),queue.snapshot());
    assert.deepEqual(resumedRng.snapshot(),rng.snapshot());
    assert.deepEqual(restored.snapshot().receipts,[receipt.receiptId]);
  });
}

test('an unlocked two-card pool supports taking either one or two and never grants a second payout', () => {
  for (const count of [1,2]) {
    const {queue,rng,choice,receipt} = fixture(['water']);
    assert.equal(choice.refresh_reason,'no_legal_replacements');
    assert.ok(queue.grantEntitlement(receipt).accepted);
    const before = rng.snapshot();
    assert.equal(queue.refresh().reason,'no_legal_replacements');
    assert.deepEqual(rng.snapshot(),before);
    for (const id of ids(choice).slice(0,count)) queue.toggleSelect(id);
    const result = queue.confirm();
    assert.deepEqual(result.applied,ids(choice).slice(0,count));
    assert.equal(queue.confirm().reason,'not_open');
    assert.equal(queue.progression.acquired.length,count);
    const next = queue.open({unitTypes:all}).choice;
    assert.equal(next.refresh_entitled,false);
    assert.equal(next.double_entitled,false);
    assert.equal(queue.refresh().reason,'refresh_not_entitled');
    assert.equal(queue.toggleSelect(ids(next)[0]).accepted,true);
    assert.equal(queue.toggleSelect(ids(next)[1]).reason,'double_not_entitled');
    assert.equal(queue.grantEntitlement({...receipt,receiptId:'stale'}).reason,'choice_mismatch');
  }
});

test('no replaceable slots explain a locked short pool and growth fills only the missing slot', () => {
  const {queue,rng,choice,receipt} = fixture(['water']);
  for (const id of ids(choice)) queue.toggleLock(id);
  assert.ok(queue.grantEntitlement(receipt).accepted);
  assert.equal(queue.snapshot().entries[0].refreshReason,'no_replaceable_slot');
  const before = rng.snapshot();
  assert.equal(queue.refresh().reason,'no_replaceable_slot');
  assert.deepEqual(rng.snapshot(),before);
  queue.defer();
  const expanded = queue.open({unitTypes:all}).choice;
  assert.equal(expanded.refresh_reason,null);
  assert.deepEqual(ids(expanded).slice(0,2),ids(choice));
  assert.equal(rng.snapshot().draws,before.draws+1);
  assert.ok(queue.refresh().accepted);
});

test('an invalidated card leaves only its own slot and cannot be submitted together with a retained card', () => {
  const {queue,rng,choice,receipt} = fixture(['water']);
  queue.grantEntitlement(receipt);
  for (const id of ids(choice)) { queue.toggleSelect(id); queue.toggleLock(id); }
  queue.defer();
  const before = rng.snapshot();
  const ready = queue.open({unitTypes:['fire']});
  assert.ok(ready.accepted);
  assert.deepEqual(ready.invalid,['water_core_1']);
  const head = queue.snapshot().entries[0];
  assert.deepEqual(head.invalidatedIds,['water_core_1']);
  assert.deepEqual(head.locked,['team_critical']);
  assert.deepEqual(head.selected,['team_critical']);
  assert.equal(head.slots[ids(choice).indexOf('team_critical')],'team_critical');
  assert.equal(head.doubleEntitled,true);
  assert.equal(rng.snapshot().draws,before.draws+2);
  assert.equal(queue.toggleSelect('water_core_1').reason,'card_not_current');
  assert.deepEqual(queue.progression.acquired,[]);
  assert.deepEqual(queue.confirm().applied,['team_critical']);
});

test('a short replacement pool keeps the unmodified selected card while letting the last card return immediately', () => {
  const {queue,choice,receipt} = fixture(['thunder']);
  queue.grantEntitlement(receipt);
  const [left,middle,right] = ids(choice);
  queue.toggleSelect(left); queue.toggleSelect(middle);
  const swapped = queue.refresh().choice;
  assert.deepEqual(ids(swapped).slice(1),[middle,right]);
  assert.deepEqual(swapped.selected,[middle]);
  assert.notEqual(ids(swapped)[0],left);
  const returned = queue.refresh().choice;
  assert.deepEqual(ids(returned),ids(choice));
  assert.deepEqual(returned.selected,[middle]);
});

test('a selected learning card never unlocks its upgrade during the same entitlement', () => {
  const {queue,receipt} = fixture(['water']);
  queue.grantEntitlement(receipt);
  queue.toggleSelect('water_core_1');
  queue.toggleLock('water_core_1');
  queue.defer(); queue.open({unitTypes:all});
  for (let i=0; i<100; i++) {
    const {choice} = queue.refresh();
    assert.ok(!ids(choice).includes('water_core_2'));
    assert.deepEqual(choice.selected,['water_core_1']);
  }
  assert.equal(queue.toggleSelect('water_core_2').reason,'card_not_current');
  assert.equal(queue.progression.core.water,0);
  assert.deepEqual(queue.confirm().applied,['water_core_1']);
  assert.ok(ids(queue.open({unitTypes:['water']}).choice).includes('water_core_2'));
});

test('no ad on an empty screen, no separate legacy upgrade, and no malformed half-entitlement on resume', () => {
  const empty = fixture([]);
  assert.equal(empty.choice.refresh_reason,'no_candidates');
  assert.equal(empty.queue.grantEntitlement(empty.receipt).reason,'insufficient_candidates');
  assert.equal(empty.rng.snapshot().draws,0);
  const {queue,rng,receipt} = fixture();
  for (const kind of ['refresh','double']) assert.equal(queue.grantEntitlement({...receipt,kind}).accepted,false);
  queue.grantEntitlement(receipt);
  const badCases = [
    saved=>{saved.entries[0].doubleEntitled=false},
    saved=>{saved.entries[0].refreshCount=-1},
    saved=>{saved.entries[0].refreshUsed=true},
    saved=>{saved.receipts=[]},
    saved=>{saved.entries[0].slots[0]='ice_core_2'},
    saved=>{saved.entries[0].eligibleIds=['ice_core_2']},
  ];
  for (const mutate of badCases) {
    const state = queue.snapshot();
    mutate(state);
    assert.throws(()=>ChoiceQueue.restore(state,{cards,rng}));
  }
});
