# Store listing kit

> Check that the name is free in both stores before you upload. If "Diamond Club Solitaire" is taken, change `APP.name` in `src/config.js`, `appName` in `capacitor.config.json` and `CFBundleDisplayName` / `strings.xml`.

## Name / subtitle

- **App name:** Diamond Club Solitaire
- **Subtitle (iOS, 30 chars):** Diamond-cut classic Klondike
- **Short description (Play, 80 chars):** Klondike with faceted gem cards. Every deal winnable. Daily Diamond challenges.

## Description

> Solitaire, cut like a diamond.
>
> Diamond Club is classic Klondike solitaire, reimagined as fine jewellery. Every suit is a hand-faceted gemstone (ruby hearts, red-diamond diamonds, black-diamond spades and onyx clubs) and light glides across the cards as you tilt your phone.
>
> ✦ EVERY DEAL WINNABLE: our solver proves each deal can be won before you play it
> ✦ SMART HINTS: hints point to a move that keeps the deal winnable, not just any legal move
> ✦ REWIND: stuck? Jump back to the last moment the deal could still be won
> ✦ JEWELER'S LOUPE: peek at every hidden card when the pressure's on
> ✦ DAILY DIAMOND: one proven-winnable deal a day; set a stone in your calendar for each win
> ✦ THE VAULT: unlock card backs and tables in sapphire, emerald, onyx & gold, rose gold, amethyst and black-diamond pavé
> ✦ DRAW 1 OR DRAW 3: classic or expert, with unlimited undo
> ✦ YOUR WAY: tap-to-move or drag, left-handed layout, 4-colour jewel deck, auto-collect
> ✦ PLAYS OFFLINE: perfect for commutes and flights
>
> From Diamond Hands Development.

## Keywords (iOS, 100 chars)

`solitaire,klondike,cards,card game,patience,diamond,classic,free,offline,daily,relax,brain,jewel`

## Category / rating

- **Primary:** Games › Card. **Secondary:** Games › Casual (iOS) / Puzzle.
- **Age rating:** 4+ (iOS) / Everyone (IARC). No violence, no user content, and no gambling: carats can't be cashed out and there is no wagering. Answer "Yes" to *contains ads*.
- **Target audience (Play):** 13+. Choosing under-13 triggers the Families policy and limits ad networks. If you target children, set `tagForChildDirectedTreatment` in `src/services/ads.js`.

## Data safety (Play) / App Privacy (iOS)

Collected **by the AdMob SDK** (third party):

- Device or other IDs (advertising ID): advertising, analytics
- Approximate location (derived from IP): advertising
- App interactions / diagnostics: advertising, analytics
- Purchase history (if IAP): app functionality

The game itself stores progress only on the device. Data is encrypted in transit. There is no account, so there is nothing to request deletion of; uninstalling removes local data.

On iOS, answer **"Yes, used for tracking"** for the advertising identifier (the app requests ATT).

## Assets in this repo

| Asset | Path |
|---|---|
| Icon 1024×1024 | `resources/icon.png` |
| Play feature graphic 1024×500 | `resources/feature-graphic.png` |
| iPhone 6.7" screenshots 1290×2796 | `store/screenshots/iphone-6.7/` |
| Android phone screenshots 1080×2340 | `store/screenshots/android/` |
| Web / Hub cover 1200×630 | `public/og-image.png` |
