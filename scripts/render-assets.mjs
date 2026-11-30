// Renders store/launcher artwork from vector sources, ready for
// `npx capacitor-assets generate` (which produces every iOS/Android size).
//
//   resources/icon.png               1024×1024  (iOS + legacy Android)
//   resources/icon-foreground.png    1024×1024  (Android adaptive, transparent)
//   resources/icon-background.png    1024×1024  (Android adaptive)
//   resources/splash.png             2732×2732
//   resources/splash-dark.png        2732×2732
//   resources/feature-graphic.png    1024×500   (Google Play listing)
//   public/icon-180.png, icon-512.png           (web / PWA / Diamond Hub tile)
//   public/og-image.png              1200×630   (link previews, Hub card)
//
// Requires Playwright (preinstalled in CI images; else npm i -D playwright).

import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'resources');
mkdirSync(out, { recursive: true });

const font = (pkg, file) => readFileSync(join(root, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64');
const fonts = `
@font-face{font-family:'Cormorant Garamond';font-weight:600;src:url(data:font/woff2;base64,${font('cormorant-garamond', 'cormorant-garamond-latin-600-normal.woff2')}) format('woff2')}
@font-face{font-family:'Cormorant Garamond';font-weight:500;font-style:italic;src:url(data:font/woff2;base64,${font('cormorant-garamond', 'cormorant-garamond-latin-500-italic.woff2')}) format('woff2')}
@font-face{font-family:'Manrope';font-weight:700;src:url(data:font/woff2;base64,${font('manrope', 'manrope-latin-700-normal.woff2')}) format('woff2')}`;

const iconSvg = readFileSync(join(root, 'public/icon.svg'), 'utf8');
const BG_RECT = '<rect width="1024" height="1024" fill="url(#bg)"/>';
const noBg = iconSvg.replace(BG_RECT, '');
const bgCss = 'radial-gradient(ellipse at 50% 38%, #1c2f66 0%, #0a1230 55%, #04060e 100%)';

const wordmark = (size, align = 'center') => `
  <div style="text-align:${align};color:#fff">
    <div style="font-family:'Cormorant Garamond';font-weight:600;font-size:${size}px;letter-spacing:.14em;line-height:1;padding-left:.14em;white-space:nowrap;background:linear-gradient(100deg,#8ea3c6,#fff 30%,#c6d4ea 46%,#fff 60%,#8ea3c6);-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 4px 24px rgba(170,210,255,.35))">DIAMOND CLUB</div>
    <div style="font-family:Manrope;font-weight:700;font-size:${size * 0.2}px;letter-spacing:.62em;padding-left:.62em;color:#bfe3ff;margin-top:${size * 0.16}px">SOLITAIRE</div>
  </div>`;

const pages = {
  'icon.png': { w: 1024, h: 1024, html: iconSvg },
  'icon-foreground.png': {
    w: 1024, h: 1024, transparent: true,
    // capacitor-assets insets adaptive layers, so shrink the art into
    // Android's 66dp safe zone ourselves to keep the cards uncropped.
    html: `<div style="width:100%;height:100%;display:grid;place-items:center"><div style="width:78%;height:78%">${noBg}</div></div>`,
  },
  'icon-background.png': { w: 1024, h: 1024, html: `<div style="width:100%;height:100%;background:${bgCss}"></div>` },
  'splash.png': { w: 2732, h: 2732, html: splash() },
  'splash-dark.png': { w: 2732, h: 2732, html: splash() },
  'feature-graphic.png': { w: 1024, h: 500, html: feature(1024, 500) },
  '../public/og-image.png': { w: 1200, h: 630, html: feature(1200, 630) },
  '../public/icon-512.png': { w: 512, h: 512, html: iconSvg },
  '../public/icon-180.png': { w: 180, h: 180, html: iconSvg },
};

function splash() {
  return `<div style="width:100%;height:100%;background:${bgCss};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:40px">
    <div style="width:760px;height:760px">${noBg}</div>
    ${wordmark(130)}
    <div style="font-family:'Cormorant Garamond';font-style:italic;font-size:64px;color:rgba(214,226,255,.6);margin-top:20px">by Diamond Hands</div>
  </div>`;
}

function feature(w, h) {
  const art = Math.round(h * 0.72);
  return `<div style="width:100%;height:100%;background:${bgCss};display:flex;align-items:center;gap:${w * 0.03}px;padding:0 ${w * 0.06}px;box-sizing:border-box;overflow:hidden">
    <div style="width:${art}px;height:${art}px;flex:none">${noBg}</div>
    <div style="display:flex;flex-direction:column;gap:${h * 0.06}px">
      ${wordmark(h * 0.11, 'left')}
      <div style="font-family:Manrope;font-weight:700;font-size:${h * 0.062}px;line-height:1.35;color:rgba(232,240,255,.85)">Diamond-cut Klondike.<br/>Every deal winnable.</div>
    </div>
  </div>`;
}

const browser = await chromium.launch();
for (const [file, spec] of Object.entries(pages)) {
  const page = await browser.newPage({ viewport: { width: spec.w, height: spec.h }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html><head><style>${fonts}html,body{margin:0;width:100%;height:100%;background:transparent}svg{width:100%;height:100%;display:block}</style></head><body>${spec.html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(out, file), omitBackground: !!spec.transparent });
  await page.close();
  console.log('wrote ' + join('resources', file));
}
await browser.close();
