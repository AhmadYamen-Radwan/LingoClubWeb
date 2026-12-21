import React, { useMemo, useState } from 'react';
import {
  DAILY_SPEAKING_MISSIONS,
  getClaimableSpeakingMissionsCount,
  SpeakingCoachState,
} from '../../utils/speakingCoaching';
import type { SpeakingChallenge } from '../../utils/speakingCompetition';
import { resolveTextDirection } from '../../utils/gameLogic';

export interface SpeakingCoachHudProps {
  state: SpeakingCoachState;
  dailyChallenge?: SpeakingChallenge | null;
  masteredScenesCount?: number;
  totalScenesCount?: number;
  isArabic: boolean;
  onClaimMission: (missionId: string) => void;
  onStartDailyChallenge?: (challenge: SpeakingChallenge) => void;
}

export const SpeakingCoachHud: React.FC<SpeakingCoachHudProps> = ({
  state,
  dailyChallenge,
  masteredScenesCount,
  totalScenesCount,
  isArabic,
  onClaimMission,
  onStartDailyChallenge,
}) => {
  const [missionsOpen, setMissionsOpen] = useState(false);

  const claimableCount = useMemo(
    () => getClaimableSpeakingMissionsCount(state),
    [state]
  );

  const claimedCount = state.dailyMissions.claimedIds.length;

  return (
    <section
      className="card speaking-coach-hud stack-sm"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="speaking-coach-hud"
    >
      <div className="speaking-coach-top">
        <div className="speaking-coach-stats" role="list" aria-label={isArabic ? 'إحصائيات المحادثة' : 'Speaking stats'}>
          <div className="speaking-coach-stat" role="listitem">
            <span aria-hidden="true">🔥</span>
            <bdi dir="ltr" className="mono">{isArabic ? state.streakDays : `${state.streakDays}d`}</bdi>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'يوم' : 'Streak'}
            </span>
          </div>
          <div className="speaking-coach-stat" role="listitem">
            <span aria-hidden="true">⚡</span>
            <bdi dir="ltr" className="mono">{state.bestDuelScore}/100</bdi>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'أفضل منافسة' : 'Best Duel'}
            </span>
          </div>
          <div className="speaking-coach-stat" role="listitem">
            <span aria-hidden="true">🎭</span>
            <bdi dir="ltr" className="mono">
              {typeof masteredScenesCount === 'number' && typeof totalScenesCount === 'number'
                ? `${masteredScenesCount}/${totalScenesCount}`
                : `${state.bestRoleplayScore}%`}
            </bdi>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {typeof masteredScenesCount === 'number'
                ? isArabic ? 'مشاهد متقنة' : 'Scenes'
                : isArabic ? 'أفضل دور' : 'Best Scene'}
            </span>
          </div>
        </div>

        <button
          type="button"
          className={`btn ${claimableCount > 0 ? 'btn-mint' : 'btn-outline'} btn-sm speaking-missions-toggle ${isArabic ? 'arabic-text' : ''}`}
          aria-expanded={missionsOpen}
          onClick={() => setMissionsOpen((v) => !v)}
          data-testid="speaking-missions-toggle"
        >
          <span>🎯 {isArabic ? 'مهام اليوم' : 'Daily Missions'}</span>
          {claimableCount > 0 ? (
            <span className="arcade-tab-alert mono" dir="ltr">
              {claimableCount}
            </span>
          ) : (
            <bdi dir="ltr" className="xs muted mono">
              {claimedCount}/{DAILY_SPEAKING_MISSIONS.length}
            </bdi>
          )}
        </button>
      </div>

      {dailyChallenge && onStartDailyChallenge ? (
        <div className="speaking-daily-spotlight">
          <div className="speaking-daily-info">
            <span className={`speaking-daily-tag ${isArabic ? 'arabic-text' : 'mono'}`}>
              {isArabic ? 'تحدي اليوم' : 'DAILY PROMPT'}
            </span>
            <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
              <strong
                className="small"
                dir={resolveTextDirection(dailyChallenge.title)}
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {dailyChallenge.title}
              </strong>
              <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
                <span
                  className="xs muted mono"
                  dir="ltr"
                  style={{ display: 'inline-flex', direction: 'ltr', alignItems: 'center', gap: 4 }}
                >
                  <span>{dailyChallenge.cefrLevel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{dailyChallenge.targetWords.length}</span>
                </span>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {isArabic ? 'كلمات مستهدفة' : 'target words'}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => onStartDailyChallenge(dailyChallenge)}
            data-testid="speaking-daily-launch-btn"
          >
            {isArabic ? 'جرّب الآن ←' : 'Try Prompt →'}
          </button>
        </div>
      ) : null}

      {missionsOpen ? (
        <div className="stack-xs" data-testid="speaking-missions-panel">
          {DAILY_SPEAKING_MISSIONS.map((m) => {
            const cur = Math.min(m.target, state.dailyMissions.progress[m.metric] || 0);
            const pct = Math.round((cur / m.target) * 100);
            const isClaimed = state.dailyMissions.claimedIds.includes(m.id);
            const isReady = cur >= m.target && !isClaimed;
            return (
              <div
                key={m.id}
                className={`arcade-mission-row ${isReady ? 'is-ready' : ''} ${isClaimed ? 'is-claimed' : ''}`}
                data-testid={`speaking-mission-${m.id}`}
              >
                <span className="arcade-mission-icon" aria-hidden="true">{m.icon}</span>
                <div className="arcade-mission-main">
                  <div className="row-between" style={{ gap: 8 }}>
                    <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                      {isArabic ? m.titleAr : m.titleEn}
                    </strong>
                    <bdi dir="ltr" className="xs muted mono">{cur}/{m.target}</bdi>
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
                      data-testid={`speaking-claim-${m.id}`}
                    >
                      {isArabic ? (
                        <>استلام <bdi dir="ltr">+{m.rewardXp} XP</bdi></>
                      ) : (
                        <>Claim +{m.rewardXp} XP</>
                      )}
                    </button>
                  ) : (
                    <bdi dir="ltr" className="xs mono muted">+{m.rewardXp} XP</bdi>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
};
