import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  DAILY_CHEST_BONUS_XP,
  DailyQuestCloudState,
  InteractiveDailyQuest,
  buildInteractiveDailyQuests,
  getTodayDateKey,
  mergeDailyQuestStates,
  readLocalDailyQuestState,
  writeLocalDailyQuestState,
} from '../utils/dailyQuests';
import { firebaseClient } from '../services/firebaseClient';
import { ActivityType } from '../types';

export interface DailyQuestsCardProps {
  open: boolean;
  onToggle: () => void;
}

export const DailyQuestsCard: React.FC<DailyQuestsCardProps> = ({ open, onToggle }) => {
  const {
    profile,
    sessions,
    cardMasteryMap,
    isOfflineMode,
    user,
    isArabic,
    navigate,
    awardActivity,
    triggerConfetti,
    toast,
  } = useApp();

  const dateKey = getTodayDateKey();
  const [questState, setQuestState] = useState<DailyQuestCloudState>(() =>
    readLocalDailyQuestState(dateKey)
  );
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);

  // Sync today's quest claims from Firestore when signed in
  useEffect(() => {
    const local = readLocalDailyQuestState(dateKey);
    setQuestState(local);
    if (isOfflineMode || !user?.uid) {
      setCloudSynced(false);
      return;
    }
    let active = true;
    void firebaseClient
      .loadDailyQuestState(dateKey)
      .then((remote) => {
        if (!active || !remote) return;
        const merged = mergeDailyQuestStates(local, remote, dateKey);
        writeLocalDailyQuestState(merged);
        setQuestState(merged);
        setCloudSynced(true);
      })
      .catch(() => {
        if (active) setCloudSynced(false);
      });
    return () => {
      active = false;
    };
  }, [dateKey, isOfflineMode, user?.uid]);

  const summary = useMemo(
    () =>
      buildInteractiveDailyQuests({
        profile,
        sessions,
        cardMasteryMap,
        state: questState,
      }),
    [cardMasteryMap, profile, questState, sessions]
  );

  const persistState = async (next: DailyQuestCloudState) => {
    const clean = writeLocalDailyQuestState(next);
    setQuestState(clean);
    if (!isOfflineMode && user?.uid) {
      try {
        await firebaseClient.saveDailyQuestState({
          dateKey: clean.dateKey,
          claimedQuestIds: clean.claimedQuestIds,
          chestClaimed: clean.chestClaimed,
          bonusXpAwarded: clean.bonusXpAwarded,
        });
        setCloudSynced(true);
      } catch {
        setCloudSynced(false);
      }
    }
  };

  const handleClaimQuest = async (q: InteractiveDailyQuest) => {
    if (!q.completed || q.claimed || claimingId) return;
    setClaimingId(q.id);
    try {
      const next: DailyQuestCloudState = {
        dateKey,
        claimedQuestIds: Array.from(new Set([...questState.claimedQuestIds, q.id])),
        chestClaimed: questState.chestClaimed,
        bonusXpAwarded: questState.bonusXpAwarded + q.rewardXp,
        updatedAtMs: Date.now(),
      };
      await persistState(next);
      await awardActivity({
        activityType: ActivityType.WEEKLY_SESSION,
        title: `Daily Quest: ${q.title}`,
        cefrLevel: profile.learningLevel,
        score: q.rewardXp,
        accuracyPct: 100,
        wordsPracticed: 1,
        durationMinutes: 1,
      });
      triggerConfetti('STANDARD');
      toast(
        isArabic
          ? `تم استلام +${q.rewardXp} XP من «${q.arTitle}»!`
          : `Claimed +${q.rewardXp} XP from "${q.title}"!`,
        'info'
      );
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimChest = async () => {
    if (!summary.chestReady || claimingId) return;
    setClaimingId('CHEST');
    try {
      const next: DailyQuestCloudState = {
        dateKey,
        claimedQuestIds: Array.from(
          new Set([
            ...questState.claimedQuestIds,
            ...summary.quests.filter((q) => q.completed).map((q) => q.id),
          ])
        ),
        chestClaimed: true,
        bonusXpAwarded: questState.bonusXpAwarded + DAILY_CHEST_BONUS_XP,
        updatedAtMs: Date.now(),
      };
      await persistState(next);
      await awardActivity({
        activityType: ActivityType.WEEKLY_SESSION,
        title: 'Daily All-Clear Quest Chest',
        cefrLevel: profile.learningLevel,
        score: DAILY_CHEST_BONUS_XP,
        accuracyPct: 100,
        wordsPracticed: 4,
        durationMinutes: 2,
      });
      triggerConfetti('MILESTONE');
      toast(
        isArabic
          ? `🎉 فتحت صندوق اليوم! +${DAILY_CHEST_BONUS_XP} XP`
          : `🎉 Daily Chest unlocked! +${DAILY_CHEST_BONUS_XP} XP`,
        'info'
      );
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <section
      dir={isArabic ? 'rtl' : 'ltr'}
      className="card home-collapsible-card"
      aria-label={isArabic ? 'مهام اليوم' : "Today's Quests"}
      data-testid="daily-quests-section"
    >
      <button
        type="button"
        className="home-collapsible-trigger"
        aria-expanded={open}
        data-testid="toggle-quests-section"
        onClick={onToggle}
      >
        <span className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <span className={`section-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {isArabic ? 'مهام اليوم' : "Today's Quests"}
          </span>
          <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic
              ? `${summary.completedCount}/${summary.quests.length} مكتملة`
              : `${summary.completedCount}/${summary.quests.length} done`}
            {summary.totalClaimableXp > 0 ? (
              <>
                {' · '}
                <strong dir="ltr" className="quest-claimable-xp">
                  +{summary.totalClaimableXp} XP
                </strong>
              </>
            ) : null}
          </span>
        </span>
        <span className={`home-collapsible-chevron ${open ? 'is-open' : ''}`} aria-hidden="true">
          ▾
        </span>
      </button>

      {open ? (
        <div className="home-collapsible-body stack-sm stage-enter">
          {/* Daily Chest Progress Strip */}
          <div className="daily-chest-bar" data-testid="daily-chest-bar">
            <div className="row" style={{ gap: 10, minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: '1.45rem' }} aria-hidden="true">
                {summary.chestClaimed ? '🏆' : summary.chestReady ? '🎁' : '🧰'}
              </span>
              <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                  {summary.chestClaimed ? (
                    isArabic ? 'تم استلام صندوق اليوم!' : 'Daily Chest Claimed!'
                  ) : isArabic ? (
                    <>
                      صندوق التحدي اليومي (<bdi dir="ltr" className="ltr-xp-token">+{DAILY_CHEST_BONUS_XP} XP</bdi>)
                    </>
                  ) : (
                    `Daily Bonus Chest (+${DAILY_CHEST_BONUS_XP} XP)`
                  )}
                </strong>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {summary.chestClaimed
                    ? isArabic
                      ? cloudSynced
                        ? 'محفوظ في حسابك السحابي'
                        : 'محفوظ على هذا الجهاز'
                      : cloudSynced
                        ? 'Synced to your cloud profile'
                        : 'Saved locally on this device'
                    : isArabic
                      ? `أكمل ${summary.quests.length - summary.completedCount} مهمة إضافية لفتح المكافأة`
                      : `Complete ${summary.quests.length - summary.completedCount} more ${summary.quests.length - summary.completedCount === 1 ? 'quest' : 'quests'} to unlock`}
                </span>
              </div>
            </div>
            {summary.chestReady ? (
              <button
                type="button"
                className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                disabled={claimingId !== null}
                data-testid="claim-daily-chest"
                onClick={() => void handleClaimChest()}
              >
                {claimingId === 'CHEST'
                  ? '...'
                  : isArabic
                    ? `استلم +${DAILY_CHEST_BONUS_XP} XP`
                    : `Claim +${DAILY_CHEST_BONUS_XP} XP`}
              </button>
            ) : (
              <span dir="ltr" className="xs mono muted tabular-nums" style={{ fontWeight: 800 }}>
                {summary.completedCount}/{summary.quests.length}
              </span>
            )}
          </div>

          {/* 4 Interactive Quest Cards */}
          <div className="quest-grid">
            {summary.quests.map((q) => {
              const pct = Math.min(100, Math.round((q.current / Math.max(1, q.target)) * 100));
              const canClaim = q.completed && !q.claimed;
              return (
                <div
                  key={q.id}
                  className={`quest-card ${q.completed ? 'is-done' : ''}`}
                  data-testid={`quest-card-${q.id}`}
                >
                  <div className="row-between" style={{ gap: 8 }}>
                    <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                      <span aria-hidden="true">{q.icon}</span>{' '}
                      {isArabic ? q.arTitle : q.title}
                    </strong>
                    <span
                      className={`xs tabular-nums quest-reward-label ${
                        q.claimed ? 'is-claimed' : 'ltr-xp-token'
                      } ${isArabic ? 'arabic-text' : 'mono'}`}
                      dir={q.claimed ? undefined : 'ltr'}
                    >
                      {q.claimed
                        ? isArabic
                          ? '✓ مستلم'
                          : '✓ Claimed'
                        : `+${q.rewardXp} XP`}
                    </span>
                  </div>
                  <p className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                    {isArabic ? q.arDescription : q.description}
                  </p>
                  <div className="stack-xs" style={{ gap: 6, marginTop: 'auto' }}>
                    <div className="progress-track">
                      <div className="progress-fill mint" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="row-between">
                      <span dir="ltr" className="xs mono tabular-nums">
                        {q.current}/{q.target}
                      </span>
                      {canClaim ? (
                        <button
                          type="button"
                          className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                          disabled={claimingId !== null}
                          data-testid={`claim-quest-${q.id}`}
                          onClick={() => void handleClaimQuest(q)}
                        >
                          {claimingId === q.id
                            ? '...'
                            : isArabic
                              ? 'استلم المكافأة'
                              : 'Claim XP'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={`btn btn-sm ${q.claimed ? 'btn-outline' : 'btn-primary'} ${isArabic ? 'arabic-text' : ''}`}
                          onClick={() => navigate(q.route)}
                        >
                          {q.claimed
                            ? isArabic
                              ? 'العب مجدداً'
                              : 'Play Again'
                            : isArabic
                              ? 'انطلق ←'
                              : 'Go →'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
};
