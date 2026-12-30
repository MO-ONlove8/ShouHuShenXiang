// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import { CombatLedger } from '../../prototypes/five-gods-v2/core/ledger.mjs';
import { ledgerOptions } from './fixtures.mjs';

test('one authoritative wallet debits 10/15/20 once, rejects overspending and retains receipts after restore', () => {
  const ledger = new CombatLedger(ledgerOptions());
  for (const [i, amount] of [10,15,20].entries()) assert.equal(ledger.spendCoins({ eventId: `spend${i}`, amount }).accepted, true);
  const before = ledger.snapshot();
  assert.equal(ledger.spendCoins({ eventId: 'no-funds', amount: 25 }).reason, 'insufficient-coins');
  assert.equal(ledger.spendCoins({ eventId: 'spend0', amount: 10 }).reason, 'duplicate-event');
  assert.deepEqual(ledger.snapshot(), before);
  const restored = CombatLedger.restore(JSON.parse(JSON.stringify(before)));
  assert.equal(restored.spendCoins({ eventId: 'spend0', amount: 10 }).accepted, false);
  assert.equal(restored.totals.coins, 0);
});

test('an immediate result lock rejects spending without changing the wallet or receipts', () => {
  const ledger = new CombatLedger(ledgerOptions());
  ledger.wallDamage({ eventId: 'break', damage: 3000, at: 0 });
  const before = ledger.snapshot();
  assert.equal(ledger.spendCoins({ eventId: 'late', amount: 10 }).accepted, false);
  assert.deepEqual(ledger.snapshot(), before);
});
