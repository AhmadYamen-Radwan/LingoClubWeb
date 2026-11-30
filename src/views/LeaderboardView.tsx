import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { avatarColorForTag, CEFR_LEVELS } from '../utils/constants';
import { TrophyCanvas } from '../components/Canvas3D';
import { GlobalTeamLeaderboard } from '../components/GlobalTeamLeaderboard';
import { CefrBadge } from '../components/CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

export const LeaderboardView: React.FC = () => {
  const { globalScores, currentUid, navigate, sfx, isArabic, tr } = useApp();
  const [cefrFilter, setCefrFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');

  const modeLabel = (m: string) => {
    if (!isArabic) return m === 'ALL' ? 'All Modes' : m.replace('_', ' ');
    if (m === 'ALL') return 'كل الأوضاع';
    if (m === 'LIVE_QUIZ') return 'مسابقة مباشرة';
    if (m === 'SOLO_BLITZ') return 'تحدّي سريع';
    if (m === 'ARCADE') return 'أركيد فردي';
    if (m === 'ARCADE_TEAM') return 'أركيد فرق';
    return m.replace('_', ' ');
  };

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
            <h1 className="display-title" style={{ margin: 0 }}>
              {tr('🏆 Global Hall of Fame', '🏆 لوحة الصدارة العالمية')}
            </h1>
            <span className="small muted">
              {tr(
                'Live host team standings & top individual quiz & arcade champions',
                'ترتيب فرق المضيفين المباشر وأبطال المسابقات والأركيد'
              )}
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
          {tr('← Home', '← الرئيسية')}
        </button>
      </div>

      <GlobalTeamLeaderboard onHostArcadeClick={() => navigate('arcade')} />

      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('Individual Champions', 'الأبطال الفرديّين')}
          </h2>
          <div className="row-wrap">
            {['ALL', 'LIVE_QUIZ', 'SOLO_BLITZ', 'ARCADE', 'ARCADE_TEAM'].map((m) => (
              <button
                key={m}
                type="button"
                className={`chip ${modeFilter === m ? 'selected' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setModeFilter(m);
                }}
              >
                {modeLabel(m)}
              </button>
            ))}
          </div>
        </div>

        <div className="row-wrap">
          {['ALL', ...CEFR_LEVELS].map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`chip ${cefrFilter === lvl ? 'selected' : ''}`}
              onClick={() => setCefrFilter(lvl)}
            >
              {lvl === 'ALL' ? tr('ALL', 'الكل') : lvl}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <p className="small muted" style={{ margin: '12px 0' }}>
            {tr(
              'No scores recorded yet for this filter. Play Quiz Clash or Arcade to claim #1!',
              'لسّا ما في نتائج بهاد الفلتر. العب مسابقة أو أركيد وتصدّر المركز الأوّل!'
            )}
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
                      <bdi>{item.playerName}</bdi> {mine ? tr('(You)', '(إنت)') : ''}
                    </span>
                    <span
                      dir={resolveTextDirection(item.quizTitle)}
                      className={`xs muted bidi-auto ${hasArabicChars(item.quizTitle) ? 'arabic-text' : ''}`}
                    >
                      {item.quizTitle} · {item.accuracyPct}% {tr('acc', 'دقّة')}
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
