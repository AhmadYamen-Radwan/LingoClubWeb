import React from 'react';
import { WeeklyWord } from '../../types';
import { CefrBadge } from '../CefrBadge';
import { AmericanPronunciationControls } from '../AmericanPronunciationControls';
import { DictionaryPronunciationPractice } from '../DictionaryPronunciationPractice';

interface CurriculumWordCardProps {
  word: WeeklyWord;
  wordIpa: string;
  mastered: boolean;
  isPracticing: boolean;
  isArabic: boolean;
  onToggleMastered: () => void;
  onTogglePractice: () => void;
  onClosePractice: () => void;
}

export const CurriculumWordCard: React.FC<CurriculumWordCardProps> = ({
  word,
  wordIpa,
  mastered,
  isPracticing,
  isArabic,
  onToggleMastered,
  onTogglePractice,
  onClosePractice,
}) => {
  const term = String(word.word || word.english || '');
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  return (
    <div
      className={`card bilingual-pair curriculum-word-card ${mastered ? 'card-soft-mint' : ''}`}
      style={{ minWidth: 0, overflowWrap: 'anywhere' }}
    >
      <div className="row-between row-wrap" dir="ltr" style={{ gap: 8, alignItems: 'flex-start' }}>
        <div className="stack-xs" style={{ gap: 3, minWidth: 0, flex: '1 1 160px' }}>
          <strong className="card-title" style={{ margin: 0 }}>
            <bdi dir="ltr">{term}</bdi>
          </strong>
          <AmericanPronunciationControls
            text={term}
            phonetic={wordIpa}
            isArabic={isArabic}
            compact
          />
        </div>
        <CefrBadge level={word.cefrLevel || 'B1'} />
      </div>
      <div className="small arabic-text" style={{ fontWeight: 700 }} dir="rtl">
        {word.arabic}
      </div>
      {word.storyLine || word.exampleSentence ? (
        <div className="xs muted ltr-text" dir="ltr" style={{ flex: 1 }}>
          {word.storyLine || word.exampleSentence}
        </div>
      ) : null}
      {isPracticing ? (
        <div style={{ marginTop: 4 }}>
          <DictionaryPronunciationPractice
            word={term}
            isArabic={isArabic}
            onClose={onClosePractice}
          />
        </div>
      ) : null}
      <div
        className="row-between row-wrap curriculum-word-actions"
        style={{ gap: 8, paddingTop: 6, marginTop: 'auto' }}
      >
        <button
          type="button"
          aria-pressed={mastered}
          className={`chip ${mastered ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={onToggleMastered}
        >
          {mastered ? tr('✓ Mastered', '✓ متقَنة') : tr('Master', 'إتقان')}
        </button>
        <button
          type="button"
          aria-pressed={isPracticing}
          data-testid={`curriculum-practice-${word.id}`}
          className={`chip ${isPracticing ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={onTogglePractice}
        >
          {isPracticing ? tr('✕ Close', '✕ إغلاق') : tr('🎤 Say it', '🎤 انطقها')}
        </button>
      </div>
    </div>
  );
};
