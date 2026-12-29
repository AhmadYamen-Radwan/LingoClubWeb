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
  const isFreshStart =
    !hasDue && data.reviewedTodayCount === 0 && data.masteredCount === 0;

  return (
    <section
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`card ${hasDue ? 'card-soft-amber' : 'card-soft-mint'} srs-daily-summary-card stack-sm stage-enter`}
      data-testid="daily-srs-summary-card"
      aria-label={tr('Daily review summary', 'ملخص مراجعة اليوم')}
    >
      <div className="row-between row-wrap" style={{ gap: 10, alignItems: 'center' }}>
        <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: '1 1 150px' }}>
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
                    `${data.totalDueNow} due today`,
                    `${data.totalDueNow} مستحقة اليوم`
                  )
                : isFreshStart
                  ? tr('Start your daily queue', 'ابدأ مراجعتك اليومية')
                  : tr('All caught up!', 'لا مراجعات متبقية!')}
            </h2>
          </div>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {hasDue
              ? data.overdueCount > 0
                ? tr(
                    `${data.overdueCount} overdue · ${data.reviewedTodayCount} done`,
                    `${data.overdueCount} متأخرة · ${data.reviewedTodayCount} منجزة`
                  )
                : tr(
                    `${data.reviewedTodayCount} done · ${data.masteredCount} mastered`,
                    `${data.reviewedTodayCount} منجزة · ${data.masteredCount} متقَنة`
                  )
              : isFreshStart
                ? tr(
                    'Pick a weekly lesson or browse the dictionary to fill your queue.',
                    'اختر درساً أسبوعياً أو تصفح القاموس لإضافة كلمات لمراجعتك.'
                  )
                : nextLabel
                  ? tr(
                      `${data.reviewedTodayCount} done · Next in ${nextLabel}`,
                      `${data.reviewedTodayCount} منجزة · التالية خلال ${nextLabel}`
                    )
                  : tr(
                      `${data.reviewedTodayCount} done today`,
                      `${data.reviewedTodayCount} منجزة اليوم`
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
            ? tr('🃏 Review Now', '🃏 راجع الآن')
            : tr('🃏 Flashcards', '🃏 البطاقات')}
        </button>
      </div>

      {isFreshStart ? (
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm btn-primary ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('curriculum')}
          >
            {tr('Weekly 200 Words', 'كلمات الأسبوع')}
          </button>
          <button
            type="button"
            className={`btn btn-sm btn-outline ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('dictionary')}
          >
            {tr('Dictionary', 'القاموس')}
          </button>
        </div>
      ) : (
        <div className="row-wrap srs-daily-summary-metrics" style={{ gap: 8 }}>
          <span className="srs-summary-chip tabular-nums">
            <strong dir="ltr">{data.weeklyLearnedDue}</strong>{' '}
            {tr('weekly due', 'أسبوعي مستحق')}
          </span>
          <span className="srs-summary-chip tabular-nums">
            <strong dir="ltr">{data.mistakesDue}</strong>{' '}
            {tr('mistakes', 'الأخطاء')}
          </span>
          <span className="srs-summary-chip tabular-nums">
            <strong dir="ltr">{data.reviewedTodayCount}</strong>{' '}
            {tr('done today', 'منجز اليوم')}
          </span>
          {data.dueLaterTodayCount > 0 ? (
            <span className="srs-summary-chip tabular-nums">
              <strong dir="ltr">{data.dueLaterTodayCount}</strong>{' '}
              {tr('later today', 'لاحقاً اليوم')}
            </span>
          ) : null}
        </div>
      )}
    </section>
  );
};
