import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../hooks/useTheme';
import { useUiLanguage } from '../hooks/useUiLanguage';
import { soundEngine } from '../hooks/useSoundEffects';
import { ThemeMode } from '../utils/theme';

interface ThemeToggleProps {
  theme?: ThemeMode;
  onToggle?: () => void;
  variant?: 'compact' | 'pill';
  testId?: string;
  announceChanges?: boolean;
}

const SunIcon: React.FC = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2" />
    <path d="M12 20v2" />
    <path d="m4.93 4.93 1.41 1.41" />
    <path d="m17.66 17.66 1.41 1.41" />
    <path d="M2 12h2" />
    <path d="M20 12h2" />
    <path d="m6.34 17.66-1.41 1.41" />
    <path d="m19.07 4.93-1.41 1.41" />
  </svg>
);

const MoonIcon: React.FC = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
  </svg>
);

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  theme: themeProp,
  onToggle,
  variant = 'compact',
  testId = 'theme-toggle',
  announceChanges = true,
}) => {
  const { theme: activeTheme, hasManualOverride, toggleTheme } = useTheme();
  const { isArabic } = useUiLanguage();
  const theme = themeProp ?? activeTheme;
  const isDark = theme === 'dark';
  const [announcement, setAnnouncement] = useState('');
  const prevThemeRef = useRef<ThemeMode>(theme);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevThemeRef.current = theme;
      return;
    }
    if (announceChanges && prevThemeRef.current !== theme) {
      prevThemeRef.current = theme;
      setAnnouncement(
        theme === 'dark'
          ? isArabic
            ? 'تفعّل الوضع الداكن.'
            : 'Dark mode enabled.'
          : isArabic
          ? 'تفعّل الوضع الفاتح.'
          : 'Light mode enabled.'
      );
    } else {
      prevThemeRef.current = theme;
    }
  }, [announceChanges, isArabic, theme]);

  const targetMode = isDark ? 'light' : 'dark';
  const sourceDesc = hasManualOverride ? 'saved preference' : 'following system';
  const descriptiveLabel = isArabic
    ? `تبديل مظهر التطبيق: هلق ${isDark ? 'داكن' : 'فاتح'}. كبوس لتتحوّل للوضع ${isDark ? 'الفاتح' : 'الداكن'}.`
    : `Toggle color theme: currently ${theme} mode (${sourceDesc}). Switch to ${targetMode} mode.`;
  const tooltipLabel = isArabic
    ? `تحويل للوضع ${isDark ? 'الفاتح' : 'الداكن'} (Alt+Shift+T)`
    : `Switch to ${targetMode} mode (Alt+Shift+T)`;

  const handleToggle = () => {
    if (onToggle) {
      onToggle();
      return;
    }
    soundEngine.playClick();
    toggleTheme();
  };

  if (variant === 'pill') {
    return (
      <>
        <button
          type="button"
          aria-pressed={isDark}
          aria-label={descriptiveLabel}
          title={tooltipLabel}
          data-testid={testId}
          className={`switch-btn theme-pill-switch ${isDark ? 'is-on' : ''}`}
          onClick={handleToggle}
        >
          <span className="theme-switch-track" aria-hidden="true">
            <span className="theme-switch-thumb">
              {isDark ? <MoonIcon /> : <SunIcon />}
            </span>
          </span>
          <span>
            {isArabic
              ? isDark
                ? 'الوضع الداكن: شغّال'
                : 'الوضع الفاتح: شغّال'
              : isDark
              ? 'Dark Mode: ON'
              : 'Light Mode: ON'}
          </span>
        </button>
        {announceChanges ? (
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            {announcement}
          </span>
        ) : null}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-pressed={isDark}
        aria-label={descriptiveLabel}
        title={tooltipLabel}
        data-testid={testId}
        className={`theme-toggle-switch ${isDark ? 'is-dark' : 'is-light'}`}
        onClick={handleToggle}
      >
        <span className="theme-switch-track" aria-hidden="true">
          <span className="theme-switch-icon-left">
            <SunIcon />
          </span>
          <span className="theme-switch-icon-right">
            <MoonIcon />
          </span>
          <span className="theme-switch-thumb">
            {isDark ? <MoonIcon /> : <SunIcon />}
          </span>
        </span>
        <span className="theme-toggle-label">
          {isArabic ? (isDark ? 'داكن' : 'فاتح') : isDark ? 'Dark' : 'Light'}
        </span>
      </button>
      {announceChanges ? (
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </span>
      ) : null}
    </>
  );
};
