import React from 'react';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';

export interface ArcadeDuelRound {
  prompt: string;
  opts: string[];
  oddIndex: number;
  explanation: string;
  scenarioTitle?: string;
  caseTime?: string;
  caseLocation?: string;
  missionObjective?: string;
}

export interface ArcadeDuelStageProps {
  round: ArcadeDuelRound;
  duelIdx: number;
  timeLeft: number;
  score: number;
  combo: number;
  hiddenIndices: number[];
  isArabicMode: boolean;
  isArabic: boolean;
  onSelectOption: (idx: number, opt: string) => void;
}

export const ArcadeDuelStage: React.FC<ArcadeDuelStageProps> = ({
  round,
  duelIdx,
  timeLeft,
  score,
  combo,
  hiddenIndices,
  isArabicMode,
  isArabic,
  onSelectOption,
}) => {
  return (
    <div className="stack-md stage-enter">
      <div className="row-between">
        <span className="badge-pill card-soft-secondary mono">⏱ {timeLeft}s</span>
        <span className="mono" style={{ fontWeight: 800 }}>
          {isArabic ? `النقاط: ${score} · 🔥${combo}x` : `Score: ${score} · 🔥${combo}x`}
        </span>
      </div>

      {round.scenarioTitle ? (
        <div className="scenario-briefing-card stack-xs" dir={isArabicMode ? 'rtl' : 'ltr'}>
          <div className="row-between row-wrap">
            <strong className="small">{round.scenarioTitle}</strong>
            {round.caseTime ? <span className="badge-pill card-soft-amber">{round.caseTime}</span> : null}
          </div>
          {round.caseLocation ? <div className="xs muted">📍 {round.caseLocation}</div> : null}
          {round.missionObjective ? (
            <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
              🎯 {round.missionObjective}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="card card-soft-primary stack-xs" dir={isArabicMode ? 'rtl' : 'ltr'}>
        <span className="xs muted">{isArabicMode ? 'اختر الإجابة الدقيقة' : 'SPOT THE ODD CLUE'}</span>
        <h2
          dir={resolveTextDirection(round.prompt)}
          className={`card-title ${hasArabicChars(round.prompt) ? 'arabic-text' : 'ltr-text'}`}
          style={{ margin: 0 }}
        >
          {round.prompt}
        </h2>
      </div>

      <div className="grid-2" dir={isArabicMode ? 'rtl' : 'ltr'} key={`duel-grid-${duelIdx}`}>
        {round.opts.map((opt, idx) => (
          <button
            key={`duel-${duelIdx}-${idx}`}
            type="button"
            dir={resolveTextDirection(opt)}
            disabled={hiddenIndices.includes(idx)}
            className={`btn btn-outline ${hasArabicChars(opt) ? 'arabic-text' : 'ltr-text'}`}
            style={{
              minHeight: 58,
              opacity: hiddenIndices.includes(idx) ? 0.25 : 1,
              whiteSpace: 'normal',
            }}
            onClick={(e) => {
              e.currentTarget.blur();
              onSelectOption(idx, opt);
            }}
          >
            <span className="badge-pill card-soft-primary mono" style={{ marginInlineEnd: 6 }}>
              {idx + 1}
            </span>
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
};
