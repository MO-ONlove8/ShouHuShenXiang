// PROTOTYPE - NOT FOR PRODUCTION
// D341. design/gdd/critical-cards-and-daily-shop.md §2.
// One FIFO head owns one verified upgrade. RunSession owns the card RNG.

const TYPES = Object.freeze(['wind', 'thunder', 'water', 'fire', 'ice']);

function copyData(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!value || typeof value !== 'object' || seen.has(value)) throw new TypeError('Choice state must be acyclic JSON data');
  seen.add(value);
  const copy = Array.isArray(value)
    ? Array.from(value, (entry) => copyData(entry, seen))
    : Object.fromEntries(Object.keys(value).map((key) => [key, copyData(value[key], seen)]));
  seen.delete(value);
  return copy;
}

function requireId(value, label = 'id') {
  if (typeof value !== 'string' || value.length === 0) throw new TypeError(`${label} must be a nonempty string`);
}

function uniqueIds(value, label) {
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an ID array`);
  value.forEach((id) => requireId(id, label));
  if (new Set(value).size !== value.length) throw new TypeError(`${label} contains duplicates`);
  return [...value];
}

function unitTypes(value) {
  if (!Array.isArray(value) || !Array.from(value).every((type) => TYPES.includes(type))) throw new TypeError('unitTypes must contain known god types');
  return [...new Set(value)].sort();
}

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

function catalogue(input) {
  const rawCards = Array.isArray(input) ? input : input?.cards;
  if (!Array.isArray(rawCards) || !rawCards.length) throw new TypeError('cards must be a nonempty catalogue');
  const cards = Array.from(rawCards, (raw) => {
    if (!raw || typeof raw !== 'object') throw new TypeError('Each card must be an object');
    requireId(raw.id, 'card.id');
    // D340: 'team' is a scope for one-time upgrades, never a summonable god or core track.
    const teamUpgrade = raw.unit_type === 'team' && raw.kind === 'normal';
    if (!teamUpgrade && !TYPES.includes(raw.unit_type)) throw new RangeError('Unknown card.unit_type');
    if (!['normal', 'core'].includes(raw.kind)) throw new RangeError('Unknown card.kind');
    if (![1, 2].includes(raw.level) || (raw.kind === 'normal' && raw.level !== 1)) throw new RangeError('Invalid card.level');
    return freeze({ id: raw.id, unit_type: raw.unit_type, kind: raw.kind, level: raw.level, name: String(raw.name ?? raw.id), requires: uniqueIds(raw.requires, 'card.requires') });
  }).sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  const byId = new Map(cards.map((card) => [card.id, card]));
  if (byId.size !== cards.length) throw new TypeError('Duplicate card IDs');
  const visited = new Set();
  const visiting = new Set();
  const visit = (card) => {
    if (visiting.has(card.id)) throw new TypeError('Cyclic card prerequisites');
    if (visited.has(card.id)) return;
    visiting.add(card.id);
    for (const id of card.requires) {
      if (!byId.has(id)) throw new TypeError(`Missing card prerequisite ${id}`);
      visit(byId.get(id));
    }
    visiting.delete(card.id);
    visited.add(card.id);
  };
  cards.forEach(visit);
  if (!Array.isArray(input) && (input.schema_version !== 1 || input.max_candidates !== 3 || input.max_selections !== 2 || !['[1,2]','[0,1,2]'].includes(JSON.stringify(input.allowed_lock_counts)))) {
    throw new TypeError('Unsupported choice catalogue rules');
  }
  return cards;
}

const fail = (reason, extra = {}) => ({ accepted: false, reason, ...extra });

/**
 * Reads externally configured positive per-card weights. Equal candidate-card
 * weights are H1's explicit prototype setting, not a hidden default here.
 */
export class ChoiceQueue {
  #cards;
  #byId;
  #rng;
  #weights;
  #acquired = new Set();
  #receipts = new Set();
  #entries = [];
  #earned = 0;
  #opened = false;
  #unitTypes = [];

  constructor({ cards, rng, weights } = {}) {
    this.#cards = catalogue(cards);
    this.#byId = new Map(this.#cards.map((card) => [card.id, card]));
    if (!rng || typeof rng.next !== 'function') throw new TypeError('rng.next() is required');
    this.#rng = rng;
    if (!weights || typeof weights !== 'object' || Array.isArray(weights)) throw new TypeError('Explicit card weights are required');
    this.#weights = Object.fromEntries(this.#cards.map((card) => {
      const weight = Object.hasOwn(weights, card.id) ? weights[card.id] : undefined;
      if (!Number.isFinite(weight) || weight <= 0) throw new RangeError(`A positive weight is required for ${card.id}`);
      return [card.id, weight];
    }));
  }

  get isOpen() { return this.#opened; }
  get pendingCount() { return this.#entries.length; }
  get progression() {
    const normal = {};
    const core = Object.fromEntries(TYPES.map((type) => [type, 0]));
    for (const card of this.#cards) {
      if (card.kind === 'normal') normal[card.id] = this.#acquired.has(card.id);
      else if (this.#acquired.has(card.id)) core[card.unit_type] = Math.max(core[card.unit_type], card.level);
    }
    return { acquired: [...this.#acquired].sort(), normal, core };
  }

  #eligible(types) {
    if (!types.length) return [];
    return this.#cards.filter((card) =>
      (card.unit_type === 'team' || types.includes(card.unit_type)) &&
      !this.#acquired.has(card.id) && card.requires.every((id) => this.#acquired.has(id)));
  }

  #draw(pool, count) {
    const remaining = [...pool];
    const picked = [];
    while (picked.length < count && remaining.length) {
      const random = this.#rng.next();
      if (!Number.isFinite(random) || random < 0 || random >= 1) throw new RangeError('rng.next() must return a number in [0, 1)');
      // Normalize before summing so finite large weights cannot overflow.
      const largest = Math.max(...remaining.map((card) => this.#weights[card.id]));
      const weights = remaining.map((card) => this.#weights[card.id] / largest);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      let cursor = random * total;
      let index = remaining.length - 1;
      for (let offset = 0; offset < remaining.length; offset += 1) {
        cursor -= weights[offset];
        if (cursor < 0) { index = offset; break; }
      }
      picked.push(remaining.splice(index, 1)[0].id);
    }
    return picked;
  }

  #view() {
    const head = this.#entries[0];
    if (!head) return null;
    return {
      id: head.id,
      generated: head.generated,
      candidates: head.slots.flatMap((id, slotIndex) => id === null ? [] : [{ ...copyData(this.#byId.get(id)), slot_index: slotIndex }]),
      selected: [...head.selected],
      locked: [...head.locked],
      invalidated_ids: [...head.invalidatedIds],
      refresh_used: head.refreshCount > 0,
      refresh_count: head.refreshCount,
      refresh_reason: this.#refreshPlan(head).reason ?? null,
      double_used: false,
      refresh_entitled: head.upgradeReceipt !== null,
      double_entitled: head.upgradeReceipt !== null,
      entitlement_adapter: 'local_receipt_only',
    };
  }

  #openFailure() { return this.#opened && this.#entries.length ? null : fail('not_open'); }

  #invalidCandidates(head, eligible) {
    const legal = new Set(eligible.map((card) => card.id));
    return head.slots.filter((id) => id !== null && !legal.has(id));
  }

  syncEarned(totalOpportunities) {
    if (!Number.isSafeInteger(totalOpportunities) || totalOpportunities < 0) throw new RangeError('totalOpportunities must be a nonnegative safe integer');
    const added = Math.max(0, totalOpportunities - this.#earned);
    for (let number = this.#earned + 1; number <= totalOpportunities; number += 1) {
      this.#entries.push({ id: `choice-${number}`, generated: false, slots: [], selected: [], locked: [],
        upgradeReceipt: null, refreshCount: 0, eligibleIds: [], retiredIds: [], invalidatedIds: [] });
    }
    this.#earned = Math.max(this.#earned, totalOpportunities);
    return { accepted: true, added, total: this.#earned };
  }

  open({ unitTypes: inputTypes } = {}) {
    if (this.#opened) return fail('already_open', { choice: this.#view() });
    const head = this.#entries[0];
    if (!head) return fail('no_pending_opportunity');
    const types = unitTypes(inputTypes);
    const eligible = this.#eligible(types);
    const invalid = this.#invalidCandidates(head, eligible);
    // UX-OPEN-04 trial: preserve valid slots and disclose lost ones. Never
    // use a roster change to reroll the rest of the screen or clear the ad.
    const slots = Array.from({ length: 3 }, (_, index) => {
      const id = head.slots[index];
      return invalid.includes(id) ? null : id ?? null;
    });
    const pool = eligible.filter(card => !slots.includes(card.id));
    const added = this.#draw(pool, slots.filter(id => id === null).length);
    let cursor = 0;
    for (let index = 0; index < slots.length && cursor < added.length; index += 1) {
      if (slots[index] === null) slots[index] = added[cursor++];
    }
    head.slots = slots;
    head.selected = head.selected.filter(id => slots.includes(id));
    head.locked = head.locked.filter(id => slots.includes(id));
    head.retiredIds = head.retiredIds.filter(id => !slots.includes(id));
    if (invalid.length) head.invalidatedIds = invalid;
    head.generated = true;
    head.eligibleIds = eligible.map((card) => card.id);
    this.#unitTypes = types;
    this.#opened = true;
    const choice = this.#view();
    return { accepted: true, choice, ...(invalid.length ? { invalid } : {}), ...(choice.candidates.length ? {} : { reason: 'no_candidates' }) };
  }

  defer() {
    const failure = this.#openFailure();
    if (failure) return failure;
    this.#opened = false;
    return { accepted: true, choice: this.#view() };
  }

  toggleSelect(cardId) {
    const failure = this.#openFailure();
    if (failure) return failure;
    const head = this.#entries[0];
    if (!head.slots.includes(cardId) || cardId === null) return fail('card_not_current');
    if (head.selected.includes(cardId)) head.selected = head.selected.filter((id) => id !== cardId);
    else {
      if (head.selected.length >= (head.upgradeReceipt ? 2 : 1)) return fail(head.upgradeReceipt ? 'selection_limit' : 'double_not_entitled');
      head.selected.push(cardId);
    }
    return { accepted: true, selected: [...head.selected] };
  }

  toggleLock(cardId) {
    const failure = this.#openFailure();
    if (failure) return failure;
    const head = this.#entries[0];
    if (!head.slots.includes(cardId) || cardId === null) return fail('card_not_current');
    if (head.locked.includes(cardId)) head.locked = head.locked.filter((id) => id !== cardId);
    else {
      if (head.locked.length >= 2) return fail('lock_limit');
      head.locked.push(cardId);
    }
    return { accepted: true, locked: [...head.locked] };
  }

  #refreshPlan(head) {
    if (!head.slots.some(id => id !== null)) return { reason: 'no_candidates' };
    if (![0, 1, 2].includes(head.locked.length)) return { reason: 'invalid_lock_count' };
    const positions = head.slots.flatMap((id, index) => id !== null && !head.locked.includes(id) ? [index] : []);
    if (!positions.length) return { reason: 'no_replaceable_slot' };
    const pool = head.eligibleIds.filter(id => !head.slots.includes(id)).map(id => this.#byId.get(id));
    if (!pool.length) return { reason: 'no_legal_replacements' };
    return { positions, pool };
  }

  /** Explicit local adapter only: this records no advertisement/share verification. */
  grantEntitlement({ receiptId, choiceId, kind } = {}) {
    requireId(receiptId, 'receiptId');
    requireId(choiceId, 'choiceId');
    if (this.#receipts.has(receiptId)) return fail('duplicate_receipt');
    if (kind !== 'upgrade') return fail('unknown_entitlement');
    const head = this.#entries[0];
    if (!head || head.id !== choiceId) return fail('choice_mismatch');
    const failure = this.#openFailure();
    if (failure) return failure;
    if (head.upgradeReceipt) return fail('already_entitled');
    if (head.slots.filter((id) => id !== null).length < 2) return fail('insufficient_candidates');
    head.upgradeReceipt = receiptId;
    this.#receipts.add(receiptId);
    return { accepted: true, receiptId, choiceId, kind, adapter: 'local' };
  }

  refresh() {
    const failure = this.#openFailure();
    if (failure) return failure;
    const head = this.#entries[0];
    if (!head.upgradeReceipt) return fail('refresh_not_entitled');
    const plan = this.#refreshPlan(head);
    if (plan.reason) return fail(plan.reason);
    const replacements = this.#draw(plan.pool, plan.positions.length);
    const slots = [...head.slots];
    // Only the current screen is excluded. Keep one rotation for diagnostics.
    head.retiredIds = [];
    plan.positions.forEach((position, index) => {
      if (!replacements[index]) return; // Short pools preserve unreplaced valid candidates.
      head.retiredIds.push(slots[position]);
      slots[position] = replacements[index];
    });
    head.slots = slots;
    head.selected = head.selected.filter((id) => slots.includes(id));
    head.refreshCount++;
    return { accepted: true, choice: this.#view() };
  }

  confirm() {
    const failure = this.#openFailure();
    if (failure) return failure;
    const head = this.#entries[0];
    const invalid = this.#invalidCandidates(head, this.#eligible(this.#unitTypes));
    if (invalid.length) return fail('candidate_invalidation_pending', { invalid });
    if (!head.selected.length) return fail('selection_required');
    if (head.selected.length > (head.upgradeReceipt ? 2 : 1)) return fail('selection_limit');
    const applied = [...head.selected];
    for (const id of applied) this.#acquired.add(id);
    this.#entries.shift();
    this.#opened = false;
    this.#unitTypes = [];
    return { accepted: true, applied, completedChoiceId: head.id, pendingCount: this.pendingCount };
  }

  snapshot() {
    const state = copyData({
      version: 2, catalogue: JSON.stringify(this.#cards), earned: this.#earned,
      opened: this.#opened, unitTypes: this.#unitTypes, weights: this.#weights,
      acquired: [...this.#acquired].sort(), receipts: [...this.#receipts].sort(), entries: this.#entries,
    });
    for (const entry of state.entries) {
      // Presentation aliases derived from one receipt, never separate grants.
      entry.refreshEntitled = entry.doubleEntitled = entry.upgradeReceipt !== null;
      entry.refreshUsed = entry.refreshCount > 0;
      entry.refreshReason = entry.generated ? this.#refreshPlan(entry).reason ?? null : null;
    }
    return state;
  }

  /** Trusted same-build snapshot; the session restores the choice RNG separately. */
  static restore(input, { cards, rng } = {}) {
    const saved = copyData(input);
    if (!saved || saved.version !== 2) throw new TypeError('Unsupported choice snapshot');
    const queue = new ChoiceQueue({ cards, rng, weights: saved.weights });
    if (saved.catalogue !== JSON.stringify(queue.#cards)) throw new TypeError('Choice catalogue mismatch');
    if (!Number.isSafeInteger(saved.earned) || saved.earned < 0 || typeof saved.opened !== 'boolean' || !Array.isArray(saved.entries) || saved.entries.length > saved.earned) throw new TypeError('Invalid saved choice counters');
    queue.#acquired = new Set(uniqueIds(saved.acquired, 'acquired'));
    for (const id of queue.#acquired) {
      const card = queue.#byId.get(id);
      if (!card || card.requires.some((required) => !queue.#acquired.has(required))) throw new TypeError('Invalid saved progression');
    }
    queue.#receipts = new Set(uniqueIds(saved.receipts, 'receipts'));
    queue.#unitTypes = unitTypes(saved.unitTypes);
    const completed = saved.earned - saved.entries.length;
    if (queue.#acquired.size < completed || queue.#acquired.size > completed * 2) throw new TypeError('Saved growth does not match completed opportunities');
    saved.entries.forEach((entry, index) => {
      if (!entry || entry.id !== `choice-${completed + index + 1}` || typeof entry.generated !== 'boolean' || !Array.isArray(entry.slots) || entry.slots.length > 3) throw new TypeError('Invalid saved FIFO entry');
      const candidates = uniqueIds(entry.slots.filter((id) => id !== null), 'candidates');
      if (candidates.some((id) => !queue.#byId.has(id) || queue.#acquired.has(id))) throw new TypeError('Invalid saved candidates');
      const selected = uniqueIds(entry.selected, 'selected');
      const locked = uniqueIds(entry.locked, 'locked');
      if (selected.length > (entry.doubleEntitled ? 2 : 1) || locked.length > 2 || [...selected, ...locked].some((id) => !candidates.includes(id))) throw new TypeError('Invalid saved selection/locks');
      for (const key of ['refreshUsed', 'refreshEntitled', 'doubleEntitled']) if (typeof entry[key] !== 'boolean') throw new TypeError('Invalid entitlement flags');
      const upgraded = entry.upgradeReceipt !== null;
      if ((upgraded && !queue.#receipts.has(entry.upgradeReceipt)) || entry.doubleEntitled !== upgraded || entry.refreshEntitled !== upgraded ||
          !Number.isSafeInteger(entry.refreshCount) || entry.refreshCount < 0 || entry.refreshUsed !== (entry.refreshCount > 0) ||
          (entry.refreshUsed && !upgraded)) throw new TypeError('Invalid saved upgrade');
      for (const key of ['eligibleIds', 'retiredIds', 'invalidatedIds']) {
        if (uniqueIds(entry[key], key).some((id) => !queue.#byId.has(id))) throw new TypeError('Unknown saved candidate history');
      }
      if (entry.generated) {
        const eligible = queue.#eligible(queue.#unitTypes).map(card => card.id);
        if (entry.slots.length !== 3 || JSON.stringify(entry.eligibleIds) !== JSON.stringify(eligible) ||
            candidates.length !== Math.min(3, eligible.length) || candidates.some(id => !eligible.includes(id))) {
          throw new TypeError('Saved candidates must match pre-confirmation eligibility');
        }
      }
      if (entry.retiredIds.some((id) => candidates.includes(id))) throw new TypeError('Retired cards cannot be current candidates');
      if ((!entry.generated || index > 0) && (entry.generated || entry.slots.length || selected.length || locked.length || upgraded || entry.eligibleIds.length || entry.retiredIds.length || entry.invalidatedIds.length)) throw new TypeError('Future opportunities cannot be generated in advance');
      delete entry.refreshEntitled;
      delete entry.doubleEntitled;
      delete entry.refreshUsed;
      delete entry.refreshReason;
    });
    const used = queue.#receipts.size - (saved.entries[0]?.upgradeReceipt ? 1 : 0);
    if (used > completed || queue.#acquired.size > completed + used) throw new TypeError('Saved growth and ad receipts disagree');
    if (saved.opened && (!saved.entries.length || !saved.entries[0].generated)) throw new TypeError('Open queue requires a generated head');
    queue.#entries = saved.entries;
    queue.#earned = saved.earned;
    queue.#opened = saved.opened;
    return queue;
  }
}
