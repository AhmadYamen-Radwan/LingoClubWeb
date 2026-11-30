import React from 'react';
import { RevealStandingEntry } from '../types';
import { avatarColorForTag } from '../utils/constants';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { useUiLanguage } from '../hooks/useUiLanguage';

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
}

export const PostQuestionLeaderboardPanel: React.FC<PostQuestionLeaderboardPanelProps> = ({
  title,
  standings,
  hostUid,
}) => {
  const { isArabic } = useUiLanguage();

  return (
    <section
      className="card stack-sm"
      aria-label={isArabic ? 'ترتيب المتسابقين بعد السؤال' : 'Post-question reveal leaderboard'}
      data-testid="post-question-leaderboard"
      style={{ border: '1.5px solid var(--primary)', background: 'var(--surface)' }}
    >
      <div className="row-between row-wrap">
        <h3 className="card-title" style={{ margin: 0 }}>
          {title}
        </h3>
        <span className="xs muted">
          {isArabic ? `${standings.length} متسابق` : `${standings.length} contender(s)`}
        </span>
      </div>

      {standings.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          {isArabic ? 'ما حدا سجّل نقاط بهالجولة لهلق.' : 'No players scored on this round yet.'}
        </p>
      ) : (
        <div className="stack-xs">
          {standings.slice(0, 8).map((entry) => {
            const colorHex = avatarColorForTag(entry.avatarColor);
            const isRoomHost = Boolean(hostUid && entry.playerUid === hostUid);
            return (
              <div
                key={entry.playerUid}
                className={`gtl-row ${entry.rank === 1 ? 'leader' : ''} ${entry.isCurrentUser ? 'mine' : ''}`}
                data-testid={`reveal-standing-row-${entry.rank}`}
              >
                <span className="mono" style={{ width: 30, fontWeight: 800, textAlign: 'center' }}>
                  {RANK_MEDAL(entry.rank)}
                </span>
                <div className="gtl-avatar" style={{ background: colorHex }}>
                  {entry.nickname.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 stack-xs" style={{ gap: 2 }}>
                  <div className="row-between row-wrap">
                    <span
                      dir={resolveTextDirection(entry.nickname)}
                      className={`small bidi-auto ${hasArabicChars(entry.nickname) ? 'arabic-text' : ''}`}
                      style={{ fontWeight: 800 }}
                    >
                      {entry.nickname}{' '}
                      {isRoomHost ? (isArabic ? '👑 المضيف' : '👑 Host') : ''}{' '}
                      {entry.isCurrentUser ? (isArabic ? '(إنت)' : '(You)') : ''}
                    </span>
                    <div className="row" style={{ gap: 6 }}>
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
                      {entry.streak >= 2 ? (
                        <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
                          🔥 {entry.streak}
                        </span>
                      ) : null}
                      <span className="mono small tabular-nums" style={{ fontWeight: 800 }}>
                        {entry.score.toLocaleString()} {isArabic ? 'نقطة' : 'pts'}
                      </span>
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
