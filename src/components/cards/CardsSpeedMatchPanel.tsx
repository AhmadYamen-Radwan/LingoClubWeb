import React from 'react';
import { SpeedMatchTile } from '../../utils/studyChallenges';
import { computeMatchAccuracyPct, SpeedMatchScopeRecord } from '../../utils/coreLearningStats';

interface CardsSpeedMatchPanelProps {
  title: string;
  subtitle: string;
  timeLabel: string;
  pairsLabel: string;
  missesLabel: string;
  replayLabel: string;
  doneText: string;
  isArabic: boolean;
  elapsedSec: number;
  pairCount: number;
  matchedPairs: string[];
  selectedTileId: string | null;
  wrongPairIds: string[];
  misses: number;
  matchCombo: number;
  finished: boolean;
  isNewBest: boolean;
  bestRecord?: SpeedMatchScopeRecord;
  winStreak: number;
  tiles: SpeedMatchTile[];
  onTileClick: (tile: SpeedMatchTile) => void;
  onRestart: () => void;
}

export const CardsSpeedMatchPanel: React.FC<CardsSpeedMatchPanelProps> = ({
  title,
  subtitle,
  timeLabel,
  pairsLabel,
  missesLabel,
  replayLabel,
  doneText,
  isArabic,
  elapsedSec,
  pairCount,
  matchedPairs,
  selectedTileId,
  wrongPairIds,
  misses,
  matchCombo,
  finished,
  isNewBest,
  bestRecord,
  winStreak,
  tiles,
  onTileClick,
  onRestart,
}) => {
  const accuracyPct = computeMatchAccuracyPct(pairCount, misses);

  return (
    <section
      key="cards-mode-match"
      className="card stack-md stage-enter"
      style={{ maxWidth: 740, margin: '0 auto', width: '100%' }}
      data-testid="speed-match-stage"
    >
      <div className="row-between row-wrap" style={{ gap: 10 }}>
        <div className="stack-xs" style={{ gap: 2 }}>
          <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
            <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {title}
            </h2>
            {matchCombo >= 2 && !finished ? (
              <span
                className="badge-pill card-soft-amber xs"
                data-testid="speed-match-combo"
              >
                🔥 {isArabic ? `سلسلة ${matchCombo}` : `${matchCombo}x combo`}
              </span>
            ) : null}
            {winStreak >= 2 ? (
              <span
                className="badge-pill card-soft-primary xs"
                data-testid="speed-match-win-streak"
              >
                🏆 {isArabic ? `فوز متتالي ${winStreak}` : `${winStreak} streak`}
              </span>
            ) : null}
          </div>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {subtitle}
          </span>
        </div>
        <div className="row-wrap" style={{ gap: 10 }}>
          <span className="small tabular-nums">
            <span className={isArabic ? 'arabic-text' : ''}>{timeLabel}:</span>{' '}
            <bdi dir="ltr" className="mono">
              <strong>{elapsedSec}s</strong>
            </bdi>
          </span>
          <span className="small tabular-nums">
            <span className={isArabic ? 'arabic-text' : ''}>{pairsLabel}:</span>{' '}
            <bdi dir="ltr" className="mono">
              <strong>
                {matchedPairs.length}/{pairCount}
              </strong>
            </bdi>
          </span>
          <span className="small tabular-nums">
            <span className={isArabic ? 'arabic-text' : ''}>{missesLabel}:</span>{' '}
            <bdi dir="ltr" className="mono">
              <strong>{misses}</strong>
            </bdi>
          </span>
          {bestRecord ? (
            <span
              className="badge-pill card-soft-mint xs tabular-nums"
              data-testid="speed-match-best-time"
            >
              ⭐ {isArabic ? 'الأفضل' : 'Best'}:{' '}
              <bdi dir="ltr" className="mono">
                {bestRecord.bestSec}s
              </bdi>
            </span>
          ) : null}
        </div>
      </div>

      {finished ? (
        <div
          className="card card-soft-mint stack-sm stage-enter"
          style={{ alignItems: 'center', textAlign: 'center', padding: '22px 16px' }}
          data-testid="speed-match-recap"
        >
          <div className="row-wrap" style={{ gap: 8, justifyContent: 'center' }}>
            {isNewBest ? (
              <span className="badge-pill card-soft-amber xs" data-testid="speed-match-new-best">
                🏅 {isArabic ? 'رقم قياسي جديد!' : 'New Best Time!'}
              </span>
            ) : null}
            <span className="badge-pill card-soft-primary xs tabular-nums">
              <bdi dir="ltr" className="mono">{accuracyPct}%</bdi>{' '}
              {isArabic ? 'دقة' : 'accuracy'}
            </span>
            {winStreak >= 1 ? (
              <span className="badge-pill xs" style={{ background: 'var(--surface)' }}>
                🔥 {isArabic ? `سلسلة فوز: ${winStreak}` : `Win streak: ${winStreak}`}
              </span>
            ) : null}
          </div>
          <p className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0, fontWeight: 700 }}>
            {doneText}
          </p>
          <button
            type="button"
            data-testid="speed-match-replay-btn"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={onRestart}
          >
            {replayLabel}
          </button>
        </div>
      ) : (
        <div className="grid-2" style={{ gap: 10 }}>
          {tiles.map((tile) => {
            const isMatched = matchedPairs.includes(tile.pairId);
            const isSelected = selectedTileId === tile.id;
            const isWrong = wrongPairIds.includes(tile.id);
            return (
              <button
                key={tile.id}
                type="button"
                disabled={isMatched}
                dir={tile.dir}
                onClick={() => onTileClick(tile)}
                className={`card ${
                  isMatched
                    ? 'card-soft-mint'
                    : isWrong
                      ? 'card-soft-coral'
                      : isSelected
                        ? 'card-soft-primary'
                        : ''
                } ${tile.dir === 'rtl' ? 'arabic-text' : 'ltr-text'}`}
                style={{
                  minHeight: 64,
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  lineHeight: 1.35,
                  fontWeight: 700,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                  opacity: isMatched ? 0.55 : 1,
                  borderColor: isSelected
                    ? 'var(--primary)'
                    : isWrong
                      ? 'var(--secondary)'
                      : isMatched
                        ? 'var(--tertiary)'
                        : 'var(--outline)',
                }}
              >
                {tile.text}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
