import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Klondike, dealCards, reachableTalon, talonOf } from '../src/core/klondike.js';
import { cardId, rankOf } from '../src/core/cards.js';

test('a deal uses all 52 cards exactly once, 28 in the tableau and 24 in the stock', () => {
  for (const seed of [1, 2, 99, 123456]) {
    const s = dealCards(seed);
    const all = [...s.stock, ...s.tab.flatMap((t) => [...t.down, ...t.up])];
    assert.equal(all.length, 52);
    assert.equal(new Set(all).size, 52);
    assert.equal(s.stock.length, 24);
    s.tab.forEach((t, i) => {
      assert.equal(t.down.length, i);
      assert.equal(t.up.length, 1);
    });
  }
});

test('deals are deterministic per seed and differ across seeds', () => {
  assert.deepEqual(dealCards(42), dealCards(42));
  assert.notDeepEqual(dealCards(42).stock, dealCards(43).stock);
});

test('draw-1 and draw-3 stock cycling, recycle and undo', () => {
  for (const draw of [1, 3]) {
    const g = new Klondike({ seed: 7, draw });
    const stock0 = g.s.stock.slice();
    let draws = 0;
    while (g.s.stock.length) { g.drawStock(); draws++; }
    assert.equal(draws, Math.ceil(24 / draw));
    assert.equal(g.s.waste.length, 24);
    // Waste top is the last card drawn (bottom of the original stock).
    assert.equal(g.topOf('w'), stock0[0]);
    assert.equal(g.drawStock().type, 'recycle');
    assert.deepEqual(g.s.stock, stock0, 'recycling restores the original stock order');
    g.undo();
    assert.equal(g.s.waste.length, 24);
    while (g.history.length) g.undo();
    assert.deepEqual(g.s.stock, stock0);
  }
});

test('legal moves: kings to empty columns, alternate colours, foundations by suit', () => {
  const g = new Klondike({ seed: 1 });
  // Hand-build a position.
  g.s = {
    stock: [], waste: [cardId(1, 1)], // A♥ in waste
    found: [[cardId(0, 1)], [], [], []], // A♠ on foundation
    tab: [
      { down: [], up: [] },
      { down: [cardId(2, 9)], up: [cardId(0, 13)] }, // K♠ over a hidden card
      { down: [], up: [cardId(3, 8)] }, // 8♦
      { down: [], up: [cardId(2, 7)] }, // 7♣
      { down: [], up: [cardId(0, 2)] }, // 2♠
      { down: [], up: [cardId(1, 9)] }, // 9♥
      { down: [], up: [cardId(3, 7)] }, // 7♦
    ],
  };
  assert.ok(g.canMove('w', 0, 'f1'), 'A♥ to hearts foundation');
  assert.ok(!g.canMove('w', 0, 'f3'), 'not onto the diamonds slot');
  assert.ok(g.canMove('t4', 0, 'f0'), '2♠ onto A♠');
  assert.ok(g.canMove('t3', 0, 't2'), '7♣ on 8♦');
  assert.ok(!g.canMove('t6', 0, 't2'), '7♦ not on 8♦');
  assert.ok(g.canMove('t1', 0, 't0'), 'K♠ to empty column');
  assert.ok(!g.canMove('t2', 0, 't0'), 'only kings fill empty columns');

  const r = g.move('t1', 0, 't0');
  assert.equal(r.flipped, cardId(2, 9), 'moving the king reveals the hidden card');
  assert.equal(g.score, 5);
  g.move('t3', 0, 't2');
  assert.ok(g.isMovable('t2', 0), '8♦-7♣ run is movable');
  assert.ok(g.canMove('t2', 0, 't1'), '8♦-7♣ run onto 9♣');
  g.undo();
  g.undo();
  assert.deepEqual(g.s.tab[1].up, [cardId(0, 13)]);
  assert.deepEqual(g.s.tab[1].down, [cardId(2, 9)]);
});

test('bestTarget prefers foundations, then occupied columns, and skips pointless king moves', () => {
  const g = new Klondike({ seed: 1 });
  g.s = {
    stock: [], waste: [],
    found: [[], [], [], []],
    tab: [
      { down: [], up: [] },
      { down: [], up: [cardId(0, 13)] }, // bare K♠ at the root
      { down: [], up: [cardId(1, 1)] }, // A♥
      { down: [], up: [cardId(3, 10)] }, // 10♦
      { down: [cardId(0, 5)], up: [cardId(2, 9)] }, // 9♣
      { down: [], up: [cardId(1, 10)] }, // 10♥
      { down: [], up: [] },
    ],
  };
  assert.equal(g.bestTarget('t2', 0), 'f1');
  assert.equal(g.bestTarget('t1', 0), null, 'moving a bare root king is pointless');
  assert.equal(g.bestTarget('t4', 0), 't5');
  assert.equal(g.bestTarget('t4', 0, 5), 't3', 'repeat taps cycle destinations');
});

test('reachable talon cards for draw-3 follow the 3-card rhythm', () => {
  // 7 cards, nothing drawn: tops after draws are idx 2, 5, 6.
  assert.deepEqual(reachableTalon(7, 0, 3).sort((a, b) => a - b), [2, 5, 6]);
  // 1 card already in waste: current top 0, then 3, 6, then after recycle 2, 5.
  assert.deepEqual(reachableTalon(7, 1, 3).sort((a, b) => a - b), [0, 2, 3, 5, 6]);
  assert.equal(reachableTalon(7, 4, 1).length, 7);
});

test('talonOf flattens waste and stock in draw order', () => {
  const g = new Klondike({ seed: 3, draw: 1 });
  const order = g.s.stock.slice().reverse();
  g.drawStock();
  g.drawStock();
  const { talon, w } = talonOf(g.s);
  assert.equal(w, 2);
  assert.deepEqual(talon, order);
});

test('hasUsefulMove sees through the stock and flags dead positions', () => {
  const g = new Klondike({ seed: 1 });
  g.s = {
    stock: [cardId(1, 1)], waste: [],
    found: [[], [], [], []],
    tab: Array.from({ length: 7 }, (_, i) => ({ down: [], up: i === 0 ? [cardId(0, 5)] : [] })),
  };
  assert.ok(g.hasUsefulMove(), 'A♥ in the stock can go up');
  g.s.stock = [cardId(1, 7)];
  g.s.tab = [
    { down: [cardId(2, 3)], up: [cardId(0, 5)] },
    ...Array.from({ length: 6 }, () => ({ down: [cardId(2, 2)], up: [cardId(3, 12)] })),
  ];
  assert.ok(!g.hasUsefulMove(), 'nothing fits anywhere');
});

test('undo is exact and unlimited, toJSON round-trips', () => {
  const g = new Klondike({ seed: 11, draw: 3 });
  const start = JSON.stringify(g.s);
  for (let i = 0; i < 30; i++) g.drawStock();
  const restored = Klondike.fromJSON(JSON.parse(JSON.stringify(g.toJSON())));
  assert.deepEqual(restored.s, g.s);
  while (restored.undo());
  assert.equal(JSON.stringify(restored.s), start);
  assert.ok(rankOf(restored.s.tab[0].up[0]) >= 1);
});
