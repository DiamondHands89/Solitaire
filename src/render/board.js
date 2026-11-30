// Canvas board: layout, card motion, input, light and effects.
//
// The game logic lives in core/; this class only draws a Klondike instance
// and reports intents (tap, drag-drop, stock) back to main.js through `on`.
//
// Look & feel:
//   • a light field follows the pointer / device tilt and a prismatic sheen
//     glides across every face-up card, like light moving over cut stones
//   • gems twinkle, foundations burst into sparkles, cards flip in 3D
//   • the win turns all 52 cards into a rotating "brilliant" rosette with
//     dispersion rays (diamond fire)

import { renderFace, renderBack, renderSlot, renderShadow, octagon, cutFor, suitGem } from './cardArt.js';
import { suitOf } from '../core/cards.js';

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

const MOVE_MS = 230;
const FLIP_MS = 200;

export class Board {
  constructor(canvas, opts = {}) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = { leftHanded: false, fourColor: false, back: 'brilliant', effects: true, ...opts };
    this.on = {};
    this.game = null;
    this.vis = new Map();
    this.particles = [];
    this.drag = null;
    this.press = null;
    this.hint = null;
    this.peek = 0;
    this.celebration = null;
    this.light = { x: 0.3, y: 0.25, tx: 0.3, ty: 0.25, auto: true };
    this.sprites = null;
    this.dirty = true;
    this.lastFrame = 0;
    this.frameSkip = 0;
    this.W = 1;
    this.H = 1;

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e), { passive: true });
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', () => this.cancelDrag());
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      this.light.auto = false;
      this.light.tx = clamp01(0.5 + e.gamma / 70);
      this.light.ty = clamp01(0.5 + (e.beta - 45) / 90);
    });
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  setOptions(o) {
    const needSprites = ['fourColor', 'back'].some((k) => k in o && o[k] !== this.opts[k]);
    const needLayout = 'leftHanded' in o && o.leftHanded !== this.opts.leftHanded;
    Object.assign(this.opts, o);
    if (needSprites) this.buildSprites();
    if (needLayout) {
      this.computeLayout();
      this.sync({ dur: 320 });
    }
    this.dirty = true;
  }

  // ── Layout ────────────────────────────────────────────────────────────────

  resize() {
    const r = this.cv.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.W = r.width;
    this.H = r.height;
    this.cv.width = Math.round(r.width * this.dpr);
    this.cv.height = Math.round(r.height * this.dpr);
    const prevCw = this.L?.cw;
    this.computeLayout();
    if (this.L.cw !== prevCw) this.buildSprites();
    if (this.game) this.sync({ instant: true });
    this.dirty = true;
  }

  computeLayout() {
    const W = this.W, H = this.H;
    const pad = Math.max(6, Math.min(14, W * 0.022));
    const gap = Math.max(4, Math.min(12, W * 0.014));
    let cw = Math.floor((W - pad * 2 - gap * 6) / 7);
    cw = Math.max(24, Math.min(cw, Math.floor(H * 0.15), 118));
    const ch = Math.round(cw * 1.42);
    const totalW = cw * 7 + gap * 6;
    const x0 = Math.round((W - totalW) / 2);
    const colX = (i) => x0 + i * (cw + gap);
    const topY = Math.round(pad * 0.5);
    const tabY = topY + ch + Math.max(10, Math.round(ch * 0.2));
    const lh = this.opts.leftHanded;
    const L = { cw, ch, gap, pad, cut: cutFor(cw), colX, topY, tabY, fan: Math.round(cw * 0.3) };
    L.stock = { x: colX(lh ? 0 : 6), y: topY };
    L.waste = { x: colX(lh ? 1 : 5), y: topY };
    L.found = [0, 1, 2, 3].map((i) => ({ x: colX(lh ? 3 + i : i), y: topY }));
    L.tab = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: colX(i), y: tabY }));
    L.bottom = H - pad;
    this.L = L;
  }

  buildSprites() {
    if (!this.L) return;
    const { cw, ch } = this.L;
    const d = this.dpr;
    const w = Math.round(cw * d), h = Math.round(ch * d);
    const fourColor = this.opts.fourColor;
    const faces = new Array(52);
    for (let c = 0; c < 52; c++) faces[c] = renderFace(c, w, h, { fourColor });
    this.sprites = {
      faces,
      back: renderBack(w, h, this.opts.back),
      slotTab: renderSlot(w, h, 'tableau'),
      slotStock: renderSlot(w, h, 'stock'),
      slotRecycle: renderSlot(w, h, 'stock-recycle'),
      slotFound: [0, 1, 2, 3].map((s) => renderSlot(w, h, 'foundation', s, { fourColor })),
      shadow: renderShadow(w, h, Math.max(3, cw * 0.09) * d),
    };
    this.dirty = true;
  }

  /** Column offsets, compressed if a column would run off the bottom. */
  columnOffsets(col, peek) {
    const L = this.L;
    let dOff = peek ? L.ch * 0.29 : L.ch * 0.13;
    let uOff = L.ch * 0.29;
    const nd = col.down.length, nu = col.up.length;
    const avail = L.bottom - L.tabY - L.ch;
    const need = nd * dOff + Math.max(0, nu - 1) * uOff;
    if (need > avail && need > 0) {
      const k = avail / need;
      dOff *= k;
      uOff *= k;
    }
    return { dOff, uOff };
  }

  /** Target placement for every card: Map card → { x, y, up, z }. */
  targets() {
    const g = this.game, L = this.L;
    const t = new Map();
    let z = 0;
    g.s.stock.forEach((c, i) => {
      const d = Math.floor(i / 8) * 0.8;
      t.set(c, { x: L.stock.x - d, y: L.stock.y - d, up: false, z: z++ });
    });
    const n = g.s.waste.length;
    const v = Math.min(g.draw === 3 ? 3 : 1, n);
    g.s.waste.forEach((c, i) => {
      const k = i - (n - v);
      let x = L.waste.x;
      if (k >= 0 && v > 1) x = this.opts.leftHanded ? L.waste.x + k * L.fan : L.waste.x - (v - 1 - k) * L.fan;
      else if (v > 1) x = this.opts.leftHanded ? L.waste.x : L.waste.x - (v - 1) * L.fan;
      t.set(c, { x, y: L.waste.y, up: true, z: z++ });
    });
    g.s.found.forEach((f, s) => f.forEach((c) => t.set(c, { x: L.found[s].x, y: L.found[s].y, up: true, z: z++ })));
    g.s.tab.forEach((col, i) => {
      const { dOff, uOff } = this.columnOffsets(col, this.peek > 0);
      let y = L.tab[i].y;
      col.down.forEach((c) => {
        t.set(c, { x: L.tab[i].x, y, up: false, z: z++, hidden: true });
        y += dOff;
      });
      col.up.forEach((c) => {
        t.set(c, { x: L.tab[i].x, y, up: true, z: z++ });
        y += uOff;
      });
    });
    return t;
  }

  // ── State sync & animation ────────────────────────────────────────────────

  setGame(game, { deal = false } = {}) {
    this.game = game;
    this.hint = null;
    this.celebration = null;
    this.peek = 0;
    this.particles = [];
    this.vis.clear();
    if (deal) {
      const L = this.L;
      for (let c = 0; c < 52; c++) {
        this.vis.set(c, { c, x: L.stock.x, y: L.stock.y, fx: L.stock.x, fy: L.stock.y, tx: L.stock.x, ty: L.stock.y, t0: 0, dur: 1, up: false, flip0: -1, z: 0 });
      }
      // Deal row by row, like a real dealer.
      const order = [];
      for (let row = 0; row < 7; row++) for (let col = row; col < 7; col++) order.push([col, row]);
      const delays = new Map();
      order.forEach(([col, row], k) => {
        const pile = game.s.tab[col];
        const c = row < pile.down.length ? pile.down[row] : pile.up[row - pile.down.length];
        delays.set(c, 120 + k * 34);
      });
      this.sync({ delays, dur: 300 });
    } else {
      this.sync({ instant: true });
    }
  }

  /**
   * Re-targets every card to its place in the current game state.
   * opts: { instant, dur, delays: Map(card → ms), stagger: [cards] }
   */
  sync(opts = {}) {
    if (!this.game || !this.L) return;
    const now = performance.now();
    const t = this.targets();
    for (const [c, tg] of t) {
      let v = this.vis.get(c);
      if (!v) {
        v = { c, x: tg.x, y: tg.y, fx: tg.x, fy: tg.y, tx: tg.x, ty: tg.y, t0: 0, dur: 1, up: tg.up, flip0: -1, z: tg.z };
        this.vis.set(c, v);
      }
      v.z = tg.z;
      v.hidden = !!tg.hidden;
      if (this.drag && this.drag.cards.includes(c)) continue;
      const delay = opts.delays?.get(c) ?? (opts.stagger ? Math.max(0, opts.stagger.indexOf(c)) * 60 : 0);
      if (opts.instant) {
        v.x = v.fx = v.tx = tg.x;
        v.y = v.fy = v.ty = tg.y;
        v.t0 = 0;
        v.up = tg.up;
        v.flip0 = -1;
        continue;
      }
      if (Math.abs(v.tx - tg.x) > 0.5 || Math.abs(v.ty - tg.y) > 0.5 || (v.t0 > now)) {
        v.fx = v.x;
        v.fy = v.y;
        v.tx = tg.x;
        v.ty = tg.y;
        v.t0 = now + delay;
        const dist = Math.hypot(v.tx - v.fx, v.ty - v.fy);
        v.dur = opts.dur ?? Math.min(420, MOVE_MS + dist * 0.12);
      }
      if (v.up !== tg.up) {
        v.up = tg.up;
        v.flip0 = now + delay + (opts.flipDelay ?? 0);
      }
    }
    this.dirty = true;
  }

  isAnimating(now = performance.now()) {
    for (const v of this.vis.values()) {
      if (v.t0 + v.dur > now || v.flip0 + FLIP_MS > now) return true;
    }
    return false;
  }

  // ── Effects API ───────────────────────────────────────────────────────────

  pileRect(ref) {
    const L = this.L;
    if (ref === 's') return { x: L.stock.x, y: L.stock.y, w: L.cw, h: L.ch };
    if (ref === 'w') {
      const n = this.game.s.waste.length;
      const c = this.game.s.waste[n - 1];
      const v = c != null ? this.vis.get(c) : null;
      return { x: v ? v.tx : L.waste.x, y: L.waste.y, w: L.cw, h: L.ch };
    }
    if (ref[0] === 'f') return { x: L.found[+ref[1]].x, y: L.found[+ref[1]].y, w: L.cw, h: L.ch };
    const i = +ref[1];
    const col = this.game.s.tab[i];
    const cards = [...col.down, ...col.up];
    const last = cards.length ? this.vis.get(cards[cards.length - 1]) : null;
    const bottom = last ? last.ty + L.ch : L.tab[i].y + L.ch;
    return { x: L.tab[i].x, y: L.tab[i].y, w: L.cw, h: bottom - L.tab[i].y };
  }

  /** Sparkle burst at the centre of a pile, tinted with a suit's gem. */
  burst(ref, suit = -1, n = 18) {
    if (!this.opts.effects) return;
    const r = this.pileRect(ref);
    const cx = r.x + r.w / 2, cy = ref[0] === 't' ? r.y + r.h - this.L.ch / 2 : r.y + r.h / 2;
    const p = suit >= 0 ? suitGem(suit, this.opts.fourColor) : null;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.05 + Math.random() * 0.22;
      const tint = p && Math.random() < 0.5 ? `rgb(${p.light.join(',')})` : '#ffffff';
      this.particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.04, life: 1, decay: 0.0012 + Math.random() * 0.0012, size: 3 + Math.random() * 6, color: tint, rot: Math.random() });
    }
    this.dirty = true;
  }

  shake(cards) {
    const now = performance.now();
    for (const c of cards) {
      const v = this.vis.get(c);
      if (v) v.shake0 = now;
    }
    this.dirty = true;
  }

  /** Highlights a hint: { kind:'move', from, index, to } or { kind:'draw' }. */
  showHint(action) {
    this.hint = action ? { ...action, t0: performance.now() } : null;
    this.dirty = true;
  }

  /** Loupe: spread every column and show face-down cards for `ms`. */
  startPeek(ms = 3500) {
    this.peek = performance.now() + ms;
    this.sync({ dur: 320 });
  }

  endPeek() {
    if (!this.peek) return;
    this.peek = 0;
    this.sync({ dur: 320 });
  }

  celebrate() {
    const L = this.L;
    const cx = this.W / 2, cy = Math.max(L.tabY, this.H * 0.36);
    const R = Math.min(this.W * 0.46, this.H * 0.36);
    const rings = [[8, 0.22], [18, 0.55], [26, 0.92]];
    const slots = [];
    for (const [n, k] of rings) for (let i = 0; i < n; i++) slots.push({ a: (i / n) * Math.PI * 2 + k, r: R * k });
    const cards = [];
    // Kings first out of the foundations (they're on top), round-robin by suit.
    for (let rank = 13; rank >= 1; rank--) for (let s = 0; s < 4; s++) cards.push(s * 13 + rank - 1);
    this.celebration = { t0: performance.now(), cx, cy, R, slots, cards };
    this.hint = null;
    this.dirty = true;
  }

  stopCelebration() {
    this.celebration = null;
    this.particles = [];
    this.dirty = true;
  }

  // ── Input ─────────────────────────────────────────────────────────────────

  local(e) {
    const r = this.cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Topmost thing under a point: { pile, index, card } (index -1 = empty slot). */
  hitTest(x, y) {
    const L = this.L, g = this.game;
    const inR = (rx, ry, w = L.cw, h = L.ch) => x >= rx && x <= rx + w && y >= ry && y <= ry + h;
    for (let i = 0; i < 7; i++) {
      const col = g.s.tab[i];
      for (let k = col.up.length - 1; k >= 0; k--) {
        const v = this.vis.get(col.up[k]);
        if (v && inR(v.tx, v.ty)) return { pile: 't' + i, index: k, card: col.up[k] };
      }
      for (let k = col.down.length - 1; k >= 0; k--) {
        const v = this.vis.get(col.down[k]);
        if (v && inR(v.tx, v.ty)) return { pile: 't' + i, index: -2, card: col.down[k] };
      }
      if (!col.up.length && !col.down.length && inR(L.tab[i].x, L.tab[i].y)) return { pile: 't' + i, index: -1 };
    }
    if (inR(L.stock.x - 4, L.stock.y - 4, L.cw + 8, L.ch + 8)) return { pile: 's', index: -1 };
    const wn = g.s.waste.length;
    if (wn) {
      const v = this.vis.get(g.s.waste[wn - 1]);
      if (v && inR(v.tx, v.ty)) return { pile: 'w', index: wn - 1, card: g.s.waste[wn - 1] };
    }
    for (let s = 0; s < 4; s++) {
      if (inR(L.found[s].x, L.found[s].y)) {
        const f = g.s.found[s];
        return f.length ? { pile: 'f' + s, index: f.length - 1, card: f[f.length - 1] } : { pile: 'f' + s, index: -1 };
      }
    }
    return null;
  }

  onDown(e) {
    if (!this.game || this.celebration || this.locked) return;
    if (e.button != null && e.button > 0) return;
    const p = this.local(e);
    this.light.auto = false;
    const hit = this.hitTest(p.x, p.y);
    if (!hit) return;
    e.preventDefault();
    this.cv.setPointerCapture?.(e.pointerId);
    this.press = { ...hit, x0: p.x, y0: p.y, id: e.pointerId, t: performance.now() };
  }

  onMove(e) {
    const r = this.cv.getBoundingClientRect();
    if (e.pointerType === 'mouse' || this.press) {
      this.light.auto = false;
      this.light.tx = clamp01((e.clientX - r.left) / r.width);
      this.light.ty = clamp01((e.clientY - r.top) / r.height);
    }
    if (!this.press || e.pointerId !== this.press.id) return;
    const p = this.local(e);
    if (!this.drag) {
      if (Math.hypot(p.x - this.press.x0, p.y - this.press.y0) < 7) return;
      const { pile, index } = this.press;
      if (index < 0 || pile === 's' || !this.on.canPick?.(pile, index)) return;
      const cards = this.game.pile(pile).slice(index);
      const v0 = this.vis.get(cards[0]);
      this.drag = { pile, index, cards, dx: this.press.x0 - v0.x, dy: this.press.y0 - v0.y, target: null };
      this.hint = null;
    }
    const d = this.drag;
    const L = this.L;
    d.cards.forEach((c, k) => {
      const v = this.vis.get(c);
      v.x = v.tx = v.fx = p.x - d.dx;
      v.y = v.ty = v.fy = p.y - d.dy + k * (d.pile[0] === 't' ? this.columnOffsets(this.game.s.tab[+d.pile[1]]).uOff : L.ch * 0.26);
      v.t0 = 0;
    });
    d.target = this.findDrop(d, p);
    this.dirty = true;
  }

  findDrop(d, p) {
    const v = this.vis.get(d.cards[0]);
    const L = this.L;
    let best = null, bestScore = 0;
    const consider = (ref, r) => {
      if (ref === d.pile) return;
      const ox = Math.max(0, Math.min(v.x + L.cw, r.x + r.w) - Math.max(v.x, r.x));
      const oy = Math.max(0, Math.min(v.y + L.ch, r.y + r.h) - Math.max(v.y, r.y));
      let score = ox * oy;
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) score += L.cw * L.ch;
      if (score > bestScore && this.on.canDrop?.(d.pile, d.index, ref)) {
        best = ref;
        bestScore = score;
      }
    };
    for (let i = 0; i < 7; i++) {
      const r = this.pileRect('t' + i);
      consider('t' + i, { x: r.x, y: r.y, w: r.w, h: r.h + L.ch * 0.4 });
    }
    if (d.cards.length === 1) for (let s = 0; s < 4; s++) consider('f' + s, this.pileRect('f' + s));
    return best;
  }

  onUp(e) {
    const press = this.press;
    if (!press || e.pointerId !== press.id) return;
    this.press = null;
    if (this.drag) {
      const d = this.drag;
      this.drag = null;
      const ok = d.target ? this.on.drop?.(d.pile, d.index, d.target) : false;
      if (!ok) this.sync({ dur: 260 });
      return;
    }
    if (press.pile === 's') this.on.stock?.();
    else if (press.index >= 0) this.on.tap?.(press.pile, press.index);
    else if (press.index === -2) this.on.tapHidden?.(press.pile);
  }

  cancelDrag() {
    this.press = null;
    if (this.drag) {
      this.drag = null;
      this.sync({ dur: 260 });
    }
  }

  // ── Rendering ─────────────────────────────────────────────────────────────

  tick(now) {
    if (!this.game || !this.sprites) return;
    if (this.peek && now > this.peek) this.endPeek();
    // Light drifts on its own until the player touches or tilts.
    const L = this.light;
    if (L.auto) {
      L.tx = 0.5 + Math.sin(now * 0.00021) * 0.45;
      L.ty = 0.35 + Math.cos(now * 0.00017) * 0.3;
    }
    const lx = L.x, ly = L.y;
    L.x += (L.tx - L.x) * 0.08;
    L.y += (L.ty - L.y) * 0.08;
    const lightMoving = Math.abs(L.x - lx) + Math.abs(L.y - ly) > 0.0004;

    const active = this.dirty || this.drag || this.particles.length || this.hint || this.celebration || this.isAnimating(now);
    if (!active && !lightMoving) return;
    // Idle shimmer only: 30fps is plenty and saves battery.
    if (!active && this.opts.effects && ++this.frameSkip % 2) return;
    if (!active && !this.opts.effects) return;
    this.dirty = false;
    this.draw(now);
  }

  draw(now) {
    const ctx = this.ctx, d = this.dpr, Lo = this.L;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    const S = this.sprites;

    if (this.celebration) return this.drawCelebration(now);

    // Slots
    const slot = (img, x, y) => ctx.drawImage(img, x, y, Lo.cw, Lo.ch);
    slot(this.game.s.waste.length && !this.game.s.stock.length ? S.slotRecycle : S.slotStock, Lo.stock.x, Lo.stock.y);
    for (let s = 0; s < 4; s++) slot(S.slotFound[s], Lo.found[s].x, Lo.found[s].y);
    for (let i = 0; i < 7; i++) slot(S.slotTab, Lo.tab[i].x, Lo.tab[i].y);

    // Sheen gradient in board space (shared by every face-up card this frame).
    const lx = this.light.x * this.W, ly = this.light.y * this.H;
    const ang = Math.atan2(ly - this.H / 2, lx - this.W / 2) + Math.PI / 2;
    const span = Math.hypot(this.W, this.H) * 0.5;
    const ox = Math.cos(ang) * span, oy = Math.sin(ang) * span;
    const sheen = ctx.createLinearGradient(lx - ox, ly - oy, lx + ox, ly + oy);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.4, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.46, 'rgba(160,215,255,0.10)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.26)');
    sheen.addColorStop(0.54, 'rgba(255,180,235,0.10)');
    sheen.addColorStop(0.6, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    this.sheen = this.opts.effects ? sheen : null;

    // Settle positions.
    const statics = [], movers = [];
    for (const v of this.vis.values()) {
      if (v.t0 && now >= v.t0) {
        const p = clamp01((now - v.t0) / v.dur);
        const k = easeOut(p);
        v.x = v.fx + (v.tx - v.fx) * k;
        v.y = v.fy + (v.ty - v.fy) * k;
        if (p >= 1) v.t0 = 0;
      }
      const flying = v.t0 > 0 || (this.drag && this.drag.cards.includes(v.c));
      (flying ? movers : statics).push(v);
    }
    statics.sort((a, b) => a.z - b.z);
    movers.sort((a, b) => (this.drag?.cards.includes(a.c) ? 1 : 0) - (this.drag?.cards.includes(b.c) ? 1 : 0) || a.z - b.z);

    // Only draw what can be seen: skip buried stock/waste/foundation cards.
    const visible = new Set();
    const g = this.game;
    const tail = (arr, n) => arr.slice(Math.max(0, arr.length - n));
    tail(g.s.stock, 2).forEach((c) => visible.add(c));
    tail(g.s.waste, 4).forEach((c) => visible.add(c));
    g.s.found.forEach((f) => tail(f, 2).forEach((c) => visible.add(c)));
    g.s.tab.forEach((t) => [...t.down, ...t.up].forEach((c) => visible.add(c)));
    if (g.s.stock.length > 8) visible.add(g.s.stock[Math.floor(g.s.stock.length / 2)]);
    if (g.s.stock.length > 16) visible.add(g.s.stock[0]);

    for (const v of statics) if (visible.has(v.c)) this.drawCard(v, now, false);
    this.drawHint(now);
    for (const v of movers) this.drawCard(v, now, true);
    this.drawParticles(now);
  }

  drawCard(v, now, lifted) {
    const ctx = this.ctx, L = this.L, S = this.sprites;
    let x = v.x, y = v.y;
    if (v.shake0) {
      const p = (now - v.shake0) / 380;
      if (p >= 1) v.shake0 = 0;
      else {
        x += Math.sin(p * Math.PI * 6) * (1 - p) * 6;
        this.dirty = true;
      }
    }
    // Flip: squash horizontally through the edge.
    let sx = 1, showUp = v.up;
    if (v.flip0 >= 0) {
      const p = (now - v.flip0) / FLIP_MS;
      if (p < 0) showUp = !v.up;
      else if (p < 1) {
        sx = Math.abs(Math.cos(p * Math.PI));
        showUp = p >= 0.5 ? v.up : !v.up;
      } else v.flip0 = -1;
    }
    const peeking = this.peek && v.hidden && !showUp;
    const lift = lifted ? (this.drag && this.drag.cards.includes(v.c) ? 1 : 0.5) : 0;
    const w = L.cw * sx;
    const dx = x + (L.cw - w) / 2;
    const sh = S.shadow;
    const sp = sh.pad / this.dpr;
    ctx.globalAlpha = 0.55 + lift * 0.35;
    ctx.drawImage(sh.canvas, dx - sp, y - sp + lift * 4, w + sp * 2, L.ch + sp * 2);
    ctx.globalAlpha = 1;
    const img = showUp || peeking ? S.faces[v.c] : S.back;
    ctx.drawImage(img, dx, y - lift * 3, w, L.ch);
    if (peeking) {
      octagon(ctx, dx, y, w, L.ch, L.cut);
      ctx.fillStyle = 'rgba(70,130,255,0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(140,190,255,0.9)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (showUp && this.sheen && sx > 0.6) {
      ctx.save();
      octagon(ctx, dx, y - lift * 3, w, L.ch, L.cut);
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = this.sheen;
      ctx.fillRect(dx, y - lift * 3, w, L.ch);
      ctx.restore();
    }
  }

  drawHint(now) {
    const h = this.hint;
    if (!h) return;
    const t = now - h.t0;
    if (t > 3200) {
      this.hint = null;
      return;
    }
    const ctx = this.ctx, L = this.L;
    const pulse = 0.5 + 0.5 * Math.sin(t / 140);
    const glow = (x, y, w, hh) => {
      ctx.save();
      octagon(ctx, x - 3, y - 3, w + 6, hh + 6, L.cut + 2);
      ctx.shadowColor = 'rgba(120,200,255,0.95)';
      ctx.shadowBlur = 14 + pulse * 10;
      ctx.strokeStyle = `rgba(190,230,255,${0.6 + pulse * 0.4})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    };
    if (h.kind === 'draw') {
      glow(L.stock.x, L.stock.y, L.cw, L.ch);
      return;
    }
    const cards = this.game.pile(h.from).slice(h.index);
    if (!cards.length) return;
    const v0 = this.vis.get(cards[0]);
    const vl = this.vis.get(cards[cards.length - 1]);
    glow(v0.x, v0.y, L.cw, vl.y - v0.y + L.ch);
    const dr = this.pileRect(h.to);
    const destY = h.to[0] === 't' && this.game.s.tab[+h.to[1]].up.length ? dr.y + dr.h - L.ch + this.columnOffsets(this.game.s.tab[+h.to[1]]).uOff : dr.y;
    glow(dr.x, destY, L.cw, L.ch);
    // A translucent ghost glides from source to destination.
    const p = easeInOut(clamp01(((t % 1600) - 200) / 900));
    ctx.save();
    ctx.globalAlpha = 0.55 * (1 - Math.max(0, p - 0.8) * 5);
    const gx = v0.x + (dr.x - v0.x) * p, gy = v0.y + (destY - v0.y) * p;
    ctx.drawImage(this.sprites.faces[cards[0]], gx, gy, L.cw, L.ch);
    ctx.restore();
  }

  drawParticles(now) {
    const ctx = this.ctx;
    const dt = Math.min(48, now - (this.lastFrame || now));
    this.lastFrame = now;
    if (!this.particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.00012 * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0) continue;
      const s = p.size * (0.4 + p.life * 0.6);
      ctx.globalAlpha = Math.min(1, p.life * 1.4);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s);
      ctx.quadraticCurveTo(p.x, p.y, p.x + s * 0.5, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s);
      ctx.quadraticCurveTo(p.x, p.y, p.x - s * 0.5, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s);
      ctx.fill();
    }
    ctx.restore();
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  drawCelebration(now) {
    const ctx = this.ctx, L = this.L, C = this.celebration;
    const t = now - C.t0;
    const spin = t * 0.00012;
    // Dispersion rays: diamond "fire".
    const rayA = clamp01((t - 900) / 1200);
    if (rayA > 0 && this.opts.effects) {
      ctx.save();
      ctx.translate(C.cx, C.cy);
      ctx.rotate(-spin * 1.6);
      ctx.globalCompositeOperation = 'lighter';
      const hues = [200, 280, 330, 40, 160, 220, 300, 20, 180, 260, 340, 60];
      for (let i = 0; i < hues.length; i++) {
        const a = (i / hues.length) * Math.PI * 2;
        const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, C.R * 1.6);
        gr.addColorStop(0, `hsla(${hues[i]},90%,75%,${0.22 * rayA})`);
        gr.addColorStop(1, `hsla(${hues[i]},90%,60%,0)`);
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, C.R * 1.6, a - 0.09, a + 0.09);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    C.cards.forEach((c, i) => {
      const v = this.vis.get(c);
      const slot = C.slots[C.slots.length - 1 - i];
      const p = easeInOut(clamp01((t - i * 32) / 900));
      const a = slot.a + spin * (1 + (slot.r / C.R) * 0.4);
      const tx = C.cx + Math.cos(a) * slot.r - L.cw / 2;
      const ty = C.cy + Math.sin(a) * slot.r - L.ch / 2;
      const sx = v.x, sy = v.y;
      // Arc outward a little on the way.
      const bend = Math.sin(p * Math.PI) * 60;
      const x = sx + (tx - sx) * p + Math.cos(a + Math.PI / 2) * bend;
      const y = sy + (ty - sy) * p + Math.sin(a + Math.PI / 2) * bend;
      const rot = (a + Math.PI / 2) * p;
      const sc = 1 - 0.22 * p;
      ctx.save();
      ctx.translate(x + L.cw / 2, y + L.ch / 2);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      ctx.drawImage(this.sprites.faces[c], -L.cw / 2, -L.ch / 2, L.cw, L.ch);
      ctx.restore();
    });
    if (this.opts.effects && Math.random() < 0.35) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * C.R;
      this.particles.push({ x: C.cx + Math.cos(a) * r, y: C.cy + Math.sin(a) * r, vx: 0, vy: -0.01, life: 1, decay: 0.0015, size: 4 + Math.random() * 8, color: '#ffffff', rot: 0 });
    }
    this.drawParticles(now);
  }
}
