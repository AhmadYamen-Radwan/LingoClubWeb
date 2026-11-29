export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'lingoclub_v1_theme';

export const THEME_META_COLORS: Record<ThemeMode, string> = {
  light: '#FAF8F5',
  dark: '#11111C',
};

export function normalizeStoredTheme(raw: string | null | undefined): ThemeMode | null {
  if (raw === 'light' || raw === 'dark') return raw;
  return null;
}

export function resolveThemePreference(
  storedRaw: string | null | undefined,
  systemPrefersDark: boolean
): ThemeMode {
  const stored = normalizeStoredTheme(storedRaw);
  if (stored) return stored;
  return systemPrefersDark ? 'dark' : 'light';
}

export function getNextTheme(current: ThemeMode): ThemeMode {
  return current === 'dark' ? 'light' : 'dark';
}
