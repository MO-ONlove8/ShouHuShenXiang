// PROTOTYPE - NOT FOR PRODUCTION
// M1 A4. D342, FR-461–462, design/daily-buff-execution-rules.md §5.
// All times are Unix milliseconds supplied by the host, never the battle clock.
import {SeededRng} from './rng.mjs';

const HOUR_MS = 3600000;
const WORD = 0x100000000;
const copy = value => structuredClone(value);
const validId = value => typeof value === 'string' && value.trim().length > 0;
const uniqueIds = ids => Array.isArray(ids) && ids.every(validId) && ids.length === new Set(ids).size;
const empty = () => ({active:[], passive:[]});
const fail = reason => ({accepted:false, reason});
const offerKey = runId => 'shop:' + runId;

// Sample an ordered prefix without replacement. Rejection keeps the final
// incomplete group of 32-bit values from favoring some items over others.
export function drawCounter(pool, count, rng) {
  if (!uniqueIds(pool) || !Number.isSafeInteger(count) || count < 0 || count > pool.length) {
    throw new RangeError('Invalid counter pool');
  }
  const remaining = [...pool], drawn = [];
  while (drawn.length < count) {
    const width = Math.floor(WORD / remaining.length);
    const roll = Math.floor(rng.next() * WORD);
    if (!Number.isInteger(roll) || roll < 0 || roll >= WORD) throw new RangeError('Invalid shop roll');
    const index = Math.floor(roll / width);
    if (index < remaining.length) drawn.push(remaining.splice(index, 1)[0]);
  }
  return drawn;
}

function validateCatalogue(table) {
  if (table?.schema_version !== 1 || !Array.isArray(table.items) ||
      !Number.isInteger(table.utc_offset_hours) || !Number.isInteger(table.reset_hour) ||
      table.reset_hour < 0 || table.reset_hour > 23 ||
      !Number.isInteger(table.counter_size) || table.counter_size <= 0 ||
      !uniqueIds(table.items.map(row => row.id)) || !uniqueIds(table.items.map(row => row.name))) {
    throw new TypeError('Invalid daily shop table');
  }
  const kinds = Object.keys(empty());
  for (const item of table.items) {
    if (!kinds.includes(item.kind) || !validId(item.description) || typeof item.implemented !== 'boolean' ||
        (item.kind === 'active' && !(Number.isFinite(item.cooldown_s) && item.cooldown_s > 0))) {
      throw new TypeError('Invalid daily item');
    }
  }
  let free = table.items.length;
  for (const kind of kinds) {
    const limit = table.limits?.[kind];
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > table.items.filter(row => row.kind === kind).length) {
      throw new RangeError('Invalid daily inventory limit');
    }
    free -= limit;
  }
  if (free < table.counter_size) throw new RangeError('Too few items for a full counter');
}

// Only the head can open. Its state advances from unseen (null counter) to
// free choice, then optionally verifying -> unlocked or back to free choice.
// Confirming, skipping or expiry consumes the offer. A live verification may
// cross resets, but carries no old counter and grants just one unlock.
export class DailyShop {
  #table; #rows; #rng; #day;
  #inventory = empty();
  #queue = [];
  #settlements = new Set();
  #attempts = new Set();

  constructor({items, seed, now}) {
    validateCatalogue(items);
    this.#table = copy(items);
    this.#rows = new Map(this.#table.items.map(row => [row.id, row]));
    this.#rng = new SeededRng({seed});
    this.#day = this.#dayAt(now);
  }

  #dayAt(now) {
    if (!Number.isSafeInteger(now)) throw new TypeError('Invalid shop timestamp');
    return Math.floor((now + (this.#table.utc_offset_hours - this.#table.reset_hour) * HOUR_MS) / (24 * HOUR_MS));
  }

  #sync(now) {
    const day = this.#dayAt(now);
    if (day <= this.#day) return;
    const current = this.#queue[0];
    this.#day = day;
    this.#inventory = empty();
    this.#queue = current?.attempt ? [{...current, counter:[], carried:true}] : [];
  }

  inventory(now) {
    this.#sync(now);
    return copy(this.#inventory);
  }

  summary(now) {
    this.#sync(now);
    return copy({day:this.#day, inventory:this.#inventory, pending:this.#queue.length,
      limits:this.#table.limits, items:this.#table.items});
  }

  settle({runId, outcome, now}) {
    this.#sync(now);
    if (!validId(runId) || !['victory','defeat'].includes(outcome)) return fail('ineligible-settlement');
    if (this.#settlements.has(runId)) return fail('duplicate-settlement');
    const id = offerKey(runId);
    this.#settlements.add(runId);
    this.#queue.push({id, runId, counter:null, unlocked:false, attempt:null, carried:false});
    return {accepted:true, offerId:id};
  }

  view(now) {
    const summary = this.summary(now);
    const head = this.#queue[0] ?? null;
    if (head && head.counter === null) {
      const free = this.#table.items.filter(item => !this.#inventory[item.kind].includes(item.id));
      head.counter = drawCounter(free.map(row => row.id), this.#table.counter_size, this.#rng);
    }
    return {...summary, offer:copy(head)};
  }

  handle(op, payload, now) {
    this.#sync(now);
    const head = this.#queue[0];
    if (!head || payload?.offerId !== head.id ||
        (payload.runId !== undefined && payload.runId !== head.runId)) return fail('stale-offer');
    if (head.counter === null) return fail('unopened-offer');
    if (op === 'finishAd') return this.#finish(head, payload);
    if (head.attempt) return fail('verification-pending');
    if (op === 'beginAd') {
      if (head.unlocked) return fail('already-unlocked');
      if (!validId(payload.attemptId)) return fail('invalid-attempt');
      if (this.#attempts.has(payload.attemptId)) return fail('duplicate-attempt');
      this.#attempts.add(payload.attemptId);
      head.attempt = {id:payload.attemptId, status:'pending'};
      return {accepted:true, offerId:head.id, attemptId:payload.attemptId};
    }
    if (op === 'skip') {
      this.#queue.shift();
      return {accepted:true, offerId:head.id};
    }
    if (op === 'claim') return this.#claim(head, payload);
    return fail('unknown-shop-action');
  }

  #finish(head, {attemptId, outcome}) {
    if (!head.attempt || head.attempt.id !== attemptId) return fail('stale-attempt');
    if (!['success','unknown','cancel','failed'].includes(outcome)) return fail('invalid-outcome');
    if (outcome === 'unknown') {
      head.attempt.status = 'unknown';
    } else {
      head.attempt = null;
      if (outcome === 'success') head.unlocked = true;
      else if (head.carried) this.#queue.shift();
    }
    return {accepted:true, offerId:head.id, attemptId, outcome};
  }

  #claim(head, {itemId, replaceId}) {
    const item = this.#rows.get(itemId);
    if (!item) return fail('unknown-item');
    const slots = this.#inventory[item.kind];
    if (slots.includes(itemId)) return fail('already-owned');
    if (!head.unlocked && !head.counter.includes(itemId)) return fail('shelf-locked');
    if (slots.length === this.#table.limits[item.kind]) {
      if (replaceId == null) return fail('replacement-required');
      const index = slots.indexOf(replaceId);
      if (index === -1) return fail('invalid-replacement');
      slots[index] = itemId;
    } else {
      if (replaceId != null) return fail('replacement-not-needed');
      slots.push(itemId);
    }
    this.#queue.shift();
    return {accepted:true, offerId:head.id, itemId, replaceId:replaceId ?? null};
  }

  snapshot() {
    return copy({version:1, day:this.#day, inventory:this.#inventory, queue:this.#queue,
      settlements:[...this.#settlements], attempts:[...this.#attempts], rng:this.#rng.snapshot()});
  }

  static restore(saved, {items, now}) {
    if (saved?.version !== 1 || !Number.isSafeInteger(saved.day) ||
        !uniqueIds(saved.settlements) || !uniqueIds(saved.attempts) || !Array.isArray(saved.queue) ||
        !uniqueIds(saved.queue.map(row => row.id))) throw new TypeError('Invalid shop snapshot');
    const shop = new DailyShop({items, seed:saved.rng?.seed, now});
    shop.#day = saved.day;
    shop.#rng = SeededRng.restore(saved.rng);
    shop.#settlements = new Set(saved.settlements);
    shop.#attempts = new Set(saved.attempts);
    for (const kind of Object.keys(shop.#inventory)) {
      const slots = saved.inventory?.[kind];
      if (!uniqueIds(slots) || slots.length > items.limits[kind] ||
          slots.some(id => shop.#rows.get(id)?.kind !== kind)) throw new TypeError('Invalid daily inventory');
      shop.#inventory[kind] = [...slots];
    }
    const held = Object.values(shop.#inventory).flat();
    let last = -1;
    for (const [index, offer] of saved.queue.entries()) {
      const {id, runId, counter, unlocked, carried, attempt} = offer;
      const order = saved.settlements.indexOf(runId, last + 1);
      if (order < 0 || id !== offerKey(runId) || typeof unlocked !== 'boolean' || typeof carried !== 'boolean' ||
          (index > 0 && counter !== null) || (counter === null && (unlocked || carried || attempt)) ||
          (attempt !== null && (!shop.#attempts.has(attempt?.id) || !['pending','unknown'].includes(attempt.status) || unlocked)) ||
          (carried && (!attempt && !unlocked || held.length !== 0)) ||
          (counter !== null && (!uniqueIds(counter) || counter.length !== (carried ? 0 : items.counter_size) ||
            counter.some(key => !shop.#rows.has(key) || held.includes(key))))) {
        throw new TypeError('Invalid saved shop offer');
      }
      last = order;
      shop.#queue.push(copy({id, runId, counter, unlocked, carried, attempt}));
    }
    shop.#sync(now);
    return shop;
  }
}
