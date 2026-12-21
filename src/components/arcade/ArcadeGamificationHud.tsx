import React, { useMemo, useState } from 'react';
import {
  ArcadeGamificationState,
  ArcadePowerUpId,
  DAILY_ARCADE_MISSIONS,
  getArcadeAchievements,
  getArcadeRankInfo,
  getTotalArcadeStars,
  POWER_UP_CATALOG,
} from '../../utils/arcadeGamification';
import type { ArcadeCatalogCardItem } from './ArcadeCatalogSection';

export interface ArcadeGamificationHudProps {
  state: ArcadeGamificationState;
  featuredCard: ArcadeCatalogCardItem | null;
  totalMaxStars: number;
  isArabic: boolean;
  onLaunchFeatured: (modeId: string) => void;
  onSurpriseMe: () => void;
  onClaimMission: (missionId: string) => void;
  onBuyPowerUp: (powerUpId: ArcadePowerUpId) => void;
}

type DrawerTab = 'NONE' | 'MISSIONS' | 'SHOP' | 'TROPHIES';

export const ArcadeGamificationHud: React.FC<ArcadeGamificationHudProps> = ({
  state,
  featuredCard,
  totalMaxStars,
  isArabic,
  onLaunchFeatured,
  onSurpriseMe,
  onClaimMission,
  onBuyPowerUp,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('NONE');

  const rank = useMemo(() => getArcadeRankInfo(state.totalScore), [state.totalScore]);
  const totalStars = useMemo(() => getTotalArcadeStars(state), [state]);
  const achievements = useMemo(() => getArcadeAchievements(state), [state]);
  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.unlocked).length,
    [achievements]
  );

  const claimableCount = useMemo(() => {
    return DAILY_ARCADE_MISSIONS.filter((m) => {
      const progress = state.dailyMissions.progress[m.metric] || 0;
      return progress >= m.target && !state.dailyMissions.claimedIds.includes(m.id);
    }).length;
  }, [state.dailyMissions]);

  const toggleTab = (tab: Exclude<DrawerTab, 'NONE'>) => {
    setActiveTab((prev) => (prev === tab ? 'NONE' : tab));
  };

  const featuredTitle = featuredCard
    ? featuredCard.lang === 'AR'
      ? featuredCard.title
      : isArabic && featuredCard.titleAr
      ? featuredCard.titleAr
      : featuredCard.title
    : '';

  return (
    <section
      className="card arcade-gm-hub stack-sm"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="arcade-gamification-hud"
    >
      {/* Top Row: Rank Progress + Compact Metrics */}
      <div className="arcade-gm-top">
        <div className="arcade-rank-block">
          <div className="arcade-rank-icon" aria-hidden="true">
            {rank.icon}
          </div>
          <div className="arcade-rank-meta">
            <div className="row-between" style={{ gap: 8 }}>
              <span className={`arcade-rank-name ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? rank.nameAr : rank.nameEn}
              </span>
              <span className={`xs muted mono ${isArabic ? 'arabic-text' : ''}`}>
                {rank.nextThreshold ? (
                  isArabic ? (
                    <><bdi dir="ltr">{state.totalScore.toLocaleString()} / {rank.nextThreshold.toLocaleString()}</bdi> نقطة</>
                  ) : (
                    <bdi dir="ltr">{state.totalScore.toLocaleString()} / {rank.nextThreshold.toLocaleString()} pts</bdi>
                  )
                ) : isArabic ? (
                  <><bdi dir="ltr">{state.totalScore.toLocaleString()}</bdi> نقطة · الأعلى</>
                ) : (
                  <bdi dir="ltr">{state.totalScore.toLocaleString()} pts · MAX</bdi>
                )}
              </span>
            </div>
            <div
              className="arcade-rank-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={rank.progressPct}
              aria-label={isArabic ? 'تقدّم رتبة الأركيد' : 'Arcade rank progress'}
            >
              <div
                className="arcade-rank-fill"
                style={{ transform: `scaleX(${Math.max(0.03, rank.progressPct / 100)})` }}
              />
            </div>
          </div>
        </div>

        <div className="arcade-stat-strip" role="list" aria-label={isArabic ? 'إحصائيات الأركيد' : 'Arcade stats'}>
          <div className="arcade-stat-item" role="listitem" data-testid="arcade-coins-value">
            <span aria-hidden="true">🪙</span>
            <bdi dir="ltr" className="mono">{state.coins.toLocaleString()}</bdi>
            <span className={`arcade-stat-lbl ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'عملات' : 'Coins'}
            </span>
          </div>
          <div className="arcade-stat-item" role="listitem">
            <span aria-hidden="true">⭐</span>
            <bdi dir="ltr" className="mono">
              {totalStars}/{totalMaxStars}
            </bdi>
            <span className={`arcade-stat-lbl ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'نجوم' : 'Stars'}
            </span>
          </div>
          <div className="arcade-stat-item" role="listitem">
            <span aria-hidden="true">🔥</span>
            <bdi dir="ltr" className="mono">{isArabic ? state.arcadeStreakDays : `${state.arcadeStreakDays}d`}</bdi>
            <span className={`arcade-stat-lbl ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'يوم' : 'Streak'}
            </span>
          </div>
          <div className="arcade-stat-item" role="listitem">
            <span aria-hidden="true">🏆</span>
            <bdi dir="ltr" className="mono">
              {unlockedCount}/{achievements.length}
            </bdi>
            <span className={`arcade-stat-lbl ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'كؤوس' : 'Trophies'}
            </span>
          </div>
        </div>
      </div>

      {/* Spotlight Row: Daily Featured 2x + Surprise Me */}
      {featuredCard ? (
        <div className="arcade-featured-bar">
          <div className="arcade-featured-info">
            <span className={`arcade-2x-tag ${isArabic ? 'arabic-text' : 'mono'}`}>
              {isArabic ? 'عملات ×2' : '2× COINS'}
            </span>
            <span className="arcade-featured-icon" aria-hidden="true">{featuredCard.icon}</span>
            <div className="arcade-featured-text">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'لعبة اليوم المميزة' : "Today's Featured Game"}
              </span>
              <strong className={`small ${featuredCard.lang === 'AR' || isArabic ? 'arabic-text' : ''}`}>
                {featuredTitle}
              </strong>
            </div>
          </div>
          <div className="arcade-featured-actions">
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onLaunchFeatured(featuredCard.id)}
              data-testid="arcade-featured-play-btn"
            >
              {isArabic ? 'العب 2× ←' : 'Play 2× →'}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={onSurpriseMe}
              data-testid="arcade-surprise-btn"
            >
              {isArabic ? '🎲 فاجئني' : '🎲 Surprise Me'}
            </button>
          </div>
        </div>
      ) : null}

      {/* Expandable Interactive Drawer Tabs */}
      <div className="arcade-gm-tabs" role="tablist" aria-label={isArabic ? 'مركز مكافآت الأركيد' : 'Arcade rewards hub'}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'MISSIONS'}
          className={`arcade-gm-tab ${activeTab === 'MISSIONS' ? 'is-active' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => toggleTab('MISSIONS')}
          data-testid="arcade-tab-missions"
        >
          <span>🎯 {isArabic ? 'المهام اليومية' : 'Daily Missions'}</span>
          {claimableCount > 0 ? (
            <span className="arcade-tab-alert mono" dir="ltr" data-testid="arcade-missions-badge">
              {claimableCount}
            </span>
          ) : (
            <span className="xs muted mono" dir="ltr">
              {state.dailyMissions.claimedIds.length}/{DAILY_ARCADE_MISSIONS.length}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'SHOP'}
          className={`arcade-gm-tab ${activeTab === 'SHOP' ? 'is-active' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => toggleTab('SHOP')}
          data-testid="arcade-tab-shop"
        >
          <span>🛒 {isArabic ? 'متجر القوى' : 'Power-Up Shop'}</span>
          <span className="xs muted mono" dir="ltr">
            {Object.values(state.inventory).reduce((s, n) => s + n, 0)}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'TROPHIES'}
          className={`arcade-gm-tab ${activeTab === 'TROPHIES' ? 'is-active' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => toggleTab('TROPHIES')}
          data-testid="arcade-tab-trophies"
        >
          <span>🏆 {isArabic ? 'الكؤوس' : 'Trophies'}</span>
          <span className="xs muted mono" dir="ltr">
            {unlockedCount}/{achievements.length}
          </span>
        </button>
      </div>

      {/* Tab Content: Daily Missions */}
      {activeTab === 'MISSIONS' ? (
        <div className="arcade-drawer-panel stack-xs" role="tabpanel" data-testid="arcade-panel-missions">
          {DAILY_ARCADE_MISSIONS.map((m) => {
            const cur = Math.min(m.target, state.dailyMissions.progress[m.metric] || 0);
            const pct = Math.round((cur / m.target) * 100);
            const isClaimed = state.dailyMissions.claimedIds.includes(m.id);
            const isReady = cur >= m.target && !isClaimed;
            return (
              <div
                key={m.id}
                className={`arcade-mission-row ${isReady ? 'is-ready' : ''} ${isClaimed ? 'is-claimed' : ''}`}
                data-testid={`arcade-mission-${m.id}`}
              >
                <span className="arcade-mission-icon" aria-hidden="true">{m.icon}</span>
                <div className="arcade-mission-main">
                  <div className="row-between" style={{ gap: 8 }}>
                    <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                      {isArabic ? m.titleAr : m.titleEn}
                    </strong>
                    <span className="xs muted mono" dir="ltr">{cur}/{m.target}</span>
                  </div>
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                    {isArabic ? m.descAr : m.descEn}
                  </span>
                  <div className="arcade-mini-track">
                    <div
                      className="arcade-mini-fill"
                      style={{ transform: `scaleX(${Math.max(0.02, pct / 100)})` }}
                    />
                  </div>
                </div>
                <div className="arcade-mission-reward">
                  {isClaimed ? (
                    <span className={`arcade-claimed-lbl xs ${isArabic ? 'arabic-text' : ''}`}>
                      {isArabic ? '✓ تم الاستلام' : '✓ Claimed'}
                    </span>
                  ) : isReady ? (
                    <button
                      type="button"
                      className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() => onClaimMission(m.id)}
                      data-testid={`arcade-claim-${m.id}`}
                    >
                      {isArabic ? `استلام +${m.rewardCoins}` : `Claim +${m.rewardCoins}🪙`}
                    </button>
                  ) : (
                    <span className="xs mono muted" dir="ltr">
                      +{m.rewardCoins}🪙 · +{m.rewardXp}XP
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Tab Content: Power-Up Shop */}
      {activeTab === 'SHOP' ? (
        <div className="arcade-drawer-panel arcade-shop-grid" role="tabpanel" data-testid="arcade-panel-shop">
          {POWER_UP_CATALOG.map((item) => {
            const owned = state.inventory[item.id] || 0;
            const canAfford = state.coins >= item.cost;
            return (
              <div key={item.id} className="arcade-shop-card" data-testid={`arcade-shop-item-${item.id}`}>
                <div className="row-between" style={{ gap: 6 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="arcade-shop-icon" aria-hidden="true">{item.icon}</span>
                    <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                      {isArabic ? item.nameAr : item.nameEn}
                    </strong>
                  </div>
                  <span className="xs mono arcade-owned-count" dir="ltr" data-testid={`arcade-owned-${item.id}`}>
                    ×{owned}
                  </span>
                </div>
                <p className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                  {isArabic ? item.descAr : item.descEn}
                </p>
                <button
                  type="button"
                  className={`btn ${canAfford ? 'btn-primary' : 'btn-outline'} btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  disabled={!canAfford}
                  onClick={() => onBuyPowerUp(item.id)}
                  data-testid={`arcade-buy-${item.id}`}
                >
                  {isArabic ? (
                    <>شراء · <bdi dir="ltr">{item.cost} 🪙</bdi></>
                  ) : (
                    <>Buy · <bdi dir="ltr">{item.cost} 🪙</bdi></>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Tab Content: Trophy Cabinet */}
      {activeTab === 'TROPHIES' ? (
        <div className="arcade-drawer-panel arcade-trophy-grid" role="tabpanel" data-testid="arcade-panel-trophies">
          {achievements.map((ach) => {
            const pct = Math.round((ach.progress / ach.target) * 100);
            return (
              <div
                key={ach.id}
                className={`arcade-trophy-card ${ach.unlocked ? 'is-unlocked' : 'is-locked'}`}
              >
                <div className="row-between" style={{ gap: 6 }}>
                  <span className="arcade-trophy-icon" aria-hidden="true">{ach.icon}</span>
                  <span className="xs mono muted" dir="ltr">
                    {ach.unlocked ? '✓' : `${ach.progress}/${ach.target}`}
                  </span>
                </div>
                <strong className={`xs ${isArabic ? 'arabic-text' : ''}`}>
                  {isArabic ? ach.titleAr : ach.titleEn}
                </strong>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontSize: '0.72rem' }}>
                  {isArabic ? ach.descAr : ach.descEn}
                </span>
                {!ach.unlocked ? (
                  <div className="arcade-mini-track">
                    <div
                      className="arcade-mini-fill"
                      style={{ transform: `scaleX(${Math.max(0.02, pct / 100)})` }}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
};
