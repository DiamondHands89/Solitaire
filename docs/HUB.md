# Putting Diamond Club on the Diamond Hub

The web build is a static site, it works offline once loaded, and it uses only relative paths, so it can live at any URL or sub-path of the Hub.

## 1. Listing data

`public/hub.json` (served as `hub.json` next to the game) holds the Hub listing: title, tagline, description, studio, genres, icon (`icon-512.png`), cover (`og-image.png`, 1200×630), theme colours and store links. A Hub page can fetch it to build the game's card:

```js
const game = await (await fetch('https://<where-facet-lives>/hub.json')).json();
// game.title, game.tagline, new URL(game.icon, base), new URL(game.play, base) …
```

Fill in `stores.ios` / `stores.android` once the apps are live.

## 2. Hosting: pick one

**A. Same domain as the Hub (recommended for ad revenue).** Copy `dist/` into the Hub, e.g. `diamond-hub/games/facet/`, and link to `games/facet/`. Ads then run on the Hub's own domain, so a single AdSense site approval and a single `ads.txt` at the Hub root cover every game.

**B. Its own GitHub Pages site.** `.github/workflows/pages.yml` already builds, tests and deploys `main` to `https://<user>.github.io/<repo>/` (set *Settings → Pages → Source* to **GitHub Actions** first). Link to it from the Hub. AdSense then needs that domain added as a site, and `ads.txt` must be at **that domain's root**. For `github.io` project sites that is usually impossible, which is why A is recommended.

Avoid embedding the game in a cross-origin `<iframe>`: AdSense credits the iframe's domain, not the Hub's, and H5 Games Ads may refuse to serve. If you must iframe it, host it on the same domain (option A) and add `allow="autoplay; fullscreen"`.

## 3. Turn on web ads

1. In AdSense, add the Hub's domain as a site and get it approved. Then apply for **H5 Games Ads** (the Ad Placement API for HTML5 games).
2. Create one **display ad unit** (for the bottom banner) and note its slot id.
3. In `src/config.js` → `WEB_ADS`, set `publisherId: 'ca-pub-…'` and `bannerSlot: '…'`. Keep `testMode: true` until the account is approved for H5 Games Ads, then set it to `false`.
4. Put `public/ads.txt` (with your publisher id) at the **root** of the Hub domain.
5. In AdSense → *Privacy & messaging*, publish a GDPR and a US-states consent message. Google's script shows them automatically.

With a publisher id set, the web build:

- shows an interstitial **between deals** using the same caps as mobile (`AD_RULES`), plus Google's own pacing
- offers the same rewarded moments as mobile (hints, loupe, rewind, ×2 carats, ×2 gift)
- shows a responsive banner at the bottom of the home and game screens
- hides "Remove Ads" and carat packs, since there's no store on the web

Ad blockers are handled gracefully: rewarded buttons time out and say no video is available, and the game carries on.

## 4. Look and feel

The Hub and Diamond Club share the Diamond Hands palette, which `hub.json` exposes as `theme`:

| Token | Value | Use |
|---|---|---|
| Background | `#070a14` | Midnight velvet |
| Accent | `#bfe3ff` | Ice-blue "fire" highlights |
| Gold | `#f3d48a` | Currency and rewards |
| Display font | Cormorant Garamond 600/700 | Wordmarks and headings |
| UI font | Manrope 500–800 | Everything else |
