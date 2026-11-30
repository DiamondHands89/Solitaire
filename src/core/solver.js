// Klondike solver: depth-first search with a transposition table.
//
// It plays "thoughtful" solitaire (it can see face-down cards), the standard
// model for proving that a deal is winnable. It's used to:
//   • pre-verify the winnable deal list (scripts/gen-deals.mjs)
//   • power hints that steer toward an actual win
//   • "Rewind": find the latest point in your history that can still be won
//   • auto-finish
//
// Speed tricks:
//   • stock + waste are one "talon" list; a move takes any reachable talon
//     card directly, so draw/recycle cycles never enter the search
//   • safe foundation moves are applied without branching
//   • column order is ignored in the position key (columns are symmetric),
//     and in draw-1 the waste pointer is too (every talon card is reachable)
//   • pointless moves are pruned (shuffling a run between equivalent spots,
//     a bare king between empty columns)

import { rankOf, suitOf, isRed } from './cards.js';
import { reachableTalon } from './klondike.js';

const TF = 1; // tableau top → foundation
const WF = 2; // talon card → foundation
const WT = 3; // talon card → tableau
const TT = 4; // tableau run → tableau
const FT = 5; // foundation top → tableau

const CH = Array.from({ length: 64 }, (_, i) => String.fromCharCode(65 + i));

/**
 * @param input { draw, found:[4], cols:[{down,up}x7], talon:[], w }
 * @returns { status: 'win'|'lose'|'unknown', nodes, path }
 *   path: moves from the input position, each
 *   { t:'TF'|'WF'|'WT'|'TT'|'FT', card, c?, k?, d?, s? }
 */
export function solve(input, { maxNodes = 150000 } = {}) {
  const draw = input.draw === 3 ? 3 : 1;
  const found = input.found.slice();
  const down = input.cols.map((c) => c.down.slice());
  const up = input.cols.map((c) => c.up.slice());
  const talon = input.talon.slice();
  let w = input.w;

  const seen = new Set();
  const path = [];
  let nodes = 0;
  let aborted = false;

  const top = (arr) => arr[arr.length - 1];
  const fits = (card, d) => {
    const u = up[d];
    if (!u.length) return !down[d].length && rankOf(card) === 13;
    const t = u[u.length - 1];
    return isRed(card) !== isRed(t) && rankOf(card) === rankOf(t) - 1;
  };
  const canFound = (card) => found[suitOf(card)] === rankOf(card) - 1;
  const isSafe = (card) => {
    const r = rankOf(card);
    if (r <= 2) return true;
    const s = suitOf(card);
    return found[(s + 1) & 3] >= r - 1 && found[(s + 3) & 3] >= r - 1;
  };

  function key() {
    let f = CH[found[0]] + CH[found[1]] + CH[found[2]] + CH[found[3]];
    const cols = new Array(7);
    for (let c = 0; c < 7; c++) {
      let s = '';
      const dn = down[c], u = up[c];
      for (let i = 0; i < dn.length; i++) s += CH[dn[i]];
      s += '/';
      for (let i = 0; i < u.length; i++) s += CH[u[i]];
      cols[c] = s;
    }
    cols.sort();
    f += '|' + cols.join('|') + '|';
    for (let i = 0; i < talon.length; i++) f += CH[talon[i]];
    if (draw === 3) f += '@' + w;
    return f;
  }

  // ── make / unmake ────────────────────────────────────────────────────────

  function flipIfNeeded(c) {
    if (!up[c].length && down[c].length) {
      up[c].push(down[c].pop());
      return true;
    }
    return false;
  }

  function doMove(m) {
    switch (m.t) {
      case TF:
        up[m.c].pop();
        found[suitOf(m.card)]++;
        m.flip = flipIfNeeded(m.c);
        break;
      case WF:
        talon.splice(m.j, 1);
        m.pw = w;
        w = m.j;
        found[suitOf(m.card)]++;
        break;
      case WT:
        talon.splice(m.j, 1);
        m.pw = w;
        w = m.j;
        up[m.d].push(m.card);
        break;
      case TT: {
        const run = up[m.c].splice(m.k);
        for (let i = 0; i < run.length; i++) up[m.d].push(run[i]);
        m.n = run.length;
        m.flip = flipIfNeeded(m.c);
        break;
      }
      case FT:
        found[m.s]--;
        up[m.d].push(m.card);
        break;
    }
  }

  function undoMove(m) {
    switch (m.t) {
      case TF:
        if (m.flip) down[m.c].push(up[m.c].pop());
        found[suitOf(m.card)]--;
        up[m.c].push(m.card);
        break;
      case WF:
        found[suitOf(m.card)]--;
        talon.splice(m.j, 0, m.card);
        w = m.pw;
        break;
      case WT:
        up[m.d].pop();
        talon.splice(m.j, 0, m.card);
        w = m.pw;
        break;
      case TT: {
        if (m.flip) down[m.c].push(up[m.c].pop());
        const run = up[m.d].splice(up[m.d].length - m.n);
        for (let i = 0; i < run.length; i++) up[m.c].push(run[i]);
        break;
      }
      case FT:
        up[m.d].pop();
        found[m.s]++;
        break;
    }
  }

  /** Applies safe foundation moves until none remain; returns them for undo. */
  function applySafe() {
    const log = [];
    let progress = true;
    while (progress) {
      progress = false;
      for (let c = 0; c < 7; c++) {
        const card = top(up[c]);
        if (card !== undefined && canFound(card) && isSafe(card)) {
          const m = { t: TF, c, card };
          doMove(m);
          log.push(m);
          progress = true;
        }
      }
      if (draw === 1) {
        for (let j = 0; j < talon.length; j++) {
          const card = talon[j];
          if (canFound(card) && isSafe(card)) {
            const m = { t: WF, j, card };
            doMove(m);
            log.push(m);
            progress = true;
            break;
          }
        }
      }
    }
    return log;
  }

  function genMoves() {
    const ms = [];
    const reach = reachableTalon(talon.length, w, draw);

    // Kings that could use an empty column (not already at the root of one).
    let kingsUnsettled = 0;
    for (let s = 0; s < 4; s++) if (found[s] < 13) kingsUnsettled++;
    for (let c = 0; c < 7; c++) if (!down[c].length && up[c].length && rankOf(up[c][0]) === 13) kingsUnsettled--;
    const firstEmpty = (() => {
      for (let d = 0; d < 7; d++) if (!up[d].length && !down[d].length) return d;
      return -1;
    })();

    for (let c = 0; c < 7; c++) {
      const card = top(up[c]);
      if (card !== undefined && canFound(card)) ms.push({ t: TF, c, card, p: 100 });
    }
    for (const j of reach) {
      const card = talon[j];
      if (canFound(card)) ms.push({ t: WF, j, card, p: 90 });
    }
    for (let c = 0; c < 7; c++) {
      const u = up[c];
      for (let k = 0; k < u.length; k++) {
        const card = u[k];
        for (let d = 0; d < 7; d++) {
          if (d === c || !fits(card, d)) continue;
          const destEmpty = !up[d].length;
          if (destEmpty && d !== firstEmpty) continue;
          if (k === 0) {
            if (down[c].length) ms.push({ t: TT, c, k, d, card, p: 80 + down[c].length });
            else if (!destEmpty && kingsUnsettled > 0) ms.push({ t: TT, c, k, d, card, p: 20 });
          } else {
            const exposed = u[k - 1];
            if (canFound(exposed)) ms.push({ t: TT, c, k, d, card, p: 70 });
            else {
              for (const j of reach) {
                const tc = talon[j];
                if (isRed(tc) !== isRed(exposed) && rankOf(tc) === rankOf(exposed) - 1) {
                  ms.push({ t: TT, c, k, d, card, p: 30 });
                  break;
                }
              }
            }
          }
        }
      }
    }
    for (const j of reach) {
      const card = talon[j];
      for (let d = 0; d < 7; d++) {
        if (!fits(card, d)) continue;
        const destEmpty = !up[d].length;
        if (destEmpty && d !== firstEmpty) continue;
        ms.push({ t: WT, j, d, card, p: destEmpty ? 50 : 60 });
      }
    }
    for (let s = 0; s < 4; s++) {
      if (found[s] < 3) continue;
      const card = s * 13 + found[s] - 1;
      for (let d = 0; d < 7; d++) {
        if (up[d].length && fits(card, d)) ms.push({ t: FT, s, d, card, p: 5 });
      }
    }
    ms.sort((a, b) => b.p - a.p);
    return ms;
  }

  function total() {
    return found[0] + found[1] + found[2] + found[3];
  }

  function dfs() {
    if (++nodes > maxNodes) {
      aborted = true;
      return false;
    }
    const auto = applySafe();
    for (const m of auto) path.push(m);
    if (total() === 52) return true;
    const k = key();
    if (!seen.has(k)) {
      seen.add(k);
      const ms = genMoves();
      for (const m of ms) {
        doMove(m);
        path.push(m);
        if (dfs()) return true;
        path.pop();
        undoMove(m);
        if (aborted) break;
      }
    }
    for (let i = auto.length - 1; i >= 0; i--) {
      path.pop();
      undoMove(auto[i]);
    }
    return false;
  }

  const won = dfs();
  const names = { [TF]: 'TF', [WF]: 'WF', [WT]: 'WT', [TT]: 'TT', [FT]: 'FT' };
  return {
    status: won ? 'win' : aborted ? 'unknown' : 'lose',
    nodes,
    path: won
      ? path.map((m) => ({ t: names[m.t], card: m.card, c: m.c, k: m.k, d: m.d, s: m.s }))
      : [],
  };
}

/** Convenience: is this game position winnable within the node budget? */
export function solveGame(game, opts) {
  return solve(game.solverInput(), opts);
}
