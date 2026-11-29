import {
  ActivityType,
  CefrLevel,
  SessionRecord,
  UserProfile,
  WeeklyProgressRecord,
} from '../types';

export interface ActivityHistoryPoint {
  index: number;
  label: string;
  title: string;
  activityType: string;
  cefrLevel: string;
  score: number;
  accuracyPct: number;
  wordsPracticed: number;
  timestampMs: number;
}

export interface SkillMilestoneEntry {
  skill: string;
  shortLabel: string;
  masteryPct: number;
  metricLabel: string;
  sessionsCount: number;
}

export interface CefrMilestoneNode {
  level: CefrLevel;
  xpThreshold: number;
  progressPct: number;
  status: 'COMPLETED' | 'ACTIVE' | 'UPCOMING';
  sessionsAtLevel: number;
}

export interface UserProgressSnapshot {
  history: ActivityHistoryPoint[];
  skills: SkillMilestoneEntry[];
  cefrMilestones: CefrMilestoneNode[];
  avgAccuracyPct: number;
  totalSessions: number;
  totalWordsPracticed: number;
  bestScore: number;
  xpToNextTier: number;
}

const CEFR_THRESHOLDS: Array<{ level: CefrLevel; xpThreshold: number }> = [
  { level: CefrLevel.A1, xpThreshold: 0 },
  { level: CefrLevel.A2, xpThreshold: 300 },
  { level: CefrLevel.B1, xpThreshold: 900 },
  { level: CefrLevel.B2, xpThreshold: 1800 },
];

function formatShortDate(ms: number, fallbackIdx: number): string {
  if (!ms || !Number.isFinite(ms)) return `#${fallbackIdx}`;
  try {
    const d = new Date(ms);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return `#${fallbackIdx}`;
  }
}

export function buildActivityHistorySeries(
  sessions: readonly SessionRecord[],
  limit = 10
): ActivityHistoryPoint[] {
  const ordered = [...sessions]
    .sort((a, b) => Number(a.createdAtMs || 0) - Number(b.createdAtMs || 0))
    .slice(-Math.max(1, limit));

  return ordered.map((s, idx) => {
    const ts = Number(s.createdAtMs || 0);
    const shortTitle = String(s.title || s.activityType || 'Session').slice(0, 26);
    return {
      index: idx + 1,
      label: ts > 0 ? `${formatShortDate(ts, idx + 1)} · #${idx + 1}` : `Run #${idx + 1}`,
      title: shortTitle,
      activityType: String(s.activityType || 'GAME'),
      cefrLevel: String(s.cefrLevel || CefrLevel.A1),
      score: Math.max(0, Math.round(Number(s.score || 0))),
      accuracyPct: Math.min(100, Math.max(0, Math.round(Number(s.accuracyPct || 0)))),
      wordsPracticed: Math.max(0, Math.round(Number(s.wordsPracticed || 0))),
      timestampMs: ts,
    };
  });
}

export function buildProficiencyMilestones(
  profile: UserProfile,
  weeklyProgress: Record<string, WeeklyProgressRecord>,
  sessions: readonly SessionRecord[]
): UserProgressSnapshot {
  const history = buildActivityHistorySeries(sessions, 10);

  const weeklyMasteredCount = Object.values(weeklyProgress || {}).reduce(
    (sum, rec) => sum + (rec.masteredWordIds?.length || 0),
    0
  );
  const totalWordsMastered = Math.max(profile.weeklyWordsMastered || 0, weeklyMasteredCount);

  const countByType = (types: string[]) =>
    sessions.filter((s) => types.includes(String(s.activityType || '').toUpperCase()));

  const quizSessions = countByType([ActivityType.QUIZ]);
  const speakingSessions = countByType([ActivityType.ROLEPLAY, ActivityType.SPEAKING]);
  const storySessions = countByType([ActivityType.AUDIOBOOK]);
  const arcadeSessions = countByType([ActivityType.GAME, ActivityType.PUZZLE, ActivityType.GUESSING]);
  const vocabSessions = countByType([ActivityType.CARDS, ActivityType.WEEKLY_SESSION]);

  const quizzesCount = Math.max(profile.quizzesPlayed || 0, quizSessions.length);
  const speakingCount = speakingSessions.length;
  const storiesCount = Math.max(profile.audiobooksFinished || 0, storySessions.length);
  const arcadeCount = arcadeSessions.length;

  const skills: SkillMilestoneEntry[] = [
    {
      skill: 'Vocabulary',
      shortLabel: 'Vocab',
      masteryPct: Math.min(100, Math.round((totalWordsMastered / 120) * 100)),
      metricLabel: `${totalWordsMastered} words`,
      sessionsCount: vocabSessions.length,
    },
    {
      skill: 'Live Quizzes',
      shortLabel: 'Quiz',
      masteryPct: Math.min(100, quizzesCount * 14),
      metricLabel: `${quizzesCount} quizzes`,
      sessionsCount: quizzesCount,
    },
    {
      skill: 'Speaking & Roleplay',
      shortLabel: 'Speak',
      masteryPct: Math.min(100, speakingCount * 18),
      metricLabel: `${speakingCount} rounds`,
      sessionsCount: speakingCount,
    },
    {
      skill: 'Bilingual Stories',
      shortLabel: 'Stories',
      masteryPct: Math.min(100, storiesCount * 20),
      metricLabel: `${storiesCount} chapters`,
      sessionsCount: storiesCount,
    },
    {
      skill: 'Arcade & Puzzles',
      shortLabel: 'Arcade',
      masteryPct: Math.min(100, arcadeCount * 12),
      metricLabel: `${arcadeCount} runs`,
      sessionsCount: arcadeCount,
    },
  ];

  const xp = Math.max(0, Number(profile.xp || 0));
  const cefrMilestones: CefrMilestoneNode[] = CEFR_THRESHOLDS.map((node, idx) => {
    const nextNode = CEFR_THRESHOLDS[idx + 1];
    const sessionsAtLevel = sessions.filter(
      (s) => String(s.cefrLevel || '').toUpperCase() === node.level
    ).length;

    if (!nextNode) {
      const topSpan = 1200;
      const pct = xp >= node.xpThreshold ? Math.min(100, 50 + Math.round(((xp - node.xpThreshold) / topSpan) * 50)) : 0;
      return {
        level: node.level,
        xpThreshold: node.xpThreshold,
        progressPct: pct,
        status: xp >= node.xpThreshold ? 'ACTIVE' : 'UPCOMING',
        sessionsAtLevel,
      };
    }

    if (xp >= nextNode.xpThreshold) {
      return {
        level: node.level,
        xpThreshold: node.xpThreshold,
        progressPct: 100,
        status: 'COMPLETED',
        sessionsAtLevel,
      };
    }
    if (xp >= node.xpThreshold) {
      const span = Math.max(1, nextNode.xpThreshold - node.xpThreshold);
      return {
        level: node.level,
        xpThreshold: node.xpThreshold,
        progressPct: Math.min(99, Math.max(8, Math.round(((xp - node.xpThreshold) / span) * 100))),
        status: 'ACTIVE',
        sessionsAtLevel,
      };
    }
    return {
      level: node.level,
      xpThreshold: node.xpThreshold,
      progressPct: 0,
      status: 'UPCOMING',
      sessionsAtLevel,
    };
  });

  const accValues = sessions
    .map((s) => Number(s.accuracyPct || 0))
    .filter((v) => Number.isFinite(v) && v > 0);
  const avgAccuracyPct = accValues.length
    ? Math.round(accValues.reduce((a, b) => a + b, 0) / accValues.length)
    : 0;

  const totalWordsPracticed = sessions.reduce(
    (sum, s) => sum + Math.max(0, Number(s.wordsPracticed || 0)),
    totalWordsMastered
  );

  const bestScore = Math.max(
    profile.bestLiveQuizScore || 0,
    ...sessions.map((s) => Number(s.score || 0))
  );

  const nextTier = CEFR_THRESHOLDS.find((t) => t.xpThreshold > xp);
  const xpToNextTier = nextTier ? Math.max(0, nextTier.xpThreshold - xp) : 0;

  return {
    history,
    skills,
    cefrMilestones,
    avgAccuracyPct,
    totalSessions: Math.max(sessions.length, profile.sessionsCompleted || 0),
    totalWordsPracticed,
    bestScore,
    xpToNextTier,
  };
}
