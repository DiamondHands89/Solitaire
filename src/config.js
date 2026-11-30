// ─────────────────────────────────────────────────────────────────────────────
//  Monetisation & app configuration: the one file to edit before release.
// ─────────────────────────────────────────────────────────────────────────────
//
//  MOBILE (AdMob):
//   1. Create the app in AdMob (https://apps.admob.com) for iOS and Android.
//   2. Create one Banner, one Interstitial and one Rewarded unit per platform.
//   3. Paste the unit IDs below and set USE_TEST_ADS = false for release builds.
//   4. Put the AdMob *App* IDs in the native projects (see README).
//
//  WEB / DIAMOND HUB (AdSense + H5 Games Ads):
//   5. Paste your AdSense publisher id into WEB_ADS.publisherId and a display
//      ad slot id into WEB_ADS.bannerSlot. Set WEB_ADS.testMode = false once
//      your site is approved for H5 Games Ads.
//
//  Until then, Google's official test units are used on mobile, and the web
//  build shows clearly labelled simulated ads. Neither creates invalid-traffic
//  strikes against your accounts.

export const USE_TEST_ADS = true;

const GOOGLE_TEST_UNITS = {
  android: {
    banner: 'ca-app-pub-3940256099942544/9214589741',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
  },
  ios: {
    banner: 'ca-app-pub-3940256099942544/2435281174',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
  },
};

const PRODUCTION_UNITS = {
  android: {
    banner: 'ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN',
    interstitial: 'ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN',
    rewarded: 'ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN',
  },
  ios: {
    banner: 'ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN',
    interstitial: 'ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN',
    rewarded: 'ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN',
  },
};

export const AD_UNITS = USE_TEST_ADS ? GOOGLE_TEST_UNITS : PRODUCTION_UNITS;

/**
 * Web ads for the Diamond Hub and any browser build (Google AdSense).
 * Interstitials and rewarded ads use the H5 Games Ads "Ad Placement API"
 * (adBreak), which is built for HTML5 games. The banner is a responsive
 * AdSense display unit. Leave publisherId empty to show simulated ads.
 */
export const WEB_ADS = {
  publisherId: '', // 'ca-pub-XXXXXXXXXXXXXXXX'
  bannerSlot: '', // display ad unit slot id, e.g. '1234567890'
  testMode: true, // adds data-adbreak-test="on": test ads only, no revenue
  frequencyHint: '120s', // minimum time between H5 interstitials (Google enforces its own too)
};

export const AD_RULES = {
  // Interstitials: only between deals, never mid-game.
  interstitialFirstDeal: 3, // let new players settle in first
  interstitialEveryNDeals: 2, // at most once per N deals started
  interstitialMinSeconds: 90, // and at most once per this many seconds
  interstitialAfterRewardedSec: 45, // grace period after a rewarded view
  // Banner on the home and game screens, from this many deals played.
  showBanner: true,
  bannerFirstDeal: 2,
  // Browser builds without a publisher id show clearly labelled simulated ads.
  simulateOnWeb: true,
};

export const ECONOMY = {
  startingCarats: 150,
  startingHints: 5,
  // Carats for a win. Draw-3 and the Daily Diamond pay more.
  winReward: { 1: 20, 3: 35, daily: 75 },
  streakBonusPerWin: 5, // + per consecutive win, capped below
  streakBonusCap: 30,
  // Hint packs bought with carats (bigger packs are cheaper per hint).
  hintPacks: [
    { hints: 1, cost: 30 },
    { hints: 5, cost: 120 },
    { hints: 15, cost: 300 },
  ],
  rewardedHints: 2, // hints for watching one rewarded ad
  loupeCost: 40, // peek at every face-down card for a few seconds
  loupeSeconds: 3.5,
  rewindCost: 80, // rewind to the latest winnable position when stuck
  dailyRewards: [25, 35, 50, 70, 90, 120, 200],
};

export const IAP = {
  // Non-consumable product, created in App Store Connect and Play Console.
  removeAdsProductId: 'diamondclub_remove_ads',
  // Optional carat packs (consumables).
  caratPacks: [
    { id: 'diamondclub_carats_small', carats: 1000, label: 'Pouch of Carats' },
    { id: 'diamondclub_carats_large', carats: 6000, label: 'Vault of Carats' },
  ],
};

export const APP = {
  name: 'Diamond Club Solitaire',
  shortName: 'Diamond Club',
  studio: 'Diamond Hands Development',
  version: '1.0.0',
  privacyPolicyUrl: 'https://example.com/diamond-club-solitaire/privacy',
  // Link back to the Diamond Hub ("More games" on the home screen). Empty = hidden.
  hubUrl: '',
};
