// Save game. localStorage is the synchronous working copy; on native builds
// it is mirrored to Capacitor Preferences (UserDefaults / SharedPreferences),
// which the OS will not evict under storage pressure the way it may evict
// WebView storage. The deal in progress is saved too, so players resume
// exactly where they left off.

import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { ECONOMY } from '../config.js';

const KEY = 'diamondclub.save.v1';

const blankStats = () => ({ played: 0, won: 0, streak: 0, bestStreak: 0, bestTime: 0, bestScore: 0, fewestMoves: 0, totalTime: 0 });

const defaults = () => ({
  savedAt: 0,
  carats: ECONOMY.startingCarats,
  hints: ECONOMY.startingHints,
  // settings
  sound: true,
  haptics: true,
  effects: true,
  leftHanded: false,
  fourColor: false,
  autoCollect: true,
  winnableOnly: true,
  lastDraw: 1,
  // cosmetics
  back: 'brilliant',
  table: 'vault',
  ownedBacks: ['brilliant'],
  ownedTables: ['vault'],
  // monetisation
  adsRemoved: false,
  ads: { dealsSinceInterstitial: 0, lastInterstitialAt: 0, lastRewardedAt: 0 },
  dealsStarted: 0,
  // progress
  nextDeal: { 1: 1, 3: 1 },
  current: null, // { game: Klondike JSON, elapsed, daily: dateKey | null, counted }
  stats: { 1: blankStats(), 3: blankStats() },
  daily: { last: null, streak: 0 }, // daily gift
  dailyDeal: { won: {}, streak: 0, lastWon: null }, // Daily Diamond
  seenTips: {},
  installedAt: Date.now(),
});

function merge(base, extra) {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])
      ? merge(base[k], v)
      : v;
  }
  return out;
}

export const Save = {
  data: defaults(),

  async load() {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* corrupt */ }
    let native = null;
    if (Capacitor.isNativePlatform()) {
      try {
        const { value } = await Preferences.get({ key: KEY });
        native = value ? JSON.parse(value) : null;
      } catch { /* ignore */ }
    }
    // Prefer whichever copy was written most recently.
    const pick = [local, native].filter(Boolean).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
    this.data = merge(defaults(), pick);
    return this.data;
  },

  save() {
    this.data.savedAt = Date.now();
    const json = JSON.stringify(this.data);
    try { localStorage.setItem(KEY, json); } catch { /* quota / private mode */ }
    if (Capacitor.isNativePlatform()) Preferences.set({ key: KEY, value: json }).catch(() => {});
  },

  update(fn) {
    fn(this.data);
    this.save();
  },

  reset() {
    const d = this.data;
    const keep = {
      sound: d.sound, haptics: d.haptics, effects: d.effects, leftHanded: d.leftHanded, fourColor: d.fourColor,
      autoCollect: d.autoCollect, winnableOnly: d.winnableOnly, adsRemoved: d.adsRemoved,
    };
    this.data = { ...defaults(), ...keep };
    this.save();
  },
};
