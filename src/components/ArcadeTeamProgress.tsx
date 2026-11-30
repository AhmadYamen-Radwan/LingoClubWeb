import React from 'react';
import { ArcadeTeamMetric, HostArcadeTeamDef } from '../types';
import { avatarColorForTag } from '../utils/constants';
import { useUiLanguage } from '../hooks/useUiLanguage';

export interface ArcadeTeamProgressProps {
  title?: string;
  subtitle?: string;
  roomCode?: string;
  hostName?: string;
  status?: 'LOBBY' | 'PLAYING' | 'FINISHED';
  teams: HostArcadeTeamDef[];
  teamMetrics: Record<string, ArcadeTeamMetric>;
  myTeamId?: string;
  onSelectTeam?: (teamId: string) => void;
}

/**
 * Live-updating Arcade Team Progress dashboard built with CSS Grid & direct data-binding.
 * Displays real-time Points, Tasks Completed, Accuracy %, Streak & Member roster inside the lobby and match stage.
 */
export const ArcadeTeamProgress: React.FC<ArcadeTeamProgressProps> = ({
  title,
  subtitle,
  roomCode,
  hostName,
  status = 'LOBBY',
  teams,
  teamMetrics,
  myTeamId,
  onSelectTeam,
}) => {
  const { isArabic } = useUiLanguage();
  const t = (en: string, ar: string) => (isArabic ? ar : en);
  const resolvedTitle = title || t('Arcade Team Progress', 'تقدّم الفرق بالأركيد');

  const orderedTeams = [...teams].sort((a, b) => {
    const ma = teamMetrics[a.id];
    const mb = teamMetrics[b.id];
    return (mb?.points || 0) - (ma?.points || 0) || (mb?.completedTasks || 0) - (ma?.completedTasks || 0);
  });

  const leaderId = orderedTeams[0]?.id;
  const maxPoints = Math.max(100, ...orderedTeams.map((teamItem) => teamMetrics[teamItem.id]?.points || 0));

  return (
    <section
      className="arcade-team-progress stack-sm"
      aria-label={t('Arcade Team Progress Live Dashboard', 'لوحة تقدّم الفرق المباشرة')}
      data-testid="arcade-team-progress"
    >
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <div className="row-wrap">
            <span className="badge-pill card-soft-primary">{t('📊 LIVE TEAM DASH', '📊 لوحة الفرق لايف')}</span>
            {roomCode ? (
              <span className="badge-pill mono" style={{ background: 'var(--primary)', color: '#FFFFFF' }}>
                PIN: {roomCode}
              </span>
            ) : null}
            <span
              className={`badge-pill ${
                status === 'PLAYING'
                  ? 'card-soft-mint'
                  : status === 'FINISHED'
                  ? 'card-soft-amber'
                  : 'card-soft-secondary'
              }`}
            >
              {status === 'PLAYING'
                ? t('🟢 Match Live', '🟢 اللعب شغّال')
                : status === 'FINISHED'
                ? t('🏁 Complete', '🏁 خلصت الجولة')
                : t('⏳ Host Lobby', '⏳ غرفة الانتظار')}
            </span>
          </div>
          <h3 className="card-title" style={{ margin: 0 }}>
            {resolvedTitle}
          </h3>
          {subtitle || hostName ? (
            <span className="xs muted">
              {subtitle || t(`Hosted by ${hostName} · Real-time CSS Grid team metrics`, `بضيافة ${hostName} · نتائج الفرق لحظة بلحظة`)}
            </span>
          ) : null}
        </div>
      </div>

      {/* Outer CSS Grid for team cards */}
      <div className="arcade-team-grid">
        {orderedTeams.map((team, idx) => {
          const metric: ArcadeTeamMetric = teamMetrics[team.id] || {
            teamId: team.id,
            teamName: team.name,
            accentColor: team.accentColor,
            points: 0,
            completedTasks: 0,
            targetTasks: 8,
            attemptedTasks: 0,
            correctTasks: 0,
            accuracyPct: 100,
            streak: 0,
            memberNames: [],
            lastEvent: t('Ready in lobby', 'جاهز بالانتظار'),
          };

          const hex = avatarColorForTag(team.accentColor);
          const taskPct = Math.min(
            100,
            Math.round((metric.completedTasks / Math.max(1, metric.targetTasks)) * 100)
          );
          const pointSharePct = Math.max(6, Math.round((metric.points / maxPoints) * 100));
          const isLeader = team.id === leaderId && metric.points > 0;
          const isMine = myTeamId === team.id;

          return (
            <article
              key={team.id}
              className={`arcade-team-card ${isLeader ? 'leader' : ''} ${isMine ? 'mine' : ''}`}
              style={{ ['--team-accent' as string]: hex }}
              data-testid={`arcade-team-card-${team.id}`}
            >
              <div className="arcade-team-card-head">
                <div className="row" style={{ gap: 8, minWidth: 0 }}>
                  <div className="gtl-avatar" style={{ background: hex, width: 32, height: 32, fontSize: '0.8rem' }}>
                    {team.name.replace('Team ', '').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                    <strong className="small" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {isLeader ? '👑 ' : `#${idx + 1} `}
                      {team.name}
                    </strong>
                    <span className="xs muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {metric.memberNames.length > 0
                        ? metric.memberNames.join('، ')
                        : t('No players assigned', 'ما في حدا بالفريق لهلق')}
                    </span>
                  </div>
                </div>

                {onSelectTeam ? (
                  <button
                    type="button"
                    className={`btn btn-sm ${isMine ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => onSelectTeam(team.id)}
                  >
                    {isMine ? t('✓ My Team', '✓ فريقي') : t('Join Team', 'فوت عالفريق')}
                  </button>
                ) : isMine ? (
                  <span className="badge-pill card-soft-primary">{t('You', 'إنت')}</span>
                ) : null}
              </div>

              {/* Inner CSS Sub-Grid bound directly to real-time team performance metrics */}
              <div className="arcade-team-metrics-grid">
                <div className="arcade-metric-cell">
                  <span className="arcade-metric-label">{t('Points', 'النقاط')}</span>
                  <span className="arcade-metric-val mono tabular-nums" style={{ color: hex }}>
                    {metric.points.toLocaleString()}
                  </span>
                </div>
                <div className="arcade-metric-cell">
                  <span className="arcade-metric-label">{t('Tasks', 'المهام')}</span>
                  <span className="arcade-metric-val mono tabular-nums">
                    {metric.completedTasks}/{metric.targetTasks}
                  </span>
                </div>
                <div className="arcade-metric-cell">
                  <span className="arcade-metric-label">{t('Accuracy', 'الدقّة')}</span>
                  <span className="arcade-metric-val mono tabular-nums">
                    {metric.attemptedTasks > 0 ? `${metric.accuracyPct}%` : '—'}
                  </span>
                </div>
                <div className="arcade-metric-cell">
                  <span className="arcade-metric-label">{t('Streak', 'سلسلة')}</span>
                  <span className="arcade-metric-val mono tabular-nums">
                    {metric.streak > 0 ? `🔥${metric.streak}x` : '0x'}
                  </span>
                </div>
              </div>

              {/* Bound Progress Bars */}
              <div className="stack-xs" style={{ gap: 5 }}>
                <div className="row-between">
                  <span className="xs muted">{t('Mission Completion', 'نسبة الإنجاز')}</span>
                  <span className="xs mono tabular-nums" style={{ fontWeight: 700 }}>
                    {taskPct}%
                  </span>
                </div>
                <div className="progress-track" style={{ height: 8 }}>
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.max(4, Math.max(taskPct, metric.points > 0 ? pointSharePct : 0))}%`,
                      background: hex,
                    }}
                  />
                </div>
                {metric.lastEvent ? (
                  <span className="xs muted" style={{ fontStyle: 'italic' }}>
                    {metric.lastEvent}
                  </span>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
