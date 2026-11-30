import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UI_LANGUAGE_STORAGE_KEY,
  UiLanguage,
  getNextUiLanguage,
  normalizeStoredUiLanguage,
  resolveInitialUiLanguage,
} from '../utils/i18n';

export function applyUiLanguageToDocument(lang: UiLanguage): void {
  if (typeof document === 'undefined') return;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const htmlLang = lang === 'ar' ? 'ar' : 'en';
  const root = document.documentElement;
  if (root) {
    root.setAttribute('lang', htmlLang);
    root.setAttribute('dir', dir);
    root.setAttribute('data-lang', lang);
    root.classList.toggle('lang-ar', lang === 'ar');
  }
  if (document.body) {
    document.body.setAttribute('dir', dir);
    document.body.setAttribute('data-lang', lang);
  }
}

function readStoredUiLanguage(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(UI_LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredUiLanguage(lang: UiLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

class UiLanguageManager {
  private current: UiLanguage;
  private listeners = new Set<(lang: UiLanguage) => void>();
  private storageListenerAttached = false;

  constructor() {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const resolved = resolveInitialUiLanguage(search, readStoredUiLanguage());
    this.current = resolved;
    // If ?lang= query explicitly selected a language, persist it
    if (search) {
      try {
        const fromQuery = normalizeStoredUiLanguage(new URLSearchParams(search).get('lang'));
        if (fromQuery) writeStoredUiLanguage(fromQuery);
      } catch {
        // Ignore query parsing error
      }
    }
  }

  private attachStorageListener(): void {
    if (this.storageListenerAttached || typeof window === 'undefined') return;
    this.storageListenerAttached = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key === UI_LANGUAGE_STORAGE_KEY || ev.key === null) {
        const next = normalizeStoredUiLanguage(ev.key === null ? readStoredUiLanguage() : ev.newValue) ?? 'en';
        if (next !== this.current) {
          this.current = next;
          applyUiLanguageToDocument(next);
          this.listeners.forEach((fn) => fn(next));
        }
      }
    });
  }

  getLanguage(): UiLanguage {
    return this.current;
  }

  syncFromEnvironment(): UiLanguage {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const next = resolveInitialUiLanguage(search, readStoredUiLanguage());
    this.current = next;
    applyUiLanguageToDocument(next);
    return next;
  }

  setLanguage(next: UiLanguage): UiLanguage {
    const clean = normalizeStoredUiLanguage(next) ?? 'en';
    this.current = clean;
    writeStoredUiLanguage(clean);
    applyUiLanguageToDocument(clean);
    this.listeners.forEach((fn) => fn(clean));
    return clean;
  }

  toggleLanguage(): UiLanguage {
    return this.setLanguage(getNextUiLanguage(this.current));
  }

  subscribe(fn: (lang: UiLanguage) => void): () => void {
    this.attachStorageListener();
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  resetForTesting(): void {
    this.storageListenerAttached = false;
    this.listeners.clear();
    this.current = resolveInitialUiLanguage('', readStoredUiLanguage());
  }
}

export const uiLanguageManager = new UiLanguageManager();

export interface UseUiLanguageResult {
  uiLanguage: UiLanguage;
  isArabic: boolean;
  tr: (en: string, arSy: string) => string;
  setUiLanguage: (lang: UiLanguage) => UiLanguage;
  toggleUiLanguage: () => UiLanguage;
}

export function useUiLanguage(): UseUiLanguageResult {
  const [uiLanguage, setLangState] = useState<UiLanguage>(() => uiLanguageManager.getLanguage());

  useEffect(() => {
    const synced = uiLanguageManager.syncFromEnvironment();
    setLangState(synced);
    return uiLanguageManager.subscribe((next) => {
      setLangState(next);
    });
  }, []);

  useEffect(() => {
    applyUiLanguageToDocument(uiLanguage);
  }, [uiLanguage]);

  const setUiLanguage = useCallback((lang: UiLanguage) => {
    return uiLanguageManager.setLanguage(lang);
  }, []);

  const toggleUiLanguage = useCallback(() => {
    return uiLanguageManager.toggleLanguage();
  }, []);

  const tr = useCallback(
    (en: string, arSy: string) => (uiLanguage === 'ar' ? arSy : en),
    [uiLanguage]
  );

  return useMemo(
    () => ({
      uiLanguage,
      isArabic: uiLanguage === 'ar',
      tr,
      setUiLanguage,
      toggleUiLanguage,
    }),
    [setUiLanguage, toggleUiLanguage, tr, uiLanguage]
  );
}
