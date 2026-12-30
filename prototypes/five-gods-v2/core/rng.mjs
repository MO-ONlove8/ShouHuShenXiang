// PROTOTYPE - NOT FOR PRODUCTION
// H1 deterministic random stream; the session owns and snapshots this once.

const UINT32_RANGE = 0x100000000;
const STEP = 0x6D2B79F5;

function uint32(value, name) {
  if (!Number.isInteger(value) || value < 0 || value >= UINT32_RANGE) {
    throw new RangeError(`${name} must be a uint32`);
  }
}

/** Mulberry32 with an explicit uint32 seed, including zero. No implicit entropy. */
export class SeededRng {
  #seed;
  #state;
  #draws = 0;

  constructor({seed}) {
    uint32(seed, 'seed');
    this.#seed = seed;
    this.#state = seed;
  }

  /** One reproducible value in [0,1). */
  next() {
    if (this.#draws === Number.MAX_SAFE_INTEGER) throw new RangeError('Random draw counter exhausted');
    this.#state = (this.#state + STEP) >>> 0;
    this.#draws++;
    let value = this.#state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / UINT32_RANGE;
  }

  snapshot() {
    return {version: 1, algorithm: 'mulberry32', seed: this.#seed, state: this.#state, draws: this.#draws};
  }

  static restore(saved) {
    if (!saved || saved.version !== 1 || saved.algorithm !== 'mulberry32') {
      throw new TypeError('Unsupported random snapshot');
    }
    uint32(saved.seed, 'saved seed');
    uint32(saved.state, 'saved state');
    if (!Number.isSafeInteger(saved.draws) || saved.draws < 0) throw new RangeError('Invalid saved draw count');
    const expected = Number((BigInt(saved.seed) + BigInt(STEP) * BigInt(saved.draws)) & 0xFFFFFFFFn);
    if (saved.state !== expected) throw new TypeError('Random state disagrees with seed and draw count');
    const rng = new SeededRng({seed: saved.seed});
    rng.#state = saved.state;
    rng.#draws = saved.draws;
    return rng;
  }
}
