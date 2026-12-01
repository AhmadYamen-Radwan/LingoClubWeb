import React from 'react';
import { useLanguage } from '../hooks/useLanguage';
import { soundEngine } from '../hooks/useSoundEffects';

interface LanguageToggleProps {
  variant?: 'compact' | 'pill';
  testId?: string;
}

const GlobeIcon: React.FC = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
    <path d="M2 12h20" />
  </svg>
);

export const LanguageToggle: React.FC<LanguageToggleProps> = ({
  variant = 'compact',
  testId = 'language-toggle',
}) => {
  const { language, isArabic, hasManualOverride, strings, toggleLanguage } = useLanguage();

  const handleToggle = () => {
    soundEngine.playClick();
    toggleLanguage();
  };

  if (variant === 'pill') {
    return (
      <button
        type="button"
        aria-pressed={isArabic}
        aria-label={strings.language.buildAriaLabel(language, hasManualOverride)}
        title={strings.language.buildTooltip(language)}
        data-testid={testId}
        data-lang-current={language}
        className={`switch-btn lang-pill-switch ${isArabic ? 'is-on arabic-text' : ''}`}
        onClick={handleToggle}
      >
        <GlobeIcon />
        <span>
          {isArabic ? strings.language.pillArabicActive : strings.language.pillEnglishActive}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={isArabic}
      aria-label={strings.language.buildAriaLabel(language, hasManualOverride)}
      title={strings.language.buildTooltip(language)}
      data-testid={testId}
      data-lang-current={language}
      className={`lang-toggle-btn ${isArabic ? 'is-arabic' : 'is-english'}`}
      onClick={handleToggle}
    >
      <GlobeIcon />
      <span className={`lang-toggle-code ${!isArabic ? 'arabic-text' : 'mono'}`}>
        {strings.language.shortToggleLabel}
      </span>
    </button>
  );
};
