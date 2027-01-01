import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { avatarColorForTag, CEFR_LEVELS } from '../utils/constants';
import { TrophyCanvas } from '../components/Canvas3D';
import { GlobalTeamLeaderboard } from '../components/GlobalTeamLeaderboard';
import { CefrBadge } from '../components/CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

export const LeaderboardView: React.FC = () => {
  const { globalScores, currentUid, navigate, sfx, isArabic, uiStrings } = useApp();
  const [cefrFilter, setCefrFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');
  const v = uiStrings.views;

  const filtered = useMemo(() => {
    return globalScores.filter((s) => {
      if (cefrFilter !== 'ALL' && s.cefrLevel !== cefrFilter) return false;
      if (modeFilter !== 'ALL' && s.gameMode !== modeFilter) return false;
      return true;
    });
  }, [cefrFilter, globalScores, modeFilter]);

  return (
    <div className="stack-lg" data-testid="leaderboard-view">
      <div className="row-between row-wrap">
        <div className="row">
          <TrophyCanvas size={72} />
          <div className="stack-xs" style={{ gap: 2 }}>
            <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {v.leaderboardTitle}
            </h1>
            <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
              {v.leaderboardSubtitle}
            </span>
          </div>
        </div>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => navigate('home')}
        >
          {uiStrings.nav.backHomeBtn}
        </button>
      </div>

      <GlobalTeamLeaderboard onHostArcadeClick={() => navigate('arcade')} />

      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {v.individualChampions}
          </h2>
          <div className="row-wrap">
            {['ALL', 'LIVE_QUIZ', 'SOLO_BLITZ', 'ARCADE', 'ARCADE_TEAM'].map((m) => (
              <button
                key={m}
                type="button"
                className={`chip ${modeFilter === m ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setModeFilter(m);
                }}
              >
                {v.modeLabels[m] || m.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="row-wrap">
          {['ALL', ...CEFR_LEVELS].map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`chip ${cefrFilter === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setCefrFilter(lvl)}
            >
              {lvl === 'ALL' ? v.allChip : lvl}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: '12px 0' }}>
            {v.noScoresForFilter}
          </p>
        ) : (
          <div className="stack-xs">
            {filtered.map((item, idx) => {
              const mine = item.userId === currentUid;
              const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
              return (
                <div
                  key={item.id || `${item.playerName}_${idx}`}
                  className={`reveal-lb-row ${idx < 3 ? 'top3' : ''} ${mine ? 'mine' : ''}`}
                >
                  <div className="reveal-lb-rank">{medal}</div>
                  <div
                    className="gtl-avatar"
                    style={{
                      width: 34,
                      height: 34,
                      background: avatarColorForTag(item.avatarColor),
                    }}
                  >
                    {item.playerName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 stack-xs" style={{ gap: 2, minWidth: 0 }}>
                    <span
                      dir={resolveTextDirection(item.playerName)}
                      className={`small bidi-auto ${hasArabicChars(item.playerName) ? 'arabic-text' : ''}`}
                      style={{ fontWeight: 800 }}
                    >
                      <bdi>{item.playerName}</bdi> {mine ? v.youTag : ''}
                    </span>
                    <span
                      dir={resolveTextDirection(item.quizTitle)}
                      className={`xs muted bidi-auto ${hasArabicChars(item.quizTitle) ? 'arabic-text' : ''}`}
                    >
                      {item.quizTitle} · {v.accShort(item.accuracyPct)}
                    </span>
                  </div>
                  <CefrBadge level={item.cefrLevel} />
                  <span className="mono small tabular-nums" style={{ fontWeight: 800 }}>
                    {item.score.toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
