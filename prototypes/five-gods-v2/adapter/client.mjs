// PROTOTYPE - NOT FOR PRODUCTION
// Browser transport only; this object never calculates battle state.
const marketKey='five-gods-v2-m1-market-v1';
export class BattleClient {
  constructor({workerFactory = () => new Worker(new URL('./worker.mjs', import.meta.url), {type: 'module'})} = {}) {
    this.worker = workerFactory(); this.listeners = new Set(); this.requests = new Map(); this.serial = 0;
    this.generation = 0; this.latestFrame = null; this.closed = false;
    this.ready = new Promise((resolve, reject) => {this.resolveReady = resolve; this.rejectReady = reject;});
    this.worker.addEventListener('message', event => this.receive(event.data));
    this.worker.addEventListener('error', event => this.failure(event.message || 'Worker unavailable'));
    this.ready.catch(() => {});
  }
  subscribe(listener) {
    this.listeners.add(listener);
    if (this.latestFrame) listener(this.latestFrame);
    return () => this.listeners.delete(listener);
  }
  publish(frame) {
    if (!frame || frame.generation < this.generation) return false;
    if (this.latestFrame && frame.generation === this.generation && frame.revision <= this.latestFrame.revision) return false;
    this.generation = frame.generation; this.latestFrame = frame;
    for (const listener of this.listeners) listener(frame);
    return true;
  }
  receive(message) {
    if (this.closed) return;
    if(message.type==='load-market'){
      let savedMarket=null;
      try {savedMarket=JSON.parse(localStorage.getItem(marketKey)??'null')} catch {this.storageWarning=true}
      this.worker.postMessage({type:'market',savedMarket});return;
    }
    if(message.type==='save-market'){
      try{localStorage.setItem(marketKey,JSON.stringify(message.snapshot))}catch{this.storageWarning=true}
      return;
    }
    if (message.type === 'error') { this.failure(message.error); return; }
    if (message.type === 'ready') { this.publish(message.frame); this.resolveReady(message.frame); return; }
    if (message.type === 'frame') { this.publish(message.frame); return; }
    if (message.type === 'response') {
      const pending = this.requests.get(message.id);
      if (!pending) return;
      this.requests.delete(message.id); clearTimeout(pending.timer);
      if (message.result.frame) this.publish(message.result.frame);
      pending.resolve(message.result);
    }
  }
  failure(error) {
    if (this.closed) return;
    this.worker.terminate(); this.closed = true;
    this.rejectReady(new Error(error));
    for (const pending of this.requests.values()) {clearTimeout(pending.timer); pending.reject(new Error(error));}
    this.requests.clear();
    const frame = {...this.latestFrame, phase: 'error', error, generation: this.generation, revision: (this.latestFrame?.revision ?? 0) + 1};
    this.latestFrame = frame;
    for (const listener of this.listeners) listener(frame);
  }
  async request(op, payload = {}) {
    await this.ready;
    if (this.closed) throw new Error('Client closed');
    const id = ++this.serial;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.failure('Worker response timeout'), 15000);
      this.requests.set(id, {resolve, reject, timer});
      this.worker.postMessage({type: 'request', id, op, payload, generation: this.generation});
    });
  }
  start(options) { return this.request('start', options); }
  summon() { return this.request('summon'); }
  merge(options) { return this.request('merge', options); }
  openChoices() { return this.request('openChoices'); }
  choice(action) { return this.request('choice', {action, choiceId: this.latestFrame?.choice?.id}); }
  beginChoiceAd() {return this.request('beginChoiceAd',{choiceId:this.latestFrame?.choice?.id})}
  finishAd(outcome){
    const f=this.latestFrame,choice=f?.choice,shop=f?.shop?.offer;
    if(choice?.attempt)return this.request('finishAd',{scope:'choice',runId:f.runId,choiceId:choice.id,attemptId:choice.attempt.id,outcome});
    if(shop?.attempt)return this.request('finishAd',{scope:'shop',offerId:shop.id,attemptId:shop.attempt.id,outcome});
    return Promise.resolve({accepted:false,reason:'stale-attempt'});
  }
  openExpansion() { return this.request('openExpansion'); }
  finishExpansion(options) { return this.request('finishExpansion',{...options,flowId:options?.flowId??this.latestFrame?.expansion?.id}); }
  pause() { return this.request('pause'); }
  resume() { return this.request('resume'); }
  setVisible(visible) { return this.request('visibility', {visible}); }
  restart(options = {}) { return this.request('restart', options); }
  dispose() {
    if (this.closed) return;
    this.failure('Client disposed'); this.listeners.clear();
  }
}
