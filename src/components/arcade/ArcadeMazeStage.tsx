import React from 'react';
import type { CanvasWave } from './AnimatedArcadeCanvas';

export interface ArcadeMazeStageProps {
  hearts: number;
  score: number;
  mazePos: { r: number; c: number };
  mazeTraps: string[];
  mazeVisited: string[];
  mazeAwaitingMove: boolean;
  curQ: CanvasWave | undefined;
  waveIdx: number;
  isArabic: boolean;
  onMove: (dr: number, dc: number) => void;
  onAnswer: (opt: string, curQ: CanvasWave) => void;
}

export const ArcadeMazeStage: React.FC<ArcadeMazeStageProps> = ({
  hearts,
  score,
  mazePos,
  mazeTraps,
  mazeVisited,
  mazeAwaitingMove,
  curQ,
  waveIdx,
  isArabic,
  onMove,
  onAnswer,
}) => {
  const traps = new Set(mazeTraps);

  return (
    <div className="stack-md">
      <div className="row-between">
        <span className="badge-pill card-soft-secondary">{'❤️'.repeat(Math.max(0, hearts))}</span>
        <span className="mono small" style={{ fontWeight: 800 }}>
          {isArabic ? `النقاط: ${score} · الهدف: 💎(5,5)` : `Score: ${score} · Goal: 💎(5,5)`}
        </span>
      </div>

      <div className="maze-grid">
        {Array.from({ length: 25 }, (_, idx) => {
          const r = Math.floor(idx / 5);
          const c = idx % 5;
          const key = `${r},${c}`;
          const isPlayer = mazePos.r === r && mazePos.c === c;
          const isGoal = r === 4 && c === 4;
          const isTrap = traps.has(key) && mazeVisited.includes(key);
          const isVisited = mazeVisited.includes(key);
          return (
            <div
              key={key}
              className={`maze-tile ${isPlayer ? 'player' : isGoal ? 'goal' : isTrap ? 'trap' : isVisited ? 'visited' : ''}`}
            >
              {isPlayer ? '🧭' : isGoal ? '💎' : isTrap ? '⚠️' : isVisited ? '✓' : '·'}
            </div>
          );
        })}
      </div>

      {mazeAwaitingMove ? (
        <div className="card card-soft-mint stack-sm" style={{ alignItems: 'center' }}>
          <span className="small" style={{ fontWeight: 800 }}>
            ✅ طريق مفتوح! اختر اتجاه التحرك في المتاهة:
          </span>
          <div className="row row-wrap" dir="ltr" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onMove(0, -1)}>
              ⬅️ غرب
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onMove(-1, 0)}>
              ⬆️ شمال
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onMove(1, 0)}>
              ⬇️ جنوب
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onMove(0, 1)}>
              ➡️ شرق
            </button>
          </div>
        </div>
      ) : curQ ? (
        <div className="stack-sm" dir="rtl">
          {curQ.scenarioTitle ? (
            <div className="scenario-briefing-card stack-xs">
              <div className="row-between row-wrap">
                <strong className="small">{curQ.scenarioTitle}</strong>
                {curQ.caseLocation ? <span className="xs muted">📍 {curQ.caseLocation}</span> : null}
              </div>
            </div>
          ) : null}
          <div className="card card-soft-primary arabic-text">
            <strong>{curQ.targetLabel}</strong>
          </div>
          <div className="grid-2" key={`maze-grid-${waveIdx}`}>
            {curQ.opts.map((opt, idx) => (
              <button
                key={`maze-${waveIdx}-${idx}`}
                type="button"
                className="btn btn-outline arabic-text"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onAnswer(opt, curQ);
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
