import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { SpeakingMilestoneSummary } from '../utils/speakingCompetition';

interface SpeakingMilestoneModalProps {
  open: boolean;
  summary: SpeakingMilestoneSummary | null;
  submitLabel?: string;
  pronunciationStreak?: number;
  isArabic?: boolean;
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
  SILVER: '🥈 المستوى الفضي',
  GOLD: '🥇 المستوى الذهبي',
} as const;

export const SpeakingMilestoneModal: React.FC<SpeakingMilestoneModalProps> = ({
  open,
  summary,
  submitLabel,
  pronunciationStreak,
  isArabic = false,
  onClose,
  onSubmitTurn,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const resolvedSubmitLabel = submitLabel ?? tr('Submit & Score Turn →', 'إرسال وتقييم الدور ←');
  const tierLabels = isArabic ? TIER_LABELS_AR : TIER_LABELS_EN;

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

  const modalNode = (
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="speaking-milestone-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      onClick={onClose}
      data-testid="speaking-milestone-modal"
    >
      <div
        className={`modal-card speaking-milestone-card stack-md ${isArabic ? 'arabic-text' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row-between" style={{ alignItems: 'flex-start' }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="xs muted" style={{ fontWeight: 700 }}>
              {tr(
                `Pronunciation Lab · ${summary.targetGoal}-Word Milestone`,
                `مختبر النطق · إنجاز ${summary.targetGoal} كلمات`
              )}
            </span>
            <span className={`tier-badge tier-${summary.tier}`}>{tierLabels[summary.tier]}</span>
            {pronunciationStreak && pronunciationStreak > 0 ? (
              <span className="badge-pill card-soft-amber mono">
                🔥 {tr(`${pronunciationStreak} Streak`, `سلسلة ${pronunciationStreak}`)}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={tr('Close milestone celebration', 'إغلاق نافذة الإنجاز')}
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
              className="display-title bidi-auto"
              dir="auto"
              style={{ margin: 0 }}
            >
              {summary.headline}
            </h2>
            <p className="small muted bidi-auto" dir="auto" style={{ margin: 0, maxWidth: '38ch' }}>
              {summary.subline}
            </p>
          </div>
        </div>

        <div className="milestone-kpi-grid">
          <div className="kpi-cell">
            <span className="xs muted">{tr('Pronunciation', 'دقة النطق')}</span>
            <strong className="section-title mono tabular-nums" dir="ltr">
              {summary.pronunciationAccuracyPct}%
            </strong>
          </div>
          <div className="kpi-cell">
            <span className="xs muted">{tr('Fluency Pace', 'سرعة الطلاقة')}</span>
            <strong className="section-title mono tabular-nums" dir="ltr">
              {summary.wpm} {tr('WPM', 'كلمة/د')}
            </strong>
          </div>
          <div className="kpi-cell">
            <span className="xs muted">{tr('Projected Score', 'الدرجة المتوقعة')}</span>
            <strong className="section-title mono tabular-nums" dir="ltr">
              {summary.projectedScore}/100
            </strong>
          </div>
        </div>

        <div className="stack-xs">
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr(
              `Matched Target Words (${summary.matchedWords.length}/${summary.targetGoal})`,
              `الكلمات المستهدفة المتطابقة (${summary.matchedWords.length}/${summary.targetGoal})`
            )}
          </span>
          <div className="milestone-word-grid" data-testid="milestone-matched-words">
            {summary.matchedWords.map((item, idx) => (
              <div
                key={item.word}
                className="milestone-word-card"
                style={{ animationDelay: `${idx * 55}ms` }}
              >
                <span className="small" style={{ fontWeight: 800 }}>
                  ✓ {item.word}
                </span>
                <span className="xs mono tabular-nums" dir="ltr" style={{ fontWeight: 700 }}>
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
            {tr('Keep Speaking', 'متابعة التحدث')}
          </button>
          {onSubmitTurn ? (
            <button
              type="button"
              className="btn btn-mint whitespace-nowrap shrink-0"
              onClick={onSubmitTurn}
              data-testid="milestone-submit-turn-btn"
            >
              {resolvedSubmitLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};
