// PROTOTYPE - NOT FOR PRODUCTION
// D295, D296, D298, D340. Only successful training counts enter the run.
// The trial wallet is local to the preview, never the battle or an account.
import {GOD_IDS, integer} from './rules.mjs';

export function trainingSnapshot(config, input = {}) {
  if (input == null || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(god => !GOD_IDS.includes(god))) throw new TypeError('Invalid training counts');
  const counts = {};
  for (const god of GOD_IDS) {
    const n = integer(Object.hasOwn(input, god) ? input[god] : 0, 'training count');
    if (n) integer(config.rules.base_attack + n * integer(config.training.attack_step, 'attack_step', 1), 'trained attack');
    counts[god] = n;
  }
  if (!validGap(config, counts)) throw new RangeError('Invalid training gap');
  return Object.freeze(counts);
}

function validGap(config, counts) {
  if (!config.training) return GOD_IDS.every(god => counts[god] === 0);
  const {attack_step, gap_numerator, gap_denominator} = config.training;
  const bases = GOD_IDS.map(id => integer(config.rules.base_attack + counts[id] * attack_step, 'trained attack'));
  return BigInt(Math.max(...bases)) * BigInt(integer(gap_denominator, 'gap denominator', 1)) <=
    BigInt(Math.min(...bases)) * BigInt(integer(gap_numerator, 'gap numerator', 1));
}

export function trainOnce(config, state, god) {
  if (!GOD_IDS.includes(god)) throw new RangeError('Unknown god');
  const {cost} = config.training;
  const balance = integer(state.balance, 'training balance');
  if (balance < integer(cost, 'training cost', 1)) return {accepted:false, reason:'insufficient-training-balance'};
  const current = trainingSnapshot(config, state.counts);
  const counts = Object.freeze({...current, [god]:current[god] + 1});
  if (!validGap(config, counts)) return {accepted:false, reason:'training-gap'};
  return {accepted:true, balance:balance - cost, counts};
}

// Replay legal, round-robin training in an isolated preview. The live game has
// no account wallet yet. A settings choice can never grant spendable currency.
export function previewTraining(config, rounds) {
  if (rounds === 0) return trainingSnapshot(config);
  if (!config.training?.preview_counts.includes(rounds)) throw new RangeError('Invalid training preview');
  let state = {balance: rounds * GOD_IDS.length * config.training.cost, counts:{}};
  for (let round = 0; round < rounds; round++) {
    for (const god of GOD_IDS) {
      state = trainOnce(config, state, god);
      if (!state.accepted) throw new Error(state.reason);
    }
  }
  return state.counts;
}
