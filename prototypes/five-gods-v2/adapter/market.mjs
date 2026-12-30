// PROTOTYPE - NOT FOR PRODUCTION
// D342. One shop per valid result. The shop clock is independent of the run clock.
import {DailyShop} from '../core/shop.mjs';
import {spawnPlan} from '../core/rules.mjs';

const ok = {accepted:true};
const reject = reason => ({accepted:false,reason});

// D299, D339. Estimate only: M1 has no permanent training-resource wallet.
export function defeatPreview(config,runId,rewards) {
  const {base,required_waves,divisor}=config.defeat_preview;
  const plan=spawnPlan(config,runId);
  const deaths=new Set(rewards.map(r=>r.originalId));
  const eligible=plan.filter(row=>row.wave<=required_waves);
  if (!eligible.length || !eligible.every(row=>deaths.has(row.id))) return 0;
  const kills=plan.reduce((sum,row)=>sum+Number(deaths.has(row.id)),0);
  return Math.max(1,Math.floor(base*kills/(divisor*plan.length)));
}

export class Market {
  constructor(items,seed,now,saved=null) {
    this.items=items;
    this.shop=saved ? DailyShop.restore(saved.shop,{items,now}) : new DailyShop({items,seed,now});
    this.history=new Map(saved?.history??[]);
    if(saved && (saved.version!==1 || this.history.size!==saved.shop.queue.length ||
        saved.shop.queue.some(({runId})=>{
          const record=this.history.get(runId);
          return record?.runId!==runId || !['victory','defeat'].includes(record.result?.outcome);
        })))throw new TypeError('Invalid market history');
    this.day=this.shop.summary(now).day;
    this.returnHome();
    // A host shutdown while the *mock* prompt is open is not proof of viewing.
    const head=this.shop.snapshot().queue[0];
    if(head?.attempt?.status==='pending') this.shop.handle('finishAd',{
      offerId:head.id,attemptId:head.attempt.id,outcome:'cancel'},now);
    if(head?.attempt?.status==='unknown')this.verify={offerId:head.id,attemptId:head.attempt.id,due:Number.isSafeInteger(saved?.verifyDue)?saved.verifyDue:now+items.mock_verify_ms};
  }
  snapshot(){
    const shop=this.shop.snapshot();
    const history=shop.queue.map(({runId})=>[runId,this.history.get(runId)]);
    return {version:1,shop,history,verifyDue:this.verify?.due??null};
  }
  returnHome(){
    this.showing=false;this.closed=null;this.received=null;this.resultView=null;this.offerId=null;
  }
  settle(frame,now,defeatReward) {
    const {runId,result,kills,wave,now:time,roster,progression}=frame;
    const record={runId,result,kills,wave,now:time,defeatReward,roster:{summonCount:roster.summonCount},
      progression:{acquired:progression.acquired}};
    const reply=this.shop.settle({runId,outcome:result.outcome,now});
    if(!reply.accepted)return reply;
    this.history.set(runId,record);
    this.open(now,record);
    return ok;
  }
  open(now,record=null) {
    const current=this.shop.view(now).offer;
    if(!current)return reject('no-shop');
    this.returnHome();
    this.showing=true;this.offerId=current.id;
    this.resultView=record??this.history.get(current.runId);
    return ok;
  }
  frame(now) {
    if(!this.showing)return this.shop.summary(now);
    if (!this.closed && this.shop.snapshot().queue[0]?.id===this.offerId) {
      const view=this.shop.view(now);
      if(view.offer?.id===this.offerId) return {...view,older:view.offer.runId!==this.resultView?.runId};
    }
    this.closed??='expired';
    return {...this.shop.summary(now),offer:null,closed:this.closed,received:this.received};
  }
  handle(payload,now,identity) {
    const {op,offerId}=payload;
    if(!this.showing || this.closed || offerId!==this.offerId)return reject('stale-offer');
    if(!['claim','skip','beginAd'].includes(op))return reject('bad-shop-operation');
    const reply=this.shop.handle(op,op==='beginAd'?{offerId,attemptId:identity()}:payload,now);
    if(reply.accepted && op!=='beginAd'){
      this.closed=op==='claim'?'claimed':'skipped';
      this.received=reply.itemId??null;
    }
    return reply;
  }
  finish({offerId,attemptId,outcome},now) {
    if(outcome==='unknown' && this.verify?.attemptId===attemptId)return reject('verification-pending');
    const reply=this.shop.handle('finishAd',{offerId,attemptId,outcome},now);
    if(reply.accepted){
      this.verify=outcome==='unknown'?{offerId,attemptId,due:now+this.items.mock_verify_ms}:null;
    }
    return reply;
  }
  poll(now){
    const nextDay=Math.floor((now+(this.items.utc_offset_hours-this.items.reset_hour)*3600000)/86400000);
    let changed=false;
    if(nextDay>this.day){
      this.day=this.shop.summary(now).day;
      changed=true;
    }
    if(this.verify && now>=this.verify.due){
      const check=this.verify;this.verify=null;
      this.finish({...check,outcome:'success'},now);
      changed=true;
    }
    if(changed){
      const active=new Set(this.shop.snapshot().queue.map(row=>row.runId));
      for(const id of this.history.keys())if(!active.has(id))this.history.delete(id);
    }
    return changed;
  }
}
