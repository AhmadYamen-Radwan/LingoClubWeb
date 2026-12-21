import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import {
  ActivityHistoryPoint,
  SkillMilestoneEntry,
  buildProficiencyMilestones,
} from '../utils/progressChart';
import { UiStrings } from '../utils/i18n';

type ChartTab = 'HISTORY' | 'MILESTONES';

const SKILL_COLORS = ['#563AE4', '#0E9F6E', '#F59E0B', '#1368CE', '#FF5A5F'];

interface TooltipPayloadItem {
  payload?: ActivityHistoryPoint | SkillMilestoneEntry;
}

const HistoryTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadItem[];
  labels: UiStrings['progress'];
  activityLabels: Record<string, string>;
  isArabic: boolean;
}> = ({ active, payload, labels, activityLabels, isArabic }) => {
  if (!active || !payload || !payload.length) return null;
  const pt = payload[0]?.payload as ActivityHistoryPoint | undefined;
  if (!pt) return null;

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className={isArabic ? 'arabic-text' : ''}
      style={{
        background: 'var(--surface)',
        color: 'var(--ink)',
        border: '1px solid var(--outline)',
        borderRadius: 12,
        padding: '10px 12px',
        boxShadow: 'var(--shadow-md)',
        minWidth: 165,
      }}
    >
      <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
        {pt.title}
      </div>
      <div className="xs muted" style={{ marginBottom: 6 }}>
        {activityLabels[pt.activityType.toUpperCase()] || pt.activityType} · {pt.cefrLevel}
      </div>
      <div className="xs mono tabular-nums" style={{ fontWeight: 700 }}>
        {labels.tooltipScore(pt.score.toLocaleString())}
      </div>
      <div className="xs mono tabular-nums">
        {labels.tooltipAccWords(pt.accuracyPct, pt.wordsPracticed)}
      </div>
    </div>
  );
};

const SkillTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadItem[];
  labels: UiStrings['progress'];
  isArabic: boolean;
}> = ({ active, payload, labels, isArabic }) => {
  if (!active || !payload || !payload.length) return null;
  const sk = payload[0]?.payload as SkillMilestoneEntry | undefined;
  if (!sk) return null;

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className={isArabic ? 'arabic-text' : ''}
      style={{
        background: 'var(--surface)',
        color: 'var(--ink)',
        border: '1px solid var(--outline)',
        borderRadius: 12,
        padding: '10px 12px',
        boxShadow: 'var(--shadow-md)',
      }}
    >
      <div className="small" style={{ fontWeight: 800 }}>
        {sk.skill}
      </div>
      <div className="xs mono tabular-nums" style={{ marginTop: 4 }}>
        {labels.tooltipMastery(sk.masteryPct, sk.metricLabel)}
      </div>
    </div>
  );
};

export const UserProgressCard: React.FC = () => {
  const { profile, weeklyProgress, sessions, navigate, isArabic, uiStrings } = useApp();
  const [activeTab, setActiveTab] = useState<ChartTab>('HISTORY');
  const pr = uiStrings.progress;

  const snapshot = useMemo(
    () => buildProficiencyMilestones(profile, weeklyProgress, sessions),
    [profile, weeklyProgress, sessions]
  );

  const localizedSkills = useMemo(
    () =>
      snapshot.skills.map((s) => {
        const mapped = pr.skillNames[s.skill];
        if (!mapped) return s;
        const countMatch = s.metricLabel.match(/^\d+/);
        const countStr = countMatch ? countMatch[0] : String(s.sessionsCount);
        return {
          ...s,
          skill: mapped.skill,
          shortLabel: mapped.shortLabel,
          metricLabel: `${countStr} ${mapped.unit}`,
        };
      }),
    [pr.skillNames, snapshot.skills]
  );

  const areaChartData = useMemo(() => {
    if (snapshot.history.length !== 1) return snapshot.history;
    return [
      {
        index: 0,
        label: isArabic ? 'البداية' : 'Start',
        title: isArabic ? 'نقطة الانطلاق' : 'Starting Point',
        activityType: 'BASELINE',
        cefrLevel: String(profile.learningLevel),
        score: 0,
        accuracyPct: 0,
        wordsPracticed: 0,
        timestampMs: 0,
      },
      ...snapshot.history,
    ];
  }, [isArabic, profile.learningLevel, snapshot.history]);

  return (
    <section
      className="card stack-md"
      data-testid="user-progress-card"
      aria-label={pr.cardAria}
    >
      {/* Header & View Switcher */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {pr.title}
          </h2>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {pr.subtitle(snapshot.totalSessions, profile.learningLevel, snapshot.xpToNextTier)}
          </span>
        </div>

        <div className="seg-switch" role="tablist" aria-label={pr.tabAria}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'HISTORY'}
            className={`seg-btn ${activeTab === 'HISTORY' ? 'active' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => setActiveTab('HISTORY')}
          >
            {pr.tabHistory}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'MILESTONES'}
            className={`seg-btn ${activeTab === 'MILESTONES' ? 'active' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => setActiveTab('MILESTONES')}
          >
            {pr.tabMilestones}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-strip">
        <div className="kpi-cell">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {pr.kpiAvgAccuracy}
          </span>
          <strong className="section-title mono tabular-nums">
            {snapshot.avgAccuracyPct > 0 ? `${snapshot.avgAccuracyPct}%` : '—'}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {pr.kpiPeakScore}
          </span>
          <strong className="section-title mono tabular-nums">
            {snapshot.bestScore.toLocaleString()}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {pr.kpiWordsPracticed}
          </span>
          <strong className="section-title mono tabular-nums">
            {snapshot.totalWordsPracticed.toLocaleString()}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {pr.kpiClubXp}
          </span>
          <strong className="section-title mono tabular-nums">
            {profile.xp.toLocaleString()}
          </strong>
        </div>
      </div>

      {/* Main Recharts Canvas */}
      {activeTab === 'HISTORY' ? (
        <div className="stack-sm">
          {snapshot.history.length === 0 ? (
            <div
              className="card-soft-primary stack-sm"
              style={{
                padding: 18,
                borderRadius: 'var(--r-md)',
                border: '1px dashed var(--outline)',
              }}
            >
              <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>{pr.emptyTitle}</strong>
              <p className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {pr.emptyDesc}
              </p>
              <div className="row-wrap">
                <button
                  type="button"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => navigate('quiz')}
                >
                  {pr.playQuizBtn}
                </button>
                <button
                  type="button"
                  className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => navigate('audiobooks')}
                >
                  {pr.readStoryBtn}
                </button>
              </div>
            </div>
          ) : (
            <div className="chart-frame" dir="ltr" data-testid="activity-history-chart">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart
                  data={areaChartData}
                  margin={{ top: 10, right: 14, left: 2, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="lingoXpGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#563AE4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#563AE4" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--outline-soft)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                    axisLine={{ stroke: 'var(--outline)' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <Tooltip
                    content={
                      <HistoryTooltip
                        labels={pr}
                        activityLabels={uiStrings.profile.activityLabels}
                        isArabic={isArabic}
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="var(--primary)"
                    strokeWidth={2.6}
                    fillOpacity={1}
                    fill="url(#lingoXpGrad)"
                    dot={{ r: 4, fill: 'var(--primary)', strokeWidth: 2, stroke: 'var(--surface)' }}
                    activeDot={{ r: 6 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      ) : (
        <div className="stack-md">
          {localizedSkills.every((sk) => sk.masteryPct === 0) ? (
            <div
              className="card-soft-primary stack-sm"
              style={{
                padding: 18,
                borderRadius: 'var(--r-md)',
                border: '1px dashed var(--outline)',
              }}
            >
              <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'ابدأ ببناء مهاراتك الأولى' : 'Start building your skill milestones'}
              </strong>
              <p className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {isArabic
                  ? 'ستمتلئ الأعمدة تلقائياً مع كل مسابقة أو درس أو جلسة محادثة تنهيها.'
                  : 'These skill bars fill up automatically as you finish quizzes, lessons, and speaking drills.'}
              </p>
              <div className="row-wrap">
                <button
                  type="button"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => navigate('quiz')}
                >
                  {pr.playQuizBtn}
                </button>
                <button
                  type="button"
                  className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => navigate('speaking')}
                >
                  {isArabic ? 'جرّب المحادثة' : 'Try Speaking'}
                </button>
              </div>
            </div>
          ) : (
            <div className="chart-frame" dir="ltr" data-testid="proficiency-milestones-chart">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  data={localizedSkills}
                  margin={{ top: 10, right: 14, left: 2, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--outline-soft)" vertical={false} />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fill: 'var(--muted)', fontSize: 12, fontWeight: 700 }}
                    axisLine={{ stroke: 'var(--outline)' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    content={<SkillTooltip labels={pr} isArabic={isArabic} />}
                    cursor={{ fill: 'var(--surface-variant)', opacity: 0.45 }}
                  />
                  <Bar dataKey="masteryPct" radius={[8, 8, 2, 2]} maxBarSize={46}>
                    {localizedSkills.map((entry, idx) => (
                      <Cell key={entry.skill} fill={SKILL_COLORS[idx % SKILL_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* CEFR Proficiency Milestone Ladder */}
      <div className="stack-xs">
        <div className="row-between row-wrap">
          <span
            className={`xs muted ${isArabic ? 'arabic-text' : ''}`}
            style={{ fontWeight: 800, textTransform: 'uppercase' }}
          >
            {pr.cefrLadderTitle}
          </span>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} dir={isArabic ? 'rtl' : 'ltr'}>
            {pr.cefrLadderLegend}
          </span>
        </div>
        <div className="milestone-ladder">
          {snapshot.cefrMilestones.map((node) => (
            <div
              key={node.level}
              className={`milestone-node ${
                node.status === 'COMPLETED'
                  ? 'is-completed'
                  : node.status === 'ACTIVE'
                  ? 'is-active'
                  : ''
              }`}
            >
              <div className="row-between">
                <strong className="small">{node.level}</strong>
                <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                  {node.progressPct}%
                </span>
              </div>
              <div className="progress-track">
                <div
                  className={`progress-fill ${node.status === 'COMPLETED' ? 'mint' : ''}`}
                  style={{ width: `${node.progressPct}%` }}
                />
              </div>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ opacity: 0.9 }}>
                {node.status === 'COMPLETED'
                  ? pr.statusCompleted
                  : node.status === 'ACTIVE'
                  ? pr.statusActive
                  : pr.statusLocked(node.xpThreshold)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
