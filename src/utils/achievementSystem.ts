import {
  CardMasteryState,
  SessionRecord,
  UserProfile,
  WeeklyProgressRecord,
} from '../types';
import { AppLanguage } from './i18n';

export type AchievementRankId =
  | 'NOVICE'
  | 'APPRENTICE'
  | 'SCHOLAR'
  | 'EXPERT'
  | 'GRANDMASTER';

export interface AchievementRankTier {
  id: AchievementRankId;
  tier: number;
  title: string;
  arTitle: string;
  icon: string;
  minLearnedWords: number;
  minCompletedLessons: number;
  tagline: string;
  arTagline: string;
}

export const ACHIEVEMENT_RANKS: AchievementRankTier[] = [
  {
    id: 'NOVICE',
    tier: 1,
    title: 'Novice',
    arTitle: 'مبتدئ',
    icon: '🌱',
    minLearnedWords: 0,
    minCompletedLessons: 0,
    tagline: 'Starting your bilingual word and lesson journey',
    arTagline: 'بداية رحلتك في تعلّم الكلمات وإتمام الدروس',
  },
  {
    id: 'APPRENTICE',
    tier: 2,
    title: 'Apprentice',
    arTitle: 'متعلّم صاعد',
    icon: '📘',
    minLearnedWords: 10,
    minCompletedLessons: 2,
    tagline: 'Building steady daily vocabulary & lesson momentum',
    arTagline: 'تبني رصيداً من المفردات وثباتاً في الدروس اليومية',
  },
  {
    id: 'SCHOLAR',
    tier: 3,
    title: 'Scholar',
    arTitle: 'باحث لغوي',
    icon: '🎓',
    minLearnedWords: 35,
    minCompletedLessons: 6,
    tagline: 'Connecting words, stories, and active recall consistently',
    arTagline: 'تربط الكلمات بالقصص والتكرار المتباعد بثقة',
  },
  {
    id: 'EXPERT',
    tier: 4,
    title: 'Expert',
    arTitle: 'خبير اللغة',
    icon: '⚡',
    minLearnedWords: 100,
    minCompletedLessons: 14,
    tagline: 'Commanding rich bilingual vocabulary across club arenas',
    arTagline: 'إتقان متقدّم للمفردات والدروس عبر كل التحدّيات',
  },
  {
    id: 'GRANDMASTER',
    tier: 5,
    title: 'Grandmaster',
    arTitle: 'أستاذ النادي',
    icon: '👑',
    minLearnedWords: 220,
    minCompletedLessons: 25,
    tagline: 'Elite mastery of learned words and completed lessons',
    arTagline: 'إتقان نخبوي لمئات الكلمات وعشرات الدروس المكتملة',
  },
];

export type AchievementCategory = 'WORDS' | 'LESSONS' | 'MASTERY';

export interface AchievementBadgeDef {
  id: string;
  title: string;
  arTitle: string;
  description: string;
  arDescription: string;
  icon: string;
  category: AchievementCategory;
  minLearnedWords: number;
  minCompletedLessons: number;
}

export const ACHIEVEMENT_BADGES: AchievementBadgeDef[] = [
  {
    id: 'ACH_WORDS_10',
    title: 'First 10 Words',
    arTitle: 'أول 10 كلمات',
    description: 'Learn 10+ words from Weekly quests or SRS flashcards',
    arDescription: 'تعلّم 10 كلمات أو أكثر من الدروس أو بطاقات SRS',
    icon: '🌱',
    category: 'WORDS',
    minLearnedWords: 10,
    minCompletedLessons: 0,
  },
  {
    id: 'ACH_WORDS_25',
    title: 'Word Collector',
    arTitle: 'جامع المفردات',
    description: 'Master 25+ unique vocabulary words',
    arDescription: 'أتقن 25 كلمة أو أكثر عبر الدروس والبطاقات',
    icon: '📖',
    category: 'WORDS',
    minLearnedWords: 25,
    minCompletedLessons: 0,
  },
  {
    id: 'ACH_WORDS_100',
    title: 'Lexicon Scholar',
    arTitle: 'باحث المفردات',
    description: 'Reach 100 learned & mastered words',
    arDescription: 'بلغ 100 كلمة متعلَّمة ومُتقَنة',
    icon: '🎓',
    category: 'WORDS',
    minLearnedWords: 100,
    minCompletedLessons: 0,
  },
  {
    id: 'ACH_WORDS_250',
    title: 'Vocabulary Expert',
    arTitle: 'خبير القاموس',
    description: 'Master 250+ words across bilingual decks',
    arDescription: 'أتقن 250 كلمة أو أكثر عبر المجموعات والدروس',
    icon: '🦉',
    category: 'WORDS',
    minLearnedWords: 250,
    minCompletedLessons: 0,
  },
  {
    id: 'ACH_LESSONS_1',
    title: 'First Lesson Complete',
    arTitle: 'أول درس مكتمل',
    description: 'Complete your first weekly quest, quiz, story, or voice drill',
    arDescription: 'أتمّ أول درس أو مسابقة أو فصل قصة أو تدريب نطق',
    icon: '✅',
    category: 'LESSONS',
    minLearnedWords: 0,
    minCompletedLessons: 1,
  },
  {
    id: 'ACH_LESSONS_5',
    title: 'Steady Student',
    arTitle: 'طالب مثابر',
    description: 'Complete 5+ learning lessons & activities',
    arDescription: 'أتمّ 5 دروس أو جلسات تدريبية على الأقل',
    icon: '🔥',
    category: 'LESSONS',
    minLearnedWords: 0,
    minCompletedLessons: 5,
  },
  {
    id: 'ACH_LESSONS_15',
    title: 'Lesson Scholar',
    arTitle: 'نجم الدروس',
    description: 'Complete 15+ lessons across studios',
    arDescription: 'أتمّ 15 درساً أو جلسة عبر استوديوهات النادي',
    icon: '🏅',
    category: 'LESSONS',
    minLearnedWords: 0,
    minCompletedLessons: 15,
  },
  {
    id: 'ACH_EXPERT_DUO',
    title: 'Dual Expert Crest',
    arTitle: 'وسام الخبرة المزدوج',
    description: 'Learn 100+ words AND complete 14+ lessons to earn Expert rank',
    arDescription: 'تعلّم 100 كلمة وأتمّ 14 درساً لتصل لرتبة خبير',
    icon: '⚡',
    category: 'MASTERY',
    minLearnedWords: 100,
    minCompletedLessons: 14,
  },
];

export interface AchievementMetrics {
  learnedWords: number;
  completedLessons: number;
  weeklyLearnedWords: number;
  srsMasteredWords: number;
  weeklyLessons: number;
  quizLessons: number;
  audiobookLessons: number;
  studioSessions: number;
}

export function computeAchievementMetrics({
  profile,
  weeklyProgress = {},
  cardMasteryMap = {},
  sessions = [],
}: {
  profile: UserProfile;
  weeklyProgress?: Record<string, WeeklyProgressRecord>;
  cardMasteryMap?: Record<string, CardMasteryState>;
  sessions?: readonly SessionRecord[];
}): AchievementMetrics {
  const uniqueWeeklyIds = new Set<string>();
  const uniqueWeeklySessions = new Set<string>();
  for (const [weekKey, rec] of Object.entries(weeklyProgress || {})) {
    for (const wid of rec?.masteredWordIds || []) {
      uniqueWeeklyIds.add(String(wid));
    }
    for (const sNum of rec?.completedSessions || []) {
      uniqueWeeklySessions.add(`${weekKey}::${sNum}`);
    }
  }

  let srsMasteredFromMap = 0;
  for (const st of Object.values(cardMasteryMap || {})) {
    if (st?.mastered) srsMasteredFromMap += 1;
  }

  const weeklyLearnedWords = Math.max(
    Math.max(0, Number(profile.weeklyWordsMastered || 0)),
    uniqueWeeklyIds.size
  );
  const srsMasteredWords = Math.max(
    Math.max(0, Number(profile.cardsMastered || 0)),
    srsMasteredFromMap
  );
  const learnedWords = weeklyLearnedWords + srsMasteredWords;

  const weeklyLessons = Math.max(
    Math.max(0, Number(profile.sessionsCompleted || 0)),
    uniqueWeeklySessions.size
  );
  const quizLessons = Math.max(0, Number(profile.quizzesPlayed || 0));
  const audiobookLessons = Math.max(
    Math.max(0, Number(profile.audiobooksFinished || 0)),
    Array.isArray(profile.completedAudiobookChapters)
      ? profile.completedAudiobookChapters.length
      : 0
  );
  const studioSessions = Array.isArray(sessions) ? sessions.length : 0;

  const completedLessons = Math.max(
    weeklyLessons + quizLessons + audiobookLessons,
    studioSessions
  );

  return {
    learnedWords,
    completedLessons,
    weeklyLearnedWords,
    srsMasteredWords,
    weeklyLessons,
    quizLessons,
    audiobookLessons,
    studioSessions,
  };
}

export interface EvaluatedAchievementBadge extends AchievementBadgeDef {
  displayTitle: string;
  displayDescription: string;
  unlocked: boolean;
  progressPct: number;
  wordsCurrent: number;
  wordsTarget: number;
  lessonsCurrent: number;
  lessonsTarget: number;
}

export interface AchievementSystemState {
  metrics: AchievementMetrics;
  currentRank: AchievementRankTier;
  nextRank: AchievementRankTier | null;
  rankProgressPct: number;
  wordsToNextRank: number;
  lessonsToNextRank: number;
  badges: EvaluatedAchievementBadge[];
  unlockedCount: number;
  totalBadges: number;
  newlyEarnedIds: string[];
}

export function resolveAchievementRank(metrics: AchievementMetrics): {
  currentRank: AchievementRankTier;
  nextRank: AchievementRankTier | null;
  rankProgressPct: number;
  wordsToNextRank: number;
  lessonsToNextRank: number;
} {
  let currentIdx = 0;
  for (let i = 0; i < ACHIEVEMENT_RANKS.length; i++) {
    const tier = ACHIEVEMENT_RANKS[i];
    if (
      metrics.learnedWords >= tier.minLearnedWords &&
      metrics.completedLessons >= tier.minCompletedLessons
    ) {
      currentIdx = i;
    }
  }

  const currentRank = ACHIEVEMENT_RANKS[currentIdx];
  const nextRank = ACHIEVEMENT_RANKS[currentIdx + 1] || null;

  if (!nextRank) {
    return {
      currentRank,
      nextRank: null,
      rankProgressPct: 100,
      wordsToNextRank: 0,
      lessonsToNextRank: 0,
    };
  }

  const wordSpan = Math.max(1, nextRank.minLearnedWords - currentRank.minLearnedWords);
  const lessonSpan = Math.max(1, nextRank.minCompletedLessons - currentRank.minCompletedLessons);
  const wordsPct = Math.min(
    1,
    Math.max(0, (metrics.learnedWords - currentRank.minLearnedWords) / wordSpan)
  );
  const lessonsPct = Math.min(
    1,
    Math.max(0, (metrics.completedLessons - currentRank.minCompletedLessons) / lessonSpan)
  );
  const rankProgressPct = Math.round(((wordsPct + lessonsPct) / 2) * 100);

  return {
    currentRank,
    nextRank,
    rankProgressPct,
    wordsToNextRank: Math.max(0, nextRank.minLearnedWords - metrics.learnedWords),
    lessonsToNextRank: Math.max(0, nextRank.minCompletedLessons - metrics.completedLessons),
  };
}

export function evaluateAchievementSystem({
  profile,
  weeklyProgress = {},
  cardMasteryMap = {},
  sessions = [],
  lang = 'en',
}: {
  profile: UserProfile;
  weeklyProgress?: Record<string, WeeklyProgressRecord>;
  cardMasteryMap?: Record<string, CardMasteryState>;
  sessions?: readonly SessionRecord[];
  lang?: AppLanguage;
}): AchievementSystemState {
  const metrics = computeAchievementMetrics({
    profile,
    weeklyProgress,
    cardMasteryMap,
    sessions,
  });

  const rankState = resolveAchievementRank(metrics);
  const persistedSet = new Set(profile.earnedBadges || []);

  const badges: EvaluatedAchievementBadge[] = ACHIEVEMENT_BADGES.map((badge) => {
    const meetsCriteria =
      metrics.learnedWords >= badge.minLearnedWords &&
      metrics.completedLessons >= badge.minCompletedLessons;
    const unlocked = meetsCriteria || persistedSet.has(badge.id);

    const wordsPct =
      badge.minLearnedWords > 0
        ? Math.min(1, metrics.learnedWords / badge.minLearnedWords)
        : 1;
    const lessonsPct =
      badge.minCompletedLessons > 0
        ? Math.min(1, metrics.completedLessons / badge.minCompletedLessons)
        : 1;

    const activeRatios: number[] = [];
    if (badge.minLearnedWords > 0) activeRatios.push(wordsPct);
    if (badge.minCompletedLessons > 0) activeRatios.push(lessonsPct);

    const progressPct = unlocked
      ? 100
      : activeRatios.length > 0
        ? Math.round((activeRatios.reduce((a, b) => a + b, 0) / activeRatios.length) * 100)
        : 0;

    return {
      ...badge,
      displayTitle: lang === 'ar' ? badge.arTitle : badge.title,
      displayDescription: lang === 'ar' ? badge.arDescription : badge.description,
      unlocked,
      progressPct,
      wordsCurrent: Math.min(metrics.learnedWords, badge.minLearnedWords),
      wordsTarget: badge.minLearnedWords,
      lessonsCurrent: Math.min(metrics.completedLessons, badge.minCompletedLessons),
      lessonsTarget: badge.minCompletedLessons,
    };
  });

  const newlyEarnedIds = badges
    .filter((b) => b.unlocked && !persistedSet.has(b.id))
    .map((b) => b.id);

  return {
    metrics,
    ...rankState,
    badges,
    unlockedCount: badges.filter((b) => b.unlocked).length,
    totalBadges: badges.length,
    newlyEarnedIds,
  };
}

export function getRankDisplayTitle(rank: AchievementRankTier, lang: AppLanguage): string {
  return lang === 'ar' ? rank.arTitle : rank.title;
}

export function getRankDisplayTagline(rank: AchievementRankTier, lang: AppLanguage): string {
  return lang === 'ar' ? rank.arTagline : rank.tagline;
}
