import React, { useCallback, useEffect, useState } from 'react';
import { ActivityType, HostArcadeRoom } from '../../types';
import { useApp } from '../../context/AppContext';
import { ChessGame } from './games/ChessGame';
import { TarneebGame } from './games/TarneebGame';
import { UnoGame } from './games/UnoGame';
import { TeamFormationGame } from './games/TeamFormationGame';
import {
  TABLETOP_GAME_IDS,
  TabletopGameId,
  TabletopGameStats,
  TabletopMatchResult,
  TabletopOutcome,
  getTabletopRank,
  loadAllTabletopStats,
  recordTabletopMatch,
  saveAllTabletopStats,
} from '../../utils/tabletopGamification';
import {
  loadTabletopStatsFromCloud,
  saveTabletopStatsToCloud,
} from '../../services/tabletopSyncService';
import { clampFirestoreCefrLevel } from '../../utils/weeklyIpa';

interface ArcadeTabletopSectionProps {
  mode: TabletopGameId;
  resetKey: number;
  hostArcadeRoom: HostArcadeRoom | null;
  isArabic: boolean;
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onSoundError: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

export const ArcadeTabletopSection: React.FC<ArcadeTabletopSectionProps> = ({
  mode,
  resetKey,
  hostArcadeRoom,
  isArabic,
  onSoundClick,
  onSoundSuccess,
  onSoundError,
  onToast,
}) => {
  const { profile, currentUid, isOfflineMode, awardActivity, triggerConfetti, signInWithGoogle } =
    useApp();
  const isSignedIn = Boolean(currentUid) && !isOfflineMode;

  const [statsMap, setStatsMap] = useState<Record<TabletopGameId, TabletopGameStats>>(() =>
    loadAllTabletopStats()
  );

  // Sync owner's tabletop stats from Firestore on sign-in
  useEffect(() => {
    if (!isSignedIn) return;
    let active = true;
    void (async () => {
      const results = await Promise.all(
        TABLETOP_GAME_IDS.map((id) => loadTabletopStatsFromCloud(id))
      );
      if (!active) return;
      setStatsMap((prev) => {
        const next = { ...prev };
        let changed = false;
        results.forEach((cloud) => {
          if (!cloud) return;
          const local = prev[cloud.gameId];
          if (cloud.gamesPlayed > local.gamesPlayed || cloud.totalXp > local.totalXp) {
            next[cloud.gameId] = cloud;
            changed = true;
          }
        });
        if (changed) saveAllTabletopStats(next);
        return changed ? next : prev;
      });
    })();
    return () => {
      active = false;
    };
  }, [isSignedIn]);

  const handleRecordOutcome = useCallback(
    (gameId: TabletopGameId, outcome: TabletopOutcome, difficultyBonus = 0, label?: string): TabletopMatchResult => {
      const current = statsMap[gameId];
      const result = recordTabletopMatch(current, gameId, outcome, difficultyBonus);
      const nextMap = { ...statsMap, [gameId]: result.stats };
      setStatsMap(nextMap);
      saveAllTabletopStats(nextMap);

      if (outcome === 'WIN') {
        triggerConfetti(result.stats.currentStreak >= 2 ? 'STREAK' : 'QUIZ_WIN');
      }

      if (isSignedIn) {
        void saveTabletopStatsToCloud(result.stats);
      }

      void awardActivity({
        activityType: ActivityType.GAME,
        title: label || `Tabletop · ${gameId}`,
        cefrLevel: clampFirestoreCefrLevel(String(profile.learningLevel || 'A2')),
        score: result.xpEarned,
        xpDelta: result.xpEarned,
        accuracyPct: outcome === 'WIN' ? 100 : outcome === 'DRAW' ? 75 : 40,
      });

      return result;
    },
    [awardActivity, isSignedIn, profile.learningLevel, statsMap, triggerConfetti]
  );

  const curStats = statsMap[mode];
  const rank = getTabletopRank(curStats.totalXp);
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const statsHud = (
    <div
      className="card tabletop-stats-strip row-between row-wrap"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="tabletop-stats-hud"
    >
      <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
        <span className="badge-pill card-soft-primary xs" style={{ fontWeight: 800 }}>
          {rank.icon} {isArabic ? rank.titleAr : rank.titleEn}
        </span>
        <span className="xs" style={{ fontWeight: 700 }}>
          🏆 {tr('Wins', 'انتصارات')}: <bdi dir="ltr" className="mono">{curStats.wins}</bdi>
        </span>
        <span className="xs" style={{ fontWeight: 700 }}>
          🔥 {tr('Streak', 'سلسلة')}: <bdi dir="ltr" className="mono">{curStats.currentStreak}</bdi>
          {curStats.bestStreak > 0 ? (
            <span className="muted">
              {' '}
              ({tr('Best', 'الأفضل')} <bdi dir="ltr" className="mono">{curStats.bestStreak}</bdi>)
            </span>
          ) : null}
        </span>
      </div>
      <span className="badge-pill tabletop-xp-chip xs" dir="ltr">
        <bdi dir="ltr">{`${curStats.totalXp} XP`}</bdi>
      </span>
    </div>
  );

  if (mode === 'CHESS') {
    const team0Id = hostArcadeRoom?.teams?.[0]?.id;
    const chessSeeds = hostArcadeRoom
      ? Object.values(hostArcadeRoom.players || {})
          .filter((p) => p.nickname)
          .map((p) => ({
            name: p.nickname,
            teamSide: (p.teamId === team0Id ? 'w' : 'b') as 'w' | 'b',
          }))
      : [];
    return (
      <div className="stack-sm">
        {statsHud}
        <ChessGame
          key={`chess-${resetKey}`}
          isArabic={isArabic}
          isSignedIn={isSignedIn}
          defaultPlayerName={profile.displayName || ''}
          roomPlayers={chessSeeds}
          stats={curStats}
          onRecordOutcome={(outcome, bonus) =>
            handleRecordOutcome('CHESS', outcome, bonus, tr('Chess Match', 'مباراة شطرنج'))
          }
          onSoundClick={onSoundClick}
          onSoundSuccess={onSoundSuccess}
          onSoundError={onSoundError}
          onToast={onToast}
          onSignIn={signInWithGoogle}
        />
      </div>
    );
  }

  if (mode === 'TARNEEB') {
    const otherNames = hostArcadeRoom
      ? Object.values(hostArcadeRoom.players || {})
          .map((p) => p.nickname)
          .filter((n) => n && n !== profile.displayName)
      : [];
    return (
      <div className="stack-sm">
        {statsHud}
        <TarneebGame
          key={`tarneeb-${resetKey}`}
          playerName={profile.displayName || 'You'}
          partnerName={otherNames[0]}
          eastName={otherNames[1]}
          westName={otherNames[2]}
          isArabic={isArabic}
          isSignedIn={isSignedIn}
          stats={curStats}
          onRecordOutcome={(outcome, bonus) =>
            handleRecordOutcome('TARNEEB', outcome, bonus, tr('Tarneeb Match', 'مباراة طرنيب'))
          }
          onSoundClick={onSoundClick}
          onSoundSuccess={onSoundSuccess}
          onSoundError={onSoundError}
          onToast={onToast}
          onSignIn={signInWithGoogle}
        />
      </div>
    );
  }

  if (mode === 'UNO') {
    const otherNames = hostArcadeRoom
      ? Object.values(hostArcadeRoom.players || {})
          .map((p) => p.nickname)
          .filter((n) => n && n !== profile.displayName)
      : [];
    return (
      <div className="stack-sm">
        {statsHud}
        <UnoGame
          key={`uno-${resetKey}`}
          playerName={profile.displayName || 'You'}
          botNames={otherNames}
          isArabic={isArabic}
          isSignedIn={isSignedIn}
          stats={curStats}
          onRecordOutcome={(outcome, bonus) =>
            handleRecordOutcome('UNO', outcome, bonus, tr('UNO Match', 'مباراة أونو'))
          }
          onSoundClick={onSoundClick}
          onSoundSuccess={onSoundSuccess}
          onSoundError={onSoundError}
          onToast={onToast}
          onSignIn={signInWithGoogle}
        />
      </div>
    );
  }

  const roomNames = hostArcadeRoom
    ? Object.values(hostArcadeRoom.players || {})
        .map((p) => p.nickname)
        .filter(Boolean)
    : [];
  return (
    <div className="stack-sm">
      {statsHud}
      <TeamFormationGame
        key={`teams-${resetKey}`}
        isArabic={isArabic}
        roomPlayerNames={roomNames}
        stats={curStats}
        onRecordOutcome={(outcome, bonus) =>
          handleRecordOutcome('TEAM_BUILDER', outcome, bonus, tr('Team Match', 'مباراة فرق'))
        }
        onSoundClick={onSoundClick}
        onSoundSuccess={onSoundSuccess}
        onToast={onToast}
      />
    </div>
  );
};
