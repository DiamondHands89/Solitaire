# Monetisation design

Diamond Club earns from ads on every surface it ships to:

| Surface | Network | Formats |
|---|---|---|
| iOS / Android | **AdMob** (`@capacitor-community/admob`) | Adaptive banner, interstitial, rewarded |
| Diamond Hub / any web host | **AdSense** | Interstitial + rewarded through the **H5 Games Ads** Ad Placement API (`adBreak`), banner through a display unit |
| Dev preview (no publisher id) | Simulated, clearly labelled | All of the above |

Casual card games earn most of their revenue from **rewarded video**: players choose to watch it, it pays the highest eCPMs, and it doesn't drive churn. Interstitials come second, and banners bring in a small steady amount. Diamond Club is designed around that order.

## Rewarded moments (opt-in, high value)

Every point where a player is **stuck** or **pleased** offers a rewarded video:

| Moment | Offer | Why it converts |
|---|---|---|
| No moves left | **Rewind** to the latest position that is still winnable (found by the solver) | Loss aversion, plus a feature no other solitaire has: "it's still winnable, go back to where it was" |
| Out of hints | +2 hints | Frustration is the strongest motivator. Hints are solver-backed, so they're worth having |
| Want to see hidden cards | **Jeweler's Loupe**: reveal every face-down card for 3.5 s | Curiosity at the exact moment of a hard decision |
| Deal won | ×2 carats | A happy moment with a small ask |
| Daily gift | ×2 claim | Builds the habit and opens the session with an ad |

Each rewarded offer also has a carat price, so non-watchers still progress. Prices (40–80 carats) are set so watching is the attractive option.

## Carats: the economy

Carats (◆) are earned by winning (20 per Draw 1, 35 per Draw 3, 75 per Daily Diamond), from win streaks (+5 per consecutive win, capped at +30), and from the 7-day daily gift. They are spent on:

- **Hint packs:** 1 for 30, 5 for 120, 15 for 300
- **Loupe:** 40
- **Rewind when stuck:** 80
- **The Vault:** 5 premium card backs (400 to 1,500) and 5 premium tables (500 to 1,300). This is the long-term sink, and the reason to watch ×2 ads

Optional IAP carat packs (1,000 / 6,000) exist for players who would rather pay.

## Interstitials (capped)

`AD_RULES` in `src/config.js`:

- none before the 3rd deal, so new players settle in first (protects D1 retention)
- at most one every 2 deals **and** every 90 seconds
- none within 45 seconds of a rewarded view, so the game doesn't feel greedy
- only **between** deals (when a new deal starts), never mid-game
- on the web, Google also enforces its own pacing (`WEB_ADS.frequencyHint`)

## Banner

An adaptive banner sits at the bottom of the home and game screens from the 2nd deal. The layout reserves its height (`--banner-h`), so it never covers the cards.

## Remove Ads IAP (mobile)

A non-consumable that removes banners and interstitials. Rewarded ads stay available, which both stores and players expect. Start at $2.99. On the web there is no store, so the button is hidden for Hub builds that have a real AdSense id.

## After launch: what to tune

Analytics hooks fire for `deal_start`, `deal_win`, `deal_abandon`, `hint_used`, `loupe_used`, `rewind_used`, `vault_unlock`, `ad_*` and `iap_*` (`src/services/analytics.js`). Connect them to Firebase or GameAnalytics and watch:

1. **Rewarded views per DAU.** Aim for 2–4. If it's lower, nudge carat prices up or make the hint badge more prominent.
2. **D1 / D7 retention vs. interstitial frequency.** Lower `interstitialEveryNDeals` only while retention holds.
3. **Win rate per mode.** "Winnable deals only" keeps Draw 1 near a satisfying 60–75% for engaged players. If abandons spike, consider a softer default (Draw 1 on first launch already).
4. **Vault conversion.** If nobody reaches the first unlock in week 1, lower the cheapest prices.

## Increasing eCPM

- Turn on **AdMob mediation** (AppLovin, Unity Ads, ironSource, Meta, Liftoff, and others). It typically adds 20–50% revenue.
- Publish `app-ads.txt` (mobile) and `ads.txt` (web). Without them, many buyers won't bid.
- On iOS, a clear ATT prompt raises opt-in. The text is in `Info.plist`.
- Set up GDPR / US-state consent messages in AdMob **and** AdSense (Privacy & messaging) so the EU/UK and US states can serve ads.
