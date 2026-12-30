// PROTOTYPE - NOT FOR PRODUCTION
// Logic + data integration, BLOCKING. tests/five-gods-v2/m1-auto-slot.test.mjs
// Regression: M1 player report, 2026-12-15. Execute real summons and merges from an empty board.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Roster} from '../../prototypes/five-gods-v2/core/roster.mjs';
import {summonCost} from '../../prototypes/five-gods-v2/core/rules.mjs';

const table = name => JSON.parse(readFileSync(new URL('../../prototypes/five-gods-v2/data/'+name+'.json', import.meta.url)));
const config = table('battle_config'), runConfig = table('run_config');
// Fire preference. Every sequence starts with ice, water. 0.45 selects water
// both with and without the second draw's exclusion of ice.
const roll = {ice:.95, water:.45, fire:.7, wind:.1, thunder:.25};
function board() {
  const draws = [];
  const rng = {next() { assert.ok(draws.length, 'unexpected random draw'); return draws.shift(); }};
  let roster = new Roster({config, runConfig, rng, preference:'fire'}), seq = 0;
  const command = () => ({commandId:'cmd-'+(++seq), now:seq});
  function place(god, grow = false, slotRoll = 0) {
    const coins = summonCost(config, roster.summonCount + 1);
    draws.push(roll[god], slotRoll);
    if (roster.capacity < config.rules.max_capacity) draws.push(grow ? .01 : .99);
    const result = roster.summon({...command(), coins});
    assert.equal(result.accepted, true, result.reason);
    assert.equal(result.unit.god, god);
    assert.equal(result.cost, coins);
    assert.equal(draws.length, 0, 'normal summon rolls must still be consumed');
    return result;
  }
  function build(sequence, growths) {
    for (const [index,god] of sequence.split(' ').entries()) {
      // Keep water in the seventh slot in the nine-slot screenshot.
      let unit = place(god, index < growths, growths===4 && index===16 ? .375 : 0).unit;
      while (unit.tier < config.rules.max_merge_tier) {
        const mate = roster.units.find(u=>u.id!==unit.id && u.god===unit.god && u.tier===unit.tier);
        if (!mate) break;
        const merged = roster.merge({...command(),sourceSlot:unit.slot,targetSlot:mate.slot});
        assert.equal(merged.accepted, true, merged.reason);
        unit = merged.unit;
      }
    }
  }
  return {get roster(){return roster}, place, build, command, reload(){
    roster = Roster.restore(JSON.parse(JSON.stringify(roster.snapshot())), {config, runConfig, rng});
  }};
}

const triples = 'ice water ice ice ice fire water water water fire fire fire';
const beforeScreenshot = triples+' thunder thunder fire fire water water thunder wind';
test('the reported nine units open slot ten, preserve the ad and allow the next paid summon after restore', () => {
  const b = board();
  b.build(beforeScreenshot,4);
  assert.equal(b.roster.capacity,9);
  assert.equal(b.roster.units.length,8);

  const result = b.place('fire');
  assert.deepEqual(b.roster.units.map(u=>u.god+u.tier),
    ['ice3','water3','fire3','thunder2','fire2','thunder1','water2','wind1','fire1']);
  assert.equal(result.capacityBefore,9);
  assert.equal(result.capacityAfter,10);
  assert.equal(result.autoOpened,true);
  assert.equal(b.roster.expansionUsed,false);
  assert.equal(b.roster.summonCount,21);
  const saved = b.roster.snapshot();
  b.reload();
  assert.deepEqual(b.roster.snapshot(),saved);
  const next = b.place('fire');
  assert.equal(next.unit.slot,9);
  assert.equal(next.cost,265);
  assert.equal(next.autoOpened,false);
  assert.equal(b.roster.capacity,10);
  assert.equal(b.roster.expand({receiptId:'ad',now:100}).gain,2);
});

test('each further nonmatching summon opens exactly one slot until a pair appears', () => {
  const b = board();
  b.build(beforeScreenshot,4);
  assert.equal(b.place('fire').capacityAfter,10);
  assert.equal(b.place('water').capacityAfter,11);
  assert.equal(b.place('ice').capacityAfter,12);
  assert.equal(b.place('ice').capacityAfter,12);
  assert.equal(b.roster.expansionUsed,false);
});

test('two identical maximum tiers cannot merge and must not block the extra slot', () => {
  const b = board();
  // Roster-only boundary, beyond the ordinary first-stage wallet. Build both
  // tier fives from paid summons without editing the roster or the merge cap.
  b.build('ice water'+' fire'.repeat(39)+' wind',4);
  const capped = b.roster.units.filter(u=>u.tier===5);
  assert.deepEqual(capped.map(u=>u.god),['fire','fire']);
  assert.equal(b.roster.merge({...b.command(),sourceSlot:capped[0].slot,targetSlot:capped[1].slot}).reason,'max_tier');
  assert.equal(b.place('thunder').capacityAfter,10);
});

test('without a pair the first four summons keep five slots and natural growth on the last never doubles', () => {
  const b = board();
  b.build('ice water fire wind',0);
  assert.equal(b.roster.capacity,5);
  const last = b.place('thunder', true);
  assert.equal(last.capacityAfter,6);
  assert.equal(last.autoOpened,false);
});

test('a legal pair anywhere keeps a full board unchanged even if the new unit is unique', () => {
  const b = board();
  for(const god of ['ice','water','water','fire']) b.place(god);
  const last = b.place('wind');
  assert.equal(last.capacityAfter,5);
  assert.equal(last.autoOpened,false);
  assert.equal(b.roster.merge({...b.command(),sourceSlot:1,targetSlot:2}).accepted,true);
});

test('failed summons do not grant slots or consume random draws, duplicate commands cannot grant twice', () => {
  const b = board();
  b.build('ice water fire wind',0);
  const prior = b.roster.snapshot();
  assert.equal(b.roster.summon({...b.command(),coins:0}).reason,'insufficient_coins');
  assert.deepEqual(b.roster.snapshot(),prior);
  assert.equal(b.place('thunder').capacityAfter,6);
  const after = b.roster.snapshot();
  assert.equal(b.roster.summon({...after.commands.at(-1),now:99,coins:999}).reason,'duplicate_command');
  assert.deepEqual(b.roster.snapshot(),after);
});

for (const capacity of [13,14]) {
  test('filling '+capacity+' slots with distinct god/tier combinations ends at fourteen', () => {
    const b = board();
    const fourTriples = triples+' wind wind wind wind';
    const doubles = ' thunder thunder fire fire ice ice water water'+(capacity===14?' wind wind':'');
    b.build(fourTriples+doubles+' fire thunder wind ice',capacity-5);
    assert.equal(b.roster.capacity,capacity);
    const result = b.place('water');
    assert.equal(new Set(b.roster.units.map(u=>u.god+u.tier)).size,capacity);
    assert.equal(result.capacityAfter,14);
    assert.equal(result.autoOpened,capacity===13);
    assert.equal(b.roster.expansionUsed,false);
    if (capacity===13) b.place('water');
    const full = b.roster.snapshot();
    assert.equal(b.roster.summon({...b.command(),coins:9999}).reason,'full');
    assert.deepEqual(b.roster.snapshot(),full);
    b.reload();
    assert.deepEqual(b.roster.snapshot(),full);
  });
}
