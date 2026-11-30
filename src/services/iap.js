// In-app purchases ("Remove Ads" + optional carat packs).
//
// Native builds use cordova-plugin-purchase (works under Capacitor and covers
// both App Store and Google Play):   npm i cordova-plugin-purchase && npx cap sync
// It exposes window.CdvPurchase. If the plugin is not installed the store
// buttons report "unavailable" instead of failing.
//
// On the web there is no store: the dev preview simulates purchases so the
// flow can be tested, and Hub builds with a real AdSense id hide the IAP UI.

import { Capacitor } from '@capacitor/core';
import { IAP, WEB_ADS } from '../config.js';
import { Analytics } from './analytics.js';

const isNative = Capacitor.isNativePlatform();

export class Store {
  constructor({ onRemoveAds, onCarats }) {
    this.onRemoveAds = onRemoveAds;
    this.onCarats = onCarats;
    this.simulated = !isNative && !WEB_ADS.publisherId;
    this.available = this.simulated;
    this.cdv = null;
  }

  async init() {
    if (!isNative) return;
    const C = window.CdvPurchase;
    if (!C) return;
    try {
      const { store, ProductType, Platform } = C;
      const platform = Capacitor.getPlatform() === 'ios' ? Platform.APPLE_APPSTORE : Platform.GOOGLE_PLAY;
      store.register([
        { id: IAP.removeAdsProductId, type: ProductType.NON_CONSUMABLE, platform },
        ...IAP.caratPacks.map((p) => ({ id: p.id, type: ProductType.CONSUMABLE, platform })),
      ]);
      store.when()
        .approved((tx) => tx.verify())
        .verified((receipt) => receipt.finish())
        .finished((tx) => {
          for (const p of tx.products) this.grant(p.id);
        });
      await store.initialize([platform]);
      if (store.get(IAP.removeAdsProductId, platform)?.owned) this.onRemoveAds();
      this.cdv = { store, platform };
      this.available = true;
    } catch (err) {
      console.warn('[iap] init failed', err);
    }
  }

  grant(productId) {
    if (productId === IAP.removeAdsProductId) this.onRemoveAds();
    const pack = IAP.caratPacks.find((p) => p.id === productId);
    if (pack) this.onCarats(pack.carats);
    Analytics.track('iap_granted', { productId });
  }

  priceOf(productId) {
    if (!this.cdv) {
      if (productId === IAP.removeAdsProductId) return '$2.99';
      return productId === IAP.caratPacks[0].id ? '$1.99' : '$7.99';
    }
    return this.cdv.store.get(productId, this.cdv.platform)?.pricing?.price ?? null;
  }

  async buy(productId) {
    Analytics.track('iap_start', { productId });
    if (this.simulated) {
      this.grant(productId);
      return true;
    }
    if (!this.cdv) return false;
    const offer = this.cdv.store.get(productId, this.cdv.platform)?.getOffer();
    if (!offer) return false;
    const err = await offer.order();
    return !err;
  }

  async restore() {
    if (!this.cdv) return false;
    await this.cdv.store.restorePurchases();
    return true;
  }
}
