import React, { useState } from 'react';
import {
  buildRoundRecapShareText,
  filterReplayItems,
  RecapReviewItem,
  RoundRecapStats,
} from '../utils/gameRecap';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

export interface RoundRecapCardProps {
  gameTitle: string;
  stats: RoundRecapStats;
  subtitle?: string;
  items?: RecapReviewItem[];
  isArabic: boolean;
  onSpeak?: (text: string) => void;
  onCopySuccess?: (msg: string) => void;
  onReplayMissed?: () => void;
  replayMissedLabel?: string;
  onPlayAgain: () => void;
  playAgainLabel?: string;
  onBack: () => void;
  backLabel?: string;
  saving?: boolean;
  testId?: string;
  children?: React.ReactNode;
}

export const RoundRecapCard: React.FC<RoundRecapCardProps> = ({
  gameTitle,
  stats,
  subtitle,
  items = [],
  isArabic,
  onSpeak,
  onCopySuccess,
  onReplayMissed,
  replayMissedLabel,
  onPlayAgain,
  playAgainLabel,
  onBack,
  backLabel,
  saving = false,
  testId = 'round-recap-card',
  children,
}) => {
  const [copied, setCopied] = useState(false);
  const replayItems = filterReplayItems(items);
  const masteredItems = items.filter((item) => item.status === 'MASTERED');

  const handleCopy = async () => {
    const text = buildRoundRecapShareText({ gameTitle, stats, items, isArabic });
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      onCopySuccess?.(isArabic ? 'تم نسخ ملخص الجولة!' : 'Round recap copied!');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onCopySuccess?.(isArabic ? 'تعذّر النسخ التلقائي.' : 'Could not copy automatically.');
    }
  };

  const titleText = isArabic ? stats.titleAr : stats.titleEn;

  return (
    <section
      className="card round-recap-card stack-md"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid={testId}
    >
      <div className="round-recap-header stack-xs">
        <div className="round-recap-crest" aria-hidden="true">
          {stats.badgeEmoji}
        </div>
        <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
          {gameTitle}
        </span>
        <h2
          className={`display-title ${isArabic ? 'arabic-text' : ''}`}
          style={{ margin: 0, textAlign: 'center' }}
        >
          {titleText}
        </h2>
        <div className="display-title mono tabular-nums" dir="ltr" style={{ margin: 0 }}>
          {stats.score.toLocaleString()} pts
        </div>
        {subtitle ? (
          <p
            className={`small muted ${hasArabicChars(subtitle) ? 'arabic-text' : ''}`}
            dir={resolveTextDirection(subtitle)}
            style={{ margin: 0, textAlign: 'center' }}
          >
            {subtitle}
          </p>
        ) : null}
      </div>

      <div className="kpi-strip round-recap-kpis">
        <div className="kpi-cell">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic ? 'الدقة' : 'Accuracy'}
          </span>
          <strong className="section-title mono tabular-nums" dir="ltr">
            {stats.accuracyPct}%
          </strong>
        </div>
        <div className="kpi-cell">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic ? 'الصحيح' : 'Hits'}
          </span>
          <strong className="section-title mono tabular-nums" dir="ltr">
            {stats.correct}/{stats.total}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic ? 'أفضل سلسلة' : 'Best Streak'}
          </span>
          <strong className="section-title mono tabular-nums" dir="ltr">
            {stats.bestStreak}x
          </strong>
        </div>
        <div className="kpi-cell">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic ? 'الخبرة' : 'XP Earned'}
          </span>
          <strong className="section-title mono tabular-nums" dir="ltr">
            +{stats.xpEarned} XP
          </strong>
        </div>
      </div>

      {children}

      {replayItems.length > 0 ? (
        <div className="round-recap-section stack-xs" data-testid={`${testId}-missed`}>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
            {isArabic
              ? `للمراجعة وإعادة التحدي (${replayItems.length})`
              : `Review & Replay (${replayItems.length})`}
          </span>
          <div className="row-wrap" style={{ gap: 8 }}>
            {replayItems.map((item) => (
              <div key={item.id} className="round-recap-chip missed">
                <span aria-hidden="true">{item.status === 'PASSED' ? '⏭' : '↺'}</span>
                <span
                  className={hasArabicChars(item.label) ? 'arabic-text' : 'ltr-text'}
                  dir={resolveTextDirection(item.label)}
                  style={{ fontWeight: 700 }}
                >
                  {item.label}
                </span>
                {item.detail ? (
                  <span
                    className={`xs muted ${hasArabicChars(item.detail) ? 'arabic-text' : ''}`}
                    dir={resolveTextDirection(item.detail)}
                  >
                    ({item.detail})
                  </span>
                ) : null}
                {onSpeak && item.speakText ? (
                  <button
                    type="button"
                    className="round-recap-speak-btn"
                    aria-label={isArabic ? `نطق ${item.speakText}` : `Speak ${item.speakText}`}
                    onClick={() => onSpeak(item.speakText!)}
                  >
                    🔊
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {masteredItems.length > 0 ? (
        <div className="round-recap-section stack-xs" data-testid={`${testId}-mastered`}>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
            {isArabic
              ? `إجابات متقنة (${masteredItems.length})`
              : `Mastered This Round (${masteredItems.length})`}
          </span>
          <div className="row-wrap" style={{ gap: 8 }}>
            {masteredItems.slice(0, 12).map((item) => (
              <div key={item.id} className="round-recap-chip mastered">
                <span aria-hidden="true">✓</span>
                <span
                  className={hasArabicChars(item.label) ? 'arabic-text' : 'ltr-text'}
                  dir={resolveTextDirection(item.label)}
                  style={{ fontWeight: 700 }}
                >
                  {item.label}
                </span>
                {onSpeak && item.speakText ? (
                  <button
                    type="button"
                    className="round-recap-speak-btn"
                    aria-label={isArabic ? `نطق ${item.speakText}` : `Speak ${item.speakText}`}
                    onClick={() => onSpeak(item.speakText!)}
                  >
                    🔊
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="round-recap-actions row-wrap">
        <button
          type="button"
          className={`btn btn-outline ${isArabic ? 'arabic-text' : ''}`}
          disabled={saving}
          onClick={onBack}
          data-testid={`${testId}-back-btn`}
        >
          {backLabel || (isArabic ? '← رجوع' : '← Back')}
        </button>

        <button
          type="button"
          className={`btn btn-soft ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => void handleCopy()}
          data-testid={`${testId}-copy-btn`}
        >
          {copied
            ? isArabic
              ? '✓ تم النسخ'
              : '✓ Copied'
            : isArabic
            ? '📋 نسخ الملخص'
            : '📋 Copy Recap'}
        </button>

        {onReplayMissed && replayItems.length > 0 ? (
          <button
            type="button"
            className={`btn btn-secondary ${isArabic ? 'arabic-text' : ''}`}
            disabled={saving}
            onClick={onReplayMissed}
            data-testid={`${testId}-replay-missed-btn`}
          >
            {replayMissedLabel ||
              (isArabic
                ? `🔁 إعادة التحدي (${replayItems.length})`
                : `🔁 Replay Missed (${replayItems.length})`)}
          </button>
        ) : null}

        <button
          type="button"
          className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
          disabled={saving}
          onClick={onPlayAgain}
          data-testid={`${testId}-play-again-btn`}
        >
          {saving
            ? isArabic
              ? 'جارٍ الحفظ...'
              : 'Saving...'
            : playAgainLabel || (isArabic ? '▶ جولة جديدة' : '▶ Play Again')}
        </button>
      </div>
    </section>
  );
};
