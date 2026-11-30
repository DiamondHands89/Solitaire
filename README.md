# Diamond Club Solitaire

Diamond-cut Klondike solitaire from **Diamond Hands Development**, for **iOS, Android and the Diamond Hub (web)**. It's built with web tech and shipped natively through [Capacitor](https://capacitorjs.com). It earns from **AdMob** on mobile and **AdSense H5 Games Ads** on the web (banner, interstitial, rewarded), plus a **Remove Ads** in-app purchase.

<p align="center">
  <img src="store/screenshots/iphone-6.7/1-home.png" width="180" />
  <img src="store/screenshots/iphone-6.7/2-midgame.png" width="180" />
  <img src="store/screenshots/iphone-6.7/3-jewel-tables.png" width="180" />
  <img src="store/screenshots/iphone-6.7/5-win.png" width="180" />
</p>

## What makes it different

- **Cards cut like stones.** Cards are octagons with chamfered corners (an "emerald cut"). Every suit pip is a procedurally faceted gemstone shaded facet by facet: ruby hearts, red-diamond diamonds, black-diamond spades, onyx clubs. Court cards carry gold jewellery emblems: a crown (K), a tiara (Q) and a ring (J for Jewel).
- **Living light.** A prismatic sheen glides across the cards, following your finger, the device's tilt, or a slow drift. The table is diamond-tufted velvet with refracted-light caustics.
- **Every deal winnable.** A built-in solver proved 15,425 Draw-1 and 13,180 Draw-3 deals (of deals #1–20,000) winnable, and "Winnable deals only" plays only those.
- **Solver-backed hints.** A hint points to a move on an actual winning line, not just any legal move.
- **Rewind.** When you run out of moves, the solver searches your history for the latest position that can still be won and takes you back there.
- **Jeweler's Loupe.** Peek at every face-down card for a few seconds.
- **The win is a brilliant.** All 52 cards spiral into a rotating rosette with dispersion "fire" rays.
- **Daily Diamond.** One proven-winnable deal per day, the same for everyone. Each win sets a gem in your monthly calendar.
- **The Vault.** Six card backs (Brilliant, Onyx & Gold, Emerald Cut, Rose Gold Princess, Amethyst Marquise, Black Diamond Pavé) and six tables, unlocked with carats.
- Draw 1 / Draw 3, unlimited undo, tap-to-move or drag, auto-collect, auto-finish, left-handed layout, 4-colour jewel deck, stats and streaks, deal numbers, a 7-day daily gift, haptics, and procedural crystal sounds (no audio files).

All the art is generated in code (Canvas 2D), so there are no image assets to license and the cards stay crisp at any screen density.

## Monetisation

| Placement | Type | When |
|---|---|---|
| Home and game screens | **Banner** (AdMob adaptive / AdSense display) | From the 2nd deal |
| Between deals | **Interstitial** (AdMob / H5 `adBreak` "next") | From the 3rd deal, at most every 2 deals and 90 s, 45 s grace after a rewarded ad |
| Stuck: no moves | **Rewarded** rewind to a winnable position, or 80 ◆ | When detected |
| Out of hints | **Rewarded** +2 hints, or packs 1/30, 5/120, 15/300 ◆ | From the shop |
| Jeweler's Loupe | **Rewarded**, or 40 ◆ | Any time |
| Deal won | **Rewarded** ×2 carats | Every win |
| Daily gift | **Rewarded** ×2 | Daily |
| Remove Ads | **IAP** (non-consumable, mobile only) | Home and settings |
| Carat packs | **IAP** (consumable, mobile only) | Shop |

Everything is tuned in **`src/config.js`**. [`docs/MONETIZATION.md`](docs/MONETIZATION.md) explains the reasoning and gives post-launch tuning tips. GDPR/US-state consent (Google UMP) and iOS App Tracking Transparency are handled in `src/services/ads.js`.

## Project layout

```
src/
  core/            pure game logic (unit-tested, no DOM)
    rng.js           seeded RNG; deal #N is the same everywhere
    cards.js         card encoding
    klondike.js      rules engine: moves, draw 1/3, undo, scoring, stuck detection
    solver.js        DFS solver with transposition table ("thoughtful" Klondike)
    hints.js         solver moves → game actions, heuristic fallback
    deals.js         deal numbers, daily deal, winnable-deal lookup
    deals-data.js    generated: proven-winnable bitsets for deals 1–20,000
    solver.worker.js runs the solver off the main thread
  render/
    cardArt.js       procedural faces, gem pips, court emblems, backs, slots
    board.js         canvas board: layout, motion, input, sheen, effects, win rosette
    ambient.js       velvet + caustics backdrop, table themes
  services/
    ads.js           AdMob + AdSense H5 Games Ads + simulation + frequency caps
    iap.js           Remove Ads / carat packs (cordova-plugin-purchase)
    storage.js       save game (localStorage + native Preferences), resume in progress
    audio.js         procedural crystal sound effects
    haptics.js       Capacitor Haptics
    analytics.js     analytics hook
    solverClient.js  promise API over the solver worker
  config.js        ★ ad unit IDs, web ads, ad frequency, economy, IAP ids
  main.js          screens and game flow
scripts/           deal-list generator, icon/splash/feature-graphic renderer, store screenshots
resources/         rendered source art for `capacitor-assets`
store/             generated store screenshots
android/ ios/      native projects (AdMob wiring done)
docs/              monetisation, store listing, privacy policy template, Diamond Hub guide
```

## Develop

```bash
npm install
npm run dev        # http://localhost:5173 (simulated, clearly labelled ads)
npm test           # rules engine, solver replays, shipped winnable-deal sample
npm run build      # production web bundle → dist/
npm run deals      # regenerate src/core/deals-data.js (≈15 min on 4 cores)
```

Keyboard on desktop: `Space`/`D` draws, `U` or `Ctrl/⌘+Z` undoes, `H` gives a hint.

## Diamond Hub (web)

See **[`docs/HUB.md`](docs/HUB.md)**. In short: `public/hub.json` is the listing card. Host `dist/` on the Hub's own domain, set `WEB_ADS.publisherId` and `bannerSlot` in `src/config.js`, and put `ads.txt` at the Hub's root.

`.github/workflows/pages.yml` runs the tests, builds, and publishes `dist/` to GitHub Pages on every push to `main`. **One-time setup:** go to repo **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. Don't use "Deploy from a branch": that option serves the raw, unbuilt source.

## Ship to the stores

### 1. Native projects

**Android** (`./android`) and **iOS** (`./ios`, Swift Package Manager) are both generated and configured:

- AdMob app ID wiring. On Android, debug builds use Google's test ID and release builds take yours from a Gradle property (step 2). On iOS, `Info.plist` holds Google's test ID until you replace it.
- portrait lock on phones, plus a dark launch theme so there's no white flash
- the iOS ATT prompt text and Google's SKAdNetwork id
- icons and splash screens for every density
- Android release signing read from `android/keystore.properties`

The app id is **`com.diamondhands.diamondclubsolitaire`**. It can't be changed after you publish. To change it before then, edit `capacitor.config.json` (`appId`), `android/app/build.gradle` (`namespace` and `applicationId`) and the `MainActivity.java` package path, and set the iOS bundle id in Xcode.

Every time you change web code, sync it into the native projects:

```bash
npm run sync               # vite build + copy into android/ and ios/
```

To build Android from the command line, you need JDK 21 and the Android SDK (`ANDROID_HOME`, or `sdk.dir` in `android/local.properties`):

```bash
cd android
./gradlew assembleDebug                      # → app/build/outputs/apk/debug/app-debug.apk
./gradlew bundleRelease -PADMOB_APP_ID=ca-app-pub-XXXXXXXXXXXXXXXX~NNNNNNNNNN
                                             # → app/build/outputs/bundle/release/app-release.aab
```

For signed release builds, copy `android/keystore.properties.example` to `android/keystore.properties` and follow the comments in it. The properties file and `*.jks` keys are git-ignored. Use **Play App Signing** so that losing your upload key isn't fatal.

**iOS** needs a Mac with Xcode: `npm run ios` opens the project. Set your team and bundle id, then Product → Archive → Distribute.

To regenerate icons and splash screens after changing `public/icon.svg`, run `npm run assets` (needs Playwright).

### 2. AdMob

1. Create the app twice (iOS and Android) at [apps.admob.com](https://apps.admob.com), with one Banner, one Interstitial and one Rewarded unit each.
2. Paste the unit IDs into `PRODUCTION_UNITS` in `src/config.js` and set `USE_TEST_ADS = false` for release builds. Never click your own live ads; use test devices.
3. **Android:** give release builds your AdMob **app** ID (the one with `~`) with `-PADMOB_APP_ID=…` or `ADMOB_APP_ID=…` in `android/gradle.properties` / `~/.gradle/gradle.properties`. Without it, release builds fall back to Google's test ID, which serves no paid ads.
4. **iOS:** replace `GADApplicationIdentifier` in `ios/App/App/Info.plist` with your iOS app ID, and add the rest of [Google's SKAdNetwork list](https://developers.google.com/admob/ios/privacy/strategies).
5. In AdMob → *Privacy & messaging*, create a **GDPR** message and a **US states** message. The app shows them automatically through UMP.
6. Upload `public/app-ads.txt` (with your publisher id) to the root of the developer website listed in your store pages.

### 3. Remove Ads / carat IAP

```bash
npm i cordova-plugin-purchase && npx cap sync
```

Create a **non-consumable** `diamondclub_remove_ads` and consumables `diamondclub_carats_small` / `diamondclub_carats_large` in App Store Connect and Play Console. If you use different ids, change them in `src/config.js`. Without the plugin installed, the buttons say the store is unavailable instead of crashing.

### 4. Submit

Store copy, keywords, age-rating answers and data-safety answers are in [`docs/STORE_LISTING.md`](docs/STORE_LISTING.md). A privacy policy template, which both stores require for apps with ads, is in [`docs/PRIVACY_POLICY.md`](docs/PRIVACY_POLICY.md). Screenshots are in `store/screenshots/`. To regenerate them, run `npm run dev` and then `npm run screenshots`.
