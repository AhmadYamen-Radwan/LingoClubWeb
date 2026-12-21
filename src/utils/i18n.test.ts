import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANGUAGE_STORAGE_KEY,
  detectSystemLanguage,
  formatRelTimeLocalized,
  getLanguageDirection,
  getNextLanguage,
  getUiStrings,
  normalizeStoredLanguage,
  normalizeSystemLanguageTag,
  resolveLanguagePreference,
} from './i18n';
import { applyLanguageToDocument, languageManager } from '../hooks/useLanguage';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
  };
}

test('normalizeStoredLanguage, detectSystemLanguage, and resolveLanguagePreference handle EN/AR cleanly', () => {
  assert.equal(normalizeStoredLanguage('ar'), 'ar');
  assert.equal(normalizeStoredLanguage('EN'), 'en');
  assert.equal(normalizeStoredLanguage('fr'), null);

  assert.equal(normalizeSystemLanguageTag('ar-SY'), 'ar');
  assert.equal(normalizeSystemLanguageTag('en-US'), 'en');
  assert.equal(normalizeSystemLanguageTag('de-DE'), null);

  assert.equal(detectSystemLanguage(['fr-FR', 'ar-SY'], 'en-US'), 'ar');
  assert.equal(detectSystemLanguage(['de-DE'], 'en-GB'), 'en');
  assert.equal(detectSystemLanguage([], null), 'en');

  assert.equal(resolveLanguagePreference('ar', ['en-US'], 'en-US'), 'ar');
  assert.equal(resolveLanguagePreference('en', ['ar-SY'], 'ar-SY'), 'en');
  assert.equal(resolveLanguagePreference(null, ['ar-SA'], 'ar-SA'), 'ar');
  assert.equal(resolveLanguagePreference(null, ['fr-FR'], null), 'en');

  assert.equal(getNextLanguage('en'), 'ar');
  assert.equal(getNextLanguage('ar'), 'en');
  assert.equal(getLanguageDirection('en'), 'ltr');
  assert.equal(getLanguageDirection('ar'), 'rtl');
});

test('getUiStrings and formatRelTimeLocalized return complete bilingual EN/AR strings', () => {
  const en = getUiStrings('en');
  const ar = getUiStrings('ar');

  assert.ok(en.home.todaysQuestsHeading.length > 0);
  assert.ok(/[\u0600-\u06FF]/.test(ar.home.todaysQuestsHeading));
  assert.ok(/[\u0600-\u06FF]/.test(ar.nav.routeTitles.home));
  assert.ok(/[\u0600-\u06FF]/.test(ar.nav.routeTitles.speaking));
  assert.equal(Object.keys(ar.profile.badgeCopy).length, Object.keys(en.profile.badgeCopy).length);
  assert.equal(Object.keys(ar.home.modeTiles).length, Object.keys(en.home.modeTiles).length);

  assert.equal(formatRelTimeLocalized(0, 'en'), 'just now');
  assert.equal(formatRelTimeLocalized(0, 'ar'), 'الآن');
  assert.ok(formatRelTimeLocalized(Date.now() - 120_000, 'en').includes('m ago'));
  assert.ok(formatRelTimeLocalized(Date.now() - 120_000, 'ar').includes('د'));
});

test('languageManager persists preference and updates document dir & lang attributes', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevDocument = (globalThis as { document?: unknown }).document;
  const prevLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const storage = createMemoryStorage();
  const attrs = new Map<string, string>();
  const bodyAttrs = new Map<string, string>();

  const mockWindow = {
    localStorage: storage,
    location: { search: '' },
    addEventListener: () => {},
  };
  const mockDocument = {
    documentElement: {
      lang: 'en',
      dir: 'ltr',
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
    },
    body: {
      setAttribute: (k: string, v: string) => bodyAttrs.set(k, v),
      getAttribute: (k: string) => bodyAttrs.get(k) ?? null,
    },
  };

  (globalThis as { window?: unknown }).window = mockWindow;
  (globalThis as { document?: unknown }).document = mockDocument;
  (globalThis as { localStorage?: unknown }).localStorage = storage;

  try {
    languageManager.resetForTesting();
    assert.equal(languageManager.syncFromEnvironment(), 'en');
    assert.equal(attrs.get('dir'), 'ltr');
    assert.equal(attrs.get('lang'), 'en');

    languageManager.setLanguage('ar');
    assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), 'ar');
    assert.equal(attrs.get('dir'), 'rtl');
    assert.equal(attrs.get('lang'), 'ar');
    assert.equal(bodyAttrs.get('dir'), 'rtl');
    assert.equal(languageManager.hasManualOverride(), true);

    applyLanguageToDocument('en');
    assert.equal(attrs.get('dir'), 'ltr');
    assert.equal(attrs.get('lang'), 'en');

    languageManager.resetToSystem();
    assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), null);
    assert.equal(languageManager.hasManualOverride(), false);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    (globalThis as { document?: unknown }).document = prevDocument;
    (globalThis as { localStorage?: unknown }).localStorage = prevLocalStorage;
    languageManager.resetForTesting();
  }
});
