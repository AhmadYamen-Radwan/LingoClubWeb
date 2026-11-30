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

type ChartTab = 'HISTORY' | 'MILESTONES';

const SKILL_COLORS = ['#563AE4', '#0E9F6E', '#F59E0B', '#1368CE', '#FF5A5F'];

interface TooltipPayloadItem {
  payload?: ActivityHistoryPoint | SkillMilestoneEntry;
}

const HistoryTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadItem[];
  isArabic?: boolean;
}> = ({ active, payload, isArabic }) => {
  if (!active || !payload || !payload.length) return null;
  const pt = payload[0]?.payload as ActivityHistoryPoint | undefined;
  if (!pt) return null;

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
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
        {pt.activityType} · {pt.cefrLevel}
      </div>
      <div className="xs mono tabular-nums" style={{ fontWeight: 700 }}>
        {isArabic ? `النتيجة: ${pt.score.toLocaleString()} نقطة` : `Score: ${pt.score.toLocaleString()} pts`}
      </div>
      <div className="xs mono tabular-nums">
        {isArabic
          ? `الدقّة: ${pt.accuracyPct}% · الكلمات: ${pt.wordsPracticed}`
          : `Accuracy: ${pt.accuracyPct}% · Words: ${pt.wordsPracticed}`}
      </div>
    </div>
  );
};

const SkillTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadItem[];
  isArabic?: boolean;
}> = ({ active, payload, isArabic }) => {
  if (!active || !payload || !payload.length) return null;
  const sk = payload[0]?.payload as SkillMilestoneEntry | undefined;
  if (!sk) return null;

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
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
        {isArabic ? `الإتقان: ${sk.masteryPct}% · ${sk.metricLabel}` : `Mastery: ${sk.masteryPct}% · ${sk.metricLabel}`}
      </div>
    </div>
  );
};

export const UserProgressCard: React.FC = () => {
  const { profile, weeklyProgress, sessions, navigate, uiLanguage, isArabic, tr } = useApp();
  const [activeTab, setActiveTab] = useState<ChartTab>('HISTORY');

  const snapshot = useMemo(
    () => buildProficiencyMilestones(profile, weeklyProgress, sessions, uiLanguage),
    [profile, weeklyProgress, sessions, uiLanguage]
  );

  const areaChartData = useMemo(() => {
    if (snapshot.history.length !== 1) return snapshot.history;
    return [
      {
        index: 0,
        label: tr('Start', 'البداية'),
        title: tr('Starting Point', 'نقطة البداية'),
        activityType: tr('BASELINE', 'تأسيس'),
        cefrLevel: String(profile.learningLevel),
        score: 0,
        accuracyPct: 0,
        wordsPracticed: 0,
        timestampMs: 0,
      },
      ...snapshot.history,
    ];
  }, [profile.learningLevel, snapshot.history, tr]);

  return (
    <section
      className="card stack-md"
      data-testid="user-progress-card"
      aria-label={tr('Language proficiency milestones and activity history', 'مراحل تطوّر اللغة وسجل النشاط')}
    >
      {/* Header & View Switcher */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('Language Progress & Milestones', 'تقدّمك ومراحل اللغة')}
          </h2>
          <span className="xs muted">
            {isArabic
              ? `${snapshot.totalSessions} جولة · المستوى المستهدف ${profile.learningLevel} · ${
                  snapshot.xpToNextTier > 0
                    ? `باقيلك ${snapshot.xpToNextTier.toLocaleString()} XP للمرحلة الجاية`
                    : 'فتحت أعلى مستوى!'
                }`
              : `${snapshot.totalSessions} session(s) · Target ${profile.learningLevel} · ${
                  snapshot.xpToNextTier > 0
                    ? `${snapshot.xpToNextTier.toLocaleString()} XP to next CEFR tier`
                    : 'Top CEFR tier unlocked'
                }`}
          </span>
        </div>

        <div className="seg-switch" role="tablist" aria-label={tr('Progress visualization mode', 'عرض التقدّم')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'HISTORY'}
            className={`seg-btn ${activeTab === 'HISTORY' ? 'active' : ''}`}
            onClick={() => setActiveTab('HISTORY')}
          >
            {tr('Activity History', 'سجلّ النشاط')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'MILESTONES'}
            className={`seg-btn ${activeTab === 'MILESTONES' ? 'active' : ''}`}
            onClick={() => setActiveTab('MILESTONES')}
          >
            {tr('Proficiency Milestones', 'مراحل الإتقان')}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-strip">
        <div className="kpi-cell">
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr('Avg Accuracy', 'متوسّط الدقّة')}
          </span>
          <strong className="section-title mono tabular-nums">
            {snapshot.avgAccuracyPct > 0 ? `${snapshot.avgAccuracyPct}%` : '—'}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr('Peak Score', 'أعلى نتيجة')}
          </span>
          <strong className="section-title mono tabular-nums">
            {snapshot.bestScore.toLocaleString()}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr('Words Practiced', 'كلمات تدرّبت عليها')}
          </span>
          <strong className="section-title mono tabular-nums">
            {snapshot.totalWordsPracticed.toLocaleString()}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr('Club XP', 'نقاط النادي XP')}
          </span>
          <strong className="section-title mono tabular-nums">
            {profile.xp.toLocaleString()}
          </strong>
        </div>
      </div>

      {/* Main Recharts Canvas (keep SVG coordinates LTR-clean) */}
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
              <strong className="small">{tr('No activity sessions plotted yet', 'لسّا ما تسجّلت جولات بالمخطّط')}</strong>
              <p className="xs muted" style={{ margin: 0 }}>
                {tr(
                  'Complete a Quiz Clash round, Speaking Duel, or Bilingual Story chapter to chart your score & accuracy trend.',
                  'خلّص جولة تحدّي أسئلة أو نزال حكي أو فصل من قصة ليرسم الخطّ البياني تقدّمك ودقّتك.'
                )}
              </p>
              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => navigate('quiz')}
                >
                  {tr('⚡ Play Quiz Clash', '⚡ العب تحدّي الأسئلة')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => navigate('audiobooks')}
                >
                  {tr('🎧 Read a Story', '🎧 اقرأ قصة')}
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
                  <Tooltip content={<HistoryTooltip isArabic={isArabic} />} />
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
          <div className="chart-frame" dir="ltr" data-testid="proficiency-milestones-chart">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart
                data={snapshot.skills}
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
                <Tooltip content={<SkillTooltip isArabic={isArabic} />} cursor={{ fill: 'var(--surface-variant)', opacity: 0.45 }} />
                <Bar dataKey="masteryPct" radius={[8, 8, 2, 2]} maxBarSize={46}>
                  {snapshot.skills.map((entry, idx) => (
                    <Cell key={entry.skill} fill={SKILL_COLORS[idx % SKILL_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* CEFR Proficiency Milestone Ladder */}
      <div className="stack-xs">
        <div className="row-between row-wrap">
          <span className="xs muted" style={{ fontWeight: 800, textTransform: 'uppercase' }}>
            {tr('CEFR Proficiency Ladder', 'سلّم مستويات اللغة CEFR')}
          </span>
          <span className="xs muted" dir="ltr">
            A1 (0 XP) · A2 (300 XP) · B1 (900 XP) · B2 (1,800 XP)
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
              <span className="xs muted" style={{ opacity: 0.9 }}>
                {node.status === 'COMPLETED'
                  ? tr('Tier cleared', 'تخطّيته ✓')
                  : node.status === 'ACTIVE'
                  ? tr('In progress', 'عم تشتغل عليه')
                  : tr(`Unlocks at ${node.xpThreshold} XP`, `بيفتح عند ${node.xpThreshold} XP`)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
