import React, { useEffect, useState } from 'react';
import { RevealStandingEntry } from '../types';
import { avatarColorForTag } from '../utils/constants';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

const RANK_MEDAL = (rank: number): string => {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return `#${rank}`;
};

export interface PostQuestionLeaderboardPanelProps {
  title: string;
  standings: RevealStandingEntry[];
  hostUid?: string;
  showMomentum?: boolean;
  onKickPlayer?: (playerUid: string, nickname: string) => void;
}

export const PostQuestionLeaderboardPanel: React.FC<PostQuestionLeaderboardPanelProps> = ({
  title,
  standings,
  hostUid,
  showMomentum = true,
  onKickPlayer,
}) => {
  const [confirmKickUid, setConfirmKickUid] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmKickUid) return;
    const timer = window.setTimeout(() => setConfirmKickUid(null), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmKickUid]);

  return (
    <section
      className="card stack-sm"
      aria-label="Post-question reveal leaderboard"
      data-testid="post-question-leaderboard"
      style={{ border: '1.5px solid var(--primary)', background: 'var(--surface)' }}
    >
      <div className="row-between row-wrap">
        <h3 className="card-title" style={{ margin: 0 }}>
          {title}
        </h3>
        <span className="xs muted">{standings.length} contender(s)</span>
      </div>

      {standings.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          No players scored on this round yet.
        </p>
      ) : (
        <div className="stack-xs">
          {standings.slice(0, 8).map((entry) => {
            const colorHex = avatarColorForTag(entry.avatarColor);
            const isRoomHost = Boolean(hostUid && entry.playerUid === hostUid);
            const canKick = Boolean(onKickPlayer && !isRoomHost && !entry.isCurrentUser);
            const isConfirmingKick = confirmKickUid === entry.playerUid;
            const rankDelta = typeof entry.rankDelta === 'number' ? entry.rankDelta : 0;
            const streakBonus = Number(entry.streakBonus || 0);
            const isComeback = showMomentum && Boolean(entry.isComeback);
            const isOnFire = showMomentum && Boolean(entry.isOnFire);

            return (
              <div
                key={entry.playerUid}
                className={`gtl-row ${entry.rank === 1 ? 'leader' : ''} ${entry.isCurrentUser ? 'mine' : ''} ${isComeback ? 'lb-row-comeback' : ''}`}
                data-testid={`reveal-standing-row-${entry.rank}`}
              >
                <span className="mono" style={{ width: 30, fontWeight: 800, textAlign: 'center', flexShrink: 0 }}>
                  {RANK_MEDAL(entry.rank)}
                </span>
                <div className="gtl-avatar" style={{ background: colorHex }}>
                  {entry.nickname.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 stack-xs" style={{ gap: 4, minWidth: 0 }}>
                  <div className="row-between row-wrap" style={{ gap: 6 }}>
                    <div className="row row-wrap" style={{ gap: 6, minWidth: 0 }}>
                      <span
                        dir={resolveTextDirection(entry.nickname)}
                        className={`small bidi-auto ${hasArabicChars(entry.nickname) ? 'arabic-text' : ''}`}
                        style={{ fontWeight: 800 }}
                      >
                        {entry.nickname} {isRoomHost ? '👑 Host' : ''} {entry.isCurrentUser ? '(You)' : ''}
                      </span>
                      {showMomentum && rankDelta !== 0 ? (
                        <span
                          className={`lb-rank-delta ${rankDelta > 0 ? 'is-up' : 'is-down'}`}
                          data-testid={`rank-delta-${entry.rank}`}
                          aria-label={rankDelta > 0 ? `Moved up ${rankDelta} places` : `Moved down ${Math.abs(rankDelta)} places`}
                        >
                          {rankDelta > 0 ? `▲ +${rankDelta}` : `▼ ${rankDelta}`}
                        </span>
                      ) : null}
                      {isComeback ? (
                        <span className="lb-comeback-badge" data-testid={`comeback-badge-${entry.rank}`}>
                          ⚡ Comeback!
                        </span>
                      ) : null}
                    </div>
                    <div className="row row-wrap" style={{ gap: 6, alignItems: 'center' }}>
                      {entry.answeredThisQuestion ? (
                        <span
                          className="badge-pill"
                          style={{
                            background: entry.lastAnswerCorrect ? 'var(--tertiary-soft)' : 'var(--secondary-soft)',
                            color: entry.lastAnswerCorrect ? 'var(--on-tertiary-soft)' : 'var(--on-secondary-soft)',
                          }}
                        >
                          {entry.lastAnswerCorrect ? `+${entry.lastPointsEarned}` : '+0'}
                        </span>
                      ) : null}
                      {showMomentum && streakBonus > 0 ? (
                        <span className="lb-streak-bonus-badge" data-testid={`streak-bonus-${entry.rank}`}>
                          +{streakBonus} streak
                        </span>
                      ) : null}
                      {entry.streak >= 2 ? (
                        <span
                          className={`badge-pill ${isOnFire ? 'lb-on-fire-badge' : ''}`}
                          style={
                            isOnFire
                              ? undefined
                              : { background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }
                          }
                        >
                          🔥 {entry.streak}{isOnFire ? 'x' : ''}
                        </span>
                      ) : null}
                      <span className="mono small tabular-nums" style={{ fontWeight: 800 }}>
                        {entry.score.toLocaleString()} pts
                      </span>
                      {canKick ? (
                        <button
                          type="button"
                          className={`btn btn-sm lb-kick-btn ${isConfirmingKick ? 'btn-danger-soft' : 'btn-ghost'}`}
                          data-testid={`leaderboard-kick-${entry.playerUid}`}
                          aria-label={
                            isConfirmingKick
                              ? `Confirm removing ${entry.nickname}`
                              : `Remove ${entry.nickname}`
                          }
                          onClick={() => {
                            if (isConfirmingKick) {
                              setConfirmKickUid(null);
                              onKickPlayer?.(entry.playerUid, entry.nickname);
                            } else {
                              setConfirmKickUid(entry.playerUid);
                            }
                          }}
                        >
                          {isConfirmingKick ? 'Kick?' : '✕'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
