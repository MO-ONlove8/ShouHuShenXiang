// PROTOTYPE - NOT FOR PRODUCTION
// D319, D338, D339. design/daily-buff-execution-rules.md §§1–4.
// A run owns a detached loadout, battle-time cooldowns and the P05 payment index.
// No shop inventory, local time, random stream or account currency is read here.

const copy = value => structuredClone(value);
const reject = reason => ({accepted:false, reason});

export class DailyEffects {
  #table; #inventory; #equipped = new Map(); #usedAt = {};
  #payments = 0; #bonus = 0;

  constructor(table, inventory = {active:[], passive:[]}) {
    this.#table = copy(table ?? null);
    this.#inventory = {};
    for (const kind of ['active','passive']) {
      const ids = inventory?.[kind] ?? [];
      if (!Array.isArray(ids) || ids.length > (table?.limits?.[kind] ?? 0)) throw new RangeError('Invalid daily inventory');
      this.#inventory[kind] = [...ids];
      for (const id of ids) {
        const item = this.#table.items.find(entry => entry.id === id && entry.kind === kind);
        if (!item || this.#equipped.has(id)) throw new RangeError('Unknown or duplicate daily item');
        this.#equipped.set(id,item);
      }
    }
  }

  get table() { return copy(this.#table); }
  get attackMultiplier() { return this.#equipped.get('P01')?.attack_multiplier ?? 1; }

  // Always derive from the untouched base table, also on restore and restart.
  playerConfig(base) {
    const config = copy(base);
    const feather = this.#equipped.get('P02');
    const sand = this.#equipped.get('P04');
    const stone = this.#equipped.get('P08');
    if (stone) config.elements.attachment_duration_s = stone.attachment_duration_s;
    for (const [god,spec] of Object.entries(config.gods)) {
      if (feather) spec.body.interval_s /= feather.frequency_multiplier;
      if (sand) {
        if (god !== 'water') spec.innate.cooldown_s *= sand.cooldown_multiplier;
        spec.core.cooldown_s *= sand.cooldown_multiplier;
      }
    }
    return config;
  }

  #remaining(id, now, seconds) {
    const cast = this.#usedAt[id];
    return cast === undefined ? 0 : Math.max(0, cast + seconds - now);
  }
  damageMultiplier(now) {
    const burst = this.#equipped.get('A02');
    return burst && this.#remaining('A02', now, burst.duration_s) > 0 ? burst.damage_multiplier : 1;
  }

  view(now) {
    return {
      active: this.#inventory.active.map(id => {
        const item = this.#equipped.get(id);
        return {...item, remaining:this.#remaining(id,now,item.cooldown_s),
          activeRemaining:this.#remaining(id,now,item.duration_s ?? 0)};
      }),
      passive:this.#inventory.passive.map(id => ({...this.#equipped.get(id)})),
      bonusCoins:this.#bonus,
    };
  }

  // Equipped and ready -> successful cast -> cooldown -> ready.
  // Failed commands, drag cancellation and background time never consume a charge.
  check(id, now, {hasGod, hasPet, hasEnemy}) {
    const item = this.#equipped.get(id);
    if (item?.kind !== 'active') return reject('daily-not-owned');
    if (!item.implemented || !['A02','A08'].includes(id)) return reject('daily-not-implemented');
    if (this.#remaining(id, now, item.cooldown_s) > 0) return reject('daily-cooldown');
    if (!hasGod && !(id === 'A02' && hasPet)) return reject('daily-no-source');
    if (id === 'A08' && !hasEnemy) return reject('daily-no-target');
    return {accepted:true};
  }
  consume(id, now) {
    this.#usedAt[id] = now;
    return this.#equipped.get(id);
  }

  scheduleIncome(session) {
    const item = this.#equipped.get('P05');
    if (!item) return;
    const index = this.#payments + 1;
    // Compute the deadline from the absolute index to avoid drift across frames.
    const time = Number((item.interval_s * index).toPrecision(15));
    session.scheduleCombat({id:'P05:' + index, time, stage:'S2', order:[0,index], data:{kind:'P05',index}});
  }
  pay(session, index) {
    const item = this.#equipped.get('P05');
    if (!item || index !== this.#payments + 1 || session.result) return;
    const amount = Math.min(item.max_coins, item.first_coins + this.#payments * item.step_coins);
    if (!session.creditDaily(index,amount)) return;
    this.#payments++;
    this.#bonus += amount;
    this.scheduleIncome(session);
  }

  snapshot() {
    return copy({version:1, table:this.#table, inventory:this.#inventory, usedAt:this.#usedAt,
      payments:this.#payments, bonus:this.#bonus});
  }
  static restore(saved, now) {
    if (saved?.version !== 1) throw new TypeError('Invalid daily combat snapshot');
    const daily = new DailyEffects(saved.table,saved.inventory);
    for (const [id,at] of Object.entries(saved.usedAt)) {
      if (!daily.#equipped.get(id)?.implemented || !['A02','A08'].includes(id)
        || !Number.isFinite(at) || at < 0 || at > now) throw new RangeError('Invalid daily cooldown');
      daily.#usedAt[id] = at;
    }
    const bag = daily.#equipped.get('P05'), n = saved.payments;
    if (!Number.isSafeInteger(n) || n < 0 || (!bag && n)) throw new RangeError('Invalid daily payment count');
    const ramp = bag ? Math.min(n, Math.ceil((bag.max_coins - bag.first_coins) / bag.step_coins)) : 0;
    const expected = bag ? ramp * bag.first_coins + (ramp - 1) * ramp * bag.step_coins / 2 + (n - ramp) * bag.max_coins : 0;
    if (!Number.isSafeInteger(saved.bonus) || saved.bonus !== expected) throw new RangeError('Invalid daily bonus');
    daily.#payments = n;
    daily.#bonus = saved.bonus;
    return daily;
  }
}
