import React, { useEffect } from 'react';
import { SpeakingMilestoneSummary } from '../utils/speakingCompetition';
import { useUiLanguage } from '../hooks/useUiLanguage';

interface SpeakingMilestoneModalProps {
  open: boolean;
  summary: SpeakingMilestoneSummary | null;
  submitLabel?: string;
  pronunciationStreak?: number;
  onClose: () => void;
  onSubmitTurn?: () => void;
}

const TIER_LABELS_EN = {
  BRONZE: '🥉 Bronze Tier',
  SILVER: '🥈 Silver Tier',
  GOLD: '🥇 Gold Tier',
} as const;

const TIER_LABELS_AR = {
  BRONZE: '🥉 المستوى البرونزي',
  SILVER: '🥈 المستوى الفضّي',
  GOLD: '🥇 المستوى الذهبي',
} as const;

export const SpeakingMilestoneModal: React.FC<SpeakingMilestoneModalProps> = ({
  open,
  summary,
  submitLabel,
  pronunciationStreak,
  onClose,
  onSubmitTurn,
}) => {
  const { isArabic } = useUiLanguage();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !summary) return null;

  const tierLabel = isArabic ? TIER_LABELS_AR[summary.tier] : TIER_LABELS_EN[summary.tier];
  const resolvedSubmit =
    submitLabel || (isArabic ? 'ارسل واحسب النقاط ←' : 'Submit & Score Turn →');
  const headline = isArabic
    ? summary.tier === 'GOLD'
      ? 'نطق فخم! أبدعت بالحكي!'
      : summary.tier === 'SILVER'
      ? 'عاش! نطقك ممتاز ومتوازن!'
      : 'برافو عليك! خلّصت هدف الـ 5 كلمات!'
    : summary.headline;
  const subline = isArabic
    ? `لقطت ${summary.matchedWords.length} من أصل ${summary.targetGoal} كلمات مطلوبة بدقّة نطق ${summary.pronunciationAccuracyPct}%.`
    : summary.subline;

  return (
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="speaking-milestone-title"
      onClick={onClose}
      data-testid="speaking-milestone-modal"
    >
      <div
        className="modal-card speaking-milestone-card stack-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row-between" style={{ alignItems: 'flex-start' }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="xs muted" style={{ fontWeight: 700 }}>
              {isArabic
                ? `مختبر النطق · هدف ${summary.targetGoal} كلمات`
                : `Pronunciation Lab · ${summary.targetGoal}-Word Milestone`}
            </span>
            <span className={`tier-badge tier-${summary.tier}`}>{tierLabel}</span>
            {pronunciationStreak && pronunciationStreak > 0 ? (
              <span className="badge-pill card-soft-amber mono">
                🔥 {pronunciationStreak} {isArabic ? 'سلسلة' : 'Streak'}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={isArabic ? 'سكّر نافذة الإنجاز' : 'Close milestone celebration'}
            onClick={onClose}
            data-testid="milestone-close-btn"
          >
            ✕
          </button>
        </div>

        <div className="milestone-hero-center">
          <div className="milestone-crest-wrap" aria-hidden="true">
            <svg
              className="milestone-halo"
              viewBox="0 0 120 120"
              width="112"
              height="112"
              fill="none"
            >
              <circle
                cx="60"
                cy="60"
                r="52"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeDasharray="8 8"
                opacity="0.45"
              />
              <path
                d="M60 4 L64 18 M60 102 L64 116 M4 60 L18 64 M102 60 L116 64 M20 20 L30 30 M90 90 L100 100 M100 20 L90 30 M30 90 L20 100"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.7"
              />
            </svg>
            <div className="milestone-crest-badge">
              <svg viewBox="0 0 48 48" width="40" height="40" fill="none">
                <path
                  d="M24 6L29.1 16.4L40.6 18.1L32.3 26.2L34.3 37.6L24 32.2L13.7 37.6L15.7 26.2L7.4 18.1L18.9 16.4L24 6Z"
                  fill="currentColor"
                />
              </svg>
            </div>
          </div>

          <div className="stack-xs" style={{ textAlign: 'center', alignItems: 'center' }}>
            <h2
              id="speaking-milestone-title"
              className="display-title"
              style={{ margin: 0 }}
            >
              {headline}
            </h2>
            <p className="small muted" style={{ margin: 0, maxWidth: '38ch' }}>
              {subline}
            </p>
          </div>
        </div>

        <div className="milestone-kpi-grid">
          <div className="kpi-cell">
            <span className="xs muted">{isArabic ? 'دقّة النطق' : 'Pronunciation'}</span>
            <strong className="section-title mono tabular-nums">
              {summary.pronunciationAccuracyPct}%
            </strong>
          </div>
          <div className="kpi-cell">
            <span className="xs muted">{isArabic ? 'سرعة الحكي' : 'Fluency Pace'}</span>
            <strong className="section-title mono tabular-nums">
              {summary.wpm} WPM
            </strong>
          </div>
          <div className="kpi-cell">
            <span className="xs muted">{isArabic ? 'النتيجة المتوقّعة' : 'Projected Score'}</span>
            <strong className="section-title mono tabular-nums">
              {summary.projectedScore}/100
            </strong>
          </div>
        </div>

        <div className="stack-xs">
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {isArabic
              ? `الكلمات اللي لقطتها (${summary.matchedWords.length}/${summary.targetGoal})`
              : `Matched Target Words (${summary.matchedWords.length}/${summary.targetGoal})`}
          </span>
          <div className="milestone-word-grid" data-testid="milestone-matched-words">
            {summary.matchedWords.map((item, idx) => (
              <div
                key={item.word}
                className="milestone-word-card"
                style={{ animationDelay: `${idx * 55}ms` }}
                dir="ltr"
              >
                <span className="small" style={{ fontWeight: 800 }}>
                  ✓ {item.word}
                </span>
                <span className="xs mono tabular-nums" style={{ fontWeight: 700 }}>
                  {item.similarityPct}%
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            className="btn btn-outline whitespace-nowrap shrink-0"
            onClick={onClose}
            data-testid="milestone-keep-speaking-btn"
          >
            {isArabic ? 'كمّل حكي' : 'Keep Speaking'}
          </button>
          {onSubmitTurn ? (
            <button
              type="button"
              className="btn btn-mint whitespace-nowrap shrink-0"
              onClick={onSubmitTurn}
              data-testid="milestone-submit-turn-btn"
            >
              {resolvedSubmit}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
