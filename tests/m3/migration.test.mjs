import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../../src/server/store.mjs';
import {planUpgrade,applyUpgrade,decodeAccount,encodeAccount} from '../../src/server/migration.mjs';
import {rulesVersion} from '../../src/creator/assets/CombatCore.ts';
import {Rewards} from '../../src/server/rewards.mjs';

function previous(t){
 const store=new Store(':memory:',()=>Date.parse('2026-12-10T10:00:00+08:00'));
 t.after(()=>store.close());
 const identity=['tt','app','one'];
 const user=store.login(identity);
 const actor=store.session(user.token).actor;
 const body=()=>store.db.prepare('SELECT body FROM accounts WHERE actor=?').get(actor).body;
 const set=value=>store.db.prepare('UPDATE accounts SET body=? WHERE actor=?').run(value,actor);
 const {schema,...payload}=decodeAccount(body());
 payload.profile.balance=100;
 set(encodeAccount(1,payload));
 return {store,actor,body,set,user,identity};
}

test('B5-03 failed migration rolls back original bytes. Reuse cannot undo a later debit',async t=>{
 const {store,actor,body,set,user}=previous(t);
 const original=body(),bad=JSON.parse(original);
 bad.profile.version='missing-table';
 set(JSON.stringify(bad));
 assert.throws(()=>applyUpgrade(store,planUpgrade(store,actor)),/Invalid growth/);
 assert.equal(body(),JSON.stringify(bad));
 assert.equal(store.db.prepare('SELECT count(*) n FROM previous_accounts').get().n,0);
 set(original);
 const plan=planUpgrade(store,actor);
 const revision=applyUpgrade(store,plan);
 assert.equal(decodeAccount(body()).schema,2);
 assert.equal(store.db.prepare('SELECT body FROM previous_accounts').get().body,original);
 await store.command(user.token,{protocol:1,id:'train',op:'train',args:{god:'ice'},revision,
    season:user.profile.season,rules:rulesVersion});
 assert.throws(()=>applyUpgrade(store,plan),/NOT_LEGACY/);
 const upgraded=decodeAccount(body());
 assert.equal(upgraded.profile.balance,0);assert.equal(upgraded.profile.counts.ice,1);
 const corrupt=JSON.parse(body());corrupt.payload.profile.balance=100;
 set(JSON.stringify(corrupt));
 assert.throws(()=>store.login(['tt','app','one']),/CHECKSUM/);
 assert.equal(body(),JSON.stringify(corrupt));
});

test('B5-04 ownership change or pending proof invalidates a migration plan',async t=>{
 const {store,actor,identity}=previous(t);
 const plan=planUpgrade(store,actor);
 store.login(identity);
 assert.throws(()=>applyUpgrade(store,plan),/STALE_PLAN/);
 const next=planUpgrade(store,actor);
 const book=new Rewards(store,{enabled:()=>true,verify:async event=>event});
 await book.receive({identity,scope:'energy',target:'t',status:'pending',attempt:'a'});
 assert.throws(()=>applyUpgrade(store,next),/BUSY/);
});
