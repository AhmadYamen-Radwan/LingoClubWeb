import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HAPTIC_PATTERNS,
  HAPTIC_STORAGE_KEY,
  findInteractiveButtonTarget,
  isMobileTouchDevice,
  isVibrationSupported,
  normalizeStoredHaptics,
  resolveHapticPatternForElement,
  triggerDeviceVibration,
} from './haptics';
import { hapticsManager } from '../hooks/useHaptics';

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

test('normalizeStoredHaptics defaults to enabled unless explicitly disabled', () => {
  assert.equal(normalizeStoredHaptics(null), true);
  assert.equal(normalizeStoredHaptics(undefined), true);
  assert.equal(normalizeStoredHaptics('1'), true);
  assert.equal(normalizeStoredHaptics('0'), false);
  assert.equal(normalizeStoredHaptics('false'), false);
});

test('isMobileTouchDevice detects coarse pointer / mobile UA and avoids non-touch desktop', () => {
  assert.equal(
    isMobileTouchDevice(
      { matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }) },
      { maxTouchPoints: 5, userAgent: 'Mozilla/5.0' }
    ),
    true
  );

  assert.equal(
    isMobileTouchDevice(
      { matchMedia: () => ({ matches: false }) },
      { maxTouchPoints: 0, userAgent: 'Mozilla/5.0 (Linux; Android 14)' }
    ),
    true
  );

  assert.equal(
    isMobileTouchDevice(
      { matchMedia: () => ({ matches: false }) },
      { maxTouchPoints: 0, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)' }
    ),
    false
  );
});

test('triggerDeviceVibration calls navigator.vibrate on mobile devices and skips desktop or disabled state', () => {
  const calls: Array<number | number[]> = [];
  const mobileWin = { matchMedia: (q: string) => ({ matches: q === '(pointer: coarse)' }) };
  const desktopWin = { matchMedia: () => ({ matches: false }) };
  const nav = {
    maxTouchPoints: 5,
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    vibrate(pattern: number | number[]) {
      calls.push(pattern);
      return true;
    },
  };
  const desktopNav = {
    maxTouchPoints: 0,
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
    vibrate(pattern: number | number[]) {
      calls.push(pattern);
      return true;
    },
  };

  assert.equal(isVibrationSupported(nav), true);
  assert.equal(triggerDeviceVibration('tap', { enabled: true, win: mobileWin, nav }), true);
  assert.deepEqual(calls, [HAPTIC_PATTERNS.tap]);

  assert.equal(triggerDeviceVibration('buzzer', { enabled: true, win: mobileWin, nav }), true);
  assert.deepEqual(calls, [HAPTIC_PATTERNS.tap, HAPTIC_PATTERNS.buzzer]);

  // Disabled state or desktop mouse device does not vibrate
  assert.equal(triggerDeviceVibration('tap', { enabled: false, win: mobileWin, nav }), false);
  assert.equal(triggerDeviceVibration('tap', { enabled: true, win: desktopWin, nav: desktopNav }), false);
  assert.equal(calls.length, 2);
});

test('findInteractiveButtonTarget and resolveHapticPatternForElement handle icons, disabled buttons, and semantic patterns', () => {
  const disabledButton = {
    disabled: true,
    closest(sel: string) {
      return sel.includes('button') ? this : null;
    },
  };
  assert.equal(findInteractiveButtonTarget(disabledButton), null);

  const optedOutButton = {
    disabled: false,
    closest(sel: string) {
      if (sel === '[data-no-haptic]') return this;
      return sel.includes('button') ? this : null;
    },
  };
  assert.equal(findInteractiveButtonTarget(optedOutButton), null);

  const toggleBtn = {
    disabled: false,
    hasAttribute: (name: string) => name === 'aria-pressed',
    getAttribute: () => null,
    classList: { contains: (cls: string) => cls === 'theme-toggle-switch' },
    closest(sel: string) {
      if (sel === '[data-no-haptic]') return null;
      return sel.includes('button') ? this : null;
    },
  };
  const innerSpan = {
    closest(sel: string) {
      return toggleBtn.closest(sel);
    },
  };
  const resolvedTarget = findInteractiveButtonTarget(innerSpan);
  assert.equal(resolvedTarget, toggleBtn);
  assert.equal(resolveHapticPatternForElement(resolvedTarget), 'toggle');

  const buzzerPad = {
    getAttribute: () => null,
    hasAttribute: () => false,
    classList: { contains: (cls: string) => cls === 'buzzer-pad' },
  };
  assert.equal(resolveHapticPatternForElement(buzzerPad), 'buzzer');
});

test('hapticsManager global click listener vibrates on mobile clicks and honors toggle persistence', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevNavigator = (globalThis as Record<string, unknown>).navigator;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;

  const storage = createMemoryStorage();
  const vibrated: Array<number | number[]> = [];
  const docListeners = new Map<string, Set<(ev: unknown) => void>>();
  const winListeners = new Map<string, Set<(ev: unknown) => void>>();

  const fakeWindow = {
    matchMedia: (q: string) => ({ matches: q === '(pointer: coarse)' }),
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      winListeners.get(type)?.delete(fn);
    },
  };

  const fakeDoc = {
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      docListeners.get(type)?.delete(fn);
    },
  };

  const fakeNav = {
    maxTouchPoints: 5,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)',
    vibrate(pattern: number | number[]) {
      vibrated.push(pattern);
      return true;
    },
  };

  (globalThis as Record<string, unknown>).window = fakeWindow;
  (globalThis as Record<string, unknown>).document = fakeDoc;
  Object.defineProperty(globalThis, 'navigator', { value: fakeNav, configurable: true, writable: true });
  (globalThis as Record<string, unknown>).localStorage = storage;
  hapticsManager.resetForTesting();

  t.after(() => {
    hapticsManager.resetForTesting();
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDocument;
    if (prevNavigator !== undefined) {
      Object.defineProperty(globalThis, 'navigator', { value: prevNavigator, configurable: true, writable: true });
    }
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  const unsub = hapticsManager.subscribe(() => {});
  const clickListeners = Array.from(docListeners.get('click') ?? []);
  assert.equal(clickListeners.length, 1);

  const btnEl = {
    disabled: false,
    hasAttribute: () => false,
    getAttribute: () => null,
    classList: { contains: () => false },
    closest(sel: string) {
      if (sel === '[data-no-haptic]') return null;
      return sel.includes('button') ? this : null;
    },
  };

  clickListeners[0]({ target: btnEl });
  assert.deepEqual(vibrated, [HAPTIC_PATTERNS.tap]);

  // Turning off persists '0' and suppresses subsequent button clicks
  const next = hapticsManager.toggle();
  assert.equal(next, false);
  assert.equal(storage.getItem(HAPTIC_STORAGE_KEY), '0');

  clickListeners[0]({ target: btnEl });
  assert.deepEqual(vibrated, [HAPTIC_PATTERNS.tap]);

  // Turning back on persists '1' and gives confirmation toggle vibration
  const restored = hapticsManager.toggle();
  assert.equal(restored, true);
  assert.equal(storage.getItem(HAPTIC_STORAGE_KEY), '1');
  assert.deepEqual(vibrated, [HAPTIC_PATTERNS.tap, HAPTIC_PATTERNS.toggle]);

  unsub();
});
