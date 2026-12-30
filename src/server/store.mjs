// One process, one SQLite writer. Replay runs outside the write transaction.
import {isDeepStrictEqual} from 'node:util';
import {encodeAccount,decodeAccount} from './migration.mjs';
import {ReplayCache} from './progress.mjs';
import {installRewards} from './rewards.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID,randomInt} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {createEngine,growthRules,rulesVersion} from '../creator/assets/CombatCore.ts';
import {Growth} from '../creator/assets/Growth.ts';
import limits from '../../data/m3_service.json' with {type:'json'};

const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const json=JSON.stringify;
function check(ok,message){if(!ok)throw Error(message);}
function replay(input){
    return new Promise((resolve,reject)=>{
        // Replay needs battle data only. Do not copy platform secrets or startup flags into the worker.
        const worker=new Worker(new URL('./replay.mjs',import.meta.url),{env:{},execArgv:[],workerData:{job:'m3-verify',input}});
        const timer=setTimeout(()=>{void worker.terminate();reject(Error('VERIFY_TIMEOUT'));},limits.lease_ms/2);
        worker.once('message',resolve);worker.once('error',reject);
        worker.once('exit',()=>{clearTimeout(timer);reject(Error('VERIFY_STOPPED'));});
    });
}

/** Platform identity is resolved by the HTTP boundary, never by a command payload. */
export class Store {
    constructor(file,clock=Date.now,seed=()=>randomInt(1,2147483647)){
        this.clock=clock;
        this.seed=seed;
        const db=this.db=new DatabaseSync(file);
        db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
        CREATE TABLE IF NOT EXISTS accounts(
           actor TEXT PRIMARY KEY,revision INTEGER NOT NULL, epoch INTEGER NOT NULL, body TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS previous_accounts(
           actor TEXT,revision INTEGER,epoch INTEGER,body TEXT,migrated INTEGER,PRIMARY KEY(actor,revision));
        CREATE TABLE IF NOT EXISTS receipts(
           actor TEXT, id TEXT, digest TEXT, op TEXT, result TEXT, revision INTEGER, created INTEGER,
           PRIMARY KEY(actor,id));
        CREATE TABLE IF NOT EXISTS ledger(
           actor TEXT,id TEXT,season TEXT,before_energy INTEGER,after_energy INTEGER,
           before_balance INTEGER,after_balance INTEGER,PRIMARY KEY(actor,id));
        CREATE TABLE IF NOT EXISTS sessions(
           token TEXT PRIMARY KEY,actor TEXT,epoch INTEGER,expires INTEGER);
        CREATE TABLE IF NOT EXISTS pending(
           actor TEXT PRIMARY KEY,epoch INTEGER,id TEXT,digest TEXT,body TEXT,submitted INTEGER);
        CREATE TABLE IF NOT EXISTS terminals(actor TEXT,run TEXT,status TEXT,receipt TEXT,PRIMARY KEY(actor,run));`);
        installRewards(db);
        db.exec('CREATE INDEX IF NOT EXISTS sessions_actor ON sessions(actor); CREATE INDEX IF NOT EXISTS video_actor ON video(actor)');
        this.jobs=new Map();this.cache=new ReplayCache();
    }
    close(){this.cache.close();this.db.close();}
    atomic(fn){
        this.db.exec('BEGIN IMMEDIATE');
        try{const result=fn();this.db.exec('COMMIT');return result;}
        catch(error){this.db.exec('ROLLBACK');throw error;}
    }
    load(actor,now,create=false){
        const row=this.db.prepare('SELECT * FROM accounts WHERE actor=?').get(actor);
        check(row||create,'ACCOUNT_MISSING');
        // A missing account with durable history is a recovery incident, never a signup.
        if(!row){
            const history=this.db.prepare(`SELECT 1 FROM receipts WHERE actor=?1
                UNION ALL SELECT 1 FROM ledger WHERE actor=?1
                UNION ALL SELECT 1 FROM previous_accounts WHERE actor=?1
                UNION ALL SELECT 1 FROM sessions WHERE actor=?1
                UNION ALL SELECT 1 FROM pending WHERE actor=?1
                UNION ALL SELECT 1 FROM terminals WHERE actor=?1
                UNION ALL SELECT 1 FROM video WHERE actor=?1 LIMIT 1`).get({'?1':actor});
            check(!history,'ACCOUNT_MISSING');
        }
        const s=row?decodeAccount(row.body):{schema:2,run:null};
        check(!row||s.profile&&s.market,'SCHEMA');
        const p=new Growth(growthRules,s.profile,now);
        const market=createEngine(row?1:randomInt(1,2147483647),'live',{stage:1,training:()=>p.counts,
            identity:randomUUID,clock:()=>now,market:s.market,externalAds:true}).market;
        // The offline adapter drops unknown SDK callbacks on restart. An authenticated
        // service launch remains pending across restarts and daily resets.
        const attempt=s.market?.shop?.queue?.[0]?.attempt;
        if(attempt){
            check(this.db.prepare("SELECT 1 FROM video WHERE actor=? AND attempt=? AND scope='shop' AND status='pending'")
                .get(actor,attempt.id),'MISSING_PROOF');
            market.shop=market.shop.constructor.restore(s.market.shop,{items:market.items,now});
            market.history=new Map(s.market.history);
        }
        check((p.active?.runId??null)===(s.run?.runId??null),'CORRUPT_RUN');
        const state={actor,schema:s.schema,epoch:row?.epoch??0,revision:row?.revision??0,p,market,run:s.run};
        if(row&&(!isDeepStrictEqual(s.profile,p.snapshot())||!isDeepStrictEqual(s.market,market.snapshot())))state.revision++;
        if(s.run&&s.run.until<=now&&!this.pending(actor)){
            this.end(state,'expired',null);
            state.revision++;
        }
        return state;
    }
    end(s,status,receipt){
        this.db.prepare('DELETE FROM pending WHERE actor=?').run(s.actor);
        this.cache.stop(s.run.runId);
        this.db.prepare('INSERT INTO terminals VALUES(?,?,?,?)').run(s.actor,s.run.runId,status,receipt);
        if(status!=='settled')s.p.abandon(s.run.runId);
        s.run=null;
    }
    write(s){
        const body={profile:s.p.snapshot(),market:s.market.snapshot(),run:s.run};
        this.db.prepare('INSERT INTO accounts VALUES(?,?,?,?) ON CONFLICT(actor) DO UPDATE SET revision=excluded.revision,epoch=excluded.epoch,body=excluded.body')
            .run(s.actor,s.revision,s.epoch,encodeAccount(s.schema,body));
    }
    view(s,session,now){
        return {guideKey:hash(['guide-v1',s.actor]).slice(0,24),profile:s.p.snapshot(),market:s.market.snapshot(),revision:s.revision,time:now,
            writable:session.epoch===s.epoch,runId:s.run?.runId??null,expires:s.run?.until??null,rules:rulesVersion};
    }
    /** A foreground check must not create an account, transfer a lease or reset the clock. */
    verifyIdentity(token,identity){
        check(this.session(token).actor===hash(identity),'IDENTITY_CHANGED');
        return {verified:true};
    }
    login(identity,previousToken=''){
        return this.atomic(()=>{
            const now=this.clock(),actor=hash(identity),s=this.load(actor,now,true);
            const token=randomUUID()+randomUUID();
            // A waiting phone may take over after the battle, but never displace a newer login.
            // Negative session epochs remember which writer the phone observed. Zero is read-only.
            const prior=previousToken&&this.db.prepare('SELECT actor,epoch FROM sessions WHERE token=? AND expires>?')
                .get(hash(previousToken),now);
            // An automatic renewal may arrive after the previous row was pruned. A phone asleep
            // through the entire handover never learned that it had become read-only.
            const stale=previousToken&&(!prior
                ? this.db.prepare('SELECT 1 FROM sessions WHERE actor=? AND epoch=? AND expires>? LIMIT 1')
                    .get(actor,s.epoch,now)
                : prior.actor===actor&&prior.epoch!==s.epoch&&prior.epoch!==-s.epoch-1);
            const epoch=stale?0:s.run?-s.epoch-1:++s.epoch;
            this.db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);
            this.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(token),actor,epoch,now+86400000);
            this.write(s);
            return {...this.view(s,{epoch},now),token};
        });
    }
    session(token){
        const session=this.db.prepare('SELECT actor,epoch FROM sessions WHERE token=? AND expires>?').get(hash(token),this.clock());
        check(session,'LOGIN_REQUIRED');return session;
    }
    receipt(actor,id){
        return this.db.prepare('SELECT * FROM receipts WHERE actor=? AND id=?').get(actor,id);
    }
    pending(actor){
        return this.db.prepare('SELECT * FROM pending WHERE actor=?').get(actor);
    }
    async resumePending(){
        // A crash between accepting a replay and committing its receipt leaves this row intact.
        const rows=this.db.prepare('SELECT * FROM pending ORDER BY submitted').all();
        for(const row of rows){
            try{await this.execute(row,JSON.parse(row.body));}
            catch(error){if(error.message!=='INVALID_REPLAY')console.warn('Unresolved settlement',row.id,error.message);}
        }
    }
    async command(token,c){return this.execute(this.session(token),c);}
    async execute(session,c){
        const actor=session.actor;
        check(c?.protocol===1&&typeof c.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(c.id),'PROTOCOL');
        const digest=hash(c),read=c.op==='read'||c.op==='receipt'||c.op==='heartbeat';
        let verified;
        if(c.op==='settle'&&!this.receipt(actor,c.id)){
            const key=actor;
            const previous=this.jobs.get(key);
            check(!previous||previous.digest===digest,'VERIFY_PENDING');
            if(!previous){
                check(this.jobs.size<4,'BUSY');
                const input=this.atomic(()=>{
                    const now=this.clock(),s=this.load(actor,now);
                    check(s.epoch===session.epoch&&s.run&&s.run.runId===c.args?.runId,'RUN_CLOSED');
                    check(c.rules===rulesVersion&&s.run.rules===rulesVersion,'RULES_VERSION');
                    check(Array.isArray(c.args.events)&&c.args.events.length<=limits.max_events&&
                        Number.isFinite(c.args.end)&&Buffer.byteLength(json(c))<=limits.max_bytes,'BAD_TIMELINE');
                    const row=this.pending(actor);
                    check(!row||row.digest===digest,'VERIFY_PENDING');
                    if(!row)this.db.prepare('INSERT INTO pending VALUES(?,?,?,?,?,?)')
                        .run(actor,session.epoch,c.id,digest,json(c),now);
                    this.write(s);
                    return [s.run,c.args,row?.submitted??now];
                });
                const job=Promise.resolve(this.cache.finish(input)).then(frame=>frame||replay(input)).finally(()=>this.jobs.delete(key));
                this.jobs.set(key,{digest,job});
            }
            try{
                verified=await this.jobs.get(key).job;
                check(verified,'INVALID_REPLAY');
            }catch(error){
                this.db.prepare('DELETE FROM pending WHERE actor=? AND digest=?').run(actor,digest);
                throw error;
            }
        }
        return this.atomic(()=>{
            const now=this.clock(),s=this.load(actor,now),p=s.p;
            const old=this.receipt(actor,c.op==='receipt'?c.args.id:c.id);
            if(old&&(!read||c.op==='receipt')){
                check(read||old.digest===digest,'ID_REUSE');
                this.write(s);
                const result=JSON.parse(old.result);
                if(s.epoch!==session.epoch)delete result.start;
                return {...this.view(s,session,now),result,originalRevision:old.revision};
            }
            if(read){
                if(c.op==='heartbeat'&&s.epoch===session.epoch&&s.run?.runId===c.args.runId&&s.run){
                    s.run.until=now+limits.lease_ms;
                    if(!this.pending(actor))this.cache.warm(s.run,c.args.progress,now);
                }
                const state=this.view(s,session,now);
                if(c.op==='receipt'&&this.pending(actor)?.id===c.args.id)state.status='PENDING';
                this.write(s);return state;
            }
            check(s.epoch===session.epoch,'SESSION_STALE');
            check(c.rules===rulesVersion,'RULES_VERSION');
            const pending=this.pending(actor);
            check(!pending||pending.digest===digest,'VERIFY_PENDING');
            if(!['settle','abandon'].includes(c.op))check(c.revision===s.revision,'CONFLICT');
            check(c.season===p.season||['settle','abandon'].includes(c.op),'SEASON_CHANGED');
            const prior=[p.energy,p.balance];
            const result=this.apply(s,c,verified,now);
            s.revision++;this.write(s);
            this.db.prepare('INSERT INTO receipts VALUES(?,?,?,?,?,?,?)').run(actor,c.id,digest,c.op,json(result),s.revision,now);
            this.db.prepare('INSERT INTO ledger VALUES(?,?,?,?,?,?,?)').run(actor,c.id,p.season,prior[0],p.energy,prior[1],p.balance);
            return {...this.view(s,session,now),result};
        });
    }
    apply(s,c,frame,now){
        const {p,market}=s,a=c.args??{};
        if(c.op==='settle'||c.op==='abandon'){
            check(s.run&&s.run.runId===a.runId,'RUN_CLOSED');
            if(c.op==='abandon'){this.end(s,'abandoned',c.id);return {};}
            const reward=p.settle(frame,now);
            check(reward&&market.settle(frame,now,frame.defeatReward).accepted,'BAD_SETTLEMENT');
            this.end(s,'settled',c.id);
            return {reward,outcome:frame.result.outcome,runId:a.runId};
        }
        check(!s.run,'RUN_ACTIVE');
        switch(c.op){
            case 'start': {
                const start=p.start(randomUUID(),a.stage,now);
                check(start,'START_REJECTED');
                s.run={...start,seed:this.seed(),rules:rulesVersion,inventory:market.shop.inventory(now),
                    started:now,until:now+limits.lease_ms};
                return {start:s.run};
            }
            case 'train':check(!p.train(a.god),'TRAIN_REJECTED');break;
            case 'favor':check(p.favor(a.god),'FAVOR_REJECTED');break;
            case 'selectStage':check(p.select(a.stage),'STAGE_LOCKED');break;
            case 'claimChest':check(p.claim(a.stage),'CLAIM_REJECTED');return {stage:a.stage,amount:p.value(a.stage)};
            case 'claimAll':{const amount=p.claimAll();check(amount,'CLAIM_REJECTED');return {amount};}
            case 'openShop':check(market.open(now).accepted,'NO_OFFER');break;
            case 'shop': {
                check(['claim','skip'].includes(a.op),'DISABLED');
                check(market.open(now).accepted,'NO_OFFER');
                const result=market.handle(a,now,randomUUID);check(result.accepted,'STALE_OFFER');
                return {closed:market.closed,received:market.received};
            }
            default:throw Error('DISABLED');
        }
        return {};
    }
}
