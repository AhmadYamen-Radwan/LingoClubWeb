import React from 'react';
import { useLanguage } from '../hooks/useLanguage';
import { soundEngine } from '../hooks/useSoundEffects';

interface LanguageToggleProps {
  variant?: 'compact' | 'pill' | 'intro';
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
  const { language, isArabic, hasManualOverride, strings, setLanguage, toggleLanguage } =
    useLanguage();

  const handleToggle = () => {
    soundEngine.playClick();
    toggleLanguage();
  };

  if (variant === 'intro') {
    return (
      <div
        className="intro-lang-switcher"
        role="group"
        aria-label={strings.language.introPrompt}
        data-testid={testId}
        data-lang-current={language}
      >
        <button
          type="button"
          aria-pressed={!isArabic}
          className={`intro-lang-btn ${!isArabic ? 'is-active' : ''}`}
          data-testid={`${testId}-en`}
          onClick={() => {
            if (isArabic) {
              soundEngine.playClick();
              setLanguage('en');
            }
          }}
        >
          <GlobeIcon />
          <span>English</span>
        </button>
        <button
          type="button"
          aria-pressed={isArabic}
          className={`intro-lang-btn arabic-text ${isArabic ? 'is-active' : ''}`}
          data-testid={`${testId}-ar`}
          onClick={() => {
            if (!isArabic) {
              soundEngine.playClick();
              setLanguage('ar');
            }
          }}
        >
          <span>العربية</span>
        </button>
      </div>
    );
  }

  if (variant === 'pill') {
    return (
      <button
        type="button"
        aria-pressed={isArabic}
        aria-label={strings.language.buildAriaLabel(language, hasManualOverride)}
        title={strings.language.buildTooltip(language)}
        data-testid={testId}
        data-lang-current={language}
        className={`switch-btn lang-pill-switch ${isArabic ? 'is-on' : ''}`}
        onClick={handleToggle}
      >
        <GlobeIcon />
        <span className={isArabic ? 'arabic-text' : ''}>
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
