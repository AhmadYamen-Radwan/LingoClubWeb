import React from 'react';
import { useApp } from '../context/AppContext';
import { avatarColorForTag } from '../utils/constants';

export const GlobalTeamLeaderboard: React.FC<{
  compact?: boolean;
  onHostArcadeClick?: () => void;
}> = ({ compact = false, onHostArcadeClick }) => {
  const { globalTeamLeaderboard, activeArcadeRooms, activeHostArcadeRooms, openTeamBuzzer, navigate, tr } = useApp();
  const list = (compact ? globalTeamLeaderboard.slice(0, 4) : globalTeamLeaderboard).slice(0, 5);
  const maxPoints = Math.max(100, ...list.map((t) => t.totalPoints));
  const liveRoomsTotal = activeArcadeRooms.length + activeHostArcadeRooms.length;

  return (
    <section className="card stack-sm" aria-label={tr('Global Team Standings', 'ترتيب الفرق العالمي')}>
      <div className="row-between row-wrap">
        <div className="stack-xs">
          <h3 className="card-title" style={{ margin: 0 }}>
            {tr('Global Team Standings (Top 5)', 'ترتيب الفرق العالمي (أفضل 5)')}
          </h3>
          <span className="xs muted">
            {liveRoomsTotal > 0
              ? tr(
                  `${liveRoomsTotal} live host multiplayer match(es) active right now`,
                  `في ${liveRoomsTotal} مباراة جماعية شغّالة هلق`
                )
              : tr(
                  'Live combined scores across host multiplayer rooms & team buzzers',
                  'مجموع النقاط المباشرة من غرف اللعب الجماعي وجرس الفرق'
                )}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() =>
              openTeamBuzzer({
                contextKey: 'club_global',
                title: tr('Club Team Buzzer', 'جرس فرق النادي'),
                prompt: tr('First team to buzz gets 5 seconds to answer!', 'أوّل فريق بيكبس الجرس إله 5 ثواني ليجاوب!'),
              })
            }
          >
            {tr('🚨 Buzzer', '🚨 الجرس')}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => (onHostArcadeClick ? onHostArcadeClick() : navigate('arcade'))}
          >
            {tr('🎮 Host Match', '🎮 استضف مباراة')}
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          {tr(
            'Host a multiplayer Arcade or Quiz match to start scoring team points!',
            'بلّش استضافة مباراة أركيد أو مسابقة جماعية لتجمعوا نقاط الفريق!'
          )}
        </p>
      ) : (
        <div className="stack-xs">
          {list.map((team, idx) => {
            const pct = Math.max(6, Math.round((team.totalPoints / maxPoints) * 100));
            const colorHex = avatarColorForTag(team.accentColor);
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
                    <span className="small" style={{ fontWeight: 800 }}>
                      {team.name} {team.isMine ? tr('(Your Team)', '(فريقك)') : ''}
                    </span>
                    <span className="mono small tabular-nums" style={{ fontWeight: 800 }}>
                      {team.totalPoints.toLocaleString()} {tr('pts', 'نقطة')}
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
