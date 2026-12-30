// PROTOTYPE - NOT FOR PRODUCTION
// D340, design/gdd/critical-cards-and-daily-shop.md §1. One roll per hit identity.
// No mutable random cursor and no dependency on the order in which targets are visited.
import {integer, finite, GOD_IDS} from './rules.mjs';

const BASIS = 10000;

export function criticalProfile(playerConfig, trainingCounts, god, progression, battleConfig) {
  if (!GOD_IDS.includes(god)) throw new RangeError('Unknown critical source');
  const n = integer(trainingCounts?.[god] ?? 0, 'training count');
  const c = playerConfig.critical;
  const base = integer(c.base_bp, 'base_bp');
  const step = integer(c.training_step_bp, 'training_step_bp', 1);
  const trainedCap = integer(c.training_cap_bp, 'training_cap_bp', base);
  const finalCap = integer(c.cap_bp, 'cap_bp', trainedCap);
  if (finalCap > BASIS) throw new RangeError('Invalid critical cap');
  const trained = Math.min(trainedCap, base + Math.min(n, Math.ceil((trainedCap - base) / step)) * step);
  const team = progression?.normal?.team_critical === true ? integer(c.team_bonus_bp, 'team_bonus_bp') : 0;
  const attackBonus = n ? integer(n * integer(battleConfig.training.attack_step, 'attack_step', 1), 'attack bonus') : 0;
  return {
    criticalBp: Math.min(finalCap, trained + team),
    criticalMultiplier: finite(c.damage_multiplier, 'damage_multiplier', 1),
    attackBonus,
  };
}

// JSON array encoding keeps IDs containing delimiters unambiguous. FNV-1a then
// the MurmurHash3 finalizer spreads adjacent seeds and successive hit numbers.
export function criticalRoll(seed, sourceId, attackId, segmentId, originalId, lifeSegmentId) {
  const key = JSON.stringify(['crit-v1', seed, sourceId, attackId, segmentId, originalId, lifeSegmentId]);
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  // Rejection sampling avoids assigning some basis points an extra value.
  const limit = Math.floor(0x100000000 / BASIS) * BASIS;
  for (;;) {
    let bits = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    bits = Math.imul(bits ^ (bits >>> 13), 0xc2b2ae35);
    bits = (bits ^ (bits >>> 16)) >>> 0;
    if (bits < limit) return bits % BASIS;
    h = (h + 1) | 0;
  }
}
