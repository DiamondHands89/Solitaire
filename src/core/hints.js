// Turns solver moves into game actions, and provides a heuristic hint for
// when the solver runs out of budget.

import { rankOf, suitOf } from './cards.js';
import { talonOf, reachableTalon } from './klondike.js';

/**
 * Next concrete action for solver step `m` in `game`:
 *   { kind: 'move', from, index, to }  or  { kind: 'draw' }
 * Talon steps need draws (and recycles) until the card is on top of the waste.
 */
export function stepToAction(game, m) {
  switch (m.t) {
    case 'TF':
      return { kind: 'move', from: 't' + m.c, index: game.s.tab[m.c].up.length - 1, to: 'f' + suitOf(m.card) };
    case 'TT':
      return { kind: 'move', from: 't' + m.c, index: m.k, to: 't' + m.d };
    case 'FT':
      return { kind: 'move', from: 'f' + m.s, index: game.s.found[m.s].length - 1, to: 't' + m.d };
    case 'WF':
    case 'WT':
      if (game.topOf('w') === m.card) {
        return { kind: 'move', from: 'w', index: game.s.waste.length - 1, to: m.t === 'WF' ? 'f' + suitOf(m.card) : 't' + m.d };
      }
      return { kind: 'draw' };
    default:
      return null;
  }
}

/**
 * Plays a whole solver path on `game`. Returns true if every step applied.
 * With `tolerant`, a foundation step whose card is already on its foundation
 * at that moment (e.g. auto-collect got there first) counts as done.
 */
export function playPath(game, path, onAction, { tolerant = false } = {}) {
  for (const m of path) {
    if (tolerant && isDone(game, m)) continue;
    let guard = 200;
    for (;;) {
      const a = stepToAction(game, m);
      if (!a || --guard < 0) return false;
      if (a.kind === 'draw') {
        if (!game.drawStock()) return false;
        onAction?.(a);
        continue;
      }
      if (!game.move(a.from, a.index, a.to)) return false;
      onAction?.(a);
      break;
    }
  }
  return true;
}

const isDone = (game, m) => (m.t === 'TF' || m.t === 'WF') && game.s.found[suitOf(m.card)].includes(m.card);

/**
 * Re-validates a previously solved plan against the current position.
 * Leading steps the player already made (or auto-collect already did) are
 * dropped; the rest is replayed on a clone. Returns the remaining winning
 * steps, or null if the player has left the plan and it must be re-solved.
 * Keeping one plan stops hints from flip-flopping between equally good
 * stock targets (which made "draw" hints cycle forever).
 */
export function continuePlan(game, plan) {
  for (let skip = 0; skip <= Math.min(2, plan.length); skip++) {
    let rest = plan.slice(skip);
    while (rest.length && isDone(game, rest[0])) rest = rest.slice(1);
    if (!rest.length) return null;
    const clone = game.clone();
    if (playPath(clone, rest, null, { tolerant: true }) && clone.isWon()) return rest;
  }
  return null;
}

/** How many stock taps until `card` is on top of the waste (0 if it already is). */
export function drawsUntil(game, card) {
  const g = game.clone();
  for (let n = 0; n < 80; n++) {
    if (g.topOf('w') === card) return n;
    if (!g.drawStock()) return -1;
  }
  return -1;
}

/**
 * A good-enough hint without search, in priority order:
 * foundation plays, moves that reveal a face-down card, waste plays,
 * a king into an empty column, otherwise draw.
 */
export function heuristicHint(game) {
  const { tab, waste } = game.s;
  const best = [];
  const add = (score, a) => best.push({ score, a });

  for (let i = 0; i < 7; i++) {
    const up = tab[i].up;
    if (up.length) {
      const to = 'f' + suitOf(up[up.length - 1]);
      if (game.canMove('t' + i, up.length - 1, to)) add(100 + (up.length === 1 && tab[i].down.length ? 20 : 0), { kind: 'move', from: 't' + i, index: up.length - 1, to });
    }
  }
  if (waste.length) {
    const c = waste[waste.length - 1];
    const to = 'f' + suitOf(c);
    if (game.canMove('w', waste.length - 1, to)) add(95, { kind: 'move', from: 'w', index: waste.length - 1, to });
  }
  for (let i = 0; i < 7; i++) {
    const { up, down } = tab[i];
    for (let k = 0; k < up.length; k++) {
      if (!game.isMovable('t' + i, k)) continue;
      for (let d = 0; d < 7; d++) {
        if (d === i || !game.canMove('t' + i, k, 't' + d)) continue;
        const destEmpty = !tab[d].up.length;
        if (k === 0 && down.length) add(80 + down.length - (destEmpty ? 5 : 0), { kind: 'move', from: 't' + i, index: k, to: 't' + d });
        else if (k > 0) {
          const exposed = up[k - 1];
          if (game.s.found[suitOf(exposed)].length === rankOf(exposed) - 1) add(70, { kind: 'move', from: 't' + i, index: k, to: 't' + d });
        }
      }
    }
  }
  if (waste.length) {
    const i = waste.length - 1;
    for (let d = 0; d < 7; d++) {
      if (game.canMove('w', i, 't' + d)) add(tab[d].up.length ? 60 : 40, { kind: 'move', from: 'w', index: i, to: 't' + d });
    }
  }
  best.sort((a, b) => b.score - a.score);
  if (best.length) return best[0].a;
  const { talon, w } = talonOf(game.s);
  if (reachableTalon(talon.length, w, game.draw).length) return { kind: 'draw' };
  return null;
}
