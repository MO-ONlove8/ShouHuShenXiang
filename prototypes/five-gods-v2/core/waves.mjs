// PROTOTYPE - NOT FOR PRODUCTION
// stage-wave-composition.md §5: real wave starts, overlap and all-opened-wave clear guard.
import { finite, integer } from './rules.mjs';

export class WaveDirector {
  #config;
  #plan;
  #state;

  constructor({ config, plan }) {
    if (!Array.isArray(plan) || plan.length !== config.rules.original_enemy_count) throw new TypeError('Invalid wave plan');
    this.#config = config;
    this.#plan = structuredClone(plan);
    this.#state = { version: 1, current: 0, starts: [], spawnedIds: [], lastTransitionAt: null };
  }

  get current() { return this.#state.current; }
  get starts() { return structuredClone(this.#state.starts); }
  get allSpawned() { return this.#state.spawnedIds.length === this.#plan.length; }

  #open(now, round, reason) {
    this.#state.current++;
    const wave = this.#state.current;
    this.#state.lastTransitionAt = now;
    this.#state.starts.push({ wave, at: now, round, reason });
    return { wave, at: now, round, reason,
      spawns: this.#plan.filter(row => row.wave === wave).map(row => ({ ...structuredClone(row), time: now + row.at_s })),
      deadline: wave < this.#config.waves.length ? now + this.#config.rules.wave_interval_s : null };
  }

  start({ now = 0, round = 0 } = {}) {
    finite(now, 'wave start'); integer(round, 'wave round');
    if (this.current !== 0) return null;
    return this.#open(now, round, 'initial');
  }

  markSpawned(originalId) {
    const row = this.#plan.find(item => item.id === originalId);
    if (!row || row.wave > this.current) throw new RangeError('Spawn outside opened waves');
    if (this.#state.spawnedIds.includes(originalId)) return false;
    this.#state.spawnedIds.push(originalId);
    return true;
  }

  /** Called only at a drained S8 boundary. A deadline for an already-advanced wave is stale. */
  consider({ now, round, targets, expectedWave = this.current }) {
    finite(now, 'wave boundary'); integer(round, 'wave round');
    if (expectedWave !== this.current || this.current === 0 || this.current === this.#config.waves.length ||
        this.#state.lastTransitionAt === now) return null;
    const start = this.#state.starts.at(-1);
    if (now < start.at) throw new RangeError('Wave time moved backwards');
    const timedOut = now >= start.at + this.#config.rules.wave_interval_s;
    const allCurrentSpawned = this.#plan.filter(row => row.wave === this.current)
      .every(row => this.#state.spawnedIds.includes(row.id));
    const uncleared = targets.some(target => target.status === 'alive' || target.status === 'pending_revive');
    if (!timedOut && !(allCurrentSpawned && !uncleared)) return null;
    return this.#open(now, round + 1, timedOut ? 'interval' : 'cleared');
  }

  snapshot() { return structuredClone(this.#state); }

  static restore(saved, { config, plan }) {
    if (!saved || saved.version !== 1) throw new TypeError('Unsupported wave snapshot');
    const result = new WaveDirector({ config, plan });
    integer(saved.current, 'current wave');
    if (saved.current > config.waves.length || saved.starts.length !== saved.current) throw new RangeError('Invalid wave state');
    const knownIds = new Set(plan.filter(row => row.wave <= saved.current).map(row => row.id));
    if (new Set(saved.spawnedIds).size !== saved.spawnedIds.length || saved.spawnedIds.some(id => !knownIds.has(id))) throw new TypeError('Invalid spawn ledger');
    result.#state = structuredClone(saved);
    return result;
  }
}
