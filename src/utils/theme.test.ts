import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_META_COLORS,
  THEME_STORAGE_KEY,
  getNextTheme,
  normalizeStoredTheme,
  resolveThemePreference,
} from './theme';
import { applyThemeToDocument, themeManager, triggerThemeTransition } from '../hooks/useTheme';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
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
}

function createFakeDocument() {
  const rootClasses = new Set<string>();
  const rootAttrs = new Map<string, string>();
  const bodyAttrs = new Map<string, string>();
  const metaAttrs = new Map<string, string>([['content', THEME_META_COLORS.light]]);

  const doc = {
    documentElement: {
      offsetWidth: 1024,
      style: { colorScheme: '' },
      setAttribute(name: string, val: string) {
        rootAttrs.set(name, val);
      },
      getAttribute(name: string) {
        return rootAttrs.get(name) ?? null;
      },
      classList: {
        add(cls: string) {
          rootClasses.add(cls);
        },
        remove(cls: string) {
          rootClasses.delete(cls);
        },
        toggle(cls: string, force?: boolean) {
          if (force === undefined) {
            if (rootClasses.has(cls)) {
              rootClasses.delete(cls);
              return false;
            }
            rootClasses.add(cls);
            return true;
          }
          if (force) rootClasses.add(cls);
          else rootClasses.delete(cls);
          return force;
        },
        contains(cls: string) {
          return rootClasses.has(cls);
        },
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
    querySelector(selector: string) {
      if (selector === 'meta[name="theme-color"]') {
        return {
          setAttribute(name: string, val: string) {
            metaAttrs.set(name, val);
          },
          getAttribute(name: string) {
            return metaAttrs.get(name) ?? null;
          },
        };
      }
      return null;
    },
  };
  return { doc, rootClasses, rootAttrs, bodyAttrs, metaAttrs };
}

test('normalizeStoredTheme only accepts explicit light or dark values', () => {
  assert.equal(normalizeStoredTheme('light'), 'light');
  assert.equal(normalizeStoredTheme('dark'), 'dark');
  assert.equal(normalizeStoredTheme(null), null);
  assert.equal(normalizeStoredTheme(undefined), null);
  assert.equal(normalizeStoredTheme('system'), null);
  assert.equal(normalizeStoredTheme(''), null);
});

test('resolveThemePreference honors stored preference over OS preference and falls back to OS when unset', () => {
  assert.equal(resolveThemePreference('light', true), 'light');
  assert.equal(resolveThemePreference('dark', false), 'dark');
  assert.equal(resolveThemePreference(null, true), 'dark');
  assert.equal(resolveThemePreference(null, false), 'light');
  assert.equal(resolveThemePreference('invalid', true), 'dark');
});

test('getNextTheme flips cleanly between light and dark', () => {
  assert.equal(getNextTheme('light'), 'dark');
  assert.equal(getNextTheme('dark'), 'light');
});

test('theme constants match expected storage key and surface background colors', () => {
  assert.equal(THEME_STORAGE_KEY, 'lingoclub_v1_theme');
  assert.equal(THEME_META_COLORS.light, '#FAF8F5');
  assert.equal(THEME_META_COLORS.dark, '#11111C');
});

test('themeManager synchronizes data-theme, .dark class, meta theme-color, and localStorage', (t) => {
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const storage = createMemoryStorage();
  const { doc, rootClasses, rootAttrs, bodyAttrs, metaAttrs } = createFakeDocument();

  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).document = doc;

  t.after(() => {
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
    if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDocument;
  });

  applyThemeToDocument('light');
  assert.equal(rootAttrs.get('data-theme'), 'light');
  assert.equal(bodyAttrs.get('data-theme'), 'light');
  assert.equal(rootClasses.has('dark'), false);

  const nextDark = themeManager.setTheme('dark');
  assert.equal(nextDark, 'dark');
  assert.equal(storage.getItem(THEME_STORAGE_KEY), 'dark');
  assert.equal(rootAttrs.get('data-theme'), 'dark');
  assert.equal(bodyAttrs.get('data-theme'), 'dark');
  assert.equal(rootClasses.has('dark'), true);
  assert.equal(doc.documentElement.style.colorScheme, 'dark');
  assert.equal(metaAttrs.get('content'), '#11111C');

  const toggledLight = themeManager.toggleTheme();
  assert.equal(toggledLight, 'light');
  assert.equal(storage.getItem(THEME_STORAGE_KEY), 'light');
  assert.equal(rootAttrs.get('data-theme'), 'light');
  assert.equal(rootClasses.has('dark'), false);
  assert.equal(metaAttrs.get('content'), '#FAF8F5');

  themeManager.resetToSystem();
  assert.equal(storage.getItem(THEME_STORAGE_KEY), null);
});

test('themeManager listens to prefers-color-scheme changes and respects manual localStorage overrides', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  const { doc, rootAttrs } = createFakeDocument();
  const prevDocument = (globalThis as Record<string, unknown>).document;

  let systemDark = false;
  const mqlListeners = new Set<(ev: { matches: boolean }) => void>();
  const fakeWindow = {
    matchMedia(query: string) {
      return {
        get matches() {
          return query === '(prefers-color-scheme: dark)' ? systemDark : false;
        },
        addEventListener(type: string, fn: (ev: { matches: boolean }) => void) {
          if (query === '(prefers-color-scheme: dark)' && type === 'change') {
            mqlListeners.add(fn);
          }
        },
        removeEventListener(type: string, fn: (ev: { matches: boolean }) => void) {
          if (query === '(prefers-color-scheme: dark)' && type === 'change') {
            mqlListeners.delete(fn);
          }
        },
      };
    },
    addEventListener() {},
    removeEventListener() {},
    setTimeout() {
      return 1;
    },
    clearTimeout() {},
  };

  (globalThis as Record<string, unknown>).window = fakeWindow;
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).document = doc;
  themeManager.resetForTesting();

  t.after(() => {
    themeManager.resetForTesting();
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
    if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDocument;
  });

  const observed: string[] = [];
  const unsub = themeManager.subscribe((next) => observed.push(next));

  // Unset in localStorage -> OS dark triggers automatic update without persisting manual override
  systemDark = true;
  mqlListeners.forEach((fn) => fn({ matches: true }));
  assert.equal(themeManager.getTheme(), 'dark');
  assert.equal(rootAttrs.get('data-theme'), 'dark');
  assert.equal(storage.getItem(THEME_STORAGE_KEY), null);
  assert.equal(themeManager.hasManualOverride(), false);

  // Manual override stored in localStorage -> OS change is ignored
  themeManager.setTheme('light');
  assert.equal(storage.getItem(THEME_STORAGE_KEY), 'light');
  assert.equal(themeManager.hasManualOverride(), true);

  systemDark = true;
  mqlListeners.forEach((fn) => fn({ matches: true }));
  assert.equal(themeManager.getTheme(), 'light');
  assert.equal(rootAttrs.get('data-theme'), 'light');

  // Clearing manual override restores automatic OS tracking
  themeManager.resetToSystem();
  assert.equal(themeManager.getTheme(), 'dark');
  assert.equal(storage.getItem(THEME_STORAGE_KEY), null);
  assert.deepEqual(observed, ['dark', 'light', 'dark']);

  unsub();
});

test('Alt+Shift+T shortcut toggles theme while ignoring form inputs, and triggerThemeTransition respects reduce-effects', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const storage = createMemoryStorage();
  const { doc, rootClasses } = createFakeDocument();

  const windowListeners = new Map<string, Set<(ev: unknown) => void>>();
  let timersCleared = 0;
  const timerCallbacks: Array<() => void> = [];
  let reduceMotion = false;

  const fakeWindow = {
    matchMedia(query: string) {
      return {
        get matches() {
          return query === '(prefers-reduced-motion: reduce)' ? reduceMotion : false;
        },
        addEventListener() {},
        removeEventListener() {},
      };
    },
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      windowListeners.get(type)?.delete(fn);
    },
    setTimeout(fn: () => void) {
      timerCallbacks.push(fn);
      return timerCallbacks.length;
    },
    clearTimeout() {
      timersCleared += 1;
    },
  };

  (globalThis as Record<string, unknown>).window = fakeWindow;
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).document = doc;
  themeManager.resetForTesting();
  themeManager.setTheme('light');

  t.after(() => {
    themeManager.resetForTesting();
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
    if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDocument;
  });

  const unsub = themeManager.subscribe(() => {});
  const keydownListeners = Array.from(windowListeners.get('keydown') ?? []);
  assert.equal(keydownListeners.length, 1);

  let prevented = false;
  keydownListeners[0]({
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    key: 'T',
    target: { tagName: 'BUTTON', isContentEditable: false },
    preventDefault() {
      prevented = true;
    },
  });

  assert.equal(prevented, true);
  assert.equal(themeManager.getTheme(), 'dark');
  assert.equal(rootClasses.has('theme-transitioning'), true);

  // Timer expiration cleans up transition class
  timerCallbacks.forEach((cb) => cb());
  assert.equal(rootClasses.has('theme-transitioning'), false);

  // Input target is ignored by shortcut
  prevented = false;
  keydownListeners[0]({
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    key: 't',
    target: { tagName: 'INPUT', isContentEditable: false },
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, false);
  assert.equal(themeManager.getTheme(), 'dark');

  const recordedDelays: number[] = [];
  const prevSetTimeout = fakeWindow.setTimeout;
  fakeWindow.setTimeout = ((fn: () => void, ms?: number) => {
    if (typeof ms === 'number') recordedDelays.push(ms);
    return prevSetTimeout(fn);
  }) as typeof fakeWindow.setTimeout;

  rootClasses.delete('reduce-effects');
  reduceMotion = false;
  triggerThemeTransition();
  assert.equal(rootClasses.has('theme-transitioning'), true);
  assert.equal(recordedDelays[recordedDelays.length - 1], 360);

  // Cross-tab storage event updating theme triggers transition too
  const storageListeners = Array.from(windowListeners.get('storage') ?? []);
  assert.equal(storageListeners.length, 1);
  timerCallbacks.forEach((cb) => cb());
  assert.equal(rootClasses.has('theme-transitioning'), false);

  storage.setItem(THEME_STORAGE_KEY, 'light');
  storageListeners[0]({ key: THEME_STORAGE_KEY, newValue: 'light' });
  assert.equal(themeManager.getTheme(), 'light');
  assert.equal(rootClasses.has('theme-transitioning'), true);

  rootClasses.add('reduce-effects');
  triggerThemeTransition();
  assert.equal(rootClasses.has('theme-transitioning'), false);

  rootClasses.delete('reduce-effects');
  reduceMotion = true;
  triggerThemeTransition();
  assert.equal(rootClasses.has('theme-transitioning'), false);
  assert.equal(timersCleared >= 0, true);

  unsub();
});
