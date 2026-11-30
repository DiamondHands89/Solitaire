import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Klondike } from '../src/core/klondike.js';
import { cardId } from '../src/core/cards.js';
import { solve, solveGame } from '../src/core/solver.js';
import { playPath, heuristicHint } from '../src/core/hints.js';
import { isWinnable, winnableCount, nextWinnable, DEAL_RANGE } from '../src/core/deals.js';

test('solver solutions replay to a win through the real rules engine', () => {
  let checked = 0;
  for (const draw of [1, 3]) {
    for (let seed = 1; seed <= 60; seed++) {
      const g = new Klondike({ seed, draw });
      const r = solveGame(g, { maxNodes: 60000 });
      if (r.status !== 'win') continue;
      assert.ok(playPath(g, r.path), `deal ${seed} draw ${draw}: path applies`);
      assert.ok(g.isWon(), `deal ${seed} draw ${draw}: path wins`);
      checked++;
    }
  }
  assert.ok(checked > 60, `most deals solved (${checked}/120)`);
});

test('a position with no legal move at all is reported lost', () => {
  // Seven black face cards on top (none can stack on another), every other
  // card buried face down, no stock: there is literally nothing to do.
  const tops = [cardId(0, 13), cardId(2, 13), cardId(0, 12), cardId(2, 12), cardId(0, 11), cardId(2, 11), cardId(0, 10)];
  const rest = Array.from({ length: 52 }, (_, i) => i).filter((c) => !tops.includes(c));
  const cols = tops.map((t, i) => ({ down: rest.filter((_, j) => j % 7 === i), up: [t] }));
  const r = solve({ draw: 1, found: [0, 0, 0, 0], cols, talon: [], w: 0 });
  assert.equal(r.status, 'lose');
  assert.equal(r.nodes, 1);
});

test('every deal in the shipped winnable list really is winnable (sample)', () => {
  for (const draw of [1, 3]) {
    assert.ok(winnableCount(draw) > DEAL_RANGE * 0.6, `draw ${draw}: list is populated`);
    let seed = 0;
    for (let i = 0; i < 25; i++) {
      seed = nextWinnable(draw, seed + 1 + i * 37);
      assert.ok(isWinnable(draw, seed));
      const g = new Klondike({ seed, draw });
      const r = solveGame(g, { maxNodes: 400000 });
      assert.equal(r.status, 'win', `deal ${seed} draw ${draw}`);
      assert.ok(playPath(g, r.path) && g.isWon());
    }
  }
});

test('heuristic hints always propose a legal action', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const g = new Klondike({ seed, draw: 1 });
    for (let step = 0; step < 60; step++) {
      const a = heuristicHint(g);
      if (!a) break;
      if (a.kind === 'draw') assert.ok(g.drawStock());
      else assert.ok(g.move(a.from, a.index, a.to), `seed ${seed} step ${step}`);
    }
  }
});

test('following hints (with plan continuation) always reaches a win, without re-solving', async () => {
  const { continuePlan, stepToAction } = await import('../src/core/hints.js');
  for (const [draw, seed] of [[1, 1], [1, 9], [1, 12], [3, 4], [3, 24], [3, 28]]) {
    const g = new Klondike({ seed, draw });
    let plan = solveGame(g, { maxNodes: 100000 }).path;
    assert.ok(plan.length, `deal ${seed} draw ${draw} solvable`);
    for (let i = 0; i < 800 && !g.isWon(); i++) {
      plan = continuePlan(g, plan);
      assert.ok(plan, `deal ${seed} draw ${draw}: plan still valid at step ${i}`);
      const a = stepToAction(g, plan[0]);
      if (a.kind === 'draw') g.drawStock();
      else assert.ok(g.move(a.from, a.index, a.to));
      // Simulate auto-collect jumping ahead of the plan.
      for (let c = 0; c < 7; c++) {
        const up = g.s.tab[c].up;
        const top = up[up.length - 1];
        if (top != null && top % 13 <= 1) g.move('t' + c, up.length - 1, 'f' + Math.floor(top / 13));
      }
    }
    assert.ok(g.isWon(), `deal ${seed} draw ${draw} won by following hints`);
  }
});
