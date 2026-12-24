import React from 'react';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { ttsSpeaker } from '../../services/speechMedia';

export interface ArcadeDetectiveStageProps {
  detectiveTarget: string;
  detectiveMeaning: string;
  detectiveClue: string;
  detectiveGuessed: string[];
  detectiveWrong: number;
  detectiveLives: number;
  detectiveHintUsed: boolean;
  detectivePool: string[];
  isArabicMode: boolean;
  isArabic: boolean;
  onHint: () => void;
  onPickLetter: (ch: string, chars: string[]) => void;
}

export const ArcadeDetectiveStage: React.FC<ArcadeDetectiveStageProps> = ({
  detectiveTarget,
  detectiveMeaning,
  detectiveClue,
  detectiveGuessed,
  detectiveWrong,
  detectiveLives,
  detectiveHintUsed,
  detectivePool,
  isArabicMode,
  isArabic,
  onHint,
  onPickLetter,
}) => {
  const chars = Array.from(detectiveTarget);
  const allFound = chars.length > 0 && chars.every((c) => detectiveGuessed.includes(c));
  const lost = detectiveWrong >= detectiveLives;

  return (
    <div className="stack-md stage-enter">
      <div className="row-between">
        <span className="badge-pill card-soft-secondary mono">
          {isArabic
            ? `المحاولات: ${Math.max(0, detectiveLives - detectiveWrong)}/${detectiveLives}`
            : `Lives: ${Math.max(0, detectiveLives - detectiveWrong)}/${detectiveLives}`}
        </span>
        <div className="row">
          {!isArabicMode ? (
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'استمع إلى الكلمة' : 'Hear target word'}
              onClick={() => ttsSpeaker.speak(detectiveTarget)}
            >
              🔊
            </button>
          ) : null}
          <button
            type="button"
            className="chip"
            disabled={detectiveHintUsed || allFound || lost}
            onClick={onHint}
          >
            {isArabic ? '💡 تلميح' : '💡 Hint'}
          </button>
        </div>
      </div>

      <div className="card card-soft-primary bilingual-pair">
        <span className="xs muted">{isArabic ? 'التلميح' : 'CLUE'}</span>
        <div className="bilingual-split">
          <span
            dir={resolveTextDirection(detectiveMeaning)}
            className={`card-title ${hasArabicChars(detectiveMeaning) ? 'arabic-text' : 'ltr-text'}`}
            style={{ margin: 0 }}
          >
            {detectiveMeaning}
          </span>
          {detectiveClue ? (
            <span
              dir={resolveTextDirection(detectiveClue)}
              className={`small muted ${hasArabicChars(detectiveClue) ? 'arabic-text' : 'ltr-text'}`}
            >
              {detectiveClue}
            </span>
          ) : null}
        </div>
      </div>

      <div className="row row-wrap" style={{ justifyContent: 'center', gap: 8 }} dir={isArabicMode ? 'rtl' : 'ltr'}>
        {chars.map((ch, idx) => {
          const shown = detectiveGuessed.includes(ch) || lost;
          return (
            <div
              key={idx}
              className={`vault-cell ${shown ? (allFound ? 'hit' : 'filled') : ''}`}
              style={{ width: 42, height: 48 }}
            >
              {shown ? ch : ''}
            </div>
          );
        })}
      </div>

      <div className="alpha-pad" dir={isArabicMode ? 'rtl' : 'ltr'}>
        {detectivePool.map((ch) => {
          const picked = detectiveGuessed.includes(ch);
          const hit = picked && detectiveTarget.includes(ch);
          const miss = picked && !detectiveTarget.includes(ch);
          return (
            <button
              key={ch}
              type="button"
              disabled={picked || allFound || lost}
              className={`alpha-key ${hit ? 'hit' : miss ? 'miss' : ''}`}
              onClick={() => onPickLetter(ch, chars)}
            >
              {ch}
            </button>
          );
        })}
      </div>
    </div>
  );
};
