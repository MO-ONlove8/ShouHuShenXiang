// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import {pursuit} from '../../prototypes/five-gods-v2/core/projectiles.mjs';
import {CombatLedger} from '../../prototypes/five-gods-v2/core/ledger.mjs';
import {ledgerOptions} from './fixtures.mjs';
import {ElementState} from '../../prototypes/five-gods-v2/core/elements.mjs';
import config from '../../prototypes/five-gods-v2/data/player_combat.json' with {type:'json'};

test('ice 314 pursuit terminates one representable instant before arrival and does not grant an early hit', () => {
  const duration = 0.032971338756681234;
  const end = {x:42.857142857142854, y:78.0291412203275};
  const result = pursuit({x:40.854245879883734,y:73.87044955307742},
    {x:end.x,y:78.10299701914246}, end, 140, duration,
    {x:0.42773852543483076,y:0.9039025134708036});
  assert.equal(result.contactAfter, null);
  assert.ok(Math.hypot(result.position.x-end.x,result.position.y-end.y) < 1e-12);
  assert.ok(Number.isFinite(result.incoming.x) && Number.isFinite(result.incoming.y));
});

test('active projections isolate nested state, include pending revivals and exclude dead originals', () => {
  const options = ledgerOptions();
  options.plan[0].revival = {hp:1, delay:1};
  const ledger = new CombatLedger(options);
  const query = () => ledger.targets({activeOnly:true});
  assert.deepEqual(query(), []);
  ledger.spawn('enemy1');
  const [original] = query();
  original.revival.hp = 100;
  original.position.y = -1;
  assert.equal(query()[0].revival.hp,1);
  assert.equal(query()[0].position.y,10);
  for (const at of [0,1]) {
    const id = 'hit'+at;
    ledger.registerAttack({id});
    ledger.hit({eventId:id,attackId:id,originalId:'enemy1',lifeSegmentId:query()[0].lifeSegmentId,
      at,rawDamage:300,preCurtainDamage:300});
    if (!at) {
      assert.equal(query()[0].downed,true);
      ledger.revive('enemy1',1);
    }
  }
  assert.deepEqual(query(),[]);
  assert.equal(ledger.targets()[0].status,'dead');
});

test('motion projection respects freeze and slow expiry without mutating status', () => {
  const state = new ElementState({config});
  const target = {originalId:'e',lifeSegmentId:'e:1',boss:false};
  for(const element of ['water','ice']){
    const plan = state.planHit({target,element,at:0,rawDamage:20});
    state.commit(plan,{survived:true});
  }
  state.applyStatus({...target,kind:'slow',strength:0.3,duration:2,at:0});
  const before = state.snapshot();
  for (const at of [0,1.19,1.2,1.21,1.99,2,2.01]) {
    const original = state.stateFor('e',at);
    assert.deepEqual(state.motionAt('e',at),{freezeUntil:original.freeze?.expiresAt??null,slow:original.slow?.strength??0});
  }
  assert.deepEqual(state.snapshot(),before);
});
