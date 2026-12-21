import React from 'react';
import { ArcadeTeamMetric, HostArcadeTeamDef } from '../types';
import { avatarColorForTag } from '../utils/constants';

export interface ArcadeTeamProgressProps {
  title?: string;
  subtitle?: string;
  roomCode?: string;
  hostName?: string;
  status?: 'LOBBY' | 'PLAYING' | 'FINISHED';
  teams: HostArcadeTeamDef[];
  teamMetrics: Record<string, ArcadeTeamMetric>;
  myTeamId?: string;
  isArabic?: boolean;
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
  isArabic = false,
  onSelectTeam,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const resolvedTitle = title ?? tr('Arcade Team Progress', 'تقدّم فرق الآركيد');
  const orderedTeams = [...teams].sort((a, b) => {
    const ma = teamMetrics[a.id];
    const mb = teamMetrics[b.id];
    return (mb?.points || 0) - (ma?.points || 0) || (mb?.completedTasks || 0) - (ma?.completedTasks || 0);
  });

  const leaderId = orderedTeams[0]?.id;
  const maxPoints = Math.max(100, ...orderedTeams.map((t) => teamMetrics[t.id]?.points || 0));

  return (
    <section
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`arcade-team-progress stack-sm ${isArabic ? 'arabic-text' : ''}`}
      aria-label={tr('Arcade Team Progress Live Dashboard', 'لوحة تقدّم فرق الآركيد المباشرة')}
      data-testid="arcade-team-progress"
    >
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <div className="row-wrap">
            <span className="badge-pill card-soft-primary">
              {tr('📊 LIVE TEAM DASH', '📊 لوحة الفرق المباشرة')}
            </span>
            {roomCode ? (
              <span className="badge-pill mono" dir="ltr" style={{ background: 'var(--primary)', color: '#FFFFFF' }}>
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
                ? tr('🟢 Match Live', '🟢 مباراة مباشرة')
                : status === 'FINISHED'
                ? tr('🏁 Complete', '🏁 مكتملة')
                : tr('⏳ Host Lobby', '⏳ غرفة الانتظار')}
            </span>
          </div>
          <h3 className="card-title bidi-auto" dir="auto" style={{ margin: 0 }}>
            {resolvedTitle}
          </h3>
          {subtitle || hostName ? (
            <span className="xs muted bidi-auto" dir="auto">
              {subtitle ||
                tr(
                  `Hosted by ${hostName} · Real-time team metrics`,
                  `بإشراف ${hostName} · إحصائيات الفرق مباشرة`
                )}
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
            lastEvent: tr('Ready in lobby', 'جاهز في الغرفة'),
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
                    <strong className="small bidi-auto" dir="auto" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {isLeader ? '👑 ' : `#${idx + 1} `}
                      {team.name}
                    </strong>
                    <span className="xs muted bidi-auto" dir="auto" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {metric.memberNames.length > 0
                        ? metric.memberNames.join(', ')
                        : tr('No players assigned', 'لا يوجد لاعبون بعد')}
                    </span>
                  </div>
                </div>

                {onSelectTeam ? (
                  <button
                    type="button"
                    className={`btn btn-sm ${isMine ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => onSelectTeam(team.id)}
                  >
                    {isMine ? tr('✓ My Team', '✓ فريقي') : tr('Join Team', 'انضم للفريق')}
                  </button>
                ) : isMine ? (
                  <span className="badge-pill card-soft-primary">{tr('You', 'أنت')}</span>
                ) : null}
              </div>

              {/* Inner CSS Sub-Grid bound directly to real-time team performance metrics */}
              <div className="arcade-team-metrics-grid">
                <div className="arcade-metric-cell">
                  <span className="arcade-metric-label">{tr('Points', 'النقاط')}</span>
                  <span className="arcade-metric-val mono tabular-nums" dir="ltr" style={{ color: hex }}>
                    {metric.points.toLocaleString()}
                  </span>
                </div>
                <div className="arcade-metric-cell">
                  <span className="arcade-metric-label">{tr('Tasks', 'المهام')}</span>
                  <span className="arcade-metric-val mono tabular-nums" dir="ltr">
                    {metric.completedTasks}/{metric.targetTasks}
                  </span>
                </div>
                <div className="arcade-metric-cell">
                  <span className="arcade-metric-label">{tr('Accuracy', 'الدقة')}</span>
                  <span className="arcade-metric-val mono tabular-nums" dir="ltr">
                    {metric.attemptedTasks > 0 ? `${metric.accuracyPct}%` : '—'}
                  </span>
                </div>
                <div className="arcade-metric-cell">
                  <span className="arcade-metric-label">{tr('Streak', 'السلسلة')}</span>
                  <span className="arcade-metric-val mono tabular-nums" dir="ltr">
                    {metric.streak > 0 ? `🔥${metric.streak}x` : '0x'}
                  </span>
                </div>
              </div>

              {/* Bound Progress Bars */}
              <div className="stack-xs" style={{ gap: 5 }}>
                <div className="row-between">
                  <span className="xs muted">{tr('Mission Completion', 'إنجاز المهمة')}</span>
                  <span className="xs mono tabular-nums" dir="ltr" style={{ fontWeight: 700 }}>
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
                  <span className="xs muted bidi-auto" dir="auto" style={{ fontStyle: 'italic' }}>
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
