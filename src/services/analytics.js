// Analytics hook. Wire this to Firebase Analytics, GameAnalytics, etc.
// Events already emitted: deal_start, deal_win, deal_abandon, hint_used,
// loupe_used, rewind_used, ad_* and iap_*. Funnel and ad-placement data
// drive tuning of AD_RULES and the economy after launch.

export const Analytics = {
  sink: null,
  track(event, params = {}) {
    try {
      if (this.sink) this.sink(event, params);
      else if (import.meta.env?.DEV) console.debug('[analytics]', event, params);
    } catch { /* never let analytics break gameplay */ }
  },
};
