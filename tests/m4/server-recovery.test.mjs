import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Store} from '../../src/server/store.mjs';
import {rulesVersion} from '../../src/creator/assets/CombatCore.ts';
import {backupStore,recoveryCheckpoint,restoreCandidate} from '../../src/server/recovery.mjs';
import {decodeAccount,encodeAccount} from '../../src/server/migration.mjs';

// A synthetic prior season with two clears gives the next season one unclaimed chest.
function fixture(t){
    const root=mkdtempSync(join(tmpdir(),'m4-recovery-'));
    const source=join(root,'original.sqlite'),snapshot=join(root,'backup.sqlite'),target=join(root,'candidate.sqlite');
    let now=Date.parse('2026-12-31T23:59:00+08:00');
    const clock=()=>now,store=new Store(source,clock),identity=['sandbox','offline','first'];
    t.after(()=>{if(store.db.isOpen)store.close();rmSync(root,{recursive:true,force:true});});
    const actor=store.session(store.login(identity).token).actor;
    store.atomic(()=>{
        const account=store.load(actor,now);
        account.p.passed=2;
        store.write(account);
    });
    now=Date.parse('2027-01-01T06:01:00+08:00');
    const user=store.login(identity);
    const claim={protocol:1,id:'claim-1',op:'claimChest',args:{stage:1},rules:rulesVersion,
        revision:user.revision,season:user.profile.season};
    return {root,source,snapshot,target,clock,store,identity,user,claim};
}

test('M4-01 WAL backup reopens offline with the same season history, receipt and single credit',async t=>{
    const {root,source,snapshot,target,clock,store,identity,user,claim}=fixture(t);
    store.db.exec('PRAGMA wal_autocheckpoint=0');
    const before=readFileSync(source),wal=readFileSync(source+'-wal').length;
    const award=await store.command(user.token,claim);
    assert.equal(award.profile.balance,50);
    assert.deepEqual(readFileSync(source),before);
    assert.ok(readFileSync(source+'-wal').length>wal);
    store.login(['sandbox','offline','second']);
    const expected=recoveryCheckpoint(store);
    assert.equal(expected.accounts.length,2);
    const head=expected.accounts.find(row=>row.receipt);
    assert.equal(head.balance,award.profile.balance);
    assert.equal(head.revision,award.revision);
    assert.deepEqual(head.receipt,{id:claim.id,revision:award.revision});
    assert.ok(!JSON.stringify(expected).includes(user.token));
    assert.deepEqual(backupStore(store,snapshot),expected);
    store.close();

    const original=readFileSync(source),saved=readFileSync(snapshot);
    assert.deepEqual(restoreCandidate(snapshot,target,expected),expected);
    for(let restart=0;restart<2;restart++){
        const offline=new Store(target,clock);
        try{
            const login=offline.login(identity);
            assert.deepEqual(login.profile,award.profile);
            assert.equal(login.profile.archive.length,1);
            const retry=await offline.command(login.token,claim);
            assert.equal(retry.originalRevision,award.revision);
            assert.equal(retry.revision,award.revision);
            assert.deepEqual(retry.result,award.result);
            assert.equal(retry.profile.balance,50);
            await assert.rejects(offline.command(login.token,{...claim,id:'different',revision:retry.revision}),/CLAIM_REJECTED/);
            assert.equal(offline.db.prepare('SELECT count(*) n FROM ledger').get().n,1);
        }finally{offline.close();}
    }
    assert.deepEqual(readFileSync(source),original);
    assert.deepEqual(readFileSync(snapshot),saved);
    assert.deepEqual(readdirSync(root).sort(),['backup.sqlite','candidate.sqlite','original.sqlite']);
});

test('M4-01 a newer writer invalidates a backup even when its balance and revision are unchanged',t=>{
    const {store,identity,snapshot,target}=fixture(t);
    const stale=backupStore(store,snapshot);
    store.login(identity);
    const expected=recoveryCheckpoint(store);
    assert.deepEqual(expected.accounts,stale.accounts);
    assert.throws(()=>restoreCandidate(snapshot,target,expected),/RECOVERY_MISMATCH/);
    assert.ok(!existsSync(target));
});

test('M4-01 an empty source, uncommitted state and attached WAL cannot be used as detached backups',t=>{
    const {store,source,snapshot,target}=fixture(t);
    const empty=new Store(':memory:');
    try{assert.throws(()=>backupStore(empty,snapshot),/RECOVERY_INVALID/);}finally{empty.close();}
    store.atomic(()=>assert.throws(()=>backupStore(store,snapshot),/RECOVERY_BUSY/));
    assert.ok(!existsSync(snapshot));
    assert.throws(()=>restoreCandidate(source,target,recoveryCheckpoint(store)),/RECOVERY_INVALID/);
    assert.ok(!existsSync(target));
});

test('M4-01 stale or unconfirmed checkpoints never produce a candidate',async t=>{
    const {store,user,claim,snapshot,target,root}=fixture(t);
    backupStore(store,snapshot);
    await store.command(user.token,claim);
    const expected=recoveryCheckpoint(store);
    assert.throws(()=>restoreCandidate(snapshot,target,expected),/RECOVERY_MISMATCH/);
    const current=join(root,'current.sqlite');
    backupStore(store,current);
    for(const change of [row=>row.revision++,row=>row.balance++,row=>row.receipt.id='other']){
        const wrong=structuredClone(expected);
        change(wrong.accounts[0]);
        assert.throws(()=>restoreCandidate(current,target,wrong),/RECOVERY_MISMATCH/);
    }
    assert.throws(()=>restoreCandidate(current,target),/RECOVERY_MISMATCH/);
    assert.ok(!existsSync(target));
    assert.deepEqual(recoveryCheckpoint(store),expected);
});

test('M4-01 truncated files, damaged account envelopes and missing or changed transaction rows stay isolated',async t=>{
    const {store,user,claim,snapshot,target}=fixture(t);
    await store.command(user.token,claim);
    const expected=backupStore(store,snapshot),valid=readFileSync(snapshot);
    for(const sql of [null,"UPDATE accounts SET body='invalid-private-text'",
        'DELETE FROM ledger',"UPDATE receipts SET result='{}'","UPDATE ledger SET after_balance=777"]){
        writeFileSync(snapshot,sql?valid:valid.subarray(0,200));
        if(sql){
            const db=new DatabaseSync(snapshot);
            try{db.exec(sql);}finally{db.close();}
        }
        const broken=readFileSync(snapshot);
        assert.throws(()=>restoreCandidate(snapshot,target,expected),e=>/^RECOVERY_(INVALID|MISMATCH)$/.test(e.message));
        assert.ok(!existsSync(target));
        assert.deepEqual(readFileSync(snapshot),broken);
    }
    assert.deepEqual(recoveryCheckpoint(store),expected);
});

test('M4-01 reject an incomplete source before trusting its own backup manifest',async t=>{
    const {store,user,claim,snapshot}=fixture(t);
    await store.command(user.token,claim);
    const actor=store.session(user.token).actor;
    store.login(['sandbox','offline','unrelated']);
    const old=store.db.prepare('SELECT body FROM accounts WHERE actor=?').get(actor).body;
    const change=store.db.prepare('UPDATE accounts SET body=? WHERE actor=?');
    for(const mutate of [s=>s.profile.archive=[null],s=>s.market.shop=null]){
        const {schema,...payload}=decodeAccount(old);
        mutate(payload);
        change.run(encodeAccount(schema,payload),actor);
        assert.throws(()=>backupStore(store,snapshot),/RECOVERY_INVALID/);
        change.run(old,actor);
    }
    store.db.prepare('DELETE FROM receipts WHERE actor=?').run(actor);
    assert.throws(()=>backupStore(store,snapshot),/RECOVERY_INVALID/);
    store.db.prepare('DELETE FROM ledger WHERE actor=?').run(actor);
    store.db.prepare('DELETE FROM accounts WHERE actor=?').run(actor);
    assert.throws(()=>backupStore(store,snapshot),/RECOVERY_INVALID/);
    assert.ok(!existsSync(snapshot));
});

test('M4-01 backup and restore never replace an existing database or reuse stray SQLite journals',t=>{
    const {store,source,snapshot,target}=fixture(t);
    const expected=backupStore(store,snapshot);
    const saved=readFileSync(snapshot);
    for(const occupied of [source,snapshot]){
        assert.throws(()=>backupStore(store,occupied),/RECOVERY_OCCUPIED/);
        assert.throws(()=>restoreCandidate(snapshot,occupied,expected),/RECOVERY_OCCUPIED/);
    }
    writeFileSync(target+'-wal','keep me');
    assert.throws(()=>restoreCandidate(snapshot,target,expected),/RECOVERY_OCCUPIED/);
    assert.throws(()=>backupStore(store,target),/RECOVERY_OCCUPIED/);
    assert.ok(!existsSync(target));
    assert.equal(readFileSync(target+'-wal','utf8'),'keep me');
    assert.deepEqual(readFileSync(snapshot),saved);
    assert.deepEqual(recoveryCheckpoint(store),expected);
});
