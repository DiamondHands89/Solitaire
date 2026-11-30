// Procedural card art. Every sprite is drawn once with Canvas 2D at the
// device's pixel size and then blitted, so the board stays at 60fps.
//
// The signature look:
//   • cards are octagons with chamfered corners (an "emerald cut"), not rounded rectangles
//   • every suit pip is a faceted low-poly gemstone, shaded per facet
//     against a light direction: ruby hearts, red-diamond diamonds,
//     black-diamond spades and onyx clubs (or a 4-colour "jewel" deck)
//   • court cards carry gold jewellery emblems: crown (K), tiara (Q), ring (J)
//   • card backs are cut-diagram engravings on quilted, tufted velvet

import { rankOf, suitOf, RANK_LABEL } from '../core/cards.js';

export const FONT_UI = '"Manrope", "Avenir Next", system-ui, -apple-system, Roboto, sans-serif';
export const FONT_DISPLAY = '"Cormorant Garamond", "Didot", "Bodoni 72", Georgia, serif';

export const cutFor = (w) => Math.max(3, Math.round(w * 0.14));

export function octagon(ctx, x, y, w, h, cut) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x + cut, y + h);
  ctx.lineTo(x, y + h - cut);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// ── Gem palettes ─────────────────────────────────────────────────────────────

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const pal = (dark, base, light, table, edge) => ({ dark: hex(dark), base: hex(base), light: hex(light), table: hex(table), edge });

export const GEMS = {
  ruby: pal('#3d0410', '#c0102e', '#ff7187', '#ffb3c0', 'rgba(50,0,10,0.85)'),
  redDiamond: pal('#4d0820', '#de2350', '#ff9fb6', '#ffd6e0', 'rgba(60,0,20,0.85)'),
  blackDiamond: pal('#05070c', '#262d40', '#aab6d8', '#6b7796', 'rgba(0,0,0,0.9)'),
  onyx: pal('#040505', '#24282d', '#9ba5ae', '#59626b', 'rgba(0,0,0,0.9)'),
  emerald: pal('#022916', '#0e8a50', '#6cf2ae', '#b5fad6', 'rgba(0,26,12,0.85)'),
  sapphire: pal('#061650', '#1c4bd3', '#83abff', '#c2d6ff', 'rgba(3,10,42,0.85)'),
  diamond: pal('#5a6f8e', '#c6d9f0', '#ffffff', '#f2f8ff', 'rgba(40,55,80,0.7)'),
  amethyst: pal('#260845', '#7b2fd0', '#d3a6ff', '#ead6ff', 'rgba(20,0,40,0.85)'),
  gold: pal('#5c3f0c', '#c99a3c', '#fff0bf', '#f7dd94', 'rgba(70,45,5,0.85)'),
};

export function suitGem(suit, fourColor) {
  if (fourColor) return [GEMS.blackDiamond, GEMS.ruby, GEMS.emerald, GEMS.sapphire][suit];
  return [GEMS.blackDiamond, GEMS.ruby, GEMS.onyx, GEMS.redDiamond][suit];
}

export function rankColor(suit, fourColor) {
  if (fourColor) return ['#171c2b', '#a60d28', '#0a6a3e', '#173fb0'][suit];
  return ['#171c2b', '#a60d28', '#1c2125', '#c01c43'][suit];
}

const mix = (a, b, t) => {
  t = Math.max(0, Math.min(1, t));
  return `rgb(${(a[0] + (b[0] - a[0]) * t) | 0},${(a[1] + (b[1] - a[1]) * t) | 0},${(a[2] + (b[2] - a[2]) * t) | 0})`;
};
const shade = (p, k) => (k < 0.5 ? mix(p.dark, p.base, k * 2) : mix(p.base, p.light, (k - 0.5) * 2));
const jitter = (i, salt) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x) - 0.5) * 0.22;
};

// ── Suit silhouettes (unit box, y down) ─────────────────────────────────────

const HEART = [[0, -0.5], [0.2, -0.86], [0.52, -0.96], [0.84, -0.76], [0.98, -0.36], [0.82, 0.1], [0.46, 0.54], [0, 0.97], [-0.46, 0.54], [-0.82, 0.1], [-0.98, -0.36], [-0.84, -0.76], [-0.52, -0.96], [-0.2, -0.86]];
const DIAMOND = [[0, -1], [0.38, -0.5], [0.74, 0], [0.38, 0.5], [0, 1], [-0.38, 0.5], [-0.74, 0], [-0.38, -0.5]];
const SPADE = HEART.map(([x, y]) => [x * 0.92, -y * 0.8 - 0.16]);
const ring = (cx, cy, r, n = 8, rot = Math.PI / 8) =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos(rot + (i * 2 * Math.PI) / n) * r, cy + Math.sin(rot + (i * 2 * Math.PI) / n) * r]);

/** Diamond Club pieces for each suit: [{ pts, c:[cx,cy], table }] drawn in order. */
function suitPieces(suit) {
  switch (suit) {
    case 0: // spade
      return [
        { pts: [[0, 0.2], [0.36, 0.98], [-0.36, 0.98]], c: [0, 0.72], table: 0.35 },
        { pts: SPADE, c: [0, -0.2], table: 0.46 },
      ];
    case 1:
      return [{ pts: HEART, c: [0, -0.18], table: 0.46 }];
    case 2: // club: three round brilliants and a stem
      return [
        { pts: [[0, 0.05], [0.34, 0.98], [-0.34, 0.98]], c: [0, 0.72], table: 0.35 },
        { pts: ring(-0.48, 0.12, 0.4), c: [-0.48, 0.12], table: 0.5 },
        { pts: ring(0.48, 0.12, 0.4), c: [0.48, 0.12], table: 0.5 },
        { pts: ring(0, -0.52, 0.42), c: [0, -0.52], table: 0.5 },
      ];
    default:
      return [{ pts: DIAMOND, c: [0, -0.06], table: 0.44 }];
  }
}

function polyPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function tri(ctx, a, b, c, fill) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineTo(c[0], c[1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  // Hairline in the same colour hides anti-aliasing seams between facets.
  ctx.strokeStyle = fill;
  ctx.stroke();
}

/** One faceted gem piece: crown facets around an inner "table". */
function facetPiece(ctx, piece, p, light, lw, salt) {
  const { pts, c, table } = piece;
  const n = pts.length;
  const inner = pts.map(([x, y]) => [c[0] + (x - c[0]) * table, c[1] + (y - c[1]) * table]);
  ctx.lineWidth = lw * 0.5;
  ctx.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const ia = inner[i], ib = inner[(i + 1) % n];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const th = Math.atan2(m[1] - c[1], m[0] - c[0]);
    const k = 0.5 + 0.5 * Math.cos(th - light);
    tri(ctx, a, m, ia, shade(p, 0.18 + k * 0.72 + jitter(i, salt)));
    tri(ctx, m, b, ib, shade(p, 0.1 + k * 0.62 + jitter(i + 31, salt)));
    tri(ctx, m, ib, ia, shade(p, 0.62 - k * 0.42 + jitter(i + 67, salt)));
  }
  // Table: brightest, with a soft gradient toward the light.
  const tx = c[0] + Math.cos(light) * 0.25, ty = c[1] + Math.sin(light) * 0.25;
  const g = ctx.createLinearGradient(tx, ty, c[0] - Math.cos(light) * 0.4, c[1] - Math.sin(light) * 0.4);
  g.addColorStop(0, `rgb(${p.table.join(',')})`);
  g.addColorStop(1, shade(p, 0.55));
  polyPath(ctx, inner);
  ctx.fillStyle = g;
  ctx.fill();
  // Diamond Club edges.
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = lw * 0.45;
  polyPath(ctx, inner);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    ctx.moveTo(inner[i][0], inner[i][1]);
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.stroke();
  // Girdle outline.
  ctx.strokeStyle = p.edge;
  ctx.lineWidth = lw;
  polyPath(ctx, pts);
  ctx.stroke();
}

function glint(ctx, x, y, r, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  const t = r * 0.09;
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + t, y - t, x + r, y);
  ctx.quadraticCurveTo(x + t, y + t, x, y + r);
  ctx.quadraticCurveTo(x - t, y + t, x - r, y);
  ctx.quadraticCurveTo(x - t, y - t, x, y - r);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a faceted gem in the shape of `suit` centred at (cx, cy) with half-size r.
 * `palette` overrides the suit's default gem.
 */
export function drawGem(ctx, suit, cx, cy, r, { fourColor = false, palette = null, light = -2.2, sparkle = true, shadow = true } = {}) {
  const p = palette || suitGem(suit, fourColor);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r, r);
  const lw = Math.max(0.035, 1.1 / r);
  if (shadow) {
    ctx.save();
    ctx.translate(0.04, 0.08);
    ctx.globalAlpha = 0.18;
    for (const piece of suitPieces(suit)) {
      polyPath(ctx, piece.pts);
      ctx.fillStyle = '#000';
      ctx.fill();
    }
    ctx.restore();
  }
  suitPieces(suit).forEach((piece, i) => facetPiece(ctx, piece, p, light, lw, suit * 7 + i));
  ctx.restore();
  if (sparkle && r > 7) glint(ctx, cx + Math.cos(light) * r * 0.42, cy + Math.sin(light) * r * 0.42, r * 0.42, 0.9);
}

// ── Gold court emblems ──────────────────────────────────────────────────────

function goldFill(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#8a6420');
  g.addColorStop(0.35, '#f6df9a');
  g.addColorStop(0.55, '#c08f35');
  g.addColorStop(0.8, '#fff3c9');
  g.addColorStop(1, '#9a7124');
  return g;
}

function crown(ctx, cx, cy, s, suit, fourColor) {
  const P = (x, y) => [cx + x * s, cy + y * s];
  const body = [[-0.5, 0.2], [-0.52, -0.2], [-0.32, 0.02], [-0.22, -0.34], [-0.1, -0.02], [0, -0.48], [0.1, -0.02], [0.22, -0.34], [0.32, 0.02], [0.52, -0.2], [0.5, 0.2]].map(([x, y]) => P(x, y));
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.strokeStyle = '#6b4a12';
  ctx.fillStyle = goldFill(ctx, cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2);
  polyPath(ctx, body);
  ctx.fill();
  ctx.stroke();
  // Band
  ctx.beginPath();
  ctx.rect(cx - s * 0.52, cy + s * 0.18, s * 1.04, s * 0.2);
  ctx.fill();
  ctx.stroke();
  // Pearls on the points
  for (const [x, y] of [[-0.52, -0.2], [-0.22, -0.34], [0, -0.48], [0.22, -0.34], [0.52, -0.2]]) {
    const [px, py] = P(x, y - 0.05);
    ctx.beginPath();
    ctx.arc(px, py, s * 0.055, 0, Math.PI * 2);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    ctx.stroke();
  }
  // Small side gems in the band
  for (const x of [-0.34, 0.34]) drawGem(ctx, 3, cx + x * s, cy + s * 0.28, s * 0.07, { palette: GEMS.diamond, sparkle: false, shadow: false });
  ctx.restore();
  drawGem(ctx, suit, cx, cy + s * 0.28, s * 0.17, { fourColor, sparkle: true });
}

function tiara(ctx, cx, cy, s, suit, fourColor) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.strokeStyle = '#6b4a12';
  ctx.fillStyle = goldFill(ctx, cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2);
  // Graduated spires on an arched band
  const spires = 7;
  for (let i = 0; i < spires; i++) {
    const t = i / (spires - 1) - 0.5;
    const x = cx + t * s * 0.96;
    const base = cy + s * 0.22 - Math.cos(t * Math.PI) * s * 0.16;
    const hgt = s * (0.18 + 0.26 * Math.cos(t * Math.PI) ** 2);
    ctx.beginPath();
    ctx.moveTo(x - s * 0.06, base);
    ctx.lineTo(x, base - hgt);
    ctx.lineTo(x + s * 0.06, base);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (i !== 3) drawGem(ctx, 3, x, base - hgt - s * 0.03, s * 0.04, { palette: GEMS.diamond, sparkle: false, shadow: false });
  }
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.52, cy + s * 0.3);
  ctx.quadraticCurveTo(cx, cy - s * 0.02, cx + s * 0.52, cy + s * 0.3);
  ctx.lineTo(cx + s * 0.5, cy + s * 0.42);
  ctx.quadraticCurveTo(cx, cy + s * 0.12, cx - s * 0.5, cy + s * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  drawGem(ctx, suit, cx, cy - s * 0.16, s * 0.15, { fourColor });
}

function signetRing(ctx, cx, cy, s, suit, fourColor) {
  ctx.save();
  const ry = cy + s * 0.12;
  ctx.lineWidth = s * 0.1;
  ctx.strokeStyle = goldFill(ctx, cx - s / 2, ry - s / 2, cx + s / 2, ry + s / 2);
  ctx.beginPath();
  ctx.ellipse(cx, ry, s * 0.34, s * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, s * 0.018);
  ctx.strokeStyle = '#6b4a12';
  ctx.beginPath();
  ctx.ellipse(cx, ry, s * 0.39, s * 0.35, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, ry, s * 0.29, s * 0.25, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Prong setting
  ctx.fillStyle = goldFill(ctx, cx - s * 0.2, cy - s * 0.4, cx + s * 0.2, cy);
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.2, cy - s * 0.14);
  ctx.lineTo(cx + s * 0.2, cy - s * 0.14);
  ctx.lineTo(cx + s * 0.1, cy - s * 0.02);
  ctx.lineTo(cx - s * 0.1, cy - s * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  drawGem(ctx, suit, cx, cy - s * 0.3, s * 0.19, { fourColor });
}

// ── Sprites ──────────────────────────────────────────────────────────────────

function fitText(ctx, text, maxW) {
  const w = ctx.measureText(text).width;
  return w > maxW ? maxW / w : 1;
}

/** A face-up card sprite at w×h device pixels. */
export function renderFace(card, w, h, { fourColor = false } = {}) {
  const cv = makeCanvas(w, h);
  const ctx = cv.getContext('2d');
  const cut = cutFor(w);
  const suit = suitOf(card), rank = rankOf(card);

  // Porcelain body with a pearlescent wash.
  octagon(ctx, 0.5, 0.5, w - 1, h - 1, cut);
  const body = ctx.createLinearGradient(0, 0, w, h);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.55, '#f4f6fb');
  body.addColorStop(1, '#e3e8f2');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const pearl1 = ctx.createRadialGradient(w * 0.85, h * 0.12, 0, w * 0.85, h * 0.12, w * 0.9);
  pearl1.addColorStop(0, 'rgba(190,220,255,0.45)');
  pearl1.addColorStop(1, 'rgba(190,220,255,0)');
  ctx.fillStyle = pearl1;
  ctx.fillRect(0, 0, w, h);
  const pearl2 = ctx.createRadialGradient(w * 0.1, h * 0.95, 0, w * 0.1, h * 0.95, w);
  pearl2.addColorStop(0, 'rgba(255,205,235,0.35)');
  pearl2.addColorStop(1, 'rgba(255,205,235,0)');
  ctx.fillStyle = pearl2;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // Platinum bevel.
  const lw = Math.max(1, w * 0.022);
  octagon(ctx, lw / 2 + 0.5, lw / 2 + 0.5, w - lw - 1, h - lw - 1, cut - lw * 0.3);
  const bevel = ctx.createLinearGradient(0, 0, w, h);
  bevel.addColorStop(0, '#ffffff');
  bevel.addColorStop(0.3, '#9eabc0');
  bevel.addColorStop(0.6, '#f4f7fc');
  bevel.addColorStop(1, '#7f8ca3');
  ctx.strokeStyle = bevel;
  ctx.lineWidth = lw;
  ctx.stroke();
  const inset = w * 0.075;
  octagon(ctx, inset, inset, w - inset * 2, h - inset * 2, cut * 0.7);
  ctx.strokeStyle = 'rgba(110,125,155,0.22)';
  ctx.lineWidth = Math.max(0.6, w * 0.008);
  ctx.stroke();

  // Corner index: rank top-left, gem top-right (readable in a fanned column).
  const label = RANK_LABEL[rank];
  ctx.fillStyle = rankColor(suit, fourColor);
  ctx.textBaseline = 'alphabetic';
  const fs = h * 0.2;
  ctx.font = `800 ${fs}px ${FONT_UI}`;
  const sx = fitText(ctx, label, w * 0.5);
  ctx.save();
  ctx.translate(w * 0.085, h * 0.032 + fs * 0.82);
  ctx.scale(sx, 1);
  ctx.fillText(label, 0, 0);
  ctx.restore();
  drawGem(ctx, suit, w * 0.79, h * 0.117, w * 0.135, { fourColor, sparkle: false, shadow: false });

  // Mirrored index bottom-right.
  ctx.save();
  ctx.translate(w, h);
  ctx.rotate(Math.PI);
  const fs2 = h * 0.12;
  ctx.font = `800 ${fs2}px ${FONT_UI}`;
  ctx.globalAlpha = 0.85;
  ctx.fillText(label, w * 0.1, h * 0.04 + fs2 * 0.82);
  ctx.restore();

  // Centre art.
  const cx = w / 2, cy = h * 0.6;
  if (rank === 1) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(190,160,80,0.55)';
    ctx.lineWidth = Math.max(0.8, w * 0.01);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r0 = w * 0.3, r1 = w * (i % 2 ? 0.4 : 0.46);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
    drawGem(ctx, suit, cx, cy, w * 0.27, { fourColor });
  } else if (rank === 13) {
    crown(ctx, cx, cy, w * 0.66, suit, fourColor);
  } else if (rank === 12) {
    tiara(ctx, cx, cy + h * 0.02, w * 0.66, suit, fourColor);
  } else if (rank === 11) {
    signetRing(ctx, cx, cy + h * 0.03, w * 0.66, suit, fourColor);
  } else {
    drawGem(ctx, suit, cx, cy, w * 0.25, { fourColor });
  }
  return cv;
}

// ── Card backs ───────────────────────────────────────────────────────────────

export const BACKS = {
  brilliant: { name: 'Brilliant', price: 0, bg: ['#0e2a6b', '#081433', '#03081a'], line: '#9cc4ff', frame: '#dbe7ff', gem: GEMS.diamond, cut: 'brilliant' },
  onyx: { name: 'Onyx & Gold', price: 400, bg: ['#24201a', '#0d0c0a', '#000000'], line: '#d4af5f', frame: '#f3d48a', gem: GEMS.gold, cut: 'brilliant' },
  emerald: { name: 'Emerald Cut', price: 600, bg: ['#0c5a3c', '#053222', '#011a11'], line: '#7ff0be', frame: '#d7f5e6', gem: GEMS.emerald, cut: 'emerald' },
  rose: { name: 'Rose Gold Princess', price: 800, bg: ['#9b4a5d', '#5b2333', '#2c0e18'], line: '#ffc9b8', frame: '#ffe3d6', gem: GEMS.redDiamond, cut: 'princess' },
  amethyst: { name: 'Amethyst Marquise', price: 1000, bg: ['#5a2a9a', '#2c0f57', '#12052a'], line: '#d6b3ff', frame: '#efe2ff', gem: GEMS.amethyst, cut: 'marquise' },
  pave: { name: 'Black Diamond Pavé', price: 1500, bg: ['#272b36', '#0f1117', '#030407'], line: '#aeb8d0', frame: '#e8edf7', gem: GEMS.blackDiamond, cut: 'pave' },
};

function lattice(ctx, w, h, color, step) {
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = Math.max(0.6, step * 0.05);
  ctx.beginPath();
  for (let x = -h; x < w + h; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.moveTo(x + h, 0);
    ctx.lineTo(x, h);
  }
  ctx.stroke();
  // Tufting buttons at the intersections.
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = color;
  const r = Math.max(0.6, step * 0.06);
  for (let y = 0; y <= h + step; y += step / 2) {
    const odd = Math.round(y / (step / 2)) % 2;
    for (let x = odd ? step / 2 : 0; x <= w + step; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/** Top view of a round brilliant: table, star, kite and girdle facets. */
export function drawBrilliant(ctx, cx, cy, r, p, lineColor, lw) {
  const n = 8;
  const at = (rad, i, off = 0) => [cx + Math.cos(((i + off) * 2 * Math.PI) / n - Math.PI / 2) * rad, cy + Math.sin(((i + off) * 2 * Math.PI) / n - Math.PI / 2) * rad];
  const table = Array.from({ length: n }, (_, i) => at(r * 0.45, i + 0.5));
  const star = Array.from({ length: n }, (_, i) => at(r * 0.72, i));
  const girdle = Array.from({ length: n * 2 }, (_, i) => at(r, i / 2));
  for (let i = 0; i < n; i++) {
    const k = 0.5 + 0.5 * Math.cos((i / n) * Math.PI * 2 - 2.4);
    tri(ctx, table[i], table[(i + 1) % n], star[(i + 1) % n], shade(p, 0.35 + k * 0.5));
    tri(ctx, table[i], star[(i + 1) % n], girdle[(2 * i + 1) % (2 * n)], shade(p, 0.25 + (1 - k) * 0.5));
    tri(ctx, star[(i + 1) % n], girdle[(2 * i + 1) % (2 * n)], girdle[(2 * i + 2) % (2 * n)], shade(p, 0.15 + k * 0.7));
    tri(ctx, star[i], girdle[(2 * i) % (2 * n)], girdle[(2 * i + 1) % (2 * n)], shade(p, 0.2 + k * 0.6));
    tri(ctx, star[i], girdle[(2 * i + 1) % (2 * n)], table[i], shade(p, 0.4 + (1 - k) * 0.35));
  }
  polyPath(ctx, table);
  const g = ctx.createLinearGradient(cx - r * 0.4, cy - r * 0.4, cx + r * 0.4, cy + r * 0.4);
  g.addColorStop(0, `rgb(${p.table.join(',')})`);
  g.addColorStop(1, shade(p, 0.5));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = lw;
  ctx.globalAlpha = 0.7;
  polyPath(ctx, table);
  ctx.stroke();
  polyPath(ctx, girdle);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    ctx.moveTo(table[i][0], table[i][1]);
    ctx.lineTo(star[(i + 1) % n][0], star[(i + 1) % n][1]);
    ctx.lineTo(table[(i + 1) % n][0], table[(i + 1) % n][1]);
    ctx.moveTo(star[i][0], star[i][1]);
    ctx.lineTo(girdle[2 * i][0], girdle[2 * i][1]);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawCutEmblem(ctx, b, cx, cy, r, lw) {
  const p = b.gem;
  if (b.cut === 'brilliant') return drawBrilliant(ctx, cx, cy, r, p, b.frame, lw);
  if (b.cut === 'emerald' || b.cut === 'princess') {
    // Step cut / princess: nested cut-corner rectangles with corner facets.
    const steps = b.cut === 'emerald' ? 4 : 3;
    const ww = b.cut === 'emerald' ? r * 1.25 : r * 1.4, hh = b.cut === 'emerald' ? r * 1.7 : r * 1.4;
    for (let s = 0; s < steps; s++) {
      const k = 1 - s / steps;
      const x = cx - (ww * k) / 2, y = cy - (hh * k) / 2;
      octagon(ctx, x, y, ww * k, hh * k, b.cut === 'emerald' ? ww * k * 0.22 : ww * k * 0.04);
      ctx.fillStyle = shade(p, 0.25 + (s % 2 ? 0.45 : 0.15) + s * 0.08);
      ctx.fill();
      ctx.strokeStyle = b.frame;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = lw;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (b.cut === 'princess') {
      ctx.strokeStyle = b.frame;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.7, cy - r * 0.7);
      ctx.lineTo(cx + r * 0.7, cy + r * 0.7);
      ctx.moveTo(cx + r * 0.7, cy - r * 0.7);
      ctx.lineTo(cx - r * 0.7, cy + r * 0.7);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    return;
  }
  if (b.cut === 'marquise') {
    const n = 14;
    const pts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const x = Math.sin(a) * r * 0.62;
      const y = -Math.cos(a) * r * 1.05;
      const pinch = 1 - 0.35 * Math.abs(Math.cos(a)) ** 3;
      return [cx + x * pinch, cy + y];
    });
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 1);
    ctx.translate(-cx, -cy);
    facetPiece(ctx, { pts, c: [cx, cy], table: 0.5 }, p, -2.3, lw, 5);
    ctx.restore();
    return;
  }
  // Pavé: a field of tiny round brilliants.
  const step = r * 0.42;
  for (let y = -2; y <= 2; y++) {
    for (let x = -2; x <= 2; x++) {
      const ox = cx + x * step + (y % 2 ? step / 2 : 0), oy = cy + y * step * 0.9;
      if (Math.hypot(ox - cx, oy - cy) > r * 1.05) continue;
      drawBrilliant(ctx, ox, oy, step * 0.45, p, b.frame, lw * 0.5);
    }
  }
}

export function renderBack(w, h, backId = 'brilliant') {
  const b = BACKS[backId] || BACKS.brilliant;
  const cv = makeCanvas(w, h);
  const ctx = cv.getContext('2d');
  const cut = cutFor(w);
  octagon(ctx, 0.5, 0.5, w - 1, h - 1, cut);
  const g = ctx.createRadialGradient(w * 0.35, h * 0.3, 0, w * 0.5, h * 0.5, h * 0.75);
  g.addColorStop(0, b.bg[0]);
  g.addColorStop(0.55, b.bg[1]);
  g.addColorStop(1, b.bg[2]);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  lattice(ctx, w, h, b.line, w * 0.2);
  ctx.restore();

  const lw = Math.max(1, w * 0.022);
  octagon(ctx, lw, lw, w - lw * 2, h - lw * 2, cut - lw * 0.4);
  ctx.strokeStyle = b.frame;
  ctx.lineWidth = lw;
  ctx.stroke();
  const inset = w * 0.1;
  octagon(ctx, inset, inset, w - inset * 2, h - inset * 2, cut * 0.65);
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = Math.max(0.6, w * 0.01);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Halo + central cut emblem.
  const cx = w / 2, cy = h / 2, r = w * 0.27;
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.6);
  halo.addColorStop(0, 'rgba(255,255,255,0.22)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  drawCutEmblem(ctx, b, cx, cy, r, Math.max(0.6, w * 0.009));
  glint(ctx, cx - r * 0.35, cy - r * 0.45, r * 0.5, 0.85);
  return cv;
}

// ── Empty-pile slots ─────────────────────────────────────────────────────────

/** kind: 'tableau' | 'foundation' | 'stock' | 'stock-recycle' */
export function renderSlot(w, h, kind, suit = 0, { fourColor = false } = {}) {
  const cv = makeCanvas(w, h);
  const ctx = cv.getContext('2d');
  const cut = cutFor(w);
  const lw = Math.max(1, w * 0.02);
  octagon(ctx, lw, lw, w - lw * 2, h - lw * 2, cut);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(210,225,255,0.28)';
  ctx.lineWidth = lw;
  if (kind === 'tableau') ctx.setLineDash([w * 0.06, w * 0.05]);
  ctx.stroke();
  ctx.setLineDash([]);
  const cx = w / 2, cy = h / 2;
  if (kind === 'foundation') {
    // A four-prong ring setting waiting for its stone.
    ctx.strokeStyle = 'rgba(230,236,250,0.35)';
    ctx.lineWidth = Math.max(1, w * 0.025);
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * w * 0.26, cy + Math.sin(a) * w * 0.26);
      ctx.lineTo(cx + Math.cos(a) * w * 0.38, cy + Math.sin(a) * w * 0.38);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.4;
    drawGem(ctx, suit, cx, cy, w * 0.2, { fourColor, sparkle: false, shadow: false });
    ctx.globalAlpha = 1;
  } else if (kind === 'stock-recycle') {
    ctx.strokeStyle = 'rgba(220,232,255,0.55)';
    ctx.lineWidth = Math.max(1.5, w * 0.05);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.22, -Math.PI * 0.35, Math.PI * 1.35);
    ctx.stroke();
    const a = Math.PI * 1.35, ax = cx + Math.cos(a) * w * 0.22, ay = cy + Math.sin(a) * w * 0.22;
    ctx.beginPath();
    ctx.moveTo(ax - w * 0.1, ay - w * 0.02);
    ctx.lineTo(ax, ay);
    ctx.lineTo(ax + w * 0.02, ay - w * 0.11);
    ctx.stroke();
  } else if (kind === 'tableau') {
    ctx.fillStyle = 'rgba(220,232,255,0.22)';
    ctx.font = `700 ${h * 0.2}px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('K', cx, cy);
  }
  return cv;
}

/** Soft drop shadow sprite under a card (w×h are card size; sprite is padded). */
export function renderShadow(w, h, blur) {
  const pad = Math.ceil(blur * 2);
  const cv = makeCanvas(w + pad * 2, h + pad * 2);
  const ctx = cv.getContext('2d');
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = blur * 0.35;
  octagon(ctx, pad, pad, w, h, cutFor(w));
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fill();
  return { canvas: cv, pad };
}
