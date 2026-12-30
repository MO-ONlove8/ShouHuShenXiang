// Trusted adapter boundary. Only verified launch and completion evidence may enter.
// No public route accepts a success flag, external proof or an actor supplied by a player.
import {createHash} from 'node:crypto';
const key=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const valid=v=>typeof v==='string'&&v.length>0&&v.length<=256;
function check(ok,message='INVALID_PROOF'){if(!ok)throw Error(message);}
export function installRewards(db){
    db.exec(`CREATE TABLE IF NOT EXISTS video(
        attempt TEXT PRIMARY KEY, actor TEXT NOT NULL, scope TEXT NOT NULL, target TEXT NOT NULL,
        run TEXT, status TEXT NOT NULL, proof TEXT UNIQUE, updated INTEGER NOT NULL);
        CREATE UNIQUE INDEX IF NOT EXISTS one_video ON video(actor) WHERE status='pending';`);
}

/** The provider verifies authenticity outside the transaction. No provider is installed by default.
 * verified identity = [host, appId, platformSubject]. No credentials are persisted.
 */
export class Rewards{
    constructor(store,provider){this.store=store;this.provider=provider;}
    async receive(raw){
        const {store,provider}=this;
        check(provider,'DISABLED');
        const event=await provider.verify(raw);
        check(event&&Array.isArray(event.identity)&&event.identity.length===3&&event.identity.every(valid));
        const {identity,scope,attempt,status,runId=null,target}=event;
        const [host,app]=identity,actor=key(identity);
        check(['wx','tt'].includes(host)&&['energy','choice','shop','expand'].includes(scope));
        check(valid(attempt)&&valid(target)&&['pending','success','cancel','failed'].includes(status));
        check(['choice','expand'].includes(scope)?valid(runId):runId===null);
        const ref=key([host,app,attempt]);
        const proof=status==='pending'?null:valid(event.proof)?key([host,app,event.proof]):'';
        check(proof!=='');
        const db=store.db;
        return store.atomic(()=>{
            const row=db.prepare('SELECT * FROM video WHERE attempt=?').get(ref);
            if(row){
                check(row.actor===actor&&row.run===runId&&row.target===target&&row.scope===scope);
                if(row.status!=='pending'||status==='pending'){
                    check(row.status===status&&row.proof===proof);
                    return {status,duplicate:true};
                }
            }else{
                check(status==='pending'&&provider.enabled(host,app,scope)===true,'DISABLED');
                check(!db.prepare("SELECT 1 FROM video WHERE actor=? AND status='pending'").get(actor),'VERIFY_PENDING');
                if(scope!=='energy')check(!db.prepare(
                    "SELECT 1 FROM video WHERE actor=? AND scope=? AND target=? AND run IS ? AND status='success'"
                ).get(actor,scope,target,runId),'ALREADY_GRANTED');
            }
            if(proof)check(!db.prepare('SELECT 1 FROM video WHERE proof=?').get(proof),'PROOF_USED');
            const now=store.clock(),s=store.load(actor,now),p=s.p,shop=s.market.shop;
            const before=p.energy;
            if(scope==='shop'){
                const args={offerId:target,attemptId:ref,outcome:status};
                check(shop.handle(row?'finishAd':'beginAd',args,now).accepted,'STALE_OFFER');
            }else if(scope==='energy'){
                if(!row)check(!s.run&&!p.maintenance&&p.energy+p.rules.ad_energy<=p.rules.energy_limit,'ENERGY_LIMIT');
                if(status==='success')check(p.topUp(now),'ENERGY_LIMIT');
            }else{
                const active=s.run?.runId===runId&&!store.pending(actor);
                if(!row)check(active&&(scope!=='expand'||target===runId),'RUN_CLOSED');
                if(active&&status==='success'){
                    s.run.grants??=[];
                    s.run.grants.push({id:attempt,scope,target});
                }
            }
            if(!row)db.prepare('INSERT INTO video VALUES(?,?,?,?,?,?,?,?)').run(ref,actor,scope,target,runId,status,null,now);
            else db.prepare('UPDATE video SET status=?,proof=?,updated=? WHERE attempt=?').run(status,proof,now,ref);
            s.revision++;store.write(s);
            if(before!==p.energy)db.prepare('INSERT INTO ledger VALUES(?,?,?,?,?,?,?)')
                .run(actor,'video/'+ref,p.season,before,p.energy,p.balance,p.balance);
            return {status,duplicate:false};
        });
    }
}

/** The worker applies each verified grant once, at the exact decision in the replay. */
export function replayGrant(engine,grants,id){
    const grant=grants.get(id);
    check(grant,'MISSING_GRANT');
    grants.delete(id);
    if(grant.scope==='expand'){
        const opened=engine.handle('openExpansion');
        check(opened.accepted&&opened.frame.runId===grant.target);
        return engine.handle('finishExpansion',{flowId:opened.frame.expansion.id,kind:'ad',outcome:'success'});
    }
    check(grant.scope==='choice');
    const choiceId=grant.target;
    const opened=engine.handle('beginChoiceAd',{choiceId});
    check(opened.accepted);
    return engine.handle('finishAd',{scope:'choice',runId:opened.frame.runId,
        attemptId:opened.attemptId,choiceId,outcome:'success'});
}
