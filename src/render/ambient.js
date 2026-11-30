// Animated backdrop: a diamond-tufted velvet "jewel vault" with drifting
// prismatic caustics (light refracted through a stone) and twinkling stars.
// The static layer is cached; each frame adds a few soft additive blobs.
// Rendered at reduced resolution and ~30fps — it's a backdrop, not the show.

export const TABLES = {
  vault: { name: 'Midnight Vault', price: 0, bg: ['#121c3d', '#080d1f', '#03050c'], tuft: '#7fa8ff', caustics: [205, 260, 190, 300], accent: '#bfe3ff' },
  sapphire: { name: 'Sapphire Silk', price: 500, bg: ['#123a8a', '#0a1d52', '#040a24'], tuft: '#8fb8ff', caustics: [210, 225, 190, 250], accent: '#a9c8ff' },
  emerald: { name: 'Emerald Velvet', price: 700, bg: ['#0e4a36', '#06271c', '#02110b'], tuft: '#e6c77a', caustics: [150, 165, 45, 130], accent: '#9cf7c8' },
  champagne: { name: 'Champagne Noir', price: 900, bg: ['#2b2418', '#120f0a', '#050403'], tuft: '#f1cf86', caustics: [40, 45, 30, 55], accent: '#f6dfa4' },
  rose: { name: 'Rose Quartz', price: 1100, bg: ['#4b1d3a', '#28101f', '#10050c'], tuft: '#ffb6cf', caustics: [330, 345, 290, 20], accent: '#ffc7da' },
  amethyst: { name: 'Amethyst Night', price: 1300, bg: ['#34155f', '#1a0a36', '#090316'], tuft: '#c9a6ff', caustics: [275, 290, 250, 320], accent: '#dcc6ff' },
};

export class Ambient {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = TABLES.vault;
    this.effects = true;
    this.stars = [];
    this.last = 0;
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setTheme(id) {
    this.theme = TABLES[id] || TABLES.vault;
    this.buildStatic();
    document.documentElement.style.setProperty('--table-bg', this.theme.bg[2]);
    document.documentElement.style.setProperty('--table-accent', this.theme.accent);
  }

  resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.6;
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.cv.width = Math.round(this.W * scale);
    this.cv.height = Math.round(this.H * scale);
    this.scale = scale;
    this.buildStatic();
    this.stars = Array.from({ length: Math.round((this.W * this.H) / 12000) }, () => this.newStar(Math.random() * 6000));
  }

  newStar(phase = 0) {
    return { x: Math.random(), y: Math.random(), p: -phase, dur: 2200 + Math.random() * 3000, size: 1 + Math.random() * 2.2 };
  }

  buildStatic() {
    const w = this.cv.width, h = this.cv.height;
    if (!w || !h) return;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const t = this.theme;
    const g = ctx.createRadialGradient(w * 0.5, h * 0.28, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.85);
    g.addColorStop(0, t.bg[0]);
    g.addColorStop(0.5, t.bg[1]);
    g.addColorStop(1, t.bg[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Diamond quilting with tufting buttons.
    const step = 46 * this.scale;
    ctx.strokeStyle = t.tuft;
    ctx.globalAlpha = 0.05;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -h; x < w + h; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.moveTo(x + h, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();
    for (let y = 0; y <= h + step; y += step / 2) {
      const odd = Math.round(y / (step / 2)) % 2;
      for (let x = odd ? step / 2 : 0; x <= w + step; x += step) {
        const b = ctx.createRadialGradient(x - 1, y - 1, 0, x, y, 3.2 * this.scale);
        b.addColorStop(0, 'rgba(255,255,255,0.5)');
        b.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = b;
        ctx.fillRect(x - 4 * this.scale, y - 4 * this.scale, 8 * this.scale, 8 * this.scale);
      }
    }
    // Vignette.
    ctx.globalAlpha = 1;
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
    this.staticLayer = c;
  }

  render(now) {
    if (now - this.last < 33) return; // ~30fps
    this.last = now;
    const ctx = this.ctx, w = this.cv.width, h = this.cv.height;
    if (!this.staticLayer) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(this.staticLayer, 0, 0);
    if (!this.effects) return;
    // Caustics: large soft hue-shifted blobs drifting on Lissajous paths.
    ctx.globalCompositeOperation = 'lighter';
    const hues = this.theme.caustics;
    for (let i = 0; i < 5; i++) {
      const t = now * 0.00004 * (1 + i * 0.27) + i * 1.7;
      const x = w * (0.5 + 0.42 * Math.sin(t * 1.3 + i));
      const y = h * (0.45 + 0.4 * Math.cos(t * 0.9 + i * 2.1));
      const r = Math.max(w, h) * (0.22 + 0.08 * Math.sin(t * 2 + i));
      const hue = hues[i % hues.length] + Math.sin(t * 3) * 18;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `hsla(${hue},85%,62%,0.085)`);
      g.addColorStop(1, `hsla(${hue},85%,50%,0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Twinkling four-point stars.
    for (const s of this.stars) {
      s.p += 33;
      if (s.p > s.dur) Object.assign(s, this.newStar());
      if (s.p < 0) continue;
      const k = Math.sin((s.p / s.dur) * Math.PI);
      const x = s.x * w, y = s.y * h, r = s.size * this.scale * (1 + k * 1.5);
      ctx.globalAlpha = k * 0.8;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x, y - r * 2);
      ctx.quadraticCurveTo(x, y, x + r * 0.6, y);
      ctx.quadraticCurveTo(x, y, x, y + r * 2);
      ctx.quadraticCurveTo(x, y, x - r * 0.6, y);
      ctx.quadraticCurveTo(x, y, x, y - r * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
