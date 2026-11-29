import { useCallback, useEffect, useMemo, useState } from 'react';
import { offlineStore } from '../services/offlineStore';
import {
  THEME_META_COLORS,
  THEME_STORAGE_KEY,
  ThemeMode,
  getNextTheme,
  normalizeStoredTheme,
  resolveThemePreference,
} from '../utils/theme';

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (root) {
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', theme === 'dark');
    if (root.style) {
      root.style.colorScheme = theme;
    }
  }
  if (document.body) {
    document.body.setAttribute('data-theme', theme);
  }
  const meta =
    typeof document.querySelector === 'function'
      ? document.querySelector('meta[name="theme-color"]')
      : null;
  if (meta) {
    meta.setAttribute('content', THEME_META_COLORS[theme]);
  }
}

export function triggerThemeTransition(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const root = document.documentElement;
  if (!root || !root.classList) return;
  const win = window as Window & { __lingoThemeTransitionTimer?: number };
  if (win.__lingoThemeTransitionTimer && typeof window.clearTimeout === 'function') {
    window.clearTimeout(win.__lingoThemeTransitionTimer);
    win.__lingoThemeTransitionTimer = undefined;
  }
  root.classList.remove('theme-transitioning');
  if (
    root.classList.contains('reduce-effects') ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  const htmlRoot = root as HTMLElement;
  if (typeof htmlRoot.offsetWidth === 'number') {
    void htmlRoot.offsetWidth;
  }
  root.classList.add('theme-transitioning');
  if (typeof window.setTimeout === 'function') {
    win.__lingoThemeTransitionTimer = window.setTimeout(() => {
      root.classList.remove('theme-transitioning');
      win.__lingoThemeTransitionTimer = undefined;
    }, 360);
  }
}

class ThemeManager {
  private current: ThemeMode;
  private listeners = new Set<(theme: ThemeMode, hasManualOverride: boolean) => void>();
  private globalListenersAttached = false;

  constructor() {
    this.current = offlineStore.getTheme();
  }

  private getSystemPrefersDark(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  }

  private attachGlobalListeners(): void {
    if (this.globalListenersAttached || typeof window === 'undefined') return;
    this.globalListenersAttached = true;

    const mql = window.matchMedia?.('(prefers-color-scheme: dark)');

    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === THEME_STORAGE_KEY || ev.key === null) {
        const next = resolveThemePreference(
          ev.key === null ? offlineStore.getStoredTheme() : ev.newValue,
          this.getSystemPrefersDark()
        );
        if (next !== this.current) {
          triggerThemeTransition();
        }
        this.applyWithoutPersist(next);
      }
    };

    const handleSystemChange = (ev: MediaQueryListEvent) => {
      if (offlineStore.getStoredTheme() === null) {
        triggerThemeTransition();
        this.applyWithoutPersist(ev.matches ? 'dark' : 'light');
      }
    };

    const handleShortcutKeyDown = (ev: KeyboardEvent) => {
      if (!ev.altKey || !ev.shiftKey || ev.ctrlKey || ev.metaKey) return;
      if (ev.key?.toLowerCase() !== 't') return;
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      ev.preventDefault();
      this.toggleTheme();
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('keydown', handleShortcutKeyDown);
    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleSystemChange);
      } else if (typeof (mql as MediaQueryList & { addListener?: (fn: (ev: MediaQueryListEvent) => void) => void }).addListener === 'function') {
        (mql as MediaQueryList & { addListener: (fn: (ev: MediaQueryListEvent) => void) => void }).addListener(handleSystemChange);
      }
    }
  }

  private applyWithoutPersist(next: ThemeMode): void {
    this.current = next;
    applyThemeToDocument(next);
    const manual = this.hasManualOverride();
    this.listeners.forEach((fn) => fn(next, manual));
  }

  getTheme(): ThemeMode {
    return this.current;
  }

  hasManualOverride(): boolean {
    return offlineStore.getStoredTheme() !== null;
  }

  syncFromEnvironment(): ThemeMode {
    const next = offlineStore.getTheme();
    this.applyWithoutPersist(next);
    return next;
  }

  setTheme(next: ThemeMode): ThemeMode {
    const resolved = normalizeStoredTheme(next) ?? 'light';
    if (resolved !== this.current) {
      triggerThemeTransition();
    }
    offlineStore.setTheme(resolved);
    this.applyWithoutPersist(resolved);
    return resolved;
  }

  toggleTheme(): ThemeMode {
    return this.setTheme(getNextTheme(this.current));
  }

  resetToSystem(): ThemeMode {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(THEME_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    const resolved = resolveThemePreference(null, this.getSystemPrefersDark());
    if (resolved !== this.current) {
      triggerThemeTransition();
    }
    this.applyWithoutPersist(resolved);
    return resolved;
  }

  resetForTesting(): void {
    this.globalListenersAttached = false;
    this.listeners.clear();
    this.current = offlineStore.getTheme();
  }

  subscribe(fn: (theme: ThemeMode, hasManualOverride: boolean) => void): () => void {
    this.attachGlobalListeners();
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
}

export const themeManager = new ThemeManager();

export interface UseThemeResult {
  theme: ThemeMode;
  isDark: boolean;
  hasManualOverride: boolean;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => ThemeMode;
  resetToSystem: () => ThemeMode;
}

export function useTheme(): UseThemeResult {
  const [state, setState] = useState<{ theme: ThemeMode; hasManualOverride: boolean }>(() => ({
    theme: themeManager.getTheme(),
    hasManualOverride: themeManager.hasManualOverride(),
  }));

  useEffect(() => {
    const synced = themeManager.syncFromEnvironment();
    setState({
      theme: synced,
      hasManualOverride: themeManager.hasManualOverride(),
    });
    return themeManager.subscribe((next, hasManualOverride) => {
      setState({ theme: next, hasManualOverride });
    });
  }, []);

  useEffect(() => {
    applyThemeToDocument(state.theme);
  }, [state.theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    themeManager.setTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    return themeManager.toggleTheme();
  }, []);

  const resetToSystem = useCallback(() => {
    return themeManager.resetToSystem();
  }, []);

  return useMemo(
    () => ({
      theme: state.theme,
      isDark: state.theme === 'dark',
      hasManualOverride: state.hasManualOverride,
      setTheme,
      toggleTheme,
      resetToSystem,
    }),
    [resetToSystem, setTheme, state.hasManualOverride, state.theme, toggleTheme]
  );
}
