// Klondike rules engine — pure logic, no DOM (unit-tested in tests/).
//
// Piles are addressed by short refs:
//   's'          stock (face down, top = last element)
//   'w'          waste (top = last element)
//   'f0'..'f3'   foundations, slot i holds suit i (♠ ♥ ♣ ♦)
//   't0'..'t6'   tableau columns, each { down: [...], up: [...] }
//
// Every mutating action pushes a snapshot first, so undo is exact and
// unlimited. Snapshots are tiny (52 small ints), so a few hundred cost little.

import { mulberry32, shuffle } from './rng.js';
import { rankOf, suitOf, stacksOn } from './cards.js';

export const SCORE = {
  wasteToTableau: 5,
  toFoundation: 10,
  flip: 5,
  foundationToTableau: -15,
};

/** Deals a shuffled deck the classic way: 7 columns of 1..7, top card up. */
export function dealCards(seed) {
  const deck = shuffle(Array.from({ length: 52 }, (_, i) => i), mulberry32(seed));
  const tab = Array.from({ length: 7 }, () => ({ down: [], up: [] }));
  let k = 0;
  for (let row = 0; row < 7; row++) {
    for (let col = row; col < 7; col++) {
      const c = deck[k++];
      if (col === row) tab[col].up.push(c);
      else tab[col].down.push(c);
    }
  }
  return { stock: deck.slice(k), waste: [], found: [[], [], [], []], tab };
}

const cloneState = (s) => ({
  stock: s.stock.slice(),
  waste: s.waste.slice(),
  found: s.found.map((f) => f.slice()),
  tab: s.tab.map((t) => ({ down: t.down.slice(), up: t.up.slice() })),
});

/**
 * The stock and waste flattened into one "talon" list in draw order:
 * waste bottom→top, then stock top→bottom. `w` = cards currently in the waste.
 */
export function talonOf(s) {
  return { talon: s.waste.concat(s.stock.slice().reverse()), w: s.waste.length };
}

/**
 * Talon indices that can become the waste top by drawing (and recycling,
 * which is unlimited). Draw-1 reaches everything; draw-3 only every third card.
 */
export function reachableTalon(len, w, draw) {
  if (len === 0) return [];
  if (draw === 1) return Array.from({ length: len }, (_, i) => i);
  const set = new Set();
  if (w > 0) set.add(w - 1);
  for (let p = w; p < len; ) { p = Math.min(p + 3, len); set.add(p - 1); }
  for (let p = 0; p < len; ) { p = Math.min(p + 3, len); set.add(p - 1); }
  return [...set];
}

/** Solver input for any state, e.g. a history snapshot (see core/solver.js). */
export function solverInputOf(s, draw) {
  const { talon, w } = talonOf(s);
  return {
    draw,
    found: s.found.map((f) => f.length),
    cols: s.tab.map((t) => ({ down: t.down.slice(), up: t.up.slice() })),
    talon,
    w,
  };
}

export class Klondike {
  constructor({ seed = 1, draw = 1 } = {}) {
    this.seed = seed;
    this.draw = draw === 3 ? 3 : 1;
    this.s = dealCards(seed);
    this.score = 0;
    this.moves = 0;
    this.passes = 0;
    this.undos = 0;
    this.history = [];
  }

  // ── Persistence ─────────────────────────────────────────────────────────

  toJSON({ historyLimit = 150 } = {}) {
    return {
      seed: this.seed, draw: this.draw, s: cloneState(this.s),
      score: this.score, moves: this.moves, passes: this.passes, undos: this.undos,
      history: this.history.slice(-historyLimit),
    };
  }

  static fromJSON(o) {
    const g = new Klondike({ seed: o.seed, draw: o.draw });
    g.s = cloneState(o.s);
    g.score = o.score | 0;
    g.moves = o.moves | 0;
    g.passes = o.passes | 0;
    g.undos = o.undos | 0;
    g.history = Array.isArray(o.history) ? o.history : [];
    return g;
  }

  /** A copy of the position (no history), for look-ahead and plan checks. */
  clone() {
    const g = new Klondike({ seed: this.seed, draw: this.draw });
    g.s = cloneState(this.s);
    g.score = this.score;
    g.moves = this.moves;
    g.passes = this.passes;
    return g;
  }

  snapshot() {
    return { s: cloneState(this.s), score: this.score, moves: this.moves, passes: this.passes };
  }

  push() {
    this.history.push(this.snapshot());
    if (this.history.length > 600) this.history.shift();
  }

  undo() {
    const snap = this.history.pop();
    if (!snap) return false;
    const moves = this.moves;
    this.s = cloneState(snap.s);
    this.score = snap.score;
    this.passes = snap.passes;
    this.moves = moves + 1; // undo counts as a move, like most solitaire apps
    this.undos++;
    return true;
  }

  /** Rewinds to history[index] (used by "Rewind to a winnable position"). */
  rewindTo(index) {
    const snap = this.history[index];
    if (!snap) return false;
    this.history.length = index;
    this.s = cloneState(snap.s);
    this.score = snap.score;
    this.passes = snap.passes;
    this.moves += 1;
    return true;
  }

  restart() {
    if (!this.history.length) return;
    const first = this.history[0];
    this.s = cloneState(first.s);
    this.score = 0;
    this.moves = 0;
    this.passes = 0;
    this.history = [];
  }

  // ── Queries ─────────────────────────────────────────────────────────────

  pile(ref) {
    const k = ref[0];
    if (k === 's') return this.s.stock;
    if (k === 'w') return this.s.waste;
    if (k === 'f') return this.s.found[+ref[1]];
    return this.s.tab[+ref[1]].up;
  }

  topOf(ref) {
    const p = this.pile(ref);
    return p.length ? p[p.length - 1] : -1;
  }

  /** Can the card(s) starting at `index` of `ref` be picked up? */
  isMovable(ref, index) {
    const p = this.pile(ref);
    if (index < 0 || index >= p.length) return false;
    if (ref[0] === 't') {
      for (let i = index; i < p.length - 1; i++) if (!stacksOn(p[i + 1], p[i])) return false;
      return true;
    }
    if (ref[0] === 'w' || ref[0] === 'f') return index === p.length - 1;
    return false;
  }

  canDrop(cards, to) {
    if (!cards.length) return false;
    const c = cards[0];
    if (to[0] === 'f') {
      const slot = +to[1];
      return cards.length === 1 && suitOf(c) === slot && rankOf(c) === this.s.found[slot].length + 1;
    }
    if (to[0] === 't') {
      const col = this.s.tab[+to[1]];
      if (!col.up.length) return !col.down.length && rankOf(c) === 13;
      return stacksOn(c, col.up[col.up.length - 1]);
    }
    return false;
  }

  canMove(from, index, to) {
    if (from === to || !this.isMovable(from, index)) return false;
    return this.canDrop(this.pile(from).slice(index), to);
  }

  get hiddenCount() {
    return this.s.tab.reduce((n, t) => n + t.down.length, 0);
  }

  get foundationCount() {
    return this.s.found.reduce((n, f) => n + f.length, 0);
  }

  isWon() {
    return this.foundationCount === 52;
  }

  // ── Actions ─────────────────────────────────────────────────────────────

  /** Moves cards; returns { cards, from, to, flipped } or null if illegal. */
  move(from, index, to) {
    if (!this.canMove(from, index, to)) return null;
    this.push();
    const src = this.pile(from);
    const cards = src.splice(index);
    this.pile(to).push(...cards);
    let flipped = -1;
    if (from[0] === 't') {
      const col = this.s.tab[+from[1]];
      if (!col.up.length && col.down.length) {
        flipped = col.down.pop();
        col.up.push(flipped);
        this.score += SCORE.flip;
      }
    }
    if (to[0] === 'f' && from[0] !== 'f') this.score += SCORE.toFoundation;
    if (from[0] === 'w' && to[0] === 't') this.score += SCORE.wasteToTableau;
    if (from[0] === 'f' && to[0] === 't') this.score += SCORE.foundationToTableau;
    this.score = Math.max(0, this.score);
    this.moves++;
    return { cards, from, to, flipped };
  }

  /** Taps the stock: draws 1 or 3, or recycles the waste when the stock is empty. */
  drawStock() {
    const { stock, waste } = this.s;
    if (!stock.length) {
      if (!waste.length) return null;
      this.push();
      this.s.stock = waste.slice().reverse();
      this.s.waste = [];
      this.passes++;
      this.moves++;
      return { type: 'recycle' };
    }
    this.push();
    const cards = [];
    for (let i = 0; i < this.draw && stock.length; i++) {
      const c = stock.pop();
      waste.push(c);
      cards.push(c);
    }
    this.moves++;
    return { type: 'draw', cards };
  }

  // ── Helpers for tap-to-move, hints and stuck detection ──────────────────

  /**
   * The best destination for a tap on pile `from` at `index`: foundation
   * first, then a non-empty column, then an empty column (kings only, and
   * only if that actually achieves something).
   * `after` rotates the column search so repeated taps cycle destinations.
   */
  bestTarget(from, index, after = -1) {
    if (!this.isMovable(from, index)) return null;
    const cards = this.pile(from).slice(index);
    if (cards.length === 1 && from[0] !== 'f') {
      const f = 'f' + suitOf(cards[0]);
      if (this.canDrop(cards, f)) return f;
    }
    const start = after >= 0 ? after : from[0] === 't' ? +from[1] : -1;
    const order = [];
    for (let i = 1; i <= 7; i++) order.push((start + i + 7) % 7);
    let empty = null;
    for (const i of order) {
      const to = 't' + i;
      if (to === from || !this.canDrop(cards, to)) continue;
      const col = this.s.tab[i];
      if (col.up.length) return to;
      if (empty == null) {
        const pointless = from[0] === 't' && index === 0 && !this.s.tab[+from[1]].down.length;
        if (!pointless) empty = to;
      }
    }
    return empty;
  }

  /**
   * True if any move makes real progress, including cards reachable by
   * cycling the stock. Shuffling a run between two equivalent spots, or a
   * bare king between empty columns, doesn't count.
   */
  hasUsefulMove() {
    const { tab, found } = this.s;
    const { talon, w } = talonOf(this.s);
    const reach = reachableTalon(talon.length, w, this.draw).map((j) => talon[j]);
    const toFound = (c) => found[suitOf(c)].length === rankOf(c) - 1;
    const fitsCol = (c, i) => {
      const col = tab[i];
      if (!col.up.length) return !col.down.length && rankOf(c) === 13;
      return stacksOn(c, col.up[col.up.length - 1]);
    };
    const kingWaiting =
      reach.some((c) => rankOf(c) === 13) ||
      tab.some((t) => t.down.length && t.up.length && rankOf(t.up[0]) === 13);

    for (const c of reach) {
      if (toFound(c)) return true;
      for (let i = 0; i < 7; i++) if (fitsCol(c, i)) return true;
    }
    for (let i = 0; i < 7; i++) {
      const { up, down } = tab[i];
      if (!up.length) continue;
      if (toFound(up[up.length - 1])) return true;
      for (let k = 0; k < up.length; k++) {
        if (!this.isMovable('t' + i, k)) continue;
        for (let d = 0; d < 7; d++) {
          if (d === i || !fitsCol(up[k], d)) continue;
          const destEmpty = !tab[d].up.length;
          if (k === 0) {
            if (down.length) return true;
            if (!destEmpty && kingWaiting) return true;
          } else {
            const exposed = up[k - 1];
            if (toFound(exposed)) return true;
            if (reach.some((c) => stacksOn(c, exposed))) return true;
          }
        }
      }
    }
    return false;
  }

  /** Solver-friendly view of the current position (see core/solver.js). */
  solverInput() {
    return solverInputOf(this.s, this.draw);
  }
}
