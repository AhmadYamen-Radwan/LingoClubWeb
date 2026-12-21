import React from 'react';
import { ttsSpeaker } from '../services/speechMedia';
import { formatAmericanIpa } from '../utils/dictionaryCategories';

interface AmericanPronunciationControlsProps {
  text: string;
  phonetic?: string;
  isArabic?: boolean;
  showIpa?: boolean;
  compact?: boolean;
  onPlay?: (rate: number) => void;
  className?: string;
}

export const AmericanPronunciationControls: React.FC<AmericanPronunciationControlsProps> = ({
  text,
  phonetic,
  isArabic = false,
  showIpa = true,
  compact = false,
  onPlay,
  className = '',
}) => {
  const ipa = showIpa ? formatAmericanIpa(phonetic) : '';

  const play = (rate: number) => {
    if (onPlay) {
      onPlay(rate);
      return;
    }
    ttsSpeaker.speak(text, { lang: 'en-US', rate });
  };

  const btnSize = compact ? 30 : 32;

  return (
    <div
      className={`row ${className}`.trim()}
      dir="ltr"
      style={{ gap: 5, alignItems: 'center', flexWrap: 'wrap' }}
    >
      {ipa ? (
        <span
          className="xs muted ltr-text"
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, monospace',
            whiteSpace: 'nowrap',
          }}
        >
          US {ipa}
        </span>
      ) : null}
      <button
        type="button"
        className="btn-icon"
        style={{
          width: btnSize,
          height: btnSize,
          minWidth: btnSize,
          minHeight: btnSize,
          padding: 0,
          fontSize: compact ? '0.84rem' : '0.9rem',
          flexShrink: 0,
        }}
        aria-label={isArabic ? `نطق أمريكي بطيء: ${text}` : `Slow US pronunciation for ${text}`}
        title={isArabic ? 'نطق أمريكي بطيء (0.72x)' : 'Slow US (0.72x)'}
        onClick={(e) => {
          e.stopPropagation();
          play(0.72);
        }}
      >
        🐢
      </button>
      <button
        type="button"
        className="btn-icon"
        style={{
          width: btnSize,
          height: btnSize,
          minWidth: btnSize,
          minHeight: btnSize,
          padding: 0,
          fontSize: compact ? '0.88rem' : '0.94rem',
          flexShrink: 0,
        }}
        aria-label={isArabic ? `نطق أمريكي: ${text}` : `US pronunciation for ${text}`}
        title={isArabic ? 'نطق أمريكي (1.0x)' : 'US pronunciation (1.0x)'}
        onClick={(e) => {
          e.stopPropagation();
          play(1.0);
        }}
      >
        🔊
      </button>
    </div>
  );
};
