// Diamond Club Solitaire: screens, game flow, economy and monetisation hooks.

import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import './styles.css';

import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

import { Klondike, solverInputOf } from './core/klondike.js';
import { rankOf, suitOf, cardName } from './core/cards.js';
import { stepToAction, heuristicHint, continuePlan, drawsUntil } from './core/hints.js';
import { nextWinnable, dailyDeal, isWinnable, DEAL_RANGE } from './core/deals.js';
import { Board } from './render/board.js';
import { Ambient, TABLES } from './render/ambient.js';
import { BACKS, renderBack } from './render/cardArt.js';
import { Save } from './services/storage.js';
import { AdManager } from './services/ads.js';
import { Store } from './services/iap.js';
import { Sfx } from './services/audio.js';
import { Haptic } from './services/haptics.js';
import { Analytics } from './services/analytics.js';
import { SolverClient } from './services/solverClient.js';
import { ECONOMY, IAP, APP, AD_RULES } from './config.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const isNative = Capacitor.isNativePlatform();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const sfx = new Sfx();
const solver = new SolverClient();
const ambient = new Ambient($('#ambient'));
const board = new Board($('#board'));

let game = null;
let meta = { daily: null, elapsed: 0, counted: false };
let screen = 'home';
let busy = false; // an ad is showing
let animLock = false; // dealing / auto-finishing / celebrating
let suppressAuto = false; // after undo, don't immediately auto-collect again
let tapCycle = { card: -1, to: null, t: 0 };
let stuckShownAt = -1;
let lastSecond = -1;
let winState = null;
let plan = null; // solver steps believed to win from the current position
let chargedStep = null; // the plan step the last paid hint pointed at

const ads = new AdManager({
  save: Save,
  onBannerHeight: (h) => {
    document.documentElement.style.setProperty('--banner-h', `${Math.round(h)}px`);
  },
  onAdOpen: () => { busy = true; lock(); sfx.ctx?.suspend(); },
  onAdClose: () => { busy = false; lock(); if (Save.data.sound) sfx.ctx?.resume(); },
});

const store = new Store({
  onRemoveAds: () => {
    Save.update((d) => { d.adsRemoved = true; });
    ads.onAdsRemoved();
    refreshNoAds();
    toast('Ads removed. Thank you! ✦');
  },
  onCarats: (n) => addCarats(n),
});

// ── Boot ─────────────────────────────────────────────────────────────────────

async function boot() {
  await Save.load();
  applySettings();
  await Promise.race([
    Promise.all(['800 20px Manrope', '700 20px "Cormorant Garamond"'].map((f) => document.fonts.load(f))),
    sleep(1500),
  ]).catch(() => {});
  board.buildSprites();

  board.on = {
    tap: onTap,
    stock: onStock,
    drop: onDrop,
    canPick: (pile, index) => !animLock && !busy && game?.isMovable(pile, index),
    canDrop: (from, index, to) => game?.canMove(from, index, to),
  };

  if (isNative) {
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    if (Capacitor.getPlatform() === 'android') StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
    App.addListener('backButton', onBackButton);
    App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) persistGame();
      else refreshHome();
    });
    SplashScreen.hide().catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) persistGame(); });
  window.addEventListener('pointerdown', () => sfx.unlock(), { capture: true });

  wireUi();
  refreshHome();
  refreshCarats(false);
  refreshHintCount();
  refreshNoAds();
  requestAnimationFrame(loop);

  await ads.init();
  $('#set-privacy').hidden = !ads.privacyOptionsRequired;
  await store.init();
  refreshNoAds();
  maybeBanner();
}

function applySettings() {
  const d = Save.data;
  sfx.enabled = d.sound;
  Haptic.enabled = d.haptics;
  ambient.effects = d.effects;
  ambient.setTheme(d.table);
  board.setOptions({ leftHanded: d.leftHanded, fourColor: d.fourColor, back: d.back, effects: d.effects });
}

function loop(now) {
  ambient.render(now);
  if (screen === 'game' && game) {
    board.locked = busy || animLock;
    board.tick(now);
    const running = game.moves > 0 && !game.isWon() && !busy && !document.hidden && !openModalId();
    if (running) {
      meta.elapsed += Math.min(0.25, (now - (loop.last || now)) / 1000);
      const sec = Math.floor(meta.elapsed);
      if (sec !== lastSecond) {
        lastSecond = sec;
        $('#s-time').textContent = fmtTime(sec);
      }
    }
  }
  loop.last = now;
  requestAnimationFrame(loop);
}

function lock() {
  board.locked = busy || animLock;
}

// ── Screens & modals ─────────────────────────────────────────────────────────

function showScreen(id) {
  screen = id;
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id === 'home') refreshHome();
  if (id === 'game') requestAnimationFrame(() => board.resize());
}

function openModal(id) {
  $$('.modal').forEach((m) => { if (m.id !== id) m.hidden = true; });
  $('#' + id).hidden = false;
  sfx.click();
}

function closeModal(id) {
  const m = id ? $('#' + id) : $$('.modal').find((x) => !x.hidden);
  if (m) m.hidden = true;
}

function openModalId() {
  return $$('.modal').find((m) => !m.hidden)?.id || null;
}

let toastTimer = 0;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

function confirmBox(title, sub, yesLabel = 'Yes') {
  return new Promise((resolve) => {
    $('#confirm-title').textContent = title;
    $('#confirm-sub').textContent = sub;
    $('#confirm-yes').textContent = yesLabel;
    openModal('m-confirm');
    const done = (v) => {
      $('#confirm-yes').onclick = $('#confirm-no').onclick = null;
      closeModal('m-confirm');
      resolve(v);
    };
    $('#confirm-yes').onclick = () => done(true);
    $('#confirm-no').onclick = () => done(false);
  });
}

function showTip(text, ms = 4200) {
  const el = $('#tip');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(showTip.t);
  showTip.t = setTimeout(() => { el.hidden = true; }, ms);
}

function thinking(on) {
  clearTimeout(thinking.t);
  if (on) thinking.t = setTimeout(() => { $('#thinking').hidden = false; }, 250);
  else $('#thinking').hidden = true;
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fmtNum = (n) => Number(n).toLocaleString('en-US');

// ── Economy ──────────────────────────────────────────────────────────────────

function refreshCarats(bump = true) {
  $$('.carat-val').forEach((el) => { el.textContent = fmtNum(Save.data.carats); });
  if (bump) $$('[data-carat-pill]').forEach((p) => { p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); });
}

function addCarats(n) {
  Save.update((d) => { d.carats += n; });
  refreshCarats(true);
  sfx.coin();
}

function spend(n) {
  if (Save.data.carats < n) {
    toast(`You need ${fmtNum(n - Save.data.carats)} more carats`);
    openShop();
    return false;
  }
  Save.update((d) => { d.carats -= n; });
  refreshCarats(true);
  return true;
}

function refreshHintCount() {
  const b = $('#hint-count');
  const n = Save.data.hints;
  b.textContent = n > 0 ? String(n) : 'AD';
  b.classList.toggle('ad', n <= 0);
}

function refreshNoAds() {
  const removed = Save.data.adsRemoved;
  const canBuy = store.available && !removed;
  $('#btn-noads').hidden = !canBuy;
  $('#set-noads').hidden = !canBuy;
  $('#set-restore').hidden = !isNative;
  $('#noads-price').textContent = store.priceOf(IAP.removeAdsProductId) || '';
  $('.home-row').style.gridTemplateColumns = `repeat(${canBuy ? 4 : 3}, 1fr)`;
}

function maybeBanner() {
  if (Save.data.adsRemoved) return;
  if (Save.data.dealsStarted >= AD_RULES.bannerFirstDeal) ads.showBanner();
}

// ── Home ─────────────────────────────────────────────────────────────────────

function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nextDealFor(draw) {
  const n = Save.data.nextDeal[draw] || 1;
  return Save.data.winnableOnly ? nextWinnable(draw, n) : ((n - 1) % DEAL_RANGE) + 1;
}

function refreshHome() {
  const d = Save.data;
  const cur = d.current;
  $('#btn-continue').hidden = !cur;
  if (cur) {
    const g = cur.game;
    const found = g.s.found.reduce((n, f) => n + f.length, 0);
    $('#cc-sub').textContent = `${cur.daily ? 'Daily Diamond' : 'Deal #' + g.seed} · Draw ${g.draw} · ${fmtTime(cur.elapsed || 0)}`;
    $('#cc-bar').style.width = `${Math.round((found / 52) * 100)}%`;
  }
  const key = todayKey();
  const solved = !!d.dailyDeal.won[key];
  const dd = dailyDeal(key);
  $('#dd-state').textContent = solved ? '✓ Set' : 'Play';
  $('#dd-state').classList.toggle('done', solved);
  const streak = dailyStreak();
  $('#dd-sub').textContent = `Draw ${dd.draw} · ${streak ? `${streak}-day streak` : 'set a stone every day'}`;
  $('#gift-dot').classList.toggle('on', canClaimGift());
  if (APP.hubUrl) {
    $('#hub-link').href = APP.hubUrl;
    $('#hub-link').hidden = false;
  }
}

function dailyStreak() {
  const dd = Save.data.dailyDeal;
  if (!dd.lastWon) return 0;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return dd.lastWon === todayKey() || dd.lastWon === todayKey(y) ? dd.streak : 0;
}

// ── Starting, saving and resuming deals ──────────────────────────────────────

function abandonCurrent() {
  if (game && meta.counted && !game.isWon()) {
    const st = Save.data.stats[game.draw];
    st.streak = 0;
    Analytics.track('deal_abandon', { draw: game.draw, seed: game.seed, moves: game.moves });
  }
  Save.data.current = null;
}

async function startDeal({ draw, seed, daily = null, replay = false }) {
  closeModal();
  board.stopCelebration();
  abandonCurrent();
  Save.data.dealsStarted++;
  if (!daily) Save.data.lastDraw = draw;
  if (!daily && !replay) Save.data.nextDeal[draw] = seed + 1;
  Save.save();
  showScreen('game');
  await ads.onNewDeal(Save.data.dealsStarted);
  game = new Klondike({ seed, draw });
  meta = { daily, elapsed: 0, counted: false };
  winState = null;
  plan = null;
  chargedStep = null;
  stuckShownAt = -1;
  suppressAuto = false;
  lastSecond = -1;
  persistGame();
  animLock = true;
  lock();
  board.setGame(game, { deal: true });
  sfx.deal();
  refreshHud();
  maybeBanner();
  Analytics.track('deal_start', { draw, seed, daily: !!daily });
  setTimeout(() => {
    animLock = false;
    lock();
    if (!Save.data.seenTips.tap) {
      Save.data.seenTips.tap = 1;
      Save.save();
      showTip('Tap a card to send it to its best spot, or drag it. Tap the deck to draw.');
    }
  }, 1450);
}

function resumeDeal() {
  const cur = Save.data.current;
  if (!cur) return;
  closeModal();
  game = Klondike.fromJSON(cur.game);
  meta = { daily: cur.daily || null, elapsed: cur.elapsed || 0, counted: !!cur.counted };
  winState = null;
  plan = null;
  chargedStep = null;
  stuckShownAt = -1;
  lastSecond = -1;
  showScreen('game');
  board.setGame(game);
  refreshHud();
  updateFinish();
  maybeBanner();
}

let persistTimer = 0;
function persistGame() {
  clearTimeout(persistTimer);
  if (!game) return;
  if (game.isWon()) {
    Save.data.current = null;
  } else {
    Save.data.current = { game: game.toJSON(), elapsed: meta.elapsed, daily: meta.daily, counted: meta.counted };
  }
  Save.save();
}
function persistSoon() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persistGame, 400);
}

function refreshHud() {
  if (!game) return;
  $('#g-title').textContent = meta.daily ? 'Daily Diamond' : `Deal #${fmtNum(game.seed)}`;
  $('#g-sub').textContent = `Draw ${game.draw} · ${meta.daily ? meta.daily : game.draw === 3 ? 'Expert' : 'Classic'}`;
  $('#s-score').textContent = fmtNum(game.score);
  $('#s-moves').textContent = fmtNum(game.moves);
  $('#s-time').textContent = fmtTime(meta.elapsed);
  $('#btn-undo').disabled = !game.history.length;
}

// ── Moves ────────────────────────────────────────────────────────────────────

function canAct() {
  return game && !animLock && !busy && !game.isWon();
}

function beforeAction() {
  board.showHint(null);
  $('#tip').hidden = true;
  if (!meta.counted) {
    meta.counted = true;
    const st = Save.data.stats[game.draw];
    st.played++;
    Save.save();
  }
}

function onTap(pile, index) {
  if (!canAct()) return;
  const cards = game.pile(pile).slice(index);
  const now = performance.now();
  let after = -1;
  if (tapCycle.card === cards[0] && now - tapCycle.t < 2500 && tapCycle.to?.[0] === 't') after = +tapCycle.to[1];
  const to = game.bestTarget(pile, index, after);
  if (!to) {
    board.shake(cards);
    sfx.invalid();
    return;
  }
  doMove(pile, index, to);
  tapCycle = { card: cards[0], to, t: now };
}

function onDrop(from, index, to) {
  if (!canAct() || !game.canMove(from, index, to)) return false;
  doMove(from, index, to);
  return true;
}

function doMove(from, index, to, { auto = false } = {}) {
  beforeAction();
  const r = game.move(from, index, to);
  if (!r) return false;
  if (!auto) suppressAuto = false;
  board.sync({ flipDelay: 110 });
  if (to[0] === 'f') {
    board.burst(to, suitOf(r.cards[0]));
    sfx.found(game.foundationCount);
  } else {
    sfx.place();
  }
  Haptic.light();
  if (r.flipped >= 0) setTimeout(() => sfx.flip(), 120);
  afterMove();
  return true;
}

function onStock() {
  if (!canAct()) return;
  beforeAction();
  const r = game.drawStock();
  if (!r) {
    sfx.invalid();
    return;
  }
  suppressAuto = false;
  if (r.type === 'draw') {
    board.sync({ stagger: r.cards });
    sfx.draw();
  } else {
    board.sync({ dur: 320 });
    sfx.recycle();
  }
  Haptic.light();
  afterMove();
}

function afterMove() {
  refreshHud();
  persistSoon();
  if (game.isWon()) return onWin();
  updateFinish();
  if (Save.data.autoCollect && !suppressAuto) scheduleAutoCollect();
  scheduleStuckCheck();
}

function isSafeToCollect(c) {
  const r = rankOf(c);
  if (r <= 2) return true;
  const s = suitOf(c);
  const f = game.s.found;
  return f[(s + 1) & 3].length >= r - 1 && f[(s + 3) & 3].length >= r - 1;
}

let autoTimer = 0;
function scheduleAutoCollect() {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    if (!canAct() || suppressAuto || board.drag) return;
    const sources = [...game.s.tab.map((_, i) => 't' + i), 'w'];
    for (const ref of sources) {
      const p = game.pile(ref);
      if (!p.length) continue;
      const c = p[p.length - 1];
      const to = 'f' + suitOf(c);
      if (isSafeToCollect(c) && game.canMove(ref, p.length - 1, to)) {
        doMove(ref, p.length - 1, to, { auto: true });
        return;
      }
    }
  }, 240);
}

function undo() {
  if (!game || animLock || busy) return;
  if (!game.history.length) return toast('Nothing to undo');
  game.undo();
  suppressAuto = true;
  stuckShownAt = -1;
  board.showHint(null);
  board.sync({ dur: 220 });
  sfx.flip();
  refreshHud();
  updateFinish();
  persistSoon();
}

let stuckTimer = 0;
function scheduleStuckCheck() {
  clearTimeout(stuckTimer);
  stuckTimer = setTimeout(() => {
    if (!canAct() || openModalId()) return;
    if (stuckShownAt === game.moves) return;
    if (!game.hasUsefulMove()) {
      stuckShownAt = game.moves;
      sfx.stuck();
      Haptic.warning();
      $('#stuck-cost').textContent = ECONOMY.rewindCost;
      $('#stuck-sub').textContent = isWinnable(game.draw, game.seed)
        ? 'This deal is proven winnable. Rewind to the last point where it still is.'
        : 'Rewind to the last point where this deal can still be won.';
      openModal('m-stuck');
    }
  }, 900);
}

function updateFinish() {
  const show = game && !game.isWon() && game.hiddenCount === 0 && !animLock;
  $('#btn-finish').hidden = !show;
}

// ── Hints, loupe, rewind, auto-finish ────────────────────────────────────────

async function useHint() {
  if (!canAct()) return;
  // Continue the existing plan if the player is still on it; following a
  // multi-draw stock target only costs one hint.
  let steps = plan ? continuePlan(game, plan) : null;
  const free = !!steps && steps[0] === chargedStep;
  if (!free && Save.data.hints <= 0) return openShop();
  let status = steps ? 'win' : null;
  if (!steps) {
    const token = game.moves + ':' + game.history.length;
    thinking(true);
    const r = await solver.solve(game.solverInput(), 60000);
    thinking(false);
    if (!game || token !== game.moves + ':' + game.history.length) return;
    status = r.status;
    steps = r.status === 'win' && r.path.length ? r.path : null;
  }
  plan = steps;
  let action = steps ? stepToAction(game, steps[0]) : null;
  if (!action) action = heuristicHint(game);
  if (!action) return toast('No moves left here. Try Undo or a rewind.');
  if (!free) {
    Save.update((d) => { d.hints--; });
    refreshHintCount();
    chargedStep = steps ? steps[0] : null;
  }
  board.showHint(action);
  sfx.hint();
  if (!free) Analytics.track('hint_used', { solver: status });
  if (action.kind === 'draw' && steps) {
    const n = drawsUntil(game, steps[0].card);
    if (n > 1) showTip(`Draw ${n} times: the ${cardName(steps[0].card)} is the card you need. Tap Hint again as you go, it's free.`, 4500);
  } else if (status === 'lose') {
    showTip('This position can no longer be won. Undo a few moves, or use a rewind when stuck.', 5000);
  }
}

function openLoupe() {
  if (!canAct()) return;
  $('#loupe-cost').textContent = ECONOMY.loupeCost;
  $('#loupe-carats').disabled = false;
  openModal('m-loupe');
}

function doLoupe() {
  closeModal('m-loupe');
  board.startPeek(ECONOMY.loupeSeconds * 1000);
  sfx.loupe();
  Analytics.track('loupe_used');
}

async function doRewind(viaAd) {
  if (viaAd) {
    const ok = await ads.showRewarded('rewind');
    if (!ok) return toast('Video not finished, no rewind');
  } else if (!spend(ECONOMY.rewindCost)) {
    return;
  }
  closeModal('m-stuck');
  animLock = true;
  lock();
  thinking(true);
  const inputs = game.history.map((snap) => solverInputOf(snap.s, game.draw));
  const res = await solver.rewind(inputs, { maxNodes: 40000, maxMs: 5000 });
  thinking(false);
  animLock = false;
  lock();
  if (res.index >= 0) {
    game.rewindTo(res.index);
    board.sync({ dur: 380 });
    refreshHud();
    persistSoon();
    toast('Rewound to a winnable position ✦');
    const next = res.path.length ? stepToAction(game, res.path[0]) : null;
    if (next) setTimeout(() => board.showHint(next), 450);
  } else {
    game.restart();
    board.sync({ dur: 380 });
    refreshHud();
    persistSoon();
    toast('Back to the start of the deal');
  }
  stuckShownAt = -1;
  updateFinish();
  sfx.hint();
  Analytics.track('rewind_used', { viaAd, index: res.index });
}

async function autoFinish() {
  if (!canAct()) return;
  $('#btn-finish').hidden = true;
  animLock = true;
  lock();
  const r = await solver.solve(game.solverInput(), 200000);
  const steps = r.status === 'win' ? r.path : [];
  let guard = 400;
  const step = async (a) => {
    if (a.kind === 'draw') {
      game.drawStock();
      board.sync({ dur: 160 });
      sfx.draw();
    } else {
      const res = game.move(a.from, a.index, a.to);
      if (!res) return false;
      board.sync({ dur: 200 });
      if (a.to[0] === 'f') {
        board.burst(a.to, suitOf(res.cards[0]), 8);
        sfx.found(game.foundationCount);
      } else sfx.place();
    }
    refreshHud();
    await sleep(95);
    return true;
  };
  for (const m of steps) {
    let a;
    while ((a = stepToAction(game, m)) && --guard > 0) {
      if (!(await step(a))) break;
      if (a.kind !== 'draw') break;
    }
  }
  // Fallback (shouldn't be needed): greedy foundation plays + draws.
  while (!game.isWon() && --guard > 0) {
    let moved = false;
    for (const ref of [...game.s.tab.map((_, i) => 't' + i), 'w']) {
      const p = game.pile(ref);
      if (p.length && game.canMove(ref, p.length - 1, 'f' + suitOf(p[p.length - 1]))) {
        await step({ kind: 'move', from: ref, index: p.length - 1, to: 'f' + suitOf(p[p.length - 1]) });
        moved = true;
        break;
      }
    }
    if (!moved) {
      if (!game.s.stock.length && !game.s.waste.length) break;
      await step({ kind: 'draw' });
    }
  }
  animLock = false;
  lock();
  persistSoon();
  if (game.isWon()) onWin();
  else updateFinish();
}

// ── Winning ──────────────────────────────────────────────────────────────────

const WIN_TITLES = ['Brilliant!', 'Flawless!', 'Dazzling!', 'Radiant!', 'Exquisite!', 'Pure Fire!'];

function onWin() {
  if (winState) return;
  animLock = true;
  lock();
  $('#btn-finish').hidden = true;
  const d = Save.data;
  const draw = game.draw;
  const sec = Math.max(1, Math.round(meta.elapsed));
  const timeBonus = Math.round(70000 / Math.max(30, sec));
  game.score += timeBonus;
  const st = d.stats[draw];
  if (!meta.counted) st.played++;
  st.won++;
  st.streak++;
  st.bestStreak = Math.max(st.bestStreak, st.streak);
  st.totalTime += sec;
  const best = [];
  if (!st.bestTime || sec < st.bestTime) { if (st.bestTime) best.push('fastest time'); st.bestTime = sec; }
  if (game.score > st.bestScore) { if (st.bestScore) best.push('best score'); st.bestScore = game.score; }
  if (!st.fewestMoves || game.moves < st.fewestMoves) { if (st.fewestMoves) best.push('fewest moves'); st.fewestMoves = game.moves; }

  let carats = meta.daily ? ECONOMY.winReward.daily : ECONOMY.winReward[draw];
  const streakBonus = Math.min(ECONOMY.streakBonusCap, (st.streak - 1) * ECONOMY.streakBonusPerWin);
  carats += streakBonus;

  if (meta.daily) {
    const dd = d.dailyDeal;
    if (!dd.won[meta.daily]) {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      dd.streak = dd.lastWon === todayKey(y) ? dd.streak + 1 : dd.lastWon === meta.daily ? dd.streak : 1;
      dd.lastWon = meta.daily;
      dd.won[meta.daily] = { time: sec, moves: game.moves };
    }
  }
  d.carats += carats;
  d.current = null;
  Save.save();
  winState = { carats, doubled: false, draw, seed: game.seed, daily: meta.daily };
  Analytics.track('deal_win', { draw, seed: game.seed, sec, moves: game.moves, daily: !!meta.daily });

  refreshHud();
  sfx.win();
  Haptic.success();
  board.celebrate();
  $('#win-title').textContent = WIN_TITLES[Math.floor(Math.random() * WIN_TITLES.length)];
  $('#win-sub').textContent = meta.daily ? `Daily Diamond set for ${meta.daily}` : `Deal #${fmtNum(game.seed)} · Draw ${draw} solved`;
  $('#win-time').textContent = fmtTime(sec);
  $('#win-moves').textContent = fmtNum(game.moves);
  $('#win-score').textContent = fmtNum(game.score);
  $('#win-best').hidden = !best.length;
  $('#win-best').textContent = best.length ? `✦ New ${best.join(' & ')}!` : '';
  $('#win-carats').textContent = fmtNum(carats);
  $('#win-streak').textContent = streakBonus ? `incl. streak ×${st.streak}` : '';
  $('#win-double').disabled = false;
  $('#win-double').hidden = !ads.canShowRewarded;
  setTimeout(() => {
    openModal('m-win');
    refreshCarats(true);
    sfx.coin();
  }, 1900);
}

function nextAfterWin() {
  const ws = winState;
  const draw = ws?.daily ? Save.data.lastDraw : ws?.draw || 1;
  animLock = false;
  startDeal({ draw, seed: nextDealFor(draw) });
}

// ── Modals: new deal, shop, vault, gifts, daily, stats, settings ────────────

function openNewDeal() {
  if (!game) return;
  $('#new-1-n').textContent = fmtNum(nextDealFor(1));
  $('#new-3-n').textContent = fmtNum(nextDealFor(3));
  $('#new-replay').hidden = !!meta.daily;
  $('#new-sub').textContent = meta.counted && !game.isWon() ? 'Leaving this deal counts as a loss.' : 'Pick your game.';
  openModal('m-new');
}

async function startMode(draw) {
  const cur = Save.data.current;
  if (cur && cur.counted) {
    const ok = await confirmBox('Start a new deal?', `Your ${cur.daily ? 'Daily Diamond' : 'deal #' + cur.game.seed} in progress will count as a loss.`, 'New deal');
    if (!ok) return;
    if (!game || game.seed !== cur.game.seed || game.draw !== cur.game.draw) {
      game = Klondike.fromJSON(cur.game);
      meta = { daily: cur.daily, elapsed: cur.elapsed, counted: true };
    }
  }
  startDeal({ draw, seed: nextDealFor(draw) });
}

function openShop() {
  const d = Save.data;
  $('#shop-hints').textContent = fmtNum(d.hints);
  $('#shop-carats').textContent = fmtNum(d.carats);
  $('#shop-ad-n').textContent = ECONOMY.rewardedHints;
  $('#shop-ad').hidden = !ads.canShowRewarded;
  const grid = $('#shop-packs');
  grid.innerHTML = '';
  ECONOMY.hintPacks.forEach((p, i) => {
    const b = document.createElement('button');
    b.className = 'pack' + (i === ECONOMY.hintPacks.length - 1 ? ' best' : '');
    b.innerHTML = `<b>+${p.hints}</b><span>${p.hints === 1 ? 'hint' : 'hints'}</span><span class="price"><i class="carat-ico"></i>${fmtNum(p.cost)}</span>`;
    b.onclick = () => {
      if (!spend(p.cost)) return;
      Save.update((x) => { x.hints += p.hints; });
      refreshHintCount();
      openShop();
      toast(`+${p.hints} ${p.hints === 1 ? 'hint' : 'hints'}`);
    };
    grid.appendChild(b);
  });
  const iap = $('#shop-iap');
  iap.innerHTML = '';
  if (store.available) {
    IAP.caratPacks.forEach((p) => {
      const b = document.createElement('button');
      b.className = 'pack';
      b.innerHTML = `<span class="price"><i class="carat-ico"></i>${fmtNum(p.carats)}</span><span>${p.label}</span><b style="font-size:15px">${store.priceOf(p.id) || ''}</b>`;
      b.onclick = async () => {
        const ok = await store.buy(p.id);
        if (ok) openShop();
      };
      iap.appendChild(b);
    });
  }
  openModal('m-shop');
}

let vaultTab = 'backs';
const backThumbs = {};
function openVault(tab = vaultTab) {
  vaultTab = tab;
  $$('[data-vtab]').forEach((t) => t.classList.toggle('active', t.dataset.vtab === tab));
  const d = Save.data;
  const grid = $('#vault-grid');
  grid.innerHTML = '';
  const items = tab === 'backs' ? BACKS : TABLES;
  for (const [id, it] of Object.entries(items)) {
    const owned = (tab === 'backs' ? d.ownedBacks : d.ownedTables).includes(id);
    const equipped = (tab === 'backs' ? d.back : d.table) === id;
    const el = document.createElement('button');
    el.className = 'vault-item' + (equipped ? ' equipped' : '');
    let preview;
    if (tab === 'backs') {
      backThumbs[id] ||= renderBack(128, 180, id).toDataURL();
      preview = `<img src="${backThumbs[id]}" alt="" />`;
    } else {
      const quilt = (deg) => `repeating-linear-gradient(${deg}deg, ${it.tuft}38 0 1px, transparent 1px 11px)`;
      preview = `<span class="swatch" style="background:radial-gradient(circle at 32% 24%, ${it.accent}66, transparent 48%), ${quilt(45)}, ${quilt(-45)}, radial-gradient(circle at 50% 30%, ${it.bg[0]}, ${it.bg[1]} 60%, ${it.bg[2]});box-shadow:inset 0 0 0 1px ${it.tuft}66"></span>`;
    }
    const state = equipped
      ? '<span class="vstate on">Equipped</span>'
      : owned
        ? '<span class="vstate">Equip</span>'
        : `<span class="vstate buy"><i class="carat-ico"></i>${fmtNum(it.price)}</span>`;
    el.innerHTML = `${preview}<span class="vname">${it.name}</span>${state}`;
    el.onclick = async () => {
      if (equipped) return;
      if (!owned) {
        if (d.carats < it.price) {
          toast(`You need ${fmtNum(it.price - d.carats)} more carats`);
          return;
        }
        const ok = await confirmBox(`Unlock ${it.name}?`, `Spend ${fmtNum(it.price)} carats on this ${tab === 'backs' ? 'card back' : 'table'}.`, 'Unlock');
        if (!ok) return openVault(tab);
        spend(it.price);
        (tab === 'backs' ? d.ownedBacks : d.ownedTables).push(id);
        Analytics.track('vault_unlock', { id });
      }
      if (tab === 'backs') d.back = id;
      else d.table = id;
      Save.save();
      applySettings();
      sfx.coin();
      openVault(tab);
    };
    grid.appendChild(el);
  }
  openModal('m-vault');
}

function canClaimGift() {
  return Save.data.daily.last !== todayKey();
}

function giftIndex() {
  const d = Save.data.daily;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const continuing = d.last === todayKey(y);
  return continuing ? d.streak % ECONOMY.dailyRewards.length : 0;
}

function openGift() {
  const can = canClaimGift();
  const idx = can ? giftIndex() : (Save.data.daily.streak - 1) % ECONOMY.dailyRewards.length;
  const grid = $('#gift-grid');
  grid.innerHTML = '';
  ECONOMY.dailyRewards.forEach((r, i) => {
    const el = document.createElement('div');
    el.className = 'gift-day' + (i < idx || (!can && i === idx) ? ' done' : '') + (can && i === idx ? ' today' : '');
    el.innerHTML = `<span>Day ${i + 1}</span><i class="carat-ico"></i><b>${r}</b>`;
    grid.appendChild(el);
  });
  $('#gift-claim').disabled = !can;
  $('#gift-claim').textContent = can ? `Claim ${ECONOMY.dailyRewards[idx]}` : 'Come back tomorrow';
  $('#gift-double').hidden = !can || !ads.canShowRewarded;
  openModal('m-gift');
}

function claimGift(mult) {
  if (!canClaimGift()) return;
  const idx = giftIndex();
  const amount = ECONOMY.dailyRewards[idx] * mult;
  Save.update((d) => {
    d.daily.streak = idx + 1;
    d.daily.last = todayKey();
  });
  addCarats(amount);
  toast(`+${amount} carats ✦`);
  closeModal('m-gift');
  refreshHome();
}

function openDaily() {
  const now = new Date();
  const key = todayKey(now);
  $('#dd-month').textContent = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const cal = $('#dd-cal');
  cal.innerHTML = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="dow">${d}</span>`).join('');
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  for (let i = 0; i < lead; i++) cal.insertAdjacentHTML('beforeend', '<span></span>');
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  for (let day = 1; day <= days; day++) {
    const k = todayKey(new Date(now.getFullYear(), now.getMonth(), day));
    const won = !!Save.data.dailyDeal.won[k];
    const cls = ['day', won && 'won', k === key && 'today', day > now.getDate() && 'future'].filter(Boolean).join(' ');
    cal.insertAdjacentHTML('beforeend', `<span class="${cls}">${day}</span>`);
  }
  const solved = !!Save.data.dailyDeal.won[key];
  const streak = dailyStreak();
  const dd = dailyDeal(key);
  $('#dd-streak').textContent = solved
    ? `Today's stone is set. ${streak > 1 ? `${streak}-day streak!` : 'Come back tomorrow.'}`
    : `Today: Draw ${dd.draw}, proven winnable. Win ${ECONOMY.winReward.daily} carats.${streak ? ` Streak: ${streak}.` : ''}`;
  const playingToday = Save.data.current?.daily === key;
  $('#dd-play').textContent = solved ? 'Solved ✓' : playingToday ? 'Continue today\'s deal' : 'Play today\'s deal';
  $('#dd-play').disabled = solved;
  openModal('m-dd');
}

async function playDaily() {
  const key = todayKey();
  if (Save.data.dailyDeal.won[key]) return;
  if (Save.data.current?.daily === key) return resumeDeal();
  const cur = Save.data.current;
  if (cur && cur.counted) {
    const ok = await confirmBox('Start the Daily Diamond?', `Your deal #${cur.game.seed} in progress will count as a loss.`, 'Play daily');
    if (!ok) return;
    if (!game) {
      game = Klondike.fromJSON(cur.game);
      meta = { daily: cur.daily, elapsed: cur.elapsed, counted: true };
    }
  }
  const dd = dailyDeal(key);
  startDeal({ draw: dd.draw, seed: dd.seed, daily: key });
}

let statsTab = 1;
function openStats(tab = statsTab) {
  statsTab = tab;
  $$('[data-stab]').forEach((t) => t.classList.toggle('active', +t.dataset.stab === tab));
  const s = Save.data.stats[tab];
  const rate = s.played ? Math.round((s.won / s.played) * 100) : 0;
  const cells = [
    ['Played', fmtNum(s.played)],
    ['Won', fmtNum(s.won)],
    ['Win rate', `${rate}%`],
    ['Streak', `${s.streak} · best ${s.bestStreak}`],
    ['Best time', s.bestTime ? fmtTime(s.bestTime) : '—'],
    ['Best score', s.bestScore ? fmtNum(s.bestScore) : '—'],
    ['Fewest moves', s.fewestMoves ? fmtNum(s.fewestMoves) : '—'],
    ['Avg. win time', s.won ? fmtTime(Math.round(s.totalTime / s.won)) : '—'],
  ];
  $('#stats-grid').innerHTML = cells.map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
  openModal('m-stats');
}

function openSettings() {
  const d = Save.data;
  $('#set-sound').checked = d.sound;
  $('#set-haptics').checked = d.haptics;
  $('#set-effects').checked = d.effects;
  $('#set-auto').checked = d.autoCollect;
  $('#set-winnable').checked = d.winnableOnly;
  $('#set-left').checked = d.leftHanded;
  $('#set-four').checked = d.fourColor;
  $('#set-deal').value = '';
  $('#set-deal').max = DEAL_RANGE;
  $('#set-version').textContent = `${APP.name} v${APP.version} · ${APP.studio}`;
  openModal('m-settings');
}

function onBackButton() {
  if (openModalId()) {
    if (openModalId() === 'm-win') return;
    return closeModal();
  }
  if (screen === 'game') {
    persistGame();
    return showScreen('home');
  }
  App.minimizeApp();
}

// ── Wiring ───────────────────────────────────────────────────────────────────

function wireUi() {
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal()));
  $$('.modal').forEach((m) => m.addEventListener('click', (e) => {
    if (e.target === m && m.id !== 'm-win' && m.id !== 'm-confirm') closeModal(m.id);
  }));
  $$('[data-carat-pill]').forEach((p) => p.addEventListener('click', openShop));

  // Home
  $('#btn-settings').onclick = openSettings;
  $('#btn-continue').onclick = resumeDeal;
  $$('[data-mode]').forEach((b) => { b.onclick = () => startMode(+b.dataset.mode); });
  $('#btn-daily-deal').onclick = openDaily;
  $('#dd-play').onclick = playDaily;
  $('#btn-vault').onclick = () => openVault();
  $$('[data-vtab]').forEach((t) => { t.onclick = () => openVault(t.dataset.vtab); });
  $('#btn-gift').onclick = openGift;
  $('#gift-claim').onclick = () => claimGift(1);
  $('#gift-double').onclick = async () => {
    if (await ads.showRewarded('daily_double')) claimGift(2);
    else toast('Video not finished. Claim normally or try again.');
  };
  $('#btn-stats').onclick = () => openStats();
  $$('[data-stab]').forEach((t) => { t.onclick = () => openStats(+t.dataset.stab); });
  $('#btn-noads').onclick = () => openModal('m-noads');
  $('#set-noads').onclick = () => openModal('m-noads');
  $('#noads-buy').onclick = async () => {
    const ok = await store.buy(IAP.removeAdsProductId);
    if (ok) closeModal('m-noads');
    else if (!store.available) toast('The store is not available right now');
  };

  // Game
  $('#btn-back').onclick = () => {
    persistGame();
    board.stopCelebration();
    showScreen('home');
  };
  $('#btn-new').onclick = openNewDeal;
  $('#new-1').onclick = () => startDeal({ draw: 1, seed: nextDealFor(1) });
  $('#new-3').onclick = () => startDeal({ draw: 3, seed: nextDealFor(3) });
  $('#new-replay').onclick = () => startDeal({ draw: game.draw, seed: game.seed, replay: true });
  $('#btn-undo').onclick = undo;
  $('#btn-hint').onclick = useHint;
  $('#btn-loupe').onclick = openLoupe;
  $('#loupe-ad').onclick = async () => {
    if (await ads.showRewarded('loupe')) doLoupe();
    else toast('Video not finished, no peek');
  };
  $('#loupe-carats').onclick = () => { if (spend(ECONOMY.loupeCost)) doLoupe(); };
  $('#btn-finish').onclick = autoFinish;
  $('#stuck-ad').onclick = () => doRewind(true);
  $('#stuck-carats').onclick = () => doRewind(false);
  $('#stuck-new').onclick = () => { closeModal('m-stuck'); openNewDeal(); };
  $('#shop-ad').onclick = async () => {
    if (await ads.showRewarded('hints')) {
      Save.update((d) => { d.hints += ECONOMY.rewardedHints; });
      refreshHintCount();
      openShop();
      toast(`+${ECONOMY.rewardedHints} hints ✦`);
    } else toast('Video not finished, no reward');
  };

  // Win
  $('#win-double').onclick = async () => {
    if (!winState || winState.doubled) return;
    if (await ads.showRewarded('win_double')) {
      winState.doubled = true;
      addCarats(winState.carats);
      $('#win-carats').textContent = fmtNum(winState.carats * 2);
      $('#win-double').disabled = true;
    } else toast('Video not finished, no bonus');
  };
  $('#win-next').onclick = nextAfterWin;
  $('#win-replay').onclick = () => {
    animLock = false;
    startDeal({ draw: winState.draw, seed: winState.seed, replay: true, daily: null });
  };
  $('#win-home').onclick = () => {
    closeModal('m-win');
    board.stopCelebration();
    animLock = false;
    showScreen('home');
  };

  // Settings
  const bind = (id, key, after) => {
    $(id).onchange = (e) => {
      Save.update((d) => { d[key] = e.target.checked; });
      applySettings();
      after?.();
    };
  };
  bind('#set-sound', 'sound', () => sfx.unlock());
  bind('#set-haptics', 'haptics', () => Haptic.light());
  bind('#set-effects', 'effects');
  bind('#set-auto', 'autoCollect');
  bind('#set-winnable', 'winnableOnly');
  bind('#set-left', 'leftHanded');
  bind('#set-four', 'fourColor');
  $('#set-deal-go').onclick = () => {
    const n = Math.round(+$('#set-deal').value);
    if (!n || n < 1 || n > DEAL_RANGE) return toast(`Pick a deal from 1 to ${fmtNum(DEAL_RANGE)}`);
    startDeal({ draw: Save.data.lastDraw || 1, seed: n, replay: true });
  };
  $('#set-restore').onclick = async () => toast((await store.restore()) ? 'Purchases restored' : 'Store unavailable');
  $('#set-privacy').onclick = () => ads.showPrivacyOptions();
  $('#set-reset').onclick = async () => {
    if (!(await confirmBox('Reset progress?', 'Stats, carats, unlocks and streaks will be erased. Purchases are kept.', 'Reset'))) return;
    Save.reset();
    game = null;
    applySettings();
    refreshCarats(false);
    refreshHintCount();
    refreshHome();
    toast('Progress reset');
  };

  // Keyboard (desktop / Hub)
  window.addEventListener('keydown', (e) => {
    if (screen !== 'game' || openModalId()) return;
    if ((e.key === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'u') undo();
    else if (e.key === 'h') useHint();
    else if (e.key === ' ' || e.key === 'd') { e.preventDefault(); onStock(); }
  });
}

boot();

// Test / screenshot hook.
window.__facet = {
  Save, board, ads, startDeal, applySettings, refreshHud, refreshNoAds, refreshHome, refreshCarats, refreshHintCount, openModal, closeModal, showScreen,
  get game() { return game; },
  get meta() { return meta; },
};
