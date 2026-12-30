// M4-01, docs/architecture/save-persistence.md §6. Offline drill for the single-writer Store.
import {createHash} from 'node:crypto';
import {constants,copyFileSync,linkSync,lstatSync,mkdtempDisposableSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {decodeAccount} from './migration.mjs';
import {Growth} from '../creator/assets/Growth.ts';
import {createEngine,growthRules} from '../creator/assets/CombatCore.ts';

// Stable ordering also covers changes without a new account revision (sessions, pending replay).
const keys={accounts:'actor',previous_accounts:'actor,revision',receipts:'actor,id',ledger:'actor,id',
    sessions:'token',pending:'actor',terminals:'actor,run',video:'attempt'};
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const present=file=>!!lstatSync(file,{throwIfNoEntry:false});
const hasJournal=file=>['-wal','-shm','-journal'].some(suffix=>present(file+suffix));

function inspect(db){
    try{
        if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error();
        // A surviving second account must not hide a lost first account.
        for(const table of Object.keys(keys)){
            if(table!=='accounts'&&db.prepare(`SELECT 1 FROM ${table} t LEFT JOIN accounts a USING(actor)
                WHERE a.actor IS NULL LIMIT 1`).get())throw Error();
        }
        if(db.prepare(`SELECT 1 FROM ledger l LEFT JOIN receipts r USING(actor,id)
            LEFT JOIN video v ON v.actor=l.actor AND l.id='video/'||v.attempt
            WHERE r.id IS NULL AND v.attempt IS NULL LIMIT 1`).get())throw Error();
        if(db.prepare(`SELECT 1 FROM receipts r LEFT JOIN accounts a USING(actor)
            LEFT JOIN ledger l ON r.actor=l.actor AND r.id=l.id
            WHERE a.actor IS NULL OR l.id IS NULL OR r.revision>a.revision OR json_valid(r.result)<>1 LIMIT 1`).get())throw Error();
        const last=db.prepare(`SELECT r.id,r.revision,l.after_balance,l.after_energy FROM receipts r
            JOIN ledger l USING(actor,id) WHERE r.actor=? ORDER BY r.revision DESC LIMIT 1`);
        const accounts=[];
        for(const {actor,revision,body} of db.prepare('SELECT actor,revision,body FROM accounts ORDER BY actor').iterate()){
            const {profile,market,run}=decodeAccount(body);
            const {balance,energy}=profile;
            const row=last.get(actor);
            if(!market||!actor||![revision,balance,energy].every(natural)||(run?.runId??null)!==(profile.active?.runId??null))
                throw Error();
            // Validate a throwaway projection in the recorded season, without ticking the actual save.
            const now=Date.parse(profile.season+'-02T00:00:00Z');
            const p=new Growth(growthRules,profile,now);
            createEngine(1,'live',{stage:1,clock:()=>now,market,training:()=>p.counts,externalAds:true});
            // A later season rollover or natural energy recovery can advance the account alone.
            if(row?.revision===revision&&(balance!==row.after_balance||energy!==row.after_energy))throw Error();
            accounts.push({actor,revision,balance,energy,receipt:row?{id:row.id,revision:row.revision}:null});
        }
        if(!accounts.length)throw Error();
        const hash=createHash('sha256');
        hash.update(JSON.stringify(db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name').all()));
        for(const [table,order] of Object.entries(keys)){
            hash.update(table);
            for(const row of db.prepare(`SELECT * FROM ${table} ORDER BY ${order}`).iterate())hash.update(JSON.stringify(row));
        }
        return {version:1,accounts,sha256:hash.digest('hex')};
    }catch{
        // Malformed JSON and SQLite errors may otherwise expose parts of the original records.
        throw Error('RECOVERY_INVALID');
    }
}

/** Capture a trusted reference at the last confirmed commit. Keep it separate from the backup. */
export function recoveryCheckpoint(store){
    if(store.db.isTransaction)throw Error('RECOVERY_BUSY');
    return inspect(store.db);
}

function publish(target,expected,prepare){
    if(present(target)||hasJournal(target)||/-(wal|shm|journal)$/i.test(target))throw Error('RECOVERY_OCCUPIED');
    using scratch=mkdtempDisposableSync(join(dirname(target),'.m4-'));
    const file=join(scratch.path,'isolated.sqlite');
    prepare(file);
    let actual;
    {
        using db=new DatabaseSync(file,{readOnly:true});
        actual=inspect(db);
    }
    if(!isDeepStrictEqual(actual,expected))throw Error('RECOVERY_MISMATCH');
    // A same-volume hard link publishes the complete staged file and never replaces an existing path.
    if(hasJournal(target))throw Error('RECOVERY_OCCUPIED');
    linkSync(file,target);
    return actual;
}

/** Create a standalone SQLite backup including committed WAL pages. The writer must be idle. */
export function backupStore(store,target){
    return publish(target,recoveryCheckpoint(store),file=>store.db.prepare('VACUUM INTO ?').run(file));
}

/** Verify a detached backup against an independent checkpoint. Never switch or start the service. */
export function restoreCandidate(snapshot,target,expected){
    if(!lstatSync(snapshot,{throwIfNoEntry:false})?.isFile()||hasJournal(snapshot))throw Error('RECOVERY_INVALID');
    return publish(target,expected,file=>copyFileSync(snapshot,file,constants.COPYFILE_EXCL));
}
