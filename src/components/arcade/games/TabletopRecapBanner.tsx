import React from 'react';
import {
  TabletopGameStats,
  TabletopOutcome,
  getTabletopRank,
} from '../../../utils/tabletopGamification';

interface TabletopRecapBannerProps {
  outcome: TabletopOutcome;
  titleEn: string;
  titleAr: string;
  xpEarned: number;
  stats: TabletopGameStats;
  isNewBestStreak?: boolean;
  isArabic: boolean;
  onRematch: () => void;
  rematchLabelEn?: string;
  rematchLabelAr?: string;
}

export const TabletopRecapBanner: React.FC<TabletopRecapBannerProps> = ({
  outcome,
  titleEn,
  titleAr,
  xpEarned,
  stats,
  isNewBestStreak = false,
  isArabic,
  onRematch,
  rematchLabelEn = '▶ Rematch',
  rematchLabelAr = '▶ إعادة المباراة',
}) => {
  const rank = getTabletopRank(stats.totalXp);
  const toneClass =
    outcome === 'WIN'
      ? 'card-soft-mint'
      : outcome === 'DRAW'
      ? 'card-soft-amber'
      : 'card-soft-secondary';

  return (
    <div
      className={`card ${toneClass} tabletop-recap-banner stack-sm stage-enter`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="tabletop-recap-banner"
    >
      <div className="row-between row-wrap" style={{ gap: 10 }}>
        <div className="stack-xs" style={{ gap: 2 }}>
          <strong style={{ fontSize: '1.08rem' }}>
            {outcome === 'WIN' ? '🏆 ' : outcome === 'DRAW' ? '🤝 ' : '💪 '}
            {isArabic ? titleAr : titleEn}
          </strong>
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="badge-pill tabletop-xp-chip" dir="ltr">
              +{xpEarned} XP
            </span>
            <span className="badge-pill xs" style={{ fontWeight: 700 }}>
              🔥 {isArabic ? 'السلسلة' : 'Streak'}:{' '}
              <bdi dir="ltr" className="mono">{stats.currentStreak}</bdi>
              {isNewBestStreak ? (isArabic ? ' · قياسي!' : ' · NEW BEST!') : ''}
            </span>
            <span className="badge-pill xs" style={{ fontWeight: 700 }}>
              {rank.icon} {isArabic ? rank.titleAr : rank.titleEn}
            </span>
            <span className="xs muted" style={{ fontWeight: 700 }}>
              <bdi dir="ltr" className="mono">
                {stats.wins}W / {stats.losses}L{stats.draws > 0 ? ` / ${stats.draws}D` : ''}
              </bdi>
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onRematch}>
          {isArabic ? rematchLabelAr : rematchLabelEn}
        </button>
      </div>
    </div>
  );
};
