import React from 'react';
import { RoundRecapCard } from '../RoundRecapCard';
import { ArcadeTeamProgress } from '../ArcadeTeamProgress';
import type { HostArcadeRoom } from '../../types';
import type { RunRewardSummary } from '../../utils/arcadeGamification';
import { computeRoundRecapStats } from '../../utils/gameRecap';
import type { ArcadeCatalogCardItem } from './ArcadeCatalogSection';

export interface ArcadeRoundRecapSectionProps {
  activeMode: string | null;
  displayGameTitle: string;
  subtitle: string;
  score: number;
  correctCount: number;
  totalAnswered: number;
  bestCombo: number;
  xpMultiplier: number;
  isArabic: boolean;
  lastRewardSummary: RunRewardSummary | null;
  nextSuggestedCard: ArcadeCatalogCardItem | null;
  hostArcadeRoom: HostArcadeRoom | null;
  myRoomTeamId: string;
  onCopySuccess: (msg: string) => void;
  onPlayAgain: () => void;
  onPlayNext: (modeId: string) => void;
  onSurpriseMe: () => void;
  onBack: () => void;
}

export const ArcadeRoundRecapSection: React.FC<ArcadeRoundRecapSectionProps> = ({
  displayGameTitle,
  subtitle,
  score,
  correctCount,
  totalAnswered,
  bestCombo,
  xpMultiplier,
  isArabic,
  lastRewardSummary,
  nextSuggestedCard,
  hostArcadeRoom,
  myRoomTeamId,
  onCopySuccess,
  onPlayAgain,
  onPlayNext,
  onSurpriseMe,
  onBack,
}) => {
  const estimatedXp = Math.max(20, Math.round((correctCount * 14 + bestCombo * 5) * xpMultiplier));
  const stats = computeRoundRecapStats({
    score,
    correct: correctCount,
    total: Math.max(1, totalAnswered),
    bestStreak: bestCombo,
    xpEarned: estimatedXp,
  });

  const nextTitle = nextSuggestedCard
    ? nextSuggestedCard.lang === 'AR'
      ? nextSuggestedCard.title
      : isArabic && nextSuggestedCard.titleAr
      ? nextSuggestedCard.titleAr
      : nextSuggestedCard.title
    : '';

  return (
    <RoundRecapCard
      gameTitle={displayGameTitle}
      stats={stats}
      subtitle={subtitle}
      isArabic={isArabic}
      onCopySuccess={onCopySuccess}
      onPlayAgain={onPlayAgain}
      playAgainLabel={isArabic ? '▶ العب مجدداً' : '▶ Play Again'}
      onBack={onBack}
      backLabel={isArabic ? '→ العودة للأركيد' : '← Back to Arcade'}
      testId="arcade-round-recap"
    >
      {lastRewardSummary ? (
        <div
          className="arcade-recap-rewards stack-xs"
          dir={isArabic ? 'rtl' : 'ltr'}
          data-testid="arcade-recap-rewards"
        >
          <div className="arcade-recap-reward-row">
            <span className="arcade-reward-chip is-coins">
              🪙 <bdi dir="ltr" className="mono">+{lastRewardSummary.coinsEarned}</bdi>{' '}
              {isArabic ? 'عملة' : 'Coins'}
            </span>
            <span className="arcade-reward-chip is-stars" aria-label={`${lastRewardSummary.starsEarned} stars`}>
              {[0, 1, 2].map((i) => (
                <span key={i} className={i < lastRewardSummary.starsEarned ? 'is-lit' : 'is-dim'}>
                  ★
                </span>
              ))}
            </span>
            {lastRewardSummary.isNewBest ? (
              <span className="arcade-reward-chip is-best">
                🏅 {isArabic ? 'رقم قياسي جديد!' : 'NEW BEST!'}
              </span>
            ) : null}
            {lastRewardSummary.featuredBonusCoins > 0 ? (
              <span className="arcade-reward-chip is-featured">
                ✨ {isArabic ? 'مضاعفة اليوم 2×' : '2× Daily Bonus'}
              </span>
            ) : null}
            {lastRewardSummary.rankedUp ? (
              <span className="arcade-reward-chip is-rankup">
                {lastRewardSummary.newRank.icon}{' '}
                {isArabic
                  ? `ترقية إلى ${lastRewardSummary.newRank.nameAr}!`
                  : `Rank Up: ${lastRewardSummary.newRank.nameEn}!`}
              </span>
            ) : null}
          </div>
          {lastRewardSummary.newlyUnlockedAchievements.length > 0 ? (
            <div className={`xs ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700, color: 'var(--primary)' }}>
              🏆 {isArabic ? 'كؤوس جديدة: ' : 'Trophies Unlocked: '}
              {lastRewardSummary.newlyUnlockedAchievements
                .map((a) => `${a.icon} ${isArabic ? a.titleAr : a.titleEn}`)
                .join(' · ')}
            </div>
          ) : null}
          {lastRewardSummary.claimableMissionsCount > 0 ? (
            <div className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
              🎯{' '}
              {isArabic ? (
                <>
                  لديك <bdi dir="ltr" className="mono">{lastRewardSummary.claimableMissionsCount}</bdi> مهمة جاهزة للاستلام في الأركيد!
                </>
              ) : (
                `${lastRewardSummary.claimableMissionsCount} daily mission(s) ready to claim in the Arcade Hub!`
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {nextSuggestedCard ? (
        <div
          className="card card-soft-primary row-between row-wrap"
          dir={isArabic ? 'rtl' : 'ltr'}
          style={{ padding: 12, gap: 10 }}
          data-testid="arcade-recap-next-suggestion"
        >
          <div className="stack-xs" style={{ gap: 2, textAlign: isArabic ? 'right' : 'left' }}>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800, letterSpacing: '0.03em' }}>
              {isArabic ? 'التحدي المقترح التالي' : 'UP NEXT RECOMMENDATION'}
            </span>
            <strong className={`small ${nextSuggestedCard.lang === 'AR' || isArabic ? 'arabic-text' : ''}`}>
              {nextSuggestedCard.icon} {nextTitle}
            </strong>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onPlayNext(nextSuggestedCard.id)}
              data-testid="arcade-recap-play-next-btn"
            >
              {isArabic ? 'العب الآن ←' : 'Play Next →'}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={onSurpriseMe}
              data-testid="arcade-recap-surprise-btn"
            >
              {isArabic ? '🎲 فاجئني' : '🎲 Surprise Me'}
            </button>
          </div>
        </div>
      ) : null}

      {hostArcadeRoom ? (
        <div style={{ textAlign: isArabic ? 'right' : 'left' }}>
          <ArcadeTeamProgress
            title={
              isArabic
                ? 'الترتيب النهائي لغرفة اللاعبين'
                : 'Host Multiplayer Final Standings'
            }
            roomCode={hostArcadeRoom.roomCode}
            hostName={hostArcadeRoom.hostName}
            status="FINISHED"
            teams={hostArcadeRoom.teams}
            teamMetrics={hostArcadeRoom.teamMetrics}
            myTeamId={myRoomTeamId}
            isArabic={isArabic}
          />
        </div>
      ) : null}
    </RoundRecapCard>
  );
};
