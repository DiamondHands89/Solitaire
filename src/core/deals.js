// Deal numbers. Deal #N is shuffle seed N, identical for every player.
// With "Winnable deals only" on (the default), the game skips deals the
// solver could not prove winnable; the proofs ship in deals-data.js.

import { DEAL_RANGE, WINNABLE } from './deals-data.js';
import { hashString } from './rng.js';

export { DEAL_RANGE };

const decode = (b64) => {
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const cache = {};
const bitsFor = (draw) => (cache[draw] ||= decode(WINNABLE[draw === 3 ? 3 : 1].bits));

export function isWinnable(draw, seed) {
  if (seed < 1 || seed > DEAL_RANGE) return false;
  return (bitsFor(draw)[seed >> 3] & (1 << (seed & 7))) !== 0;
}

export function winnableCount(draw) {
  return WINNABLE[draw === 3 ? 3 : 1].count;
}

/** First proven-winnable deal number ≥ `from` (wraps around after DEAL_RANGE). */
export function nextWinnable(draw, from) {
  let seed = Math.max(1, from | 0);
  for (let i = 0; i < DEAL_RANGE; i++, seed++) {
    if (seed > DEAL_RANGE) seed = 1;
    if (isWinnable(draw, seed)) return seed;
  }
  return 1;
}

/** Deal of the day: the same proven-winnable deal for everyone on that date. */
export function dailyDeal(dateKey) {
  const h = hashString('diamondclub-daily:' + dateKey);
  // Alternate draw modes through the week so dailies have variety.
  const draw = h % 7 < 5 ? 1 : 3;
  return { draw, seed: nextWinnable(draw, 1 + (h % DEAL_RANGE)) };
}

/** A random deal number (winnable if requested). */
export function randomDeal(draw, winnableOnly, rand = Math.random) {
  const seed = 1 + Math.floor(rand() * DEAL_RANGE);
  return winnableOnly ? nextWinnable(draw, seed) : seed;
}
