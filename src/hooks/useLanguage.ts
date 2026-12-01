import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppLanguage,
  LANGUAGE_STORAGE_KEY,
  UiStrings,
  getLanguageDirection,
  getNextLanguage,
  getUiStrings,
  normalizeStoredLanguage,
  resolveLanguagePreference,
} from '../utils/i18n';

function readStoredLanguage(): AppLanguage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return normalizeStoredLanguage(localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return null;
  }
}

function readNavigatorLanguages(): {
  languages: readonly string[] | undefined;
  language: string | undefined;
} {
  if (typeof navigator === 'undefined') {
    return { languages: undefined, language: undefined };
  }
  return {
    languages: navigator.languages,
    language: navigator.language,
  };
}

function readQueryLanguage(): AppLanguage | null {
  try {
    if (typeof window === 'undefined' || !window.location?.search) return null;
    const params = new URLSearchParams(window.location.search);
    return normalizeStoredLanguage(params.get('lang'));
  } catch {
    return null;
  }
}

export function resolveCurrentLanguage(): AppLanguage {
  const nav = readNavigatorLanguages();
  const stored = readStoredLanguage();
  if (stored) return stored;
  const fromQuery = readQueryLanguage();
  if (fromQuery) return fromQuery;
  return resolveLanguagePreference(null, nav.languages, nav.language);
}

export function applyLanguageToDocument(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  const dir = getLanguageDirection(lang);
  const root = document.documentElement;
  if (root) {
    root.setAttribute('lang', lang);
    root.setAttribute('dir', dir);
    root.setAttribute('data-lang', lang);
    if ('lang' in root) {
      root.lang = lang;
    }
    if ('dir' in root) {
      root.dir = dir;
    }
  }
  if (document.body) {
    document.body.setAttribute('dir', dir);
    document.body.setAttribute('data-lang', lang);
  }
}

class LanguageManager {
  private current: AppLanguage;
  private listeners = new Set<(lang: AppLanguage, hasManualOverride: boolean) => void>();
  private globalListenersAttached = false;

  constructor() {
    this.current = resolveCurrentLanguage();
  }

  private attachGlobalListeners(): void {
    if (this.globalListenersAttached || typeof window === 'undefined') return;
    this.globalListenersAttached = true;

    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === LANGUAGE_STORAGE_KEY || ev.key === null) {
        const nav = readNavigatorLanguages();
        const storedVal = ev.key === null ? readStoredLanguage() : ev.newValue;
        const next = resolveLanguagePreference(storedVal, nav.languages, nav.language);
        this.applyWithoutPersist(next);
      }
    };

    const handleLanguageChange = () => {
      if (readStoredLanguage() === null) {
        const nav = readNavigatorLanguages();
        const next = resolveLanguagePreference(null, nav.languages, nav.language);
        this.applyWithoutPersist(next);
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('languagechange', handleLanguageChange);
  }

  private applyWithoutPersist(next: AppLanguage): void {
    this.current = next;
    applyLanguageToDocument(next);
    const manual = this.hasManualOverride();
    this.listeners.forEach((fn) => fn(next, manual));
  }

  getLanguage(): AppLanguage {
    return this.current;
  }

  hasManualOverride(): boolean {
    return readStoredLanguage() !== null;
  }

  syncFromEnvironment(): AppLanguage {
    const next = resolveCurrentLanguage();
    this.applyWithoutPersist(next);
    return next;
  }

  setLanguage(next: AppLanguage): AppLanguage {
    const resolved = normalizeStoredLanguage(next) ?? 'en';
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, resolved);
      }
    } catch {
      // Ignore storage errors in private mode
    }
    this.applyWithoutPersist(resolved);
    return resolved;
  }

  toggleLanguage(): AppLanguage {
    return this.setLanguage(getNextLanguage(this.current));
  }

  resetToSystem(): AppLanguage {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    const nav = readNavigatorLanguages();
    const resolved = resolveLanguagePreference(null, nav.languages, nav.language);
    this.applyWithoutPersist(resolved);
    return resolved;
  }

  resetForTesting(): void {
    this.globalListenersAttached = false;
    this.listeners.clear();
    this.current = resolveCurrentLanguage();
  }

  subscribe(fn: (lang: AppLanguage, hasManualOverride: boolean) => void): () => void {
    this.attachGlobalListeners();
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
}

export const languageManager = new LanguageManager();

export interface UseLanguageResult {
  language: AppLanguage;
  isArabic: boolean;
  dir: 'ltr' | 'rtl';
  hasManualOverride: boolean;
  strings: UiStrings;
  setLanguage: (next: AppLanguage) => AppLanguage;
  toggleLanguage: () => AppLanguage;
  resetToSystem: () => AppLanguage;
}

export function useLanguage(): UseLanguageResult {
  const [state, setState] = useState<{ language: AppLanguage; hasManualOverride: boolean }>(() => ({
    language: languageManager.getLanguage(),
    hasManualOverride: languageManager.hasManualOverride(),
  }));

  useEffect(() => {
    const synced = languageManager.syncFromEnvironment();
    setState({
      language: synced,
      hasManualOverride: languageManager.hasManualOverride(),
    });
    return languageManager.subscribe((next, hasManualOverride) => {
      setState({ language: next, hasManualOverride });
    });
  }, []);

  useEffect(() => {
    applyLanguageToDocument(state.language);
  }, [state.language]);

  const setLanguage = useCallback((next: AppLanguage) => {
    return languageManager.setLanguage(next);
  }, []);

  const toggleLanguage = useCallback(() => {
    return languageManager.toggleLanguage();
  }, []);

  const resetToSystem = useCallback(() => {
    return languageManager.resetToSystem();
  }, []);

  return useMemo(
    () => ({
      language: state.language,
      isArabic: state.language === 'ar',
      dir: getLanguageDirection(state.language),
      hasManualOverride: state.hasManualOverride,
      strings: getUiStrings(state.language),
      setLanguage,
      toggleLanguage,
      resetToSystem,
    }),
    [resetToSystem, setLanguage, state.hasManualOverride, state.language, toggleLanguage]
  );
}
