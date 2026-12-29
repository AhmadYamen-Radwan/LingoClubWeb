import React from 'react';
import { useApp } from '../context/AppContext';
import { avatarColorForTag } from '../utils/constants';

export const GlobalTeamLeaderboard: React.FC<{
  compact?: boolean;
  onHostArcadeClick?: () => void;
}> = ({ compact = false, onHostArcadeClick }) => {
  const {
    globalTeamLeaderboard,
    activeArcadeRooms,
    activeHostArcadeRooms,
    openTeamBuzzer,
    navigate,
    isArabic,
    uiStrings,
  } = useApp();
  const t = uiStrings.teams;
  const list = (compact ? globalTeamLeaderboard.slice(0, 4) : globalTeamLeaderboard).slice(0, 5);
  const maxPoints = Math.max(100, ...list.map((team) => team.totalPoints));
  const liveRoomsTotal = activeArcadeRooms.length + activeHostArcadeRooms.length;

  return (
    <section className="card stack-sm" aria-label={t.ariaLabel}>
      <div className="row-between row-wrap">
        <div className="stack-xs">
          <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {t.heading}
          </h3>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {liveRoomsTotal > 0 ? t.liveMatchesSub(liveRoomsTotal) : t.idleSub}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() =>
              openTeamBuzzer({
                contextKey: 'club_global',
                title: t.buzzerTitle,
                prompt: t.buzzerPrompt,
              })
            }
          >
            {t.buzzerBtn}
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => (onHostArcadeClick ? onHostArcadeClick() : navigate('arcade'))}
          >
            {t.hostMatchBtn}
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
          {t.emptyPrompt}
        </p>
      ) : (
        <div className="stack-xs">
          {list.map((team, idx) => {
            const pct = Math.max(6, Math.round((team.totalPoints / maxPoints) * 100));
            const colorHex = avatarColorForTag(team.accentColor);
            const localizedName = t.defaultTeamNames[team.id] || team.name;
            return (
              <div
                key={team.id}
                className={`gtl-row ${idx === 0 ? 'leader' : ''} ${team.isMine ? 'mine' : ''}`}
              >
                <span className="mono small" style={{ width: 24, fontWeight: 800 }}>
                  #{idx + 1}
                </span>
                <div className="gtl-avatar" style={{ background: colorHex }}>
                  {team.name.replace('Team ', '').slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 stack-xs" style={{ gap: 4 }}>
                  <div className="row-between">
                    <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                      {localizedName} {team.isMine ? t.yourTeamTag : ''}
                    </span>
                    <span className={`mono small tabular-nums ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                      <bdi dir="ltr">{team.totalPoints.toLocaleString()}</bdi> {t.ptsUnit}
                    </span>
                  </div>
                  <div className="gtl-bar">
                    <div className="gtl-bar-fill" style={{ width: `${pct}%`, background: colorHex }} />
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
