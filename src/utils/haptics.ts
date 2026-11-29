export const HAPTIC_STORAGE_KEY = 'lingoclub_v1_haptics';

export type HapticPatternName = 'tap' | 'soft' | 'toggle' | 'buzzer' | 'success' | 'error';

export const HAPTIC_PATTERNS: Record<HapticPatternName, number | number[]> = {
  tap: 12,
  soft: 8,
  toggle: 14,
  buzzer: 28,
  success: [14, 28, 20],
  error: [22, 30, 22],
};

export interface HapticElementLike {
  tagName?: string;
  disabled?: boolean;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
  classList?: { contains: (cls: string) => boolean };
  closest?: (selector: string) => HapticElementLike | null;
}

export interface HapticWindowLike {
  matchMedia?: (query: string) => { matches: boolean };
}

export interface HapticNavigatorLike {
  vibrate?: (pattern: number | number[]) => boolean;
  maxTouchPoints?: number;
  userAgent?: string;
}

const INTERACTIVE_BUTTON_SELECTOR = [
  'button',
  '[role="button"]',
  '.btn',
  '.btn-icon',
  '.chip',
  '.switch-btn',
  '.rail-btn',
  '.bnav-btn',
  '.sfx-toggle-btn',
  '.theme-toggle-switch',
  '.option-tile',
].join(', ');

const MOBILE_UA_REGEX = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;

export function normalizeStoredHaptics(raw: string | null | undefined): boolean {
  if (raw === '0' || raw === 'false') return false;
  return true;
}

export function isVibrationSupported(
  nav: HapticNavigatorLike | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): boolean {
  return Boolean(nav && typeof nav.vibrate === 'function');
}

export function isMobileTouchDevice(
  win: HapticWindowLike | undefined = typeof window !== 'undefined' ? window : undefined,
  nav: HapticNavigatorLike | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): boolean {
  if (!win && !nav) return false;
  try {
    if (win?.matchMedia?.('(pointer: coarse)').matches) {
      return true;
    }
    if (
      win?.matchMedia?.('(hover: none)').matches &&
      Number(nav?.maxTouchPoints || 0) > 0
    ) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors
  }
  if (nav?.userAgent && MOBILE_UA_REGEX.test(nav.userAgent)) {
    return true;
  }
  return false;
}

export function isElementDisabled(el: HapticElementLike | null | undefined): boolean {
  if (!el) return true;
  if (el.disabled === true) return true;
  if (el.getAttribute?.('aria-disabled') === 'true') return true;
  if (el.hasAttribute?.('disabled')) return true;
  return false;
}

export function findInteractiveButtonTarget(target: unknown): HapticElementLike | null {
  if (!target || typeof target !== 'object') return null;
  const candidate = target as HapticElementLike;
  if (typeof candidate.closest !== 'function') return null;

  const buttonEl = candidate.closest(INTERACTIVE_BUTTON_SELECTOR);
  if (!buttonEl) return null;

  if (buttonEl.closest?.('[data-no-haptic]')) return null;
  if (isElementDisabled(buttonEl)) return null;

  return buttonEl;
}

export function resolveHapticPatternForElement(
  el: HapticElementLike | null | undefined
): HapticPatternName {
  if (!el) return 'tap';
  const explicit = el.getAttribute?.('data-haptic');
  if (explicit && explicit in HAPTIC_PATTERNS) {
    return explicit as HapticPatternName;
  }
  if (el.classList?.contains('buzzer-pad')) {
    return 'buzzer';
  }
  if (
    el.hasAttribute?.('aria-pressed') ||
    el.classList?.contains('switch-btn') ||
    el.classList?.contains('theme-toggle-switch')
  ) {
    return 'toggle';
  }
  return 'tap';
}

export function triggerDeviceVibration(
  pattern: HapticPatternName | number | number[] = 'tap',
  options: {
    enabled?: boolean;
    win?: HapticWindowLike;
    nav?: HapticNavigatorLike;
    forceMobileCheck?: boolean;
  } = {}
): boolean {
  const {
    enabled = true,
    win = typeof window !== 'undefined' ? window : undefined,
    nav = typeof navigator !== 'undefined' ? navigator : undefined,
    forceMobileCheck = true,
  } = options;

  if (!enabled) return false;
  if (!isVibrationSupported(nav)) return false;
  if (forceMobileCheck && !isMobileTouchDevice(win, nav)) return false;

  const resolved = typeof pattern === 'string' ? HAPTIC_PATTERNS[pattern] : pattern;
  try {
    nav!.vibrate!(resolved);
    return true;
  } catch {
    return false;
  }
}
