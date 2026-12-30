// T2 local contract harness. No network, platform identity, persistent writes or rewards.
import {createHash} from 'node:crypto';
import {BattleRuntime} from '../../prototypes/five-gods-v2/core/combat.mjs';
import {DailyShop} from '../../prototypes/five-gods-v2/core/shop.mjs';
import {GOD_IDS} from '../../prototypes/five-gods-v2/core/rules.mjs';

const sha = s => createHash('sha256').update(s).digest('hex');
const ok = (condition, code) => { if (!condition) throw new Error(code); };
const id = x => typeof x === 'string' && x.trim().length > 0;
const natural = x => Number.isSafeInteger(x) && x >= 0;
const fields = (value, keys) => ok(value && Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value,k)), 'shape');

function identity(actor) {
  fields(actor,['host','app_key','account_key']);
  ok(['wechatgame','bytedance-mini-game'].includes(actor.host) &&
    id(actor.app_key) && id(actor.account_key), 'identity');
  return JSON.stringify([actor.host, actor.app_key, actor.account_key]);
}

// Codec for JSON DTOs only. Fingerprint detects accidental damage, not malicious edits.
function seal(kind, body) {
  const data = JSON.stringify({schema_version:1, kind, body}, (_key, value) => {
    ok(value !== undefined && typeof value !== 'function' && typeof value !== 'symbol' &&
      (typeof value !== 'number' || Number.isFinite(value)), 'json-value');
    return value;
  });
  return JSON.stringify({data, sha256:sha(data)});
}
function open(encoded, kind, actor) {
  const envelope = JSON.parse(encoded);
  fields(envelope,['data','sha256']);
  ok(typeof envelope.data === 'string' && sha(envelope.data) === envelope.sha256,'checksum');
  const row = JSON.parse(envelope.data);
  fields(row,['schema_version','kind','body']);
  ok(row.schema_version === 1, 'unsupported-version');
  ok(row.kind === kind, 'wrong-channel');
  ok(identity(row.body.actor) === identity(actor), 'wrong-account');
  return row.body;
}

function profileShape(body) {
  fields(body,['actor','revision','season','passed','claimed','stamina','training','shop']);
  identity(body.actor);
  ok(natural(body.revision) && natural(body.passed) && natural(body.stamina),'counter');
  ok(typeof body.season==='string' && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(body.season),'season');
  ok(Array.isArray(body.claimed) && new Set(body.claimed).size === body.claimed.length &&
      body.claimed.every(n=>natural(n) && n>0 && n<=body.passed),'chest');
  fields(body.training, GOD_IDS);
  ok(GOD_IDS.every(k=>natural(body.training[k])), 'training');
  fields(body.shop,['version','day','inventory','queue','settlements','attempts','rng']);
  ok(body.shop.version === 1, 'shop-version');
}

// Read into a separate object. The caller retains its original bytes on any error.
export function packProfile(body) {
  profileShape(body);
  return seal('profile',body);
}
export function loadProfile(encoded, {actor, season, current_revision, items, now}) {
  const body = open(encoded,'profile',actor);
  profileShape(body);
  ok(body.season === season, 'season-reconcile');
  ok(body.revision === current_revision, 'revision-conflict');
  const today = Math.floor((now+(items.utc_offset_hours-items.reset_hour)*3600000)/86400000);
  ok(body.shop.day <= today,'clock-reconcile');
  const shop = DailyShop.restore(body.shop,{items,now});
  body.shop = shop.snapshot();
  return body;
}

// Exercise one atomic transaction boundary, using trusted test records only.
// A repeated request returns the same receipt and never reverts newer progress.
export function claimChest(store, request) {
  const {actor, season, stage, expected_revision, request_id} = request;
  const old = store.profile;
  profileShape(old);
  ok(identity(actor) === identity(old.actor), 'wrong-account');
  ok(id(request_id) && natural(stage) && stage>0,'request');
  const prior = store.receipts.find(r=>r.request_id===request_id);
  if(prior){
    ok(prior.season===season && prior.stage===stage,'request-reused');
    return {store,receipt:prior};
  }
  ok(season===old.season,'season-reconcile');
  ok(expected_revision===old.revision,'revision-conflict');
  ok(stage<=old.passed && !old.claimed.includes(stage),'not-claimable');
  const revision=old.revision+1;
  ok(natural(revision),'revision-overflow');
  const receipt={request_id,season,stage,revision};
  return {store:{profile:{...old,revision,claimed:[...old.claimed,stage]},
    receipts:[...store.receipts,receipt]},receipt};
}

// Run snapshots are for same-process suspension only. Never accept a cloud save here.
const bindingKeys = ['actor','process_id','run_id','config_hash','sequence'];
function verifyBinding(binding) {
  fields(binding,bindingKeys);
  identity(binding.actor);
  ok(id(binding.process_id) && id(binding.run_id) && natural(binding.sequence) &&
    typeof binding.config_hash==='string' && /^[a-f0-9]{64}$/.test(binding.config_hash),'binding');
}
export function suspend(binding, battle) {
  verifyBinding(binding);
  const snapshot=battle.save();
  ok(snapshot.runId===binding.run_id && !battle.session.result,'inactive-run');
  return seal('suspend',{...binding,snapshot});
}
export function resume(encoded, binding, reason) {
  ok(reason==='foreground','invalid-resume');
  verifyBinding(binding);
  const body=open(encoded,'suspend',binding.actor);
  fields(body,[...bindingKeys,'snapshot']);
  for(const key of bindingKeys.slice(1))ok(body[key]===binding[key],'stale-'+key);
  ok(body.snapshot.runId===binding.run_id,'run-mismatch');
  const battle=BattleRuntime.restore(body.snapshot);
  ok(!battle.session.result,'inactive-run');
  return battle;
}
