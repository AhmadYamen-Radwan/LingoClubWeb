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

  const accentClass = hasDue ? 'is-due' : isFreshStart ? 'is-fresh' : 'is-caught-up';

  return (
    <section
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`card srs-daily-summary-card ${accentClass} ${compact ? 'is-compact' : ''} stage-enter`}
      data-testid="daily-srs-summary-card"
      aria-label={tr('Daily review summary', 'ملخص مراجعة اليوم')}
    >
      <div className="row-between row-wrap" style={{ gap: 12 }}>
        <div className="stack-xs" style={{ gap: 3, minWidth: 0, flex: '1 1 200px' }}>
          <h2
            className={`srs-summary-heading ${isArabic ? 'arabic-text' : ''}`}
            style={{
              margin: 0,
              fontSize: compact ? '0.96rem' : '1.02rem',
              overflowWrap: 'anywhere',
            }}
          >
            <span className="srs-summary-kicker muted">
              {tr('Daily review', 'مراجعة اليوم')}
            </span>
            <span className="muted">{' · '}</span>
            <span className="tabular-nums">
              {hasDue
                ? tr(
                    `${data.totalDueNow} due today`,
                    `${data.totalDueNow} مستحقة اليوم`
                  )
                : isFreshStart
                  ? tr('Start your queue', 'ابدأ مراجعتك اليومية')
                  : tr('All caught up', 'لا مراجعات متبقية')}
            </span>
          </h2>
          <p className={`xs muted tabular-nums srs-summary-meta ${isArabic ? 'arabic-text' : ''}`}>
            {hasDue
              ? [
                  data.overdueCount > 0
                    ? tr(`${data.overdueCount} overdue`, `${data.overdueCount} متأخرة`)
                    : null,
                  tr(`${data.weeklyLearnedDue} weekly`, `${data.weeklyLearnedDue} أسبوعي`),
                  data.mistakesDue > 0
                    ? tr(`${data.mistakesDue} mistakes`, `${data.mistakesDue} أخطاء`)
                    : null,
                  tr(`${data.reviewedTodayCount} done`, `${data.reviewedTodayCount} منجزة`),
                  data.dueLaterTodayCount > 0
                    ? tr(`${data.dueLaterTodayCount} later`, `${data.dueLaterTodayCount} لاحقاً`)
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : isFreshStart
                ? tr(
                    'Pick a weekly lesson or browse the dictionary to fill your queue.',
                    'اختر درساً أسبوعياً أو تصفح القاموس لإضافة كلمات لمراجعتك.'
                  )
                : nextLabel
                  ? tr(
                      `${data.reviewedTodayCount} done today · Next in ${nextLabel}`,
                      `${data.reviewedTodayCount} منجزة اليوم · التالية خلال ${nextLabel}`
                    )
                  : tr(
                      `${data.reviewedTodayCount} done today`,
                      `${data.reviewedTodayCount} منجزة اليوم`
                    )}
          </p>
        </div>

        <div className="row-wrap" style={{ gap: 8 }}>
          {isFreshStart ? (
            <>
              <button
                type="button"
                className={`btn btn-sm btn-outline ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => navigate('curriculum')}
              >
                {tr('Weekly Words', 'كلمات الأسبوع')}
              </button>
              <button
                type="button"
                data-testid="daily-srs-review-btn"
                className={`btn btn-sm btn-outline ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => (onStartReview ? onStartReview() : navigate('cards'))}
              >
                {tr('Flashcards', 'البطاقات')}
              </button>
            </>
          ) : (
            <button
              type="button"
              data-testid="daily-srs-review-btn"
              className={`btn btn-sm ${hasDue ? (compact ? 'btn-soft' : 'btn-primary') : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => (onStartReview ? onStartReview() : navigate('cards'))}
            >
              {hasDue
                ? tr('Review Now', 'راجع الآن')
                : tr('Flashcards', 'البطاقات')}
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
