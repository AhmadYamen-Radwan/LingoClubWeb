import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  HAPTIC_STORAGE_KEY,
  HapticPatternName,
  findInteractiveButtonTarget,
  isMobileTouchDevice,
  isVibrationSupported,
  normalizeStoredHaptics,
  resolveHapticPatternForElement,
  triggerDeviceVibration,
} from '../utils/haptics';

class HapticsManager {
  private enabled: boolean;
  private listeners = new Set<(enabled: boolean) => void>();
  private globalListenersAttached = false;
  private lastTapAtMs = 0;

  constructor() {
    this.enabled = this.readStoredPreference();
  }

  private readStoredPreference(): boolean {
    try {
      if (typeof localStorage === 'undefined') return true;
      return normalizeStoredHaptics(localStorage.getItem(HAPTIC_STORAGE_KEY));
    } catch {
      return true;
    }
  }

  private persistPreference(next: boolean): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(HAPTIC_STORAGE_KEY, next ? '1' : '0');
      }
    } catch {
      // Ignore storage quota or private mode issues
    }
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn(this.enabled));
  }

  private handleDocumentClick = (ev: MouseEvent): void => {
    if (!this.enabled) return;
    const buttonEl = findInteractiveButtonTarget(ev.target);
    if (!buttonEl) return;

    const patternName = resolveHapticPatternForElement(buttonEl);
    const now = Date.now();
    if (
      (patternName === 'tap' || patternName === 'soft' || patternName === 'toggle') &&
      now - this.lastTapAtMs < 24
    ) {
      return;
    }
    const fired = this.trigger(patternName);
    if (fired) {
      this.lastTapAtMs = now;
    }
  };

  private handleStorage = (ev: StorageEvent): void => {
    if (ev.key === HAPTIC_STORAGE_KEY || ev.key === null) {
      const next = normalizeStoredHaptics(
        ev.key === null ? (typeof localStorage !== 'undefined' ? localStorage.getItem(HAPTIC_STORAGE_KEY) : null) : ev.newValue
      );
      if (next !== this.enabled) {
        this.enabled = next;
        this.notify();
      }
    }
  };

  attachGlobalListeners(): void {
    if (this.globalListenersAttached) return;
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    this.globalListenersAttached = true;
    document.addEventListener('click', this.handleDocumentClick, { capture: true, passive: true });
    window.addEventListener('storage', this.handleStorage);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isSupported(): boolean {
    return isVibrationSupported();
  }

  isMobileDevice(): boolean {
    return isMobileTouchDevice();
  }

  setEnabled(next: boolean): boolean {
    const normalized = Boolean(next);
    this.enabled = normalized;
    this.persistPreference(normalized);
    this.notify();
    if (normalized) {
      this.trigger('toggle');
    }
    return this.enabled;
  }

  toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  trigger(pattern: HapticPatternName | number | number[] = 'tap'): boolean {
    return triggerDeviceVibration(pattern, { enabled: this.enabled });
  }

  subscribe(fn: (enabled: boolean) => void): () => void {
    this.attachGlobalListeners();
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  resetForTesting(): void {
    if (this.globalListenersAttached && typeof document !== 'undefined' && typeof window !== 'undefined') {
      document.removeEventListener('click', this.handleDocumentClick, { capture: true });
      window.removeEventListener('storage', this.handleStorage);
    }
    this.globalListenersAttached = false;
    this.listeners.clear();
    this.lastTapAtMs = 0;
    this.enabled = this.readStoredPreference();
  }
}

export const hapticsManager = new HapticsManager();

export interface UseHapticsResult {
  enabled: boolean;
  supported: boolean;
  isMobileDevice: boolean;
  setEnabled: (next: boolean) => boolean;
  toggle: () => boolean;
  trigger: (pattern?: HapticPatternName | number | number[]) => boolean;
}

export function useHaptics(): UseHapticsResult {
  const [enabled, setEnabledState] = useState<boolean>(() => hapticsManager.isEnabled());

  useEffect(() => {
    hapticsManager.attachGlobalListeners();
    setEnabledState(hapticsManager.isEnabled());
    return hapticsManager.subscribe((next) => {
      setEnabledState(next);
    });
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    return hapticsManager.setEnabled(next);
  }, []);

  const toggle = useCallback(() => {
    return hapticsManager.toggle();
  }, []);

  const trigger = useCallback((pattern: HapticPatternName | number | number[] = 'tap') => {
    return hapticsManager.trigger(pattern);
  }, []);

  return useMemo(
    () => ({
      enabled,
      supported: hapticsManager.isSupported(),
      isMobileDevice: hapticsManager.isMobileDevice(),
      setEnabled,
      toggle,
      trigger,
    }),
    [enabled, setEnabled, toggle, trigger]
  );
}
