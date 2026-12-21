import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANGUAGE_STORAGE_KEY,
  detectSystemLanguage,
  getLanguageDirection,
  getNextLanguage,
  getUiStrings,
  normalizeStoredLanguage,
  normalizeSystemLanguageTag,
  resolveLanguagePreference,
} from './i18n';
import { resolveRoomCloudSyncStatus } from './syncStatus';
import {
  isNetworkDisconnectError,
  isNewerOrEqualSnapshot,
  shouldBumpRoomListenerEpoch,
} from './roomAccess';

test('normalizeSystemLanguageTag matches Arabic and English regional variants and rejects others', () => {
  assert.equal(normalizeSystemLanguageTag('ar'), 'ar');
  assert.equal(normalizeSystemLanguageTag('ar-SY'), 'ar');
  assert.equal(normalizeSystemLanguageTag('AR_sa'), 'ar');
  assert.equal(normalizeSystemLanguageTag('en'), 'en');
  assert.equal(normalizeSystemLanguageTag('en-US'), 'en');
  assert.equal(normalizeSystemLanguageTag('en-GB'), 'en');
  assert.equal(normalizeSystemLanguageTag('fr-FR'), null);
  assert.equal(normalizeSystemLanguageTag('es'), null);
  assert.equal(normalizeSystemLanguageTag('ja-JP'), null);
  assert.equal(normalizeSystemLanguageTag(''), null);
  assert.equal(normalizeSystemLanguageTag(undefined), null);
});

test('detectSystemLanguage detects system Arabic/English and defaults unmatched languages to English', () => {
  assert.equal(detectSystemLanguage(['ar-SY', 'en-US'], 'en-US'), 'ar');
  assert.equal(detectSystemLanguage(['fr-FR', 'ar-SA'], 'fr-FR'), 'ar');
  assert.equal(detectSystemLanguage(['en-GB', 'ar-EG'], 'ar-EG'), 'en');
  assert.equal(detectSystemLanguage(['fr-FR', 'de-DE'], 'es-ES'), 'en');
  assert.equal(detectSystemLanguage([], 'ja'), 'en');
  assert.equal(detectSystemLanguage(undefined, 'ar-LB'), 'ar');
  assert.equal(detectSystemLanguage(undefined, undefined), 'en');
});

test('resolveLanguagePreference gives manual stored value priority over OS language', () => {
  assert.equal(LANGUAGE_STORAGE_KEY, 'lingoclub_v1_lang');
  assert.equal(normalizeStoredLanguage('ar'), 'ar');
  assert.equal(normalizeStoredLanguage('en'), 'en');
  assert.equal(normalizeStoredLanguage('fr'), null);
  assert.equal(resolveLanguagePreference('en', ['ar-SY'], 'ar-SY'), 'en');
  assert.equal(resolveLanguagePreference('ar', ['fr-FR'], 'en-US'), 'ar');
  assert.equal(resolveLanguagePreference(null, ['ar-SY'], 'ar-SY'), 'ar');
  assert.equal(resolveLanguagePreference('invalid', ['es-MX'], 'es-MX'), 'en');
});

test('language helpers and bilingual strings expose valid directions and non-empty EN/AR copy', () => {
  assert.equal(getNextLanguage('en'), 'ar');
  assert.equal(getNextLanguage('ar'), 'en');
  assert.equal(getLanguageDirection('en'), 'ltr');
  assert.equal(getLanguageDirection('ar'), 'rtl');

  const en = getUiStrings('en');
  const ar = getUiStrings('ar');
  assert.equal(en.theme.lightShort, 'Light');
  assert.equal(en.theme.darkShort, 'Dark');
  assert.equal(ar.theme.lightShort, 'فاتح');
  assert.equal(ar.theme.darkShort, 'داكن');
  assert.equal(en.sync.onlineLabel, 'Online');
  assert.equal(en.sync.syncingLabel, 'Syncing');
  assert.equal(en.sync.offlineLabel, 'Offline');
  assert.equal(ar.sync.onlineLabel, 'متصل');
  assert.equal(ar.sync.syncingLabel, 'جارٍ المزامنة');
  assert.equal(ar.sync.offlineLabel, 'غير متصل');
});

test('resolveRoomCloudSyncStatus reports OFFLINE immediately when browser is offline or room is unbridged local', () => {
  const browserOffline = resolveRoomCloudSyncStatus({
    browserOnline: false,
    authReady: true,
    isOfflineMode: false,
    firestoreConnected: true,
    hasPendingWrites: false,
    fromCache: false,
    activeSyncOps: 2,
    roomKind: 'QUIZ',
    roomMode: 'CLOUD',
    roomCode: 'AB12CD',
  });
  assert.equal(browserOffline.status, 'OFFLINE');
  assert.equal(browserOffline.reason, 'BROWSER_OFFLINE');

  const localRoomOnly = resolveRoomCloudSyncStatus({
    browserOnline: true,
    authReady: true,
    isOfflineMode: false,
    firestoreConnected: true,
    hasPendingWrites: false,
    fromCache: false,
    activeSyncOps: 0,
    roomKind: 'QUIZ',
    roomMode: 'LOCAL',
    roomCode: 'LOC123',
    bridgedCloudPin: null,
    isHost: true,
  });
  assert.equal(localRoomOnly.status, 'OFFLINE');
  assert.equal(localRoomOnly.reason, 'LOCAL_ROOM_ONLY');
});

test('resolveRoomCloudSyncStatus reports SYNCING during active bridge writes, pending Firestore writes, or cache warmup', () => {
  const bridging = resolveRoomCloudSyncStatus({
    browserOnline: true,
    authReady: true,
    isOfflineMode: false,
    firestoreConnected: true,
    hasPendingWrites: false,
    fromCache: false,
    activeSyncOps: 1,
    roomKind: 'ARCADE',
    roomMode: 'LOCAL',
    roomCode: 'ARC999',
    isHost: true,
  });
  assert.equal(bridging.status, 'SYNCING');
  assert.equal(bridging.reason, 'ACTIVE_WRITE');

  const pendingCloud = resolveRoomCloudSyncStatus({
    browserOnline: true,
    authReady: true,
    isOfflineMode: false,
    firestoreConnected: true,
    hasPendingWrites: true,
    fromCache: false,
    activeSyncOps: 0,
    roomKind: 'QUIZ',
    roomMode: 'CLOUD',
    roomCode: 'CLD123',
    isHost: true,
  });
  assert.equal(pendingCloud.status, 'SYNCING');
  assert.equal(pendingCloud.reason, 'PENDING_WRITES');

  const cacheWarmup = resolveRoomCloudSyncStatus({
    browserOnline: true,
    authReady: true,
    isOfflineMode: false,
    firestoreConnected: true,
    hasPendingWrites: false,
    fromCache: true,
    activeSyncOps: 0,
    roomKind: 'QUIZ',
    roomMode: 'CLOUD',
    roomCode: 'CLD123',
  });
  assert.equal(cacheWarmup.status, 'SYNCING');
  assert.equal(cacheWarmup.reason, 'PENDING_WRITES');
});

test('resolveRoomCloudSyncStatus reports ONLINE for live cloud rooms, bridged local rooms, and signed-in cloud sessions', () => {
  const liveCloud = resolveRoomCloudSyncStatus({
    browserOnline: true,
    authReady: true,
    isOfflineMode: false,
    firestoreConnected: true,
    hasPendingWrites: false,
    fromCache: false,
    activeSyncOps: 0,
    roomKind: 'QUIZ',
    roomMode: 'CLOUD',
    roomCode: 'CLD777',
    isHost: true,
  });
  assert.equal(liveCloud.status, 'ONLINE');
  assert.equal(liveCloud.reason, 'CLOUD_ROOM_LIVE');

  const bridgedLocal = resolveRoomCloudSyncStatus({
    browserOnline: true,
    authReady: true,
    isOfflineMode: false,
    firestoreConnected: true,
    hasPendingWrites: false,
    fromCache: false,
    activeSyncOps: 0,
    roomKind: 'SPEAKING',
    roomMode: 'LOCAL',
    roomCode: 'SPK111',
    bridgedCloudPin: 'SPK111',
    isHost: true,
  });
  assert.equal(bridgedLocal.status, 'ONLINE');
  assert.equal(bridgedLocal.reason, 'LOCAL_BRIDGED_CLOUD');

  const cloudDisconnected = resolveRoomCloudSyncStatus({
    browserOnline: true,
    authReady: true,
    isOfflineMode: false,
    firestoreConnected: false,
    hasPendingWrites: false,
    fromCache: false,
    activeSyncOps: 0,
    roomKind: 'NONE',
    roomMode: 'NONE',
    roomCode: null,
  });
  assert.equal(cloudDisconnected.status, 'OFFLINE');
  assert.equal(cloudDisconnected.reason, 'CLOUD_DISCONNECTED');

  const guestIdle = resolveRoomCloudSyncStatus({
    browserOnline: true,
    authReady: true,
    isOfflineMode: true,
    firestoreConnected: true,
    hasPendingWrites: false,
    fromCache: false,
    activeSyncOps: 0,
    roomKind: 'NONE',
    roomMode: 'NONE',
    roomCode: null,
  });
  assert.equal(guestIdle.status, 'OFFLINE');
  assert.equal(guestIdle.reason, 'ACCOUNT_OFFLINE');
});

test('languageManager syncs html/body dir & lang attributes, OS languagechange, and localStorage overrides', async (t) => {
  const { applyLanguageToDocument, languageManager } = await import('../hooks/useLanguage');
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(idx: number) {
      return Array.from(map.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
  };

  const rootAttrs = new Map<string, string>();
  const bodyAttrs = new Map<string, string>();
  const doc = {
    documentElement: {
      lang: 'en',
      dir: 'ltr',
      setAttribute(name: string, val: string) {
        rootAttrs.set(name, val);
      },
      getAttribute(name: string) {
        return rootAttrs.get(name) ?? null;
      },
    },
    body: {
      setAttribute(name: string, val: string) {
        bodyAttrs.set(name, val);
      },
      getAttribute(name: string) {
        return bodyAttrs.get(name) ?? null;
      },
    },
  };

  const windowListeners = new Map<string, Set<(ev: unknown) => void>>();
  let navLangs = ['fr-FR', 'de-DE'];
  let navLang = 'fr-FR';

  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).document = doc;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      get languages() {
        return navLangs;
      },
      get language() {
        return navLang;
      },
    },
  });
  (globalThis as Record<string, unknown>).window = {
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      windowListeners.get(type)?.delete(fn);
    },
  };

  languageManager.resetForTesting();
  languageManager.syncFromEnvironment();

  t.after(() => {
    languageManager.resetForTesting();
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
    if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDocument;
    if (prevNavigatorDesc) Object.defineProperty(globalThis, 'navigator', prevNavigatorDesc);
    else delete (globalThis as Record<string, unknown>).navigator;
  });

  // Unmatched system language ('fr-FR', 'de-DE') defaults to 'en'
  assert.equal(languageManager.getLanguage(), 'en');
  assert.equal(rootAttrs.get('lang'), 'en');
  assert.equal(rootAttrs.get('dir'), 'ltr');
  assert.equal(bodyAttrs.get('dir'), 'ltr');

  const unsub = languageManager.subscribe(() => {});

  // System language switches to Arabic -> updates automatically when no manual override exists
  navLangs = ['ar-SY', 'en-US'];
  navLang = 'ar-SY';
  windowListeners.get('languagechange')?.forEach((fn) => fn({}));
  assert.equal(languageManager.getLanguage(), 'ar');
  assert.equal(rootAttrs.get('lang'), 'ar');
  assert.equal(rootAttrs.get('dir'), 'rtl');
  assert.equal(bodyAttrs.get('dir'), 'rtl');
  assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), null);
  assert.equal(languageManager.hasManualOverride(), false);

  // Manual toggle persists override and ignores system languagechange
  languageManager.toggleLanguage();
  assert.equal(languageManager.getLanguage(), 'en');
  assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), 'en');
  assert.equal(languageManager.hasManualOverride(), true);

  navLangs = ['ar-EG'];
  navLang = 'ar-EG';
  windowListeners.get('languagechange')?.forEach((fn) => fn({}));
  assert.equal(languageManager.getLanguage(), 'en');

  // Resetting to system restores Arabic from navigator.languages
  const resetResult = languageManager.resetToSystem();
  assert.equal(resetResult, 'ar');
  assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), null);
  assert.equal(rootAttrs.get('dir'), 'rtl');

  applyLanguageToDocument('en');
  assert.equal(rootAttrs.get('lang'), 'en');
  assert.equal(rootAttrs.get('dir'), 'ltr');

  unsub();
});

test('sync recovery helpers classify network errors, debounce listener epochs, and prevent stale regressions', () => {
  assert.equal(isNetworkDisconnectError({ code: 'permission-denied', message: 'Missing permissions' }), false);
  assert.equal(isNetworkDisconnectError(new Error('not-found: Room missing')), false);
  assert.equal(isNetworkDisconnectError({ code: 'unavailable', message: 'Service unavailable' }), true);
  assert.equal(isNetworkDisconnectError(new Error('Failed to get document because the client is offline.')), true);
  assert.equal(isNetworkDisconnectError(new Error('Failed to fetch')), true);
  assert.equal(isNetworkDisconnectError(null), false);

  assert.equal(
    shouldBumpRoomListenerEpoch({
      trigger: 'online',
      focusLostAtMs: 0,
      lastCompletedAtMs: 1000,
      nowMs: 1100,
    }),
    true
  );
  assert.equal(
    shouldBumpRoomListenerEpoch({
      trigger: 'focus',
      focusLostAtMs: 5000,
      lastCompletedAtMs: 2000,
      nowMs: 7000,
    }),
    false
  );
  assert.equal(
    shouldBumpRoomListenerEpoch({
      trigger: 'visibility',
      focusLostAtMs: 2000,
      lastCompletedAtMs: 1000,
      nowMs: 12_000,
    }),
    true
  );

  assert.equal(isNewerOrEqualSnapshot(1000, 1200), true);
  assert.equal(isNewerOrEqualSnapshot(1200, 1200), true);
  assert.equal(isNewerOrEqualSnapshot(1500, 1200), false);
  assert.equal(isNewerOrEqualSnapshot(undefined, 500), true);
  assert.equal(isNewerOrEqualSnapshot(500, undefined), true);
});

