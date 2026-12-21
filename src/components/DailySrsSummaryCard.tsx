import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { FLASHCARD_DECKS } from '../data/curatedContent';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import {
  buildUnifiedSrsQueue,
  computeDailySrsSummary,
  formatSrsInterval,
  SMART_DUE_QUEUE_ID,
} from '../utils/srsFlashcards';

interface DailySrsSummaryCardProps {
  compact?: boolean;
  onStartReview?: () => void;
}

/**
 * Compact daily spaced-repetition summary displaying words due now, overdue,
 * reviewed today, and queued from learned weekly words & mistakes.
 */
export const DailySrsSummaryCard: React.FC<DailySrsSummaryCardProps> = ({
  compact = false,
  onStartReview,
}) => {
  const {
    customDecks,
    weeklyProgress,
    cardMasteryMap,
    mistakes,
    navigate,
    language,
    isArabic,
  } = useApp();

  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const summary = useMemo(() => {
    const nowMs = Date.now();
    const queue = buildUnifiedSrsQueue({
      decks: [...customDecks, ...FLASHCARD_DECKS],
      weeklyProgress,
      weekCurriculum: WEEKLY_CURRICULUM,
      masteryMap: cardMasteryMap,
      mistakes,
      scope: SMART_DUE_QUEUE_ID,
      onlyDue: false,
      nowMs,
      lang: language,
    });
    return {
      data: computeDailySrsSummary(queue, nowMs),
      nowMs,
    };
  }, [cardMasteryMap, customDecks, language, mistakes, weeklyProgress]);

  const { data, nowMs } = summary;
  const nextLabel =
    data.nextReviewAtMs !== null
      ? formatSrsInterval(data.nextReviewAtMs - nowMs, language)
      : null;

  const hasDue = data.totalDueNow > 0;

  return (
    <section
      className={`card ${hasDue ? 'card-soft-amber' : 'card-soft-mint'} srs-daily-summary-card stack-sm`}
      data-testid="daily-srs-summary-card"
      aria-label={tr('Daily spaced-repetition summary', 'ملخص التكرار المتباعد اليومي')}
    >
      <div className="row-between row-wrap" style={{ gap: 10 }}>
        <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: '1 1 200px' }}>
          <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
            <span className="badge-pill card-soft-primary">
              {tr('Daily SRS', 'مراجعة اليوم')}
            </span>
            <h2
              className={`card-title ${isArabic ? 'arabic-text' : ''}`}
              style={{
                margin: 0,
                fontSize: compact ? '0.96rem' : '1.02rem',
                overflowWrap: 'anywhere',
              }}
            >
              {hasDue
                ? tr(
                    `${data.totalDueNow} words due today`,
                    `${data.totalDueNow} كلمة مستحقّة للمراجعة اليوم`
                  )
                : tr('All caught up for today!', 'أنجزت جميع مراجعات اليوم!')}
            </h2>
          </div>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {hasDue
              ? data.overdueCount > 0
                ? tr(
                    `Includes ${data.overdueCount} overdue review${data.overdueCount === 1 ? '' : 's'} · ${data.reviewedTodayCount} reviewed today`,
                    `تشمل ${data.overdueCount} متأخرة · راجعت ${data.reviewedTodayCount} اليوم`
                  )
                : tr(
                    `${data.reviewedTodayCount} reviewed today · ${data.masteredCount} mastered`,
                    `راجعت ${data.reviewedTodayCount} اليوم · ${data.masteredCount} متقَنة`
                  )
              : nextLabel
                ? tr(
                    `${data.reviewedTodayCount} reviewed today · Next card due in ${nextLabel}`,
                    `راجعت ${data.reviewedTodayCount} اليوم · البطاقة التالية خلال ${nextLabel}`
                  )
                : tr(
                    `${data.reviewedTodayCount} reviewed today`,
                    `راجعت ${data.reviewedTodayCount} اليوم`
                  )}
          </span>
        </div>

        <button
          type="button"
          data-testid="daily-srs-review-btn"
          className={`btn btn-sm ${hasDue ? 'btn-primary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => (onStartReview ? onStartReview() : navigate('cards'))}
        >
          {hasDue
            ? tr('🃏 Review Due Now', '🃏 ابدأ المراجعة الآن')
            : tr('🃏 Open Flashcards', '🃏 فتح البطاقات')}
        </button>
      </div>

      <div className="row-wrap srs-daily-summary-metrics" style={{ gap: 8 }}>
        <span className="srs-summary-chip tabular-nums">
          <strong dir="ltr">{data.weeklyLearnedDue}</strong>{' '}
          {tr('weekly due', 'من الأسبوعي')}
        </span>
        <span className="srs-summary-chip tabular-nums">
          <strong dir="ltr">{data.mistakesDue}</strong>{' '}
          {tr('mistake bank', 'من الأخطاء')}
        </span>
        <span className="srs-summary-chip tabular-nums">
          <strong dir="ltr">{data.reviewedTodayCount}</strong>{' '}
          {tr('reviewed today', 'راجعت اليوم')}
        </span>
        {data.dueLaterTodayCount > 0 ? (
          <span className="srs-summary-chip tabular-nums">
            <strong dir="ltr">{data.dueLaterTodayCount}</strong>{' '}
            {tr('later today', 'لاحقاً اليوم')}
          </span>
        ) : null}
      </div>
    </section>
  );
};
