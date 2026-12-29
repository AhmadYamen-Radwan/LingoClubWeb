import React, { useEffect, useRef, useState } from 'react';
import type { TargetWordValidation } from '../../utils/speakingCompetition';
import { ttsSpeaker } from '../../services/speechMedia';

export interface SpeakingTargetWordGridProps {
  words: string[];
  selectedWords: string[];
  validationByWord?: Map<string, TargetWordValidation>;
  isArabic: boolean;
  onToggleWord: (word: string) => void;
  testId?: string;
  showValidation?: boolean;
}

export const SpeakingTargetWordGrid: React.FC<SpeakingTargetWordGridProps> = ({
  words,
  selectedWords,
  validationByWord,
  isArabic,
  onToggleWord,
  testId,
  showValidation = true,
}) => {
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleSpeak = (word: string, mode: 'normal' | 'slow') => {
    const key = `${word}:${mode}`;
    setSpeakingKey(key);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    const rate = mode === 'slow' ? 0.72 : 0.95;
    ttsSpeaker.speak(word, { lang: 'en-US', rate });
    timerRef.current = window.setTimeout(() => {
      setSpeakingKey((prev) => (prev === key ? null : prev));
    }, mode === 'slow' ? 1450 : 980);
  };

  return (
    <div className="target-word-grid" dir="ltr" data-testid={testId}>
      {words.map((w, idx) => {
        const isSelected = selectedWords.includes(w);
        const validation = showValidation ? validationByWord?.get(w) : undefined;
        const status = isSelected && validation ? validation.status : null;
        const statusClass = status ? `status-${status}` : '';
        const isNormalSpeaking = speakingKey === `${w}:normal`;
        const isSlowSpeaking = speakingKey === `${w}:slow`;

        return (
          <div
            key={w}
            className={`target-word-item ${isSelected ? 'is-selected' : 'is-muted'} ${statusClass}`}
            style={{ animationDelay: `${Math.min(idx, 8) * 28}ms` }}
            data-testid={`target-word-${w}`}
          >
            <button
              type="button"
              className="target-word-toggle"
              aria-pressed={isSelected}
              onClick={() => onToggleWord(w)}
            >
              <span className="target-word-icon" aria-hidden="true">
                {!isSelected
                  ? '+'
                  : status === 'MATCHED'
                  ? '✓'
                  : status === 'CLOSE'
                  ? '~'
                  : '○'}
              </span>
              <span>{w}</span>
              {isSelected && status === 'MATCHED' && validation ? (
                <span className="xs mono tabular-nums target-word-pct" dir="ltr">
                  {validation.similarityPct}%
                </span>
              ) : isSelected && status === 'CLOSE' && validation?.heardAs ? (
                <span className="xs muted target-word-heard" dir="ltr">
                  ({validation.heardAs})
                </span>
              ) : null}
            </button>
            <button
              type="button"
              className={`target-word-tts ${isNormalSpeaking ? 'is-speaking' : ''}`}
              aria-label={isArabic ? `نطق ${w}` : `Pronounce ${w}`}
              onClick={() => handleSpeak(w, 'normal')}
            >
              🔊
            </button>
            <button
              type="button"
              className={`target-word-replay-slow ${isSlowSpeaking ? 'is-speaking' : ''}`}
              aria-label={isArabic ? `نطق ${w} ببطء` : `Pronounce ${w} slowly`}
              onClick={() => handleSpeak(w, 'slow')}
            >
              <span aria-hidden="true">🐢</span> <span dir="ltr">0.72×</span>
            </button>
          </div>
        );
      })}
    </div>
  );
};
