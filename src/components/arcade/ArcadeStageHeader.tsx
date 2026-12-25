import React from 'react';
import { resolveTextDirection } from '../../utils/gameLogic';
import type { ArcadeModeStats } from '../../utils/arcadeGamification';
import type { ArcadeCatalogCardItem } from './ArcadeCatalogSection';

export interface ArcadeStageHeaderProps {
  activeDef: ArcadeCatalogCardItem | undefined;
  modeStats: ArcadeModeStats | undefined;
  isArabic: boolean;
  onNewRound: () => void;
  onOpenChat: () => void;
  onBack: () => void;
}

export const ArcadeStageHeader: React.FC<ArcadeStageHeaderProps> = ({
  activeDef,
  modeStats,
  isArabic,
  onNewRound,
  onOpenChat,
  onBack,
}) => {
  const displayTitle = activeDef?.lang === 'AR'
    ? activeDef.title
    : isArabic && activeDef?.titleAr
    ? activeDef.titleAr
    : activeDef?.title || '';

  return (
    <div className="row-between row-wrap" style={{ gap: 10 }} dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="row-wrap" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
        <h1
          dir={resolveTextDirection(displayTitle)}
          className={`display-title ${
            activeDef?.lang === 'AR' || isArabic ? 'arabic-text' : 'ltr-text'
          }`}
          style={{ margin: 0, fontSize: '1.35rem' }}
        >
          {activeDef?.icon} {displayTitle}
        </h1>
        {modeStats && modeStats.bestScore > 0 ? (
          <span
            className={`badge-pill card-soft-amber xs ${isArabic ? 'arabic-text' : ''}`}
            data-testid="arcade-stage-best-badge"
          >
            🏅 {isArabic ? 'الأفضل:' : 'Best:'}{' '}
            <bdi dir="ltr" className="mono tabular-nums">{modeStats.bestScore.toLocaleString()}</bdi>
            {modeStats.stars > 0 ? (
              <>
                {' · '}
                <bdi dir="ltr" aria-label={`${modeStats.stars} stars`}>
                  {'★'.repeat(modeStats.stars)}
                </bdi>
              </>
            ) : null}
          </span>
        ) : null}
      </div>
      <div className="row-wrap" style={{ gap: 6 }}>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={onNewRound}
          data-testid="arcade-reroll-btn"
        >
          {isArabic ? '🎲 جولة جديدة' : '🎲 New Round'}
        </button>
        <button
          type="button"
          className="btn-icon"
          aria-label={isArabic ? 'فتح المحادثة' : 'Open Club Lounge'}
          onClick={onOpenChat}
        >
          💬
        </button>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={onBack}
        >
          {isArabic ? '→ الأركيد' : '← Arcade'}
        </button>
      </div>
    </div>
  );
};
