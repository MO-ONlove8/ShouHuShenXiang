// PROTOTYPE - NOT FOR PRODUCTION
// No wall-clock catch-up after background/pause. All H2 events remain authoritative.
import { BattleEngine } from './engine.mjs';

const names = {config: 'battle_config', runConfig: 'run_config', cards: 'cards', playerConfig: 'player_combat',
  dailyItems: 'daily_items', actorConfig: 'actor_combat', runtimeConfig: 'runtime_config'};
let engine = null, failed = false, timer = null, lastFrameAt = 0;
const post = message => self.postMessage(message);
const identity = () => crypto.randomUUID();
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
function fail(error, id) {
  failed = true; clearTimeout(timer);
  if (engine?.battle) engine.battle.session.pause('local-adapter');
  post({type: 'error', id, error: String(error?.message ?? error)});
}
let lastMarket='';
function persist(){
  const snapshot=engine.market.snapshot(),key=JSON.stringify(snapshot);
  if(lastMarket===key)return;
  lastMarket=key;
  post({type:'save-market',snapshot});
}
function tick() {
  if (failed) return;
  const started = performance.now();
  try {
    const changed=engine.poll();
    const advanced = engine.advance(.05);
    if (changed || (advanced && (performance.now() - lastFrameAt >= 90 || engine.battle.session.result))) {
      const frame=engine.frame();
      if(changed||frame.phase==='result')persist();
      post({type: 'frame',frame}); lastFrameAt = performance.now();
    }
  } catch (error) { fail(error); return; }
  // Slow computers can fall behind real time; they never skip authoritative events.
  timer = setTimeout(tick, Math.max(0, 50 - (performance.now() - started)));
}
self.addEventListener('message', event => {
  const message = event.data;
  if (message?.type !== 'request') return;
  if (!engine || failed) { post({type: 'response', id: message.id, result: {accepted: false, reason: 'not-ready'}}); return; }
  try {
    const result = engine.handle(message.op, message.payload, message.generation);
    persist();
    post({type: 'response', id: message.id, result});
  } catch (error) { fail(error, message.id); }
});
try {
  const data = Object.fromEntries(await Promise.all(Object.entries(names).map(async ([key, name]) => {
    const response = await fetch(new URL(`../data/${name}.json`, import.meta.url));
    if (!response.ok) throw new Error(`Data unavailable: ${name}`);
    return [key, await response.json()];
  })));
  const savedMarket=await new Promise(resolve=>{
    function load(e){
      if(e.data?.type!=='market')return;
      self.removeEventListener('message',load);
      resolve(e.data.savedMarket);
    }
    self.addEventListener('message',load);post({type:'load-market'});
  });
  const options={identity,seed,shopSeed:seed()};
  try {engine=new BattleEngine(data,{...options,savedMarket})}
  catch(error){
    if(!savedMarket)throw error;
    engine=new BattleEngine(data,options);
    engine.marketWarning=true;
  }
  persist();
  post({type: 'ready', frame: engine.frame()}); tick();
} catch (error) { fail(error); }
