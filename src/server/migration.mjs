// Server-side account envelope. Never import prototype, simulator or device data.
import {createHash} from 'node:crypto';
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
function requireState(ok,reason){if(!ok)throw Error(reason);}

export function encodeAccount(schema,payload){
    if(schema===1)return JSON.stringify({schema,...payload});
    requireState(schema===2,'SCHEMA');
    return JSON.stringify({schema,payload,sha256:digest(payload)});
}
export function decodeAccount(body){
    const data=JSON.parse(body);
    if(data?.schema===1)return data;
    requireState(data?.schema===2&&data.payload,'SCHEMA');
    requireState(digest(data.payload)===data.sha256,'CHECKSUM');
    return {...data.payload,schema:2};
}
function source(store,actor){
    const row=store.db.prepare('SELECT * FROM accounts WHERE actor=?').get(actor);
    requireState(row,'ACCOUNT_MISSING');
    const state=decodeAccount(row.body);
    requireState(state.schema===1,'NOT_LEGACY');
    requireState(!state.run&&!store.pending(actor)&&!store.db.prepare(
        "SELECT 1 FROM video WHERE actor=? AND status='pending'").get(actor),'BUSY');
    return row;
}
export function planUpgrade(store,actor){
    const row=source(store,actor);
    const {profile,market,run}=decodeAccount(row.body);
    return {actor,sourceHash:digest(row),candidate:encodeAccount(2,{profile,market,run})};
}
/** A stale plan cannot revert newer receipts, an ownership change or pending work. */
export function applyUpgrade(store,plan){
    return store.atomic(()=>{
        const {actor}=plan;
        const current=planUpgrade(store,actor);
        requireState(current.sourceHash===plan.sourceHash&&current.candidate===plan.candidate,'STALE_PLAN');
        const now=store.clock(),db=store.db;
        db.prepare('INSERT INTO previous_accounts SELECT actor,revision,epoch,body,? FROM accounts WHERE actor=?')
            .run(now,actor);
        db.prepare('UPDATE accounts SET body=?,revision=revision+1 WHERE actor=?').run(current.candidate,actor);
        // Use normal validation and clock transitions before publishing this version.
        const account=store.load(actor,now);
        store.write(account);
        return account.revision;
    });
}
