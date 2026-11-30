import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { UiLanguage } from '../utils/i18n';

interface LanguageToggleProps {
  testId?: string;
  announceChanges?: boolean;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({
  testId = 'language-toggle',
  announceChanges = true,
}) => {
  const { uiLanguage, toggleUiLanguage } = useApp();
  const isArabic = uiLanguage === 'ar';
  const [announcement, setAnnouncement] = useState('');
  const prevLangRef = useRef<UiLanguage>(uiLanguage);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevLangRef.current = uiLanguage;
      return;
    }
    if (announceChanges && prevLangRef.current !== uiLanguage) {
      prevLangRef.current = uiLanguage;
      setAnnouncement(
        uiLanguage === 'ar'
          ? 'تم تحويل الواجهة للعربي السوري.'
          : 'Interface language switched to English.'
      );
    } else {
      prevLangRef.current = uiLanguage;
    }
  }, [announceChanges, uiLanguage]);

  const descriptiveLabel = isArabic
    ? 'لغة الواجهة: عربي سوري. كبوس لتتحوّل للإنجليزي'
    : 'Interface language: English. Click to switch to Syrian Arabic';

  const tooltipLabel = isArabic
    ? 'التبديل للإنجليزي (English)'
    : 'التبديل للعربي السوري (Syrian Arabic)';

  return (
    <>
      <button
        type="button"
        className={`lang-toggle-btn ${isArabic ? 'is-arabic' : 'is-english'}`}
        data-testid={testId}
        aria-label={descriptiveLabel}
        aria-pressed={isArabic}
        title={tooltipLabel}
        onClick={toggleUiLanguage}
      >
        <span aria-hidden="true">{isArabic ? '🇸🇾' : '🌐'}</span>
        <span className="lang-toggle-label">
          {isArabic ? 'سوري' : 'عربي'}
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
