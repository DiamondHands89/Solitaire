// Captures App Store / Play Store screenshots from the running dev server.
//   npm run dev          (in one terminal)
//   npm run screenshots  (in another)    [optional: URL argument]
// Output: store/screenshots/<device>/*.png
//   iphone-6.7  → 1290×2796 (required size for current App Store listings)
//   android     → 1080×2340

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] || 'http://localhost:5173/';

const DEVICES = {
  'iphone-6.7': { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  android: { viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

// [file, setup]: each setup runs in the page and stages one scene.
const SHOTS = [
  ['1-home', null],
  ['2-midgame', { draw: 1, seed: 7, progress: 0.45 }],
  ['3-jewel-tables', { draw: 3, seed: 24, progress: 0.35, table: 'emerald', back: 'onyx', fourColor: true }],
  ['4-loupe', { draw: 1, seed: 33, progress: 0.2, loupe: true, table: 'amethyst', back: 'amethyst' }],
  ['5-win', { draw: 1, seed: 12, progress: 1, table: 'champagne', back: 'onyx' }],
];

const browser = await chromium.launch();
for (const [name, opts] of Object.entries(DEVICES)) {
  const dir = join(root, 'store/screenshots', name);
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForFunction(() => window.__facet);
  // Store screenshots must not show ads: pretend "Remove Ads" was bought.
  await page.evaluate(async () => {
    const F = window.__facet;
    Object.assign(F.Save.data, {
      adsRemoved: true, carats: 2750, hints: 12, seenTips: { tap: 1 },
      dailyDeal: { won: {}, streak: 4, lastWon: null },
    });
    await F.ads.hideBanner();
    F.refreshHome();
    F.refreshCarats(false);
    F.refreshHintCount();
    F.refreshNoAds();
  });
  for (const [file, s] of SHOTS) {
    await page.evaluate(() => window.__facet.closeModal());
    if (!s) {
      await page.evaluate(() => window.__facet.showScreen('home'));
      await page.waitForTimeout(1500);
    } else {
      await page.evaluate(async (s) => {
        const F = window.__facet;
        const { solve } = await import('/src/core/solver.js');
        const { stepToAction } = await import('/src/core/hints.js');
        Object.assign(F.Save.data, { table: s.table || 'vault', back: s.back || 'brilliant', fourColor: !!s.fourColor, autoCollect: false });
        F.applySettings?.();
        await F.startDeal({ draw: s.draw, seed: s.seed, replay: true });
        await new Promise((r) => setTimeout(r, 1600));
        const r = solve(F.game.solverInput(), { maxNodes: 400000 });
        const n = Math.floor(r.path.length * s.progress) - (s.progress === 1 ? 1 : 0);
        for (const m of r.path.slice(0, n)) {
          let a;
          while ((a = stepToAction(F.game, m))) {
            if (a.kind === 'draw') { F.game.drawStock(); continue; }
            F.game.move(a.from, a.index, a.to);
            break;
          }
        }
        F.meta.elapsed = 95 + s.seed * 3;
        F.meta.counted = true;
        F.board.sync({ instant: true });
        F.refreshHud();
        if (s.progress === 1) {
          // Play the final move through the real input path to trigger the win.
          const last = r.path[r.path.length - 1];
          let a;
          while ((a = stepToAction(F.game, last)) && a.kind === 'draw') F.game.drawStock();
          F.board.on.drop(a.from, a.index, a.to);
        }
        if (s.loupe) F.board.startPeek(60000);
      }, s);
      await page.waitForTimeout(s.progress === 1 ? 3600 : 1400);
    }
    await page.screenshot({ path: join(dir, `${file}.png`) });
    console.log(`store/screenshots/${name}/${file}.png`);
  }
  await ctx.close();
}
await browser.close();
