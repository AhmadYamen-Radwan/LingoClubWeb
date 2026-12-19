import { ActivityType, AppRoute, CardMasteryState, SessionRecord, UserProfile } from '../types';
import { DAILY_XP_TARGET } from './constants';

export const DAILY_QUEST_STORAGE_KEY = 'lingoclub_v1_daily_quests';
export const DAILY_CHEST_BONUS_XP = 100;

export interface DailyQuestCloudState {
  dateKey: string;
  claimedQuestIds: string[];
  chestClaimed: boolean;
  bonusXpAwarded: number;
  updatedAtMs?: number;
}

export interface InteractiveDailyQuest {
  id: 'quest_daily_xp' | 'quest_speaking_turn' | 'quest_srs_review' | 'quest_brain_mix';
  icon: string;
  title: string;
  arTitle: string;
  description: string;
  arDescription: string;
  route: AppRoute;
  current: number;
  target: number;
  rewardXp: number;
  completed: boolean;
  claimed: boolean;
}

export interface DailyQuestsSummary {
  dateKey: string;
  quests: InteractiveDailyQuest[];
  completedCount: number;
  claimedCount: number;
  chestClaimed: boolean;
  chestReady: boolean;
  bonusXpAwarded: number;
  totalClaimableXp: number;
}

export function getTodayDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function normalizeDailyQuestState(
  raw: Partial<DailyQuestCloudState> | null | undefined,
  expectedDateKey: string
): DailyQuestCloudState {
  if (!raw || raw.dateKey !== expectedDateKey) {
    return {
      dateKey: expectedDateKey,
      claimedQuestIds: [],
      chestClaimed: false,
      bonusXpAwarded: 0,
    };
  }
  const uniqueIds = Array.isArray(raw.claimedQuestIds)
    ? Array.from(
        new Set(
          raw.claimedQuestIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .slice(0, 10)
        )
      )
    : [];
  return {
    dateKey: expectedDateKey,
    claimedQuestIds: uniqueIds,
    chestClaimed: Boolean(raw.chestClaimed),
    bonusXpAwarded: Math.max(0, Math.min(500, Math.round(Number(raw.bonusXpAwarded || 0)))),
    updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : undefined,
  };
}

export function readLocalDailyQuestState(dateKey: string): DailyQuestCloudState {
  try {
    if (typeof localStorage === 'undefined') {
      return normalizeDailyQuestState(null, dateKey);
    }
    const raw = localStorage.getItem(DAILY_QUEST_STORAGE_KEY);
    if (!raw) return normalizeDailyQuestState(null, dateKey);
    return normalizeDailyQuestState(JSON.parse(raw) as Partial<DailyQuestCloudState>, dateKey);
  } catch {
    return normalizeDailyQuestState(null, dateKey);
  }
}

export function writeLocalDailyQuestState(state: DailyQuestCloudState): DailyQuestCloudState {
  const clean = normalizeDailyQuestState(state, state.dateKey);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DAILY_QUEST_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota issues
  }
  return clean;
}

export function mergeDailyQuestStates(
  a: DailyQuestCloudState,
  b: DailyQuestCloudState,
  dateKey: string
): DailyQuestCloudState {
  const na = normalizeDailyQuestState(a, dateKey);
  const nb = normalizeDailyQuestState(b, dateKey);
  const claimedQuestIds = Array.from(new Set([...na.claimedQuestIds, ...nb.claimedQuestIds])).slice(0, 10);
  const chestClaimed = na.chestClaimed || nb.chestClaimed;
  const bonusXpAwarded = Math.min(500, Math.max(na.bonusXpAwarded, nb.bonusXpAwarded));
  return {
    dateKey,
    claimedQuestIds,
    chestClaimed,
    bonusXpAwarded,
    updatedAtMs: Math.max(na.updatedAtMs || 0, nb.updatedAtMs || 0) || undefined,
  };
}

export function buildInteractiveDailyQuests({
  profile,
  sessions = [],
  cardMasteryMap = {},
  state,
  nowMs = Date.now(),
  nowEpochDay = Math.floor(nowMs / 86_400_000),
}: {
  profile: UserProfile;
  sessions?: readonly SessionRecord[];
  cardMasteryMap?: Record<string, CardMasteryState>;
  state?: Partial<DailyQuestCloudState> | null;
  nowMs?: number;
  nowEpochDay?: number;
}): DailyQuestsSummary {
  const dateKey = getTodayDateKey(nowMs);
  const cleanState = normalizeDailyQuestState(state, dateKey);
  const claimedSet = new Set(cleanState.claimedQuestIds);

  const dayStartMs = nowEpochDay * 86_400_000;
  const todaySessions = sessions.filter((s) => (s.createdAtMs || 0) >= dayStartMs);

  const dailyXp =
    profile.dailyXpEpochDay === nowEpochDay ? Math.max(0, Number(profile.dailyXp || 0)) : 0;

  const speakingToday = todaySessions.filter(
    (s) => s.activityType === ActivityType.SPEAKING || s.activityType === ActivityType.ROLEPLAY
  ).length;

  const gamesToday = todaySessions.filter(
    (s) =>
      s.activityType === ActivityType.QUIZ ||
      s.activityType === ActivityType.GAME ||
      s.activityType === ActivityType.PUZZLE
  ).length;

  let cardsReviewedToday = 0;
  for (const st of Object.values(cardMasteryMap || {})) {
    if (st && (st.lastReviewedAtMs || 0) >= dayStartMs) {
      cardsReviewedToday += 1;
    }
  }
  const srsSessionsToday = todaySessions.filter((s) => s.activityType === ActivityType.CARDS).length;
  const srsProgress = Math.max(cardsReviewedToday, srsSessionsToday * 3);

  const quests: InteractiveDailyQuest[] = [
    {
      id: 'quest_daily_xp',
      icon: '⚡',
      title: 'Daily XP Sprint',
      arTitle: 'سباق النقاط اليومي',
      description: `Earn ${DAILY_XP_TARGET} XP today across any studio`,
      arDescription: `اجمع ${DAILY_XP_TARGET} نقطة XP اليوم بأي استوديو`,
      route: 'quiz',
      current: Math.min(DAILY_XP_TARGET, dailyXp),
      target: DAILY_XP_TARGET,
      rewardXp: 50,
      completed: dailyXp >= DAILY_XP_TARGET,
      claimed: claimedSet.has('quest_daily_xp'),
    },
    {
      id: 'quest_speaking_turn',
      icon: '🎙️',
      title: 'Voice Spotlight',
      arTitle: 'نجم المايك',
      description: 'Finish 1 Speaking or Roleplay round today',
      arDescription: 'خلّص جولة تحدّث أو تمثيل أدوار وحدة اليوم',
      route: 'speaking',
      current: Math.min(1, speakingToday),
      target: 1,
      rewardXp: 45,
      completed: speakingToday >= 1,
      claimed: claimedSet.has('quest_speaking_turn'),
    },
    {
      id: 'quest_srs_review',
      icon: '🃏',
      title: 'Memory Boost',
      arTitle: 'تنشيط الذاكرة',
      description: 'Review 3 flashcards with SRS today',
      arDescription: 'راجع 3 بطاقات تعليمية بنظام SRS اليوم',
      route: 'cards',
      current: Math.min(3, srsProgress),
      target: 3,
      rewardXp: 40,
      completed: srsProgress >= 3,
      claimed: claimedSet.has('quest_srs_review'),
    },
    {
      id: 'quest_brain_mix',
      icon: '🎮',
      title: 'Club Double Play',
      arTitle: 'تحدّي النادي المزدوج',
      description: 'Play 2 Quiz, Puzzle, or Arcade rounds today',
      arDescription: 'العب جولتين مسابقة أو ألغاز أو أركيد اليوم',
      route: 'arcade',
      current: Math.min(2, gamesToday),
      target: 2,
      rewardXp: 55,
      completed: gamesToday >= 2,
      claimed: claimedSet.has('quest_brain_mix'),
    },
  ];

  const completedCount = quests.filter((q) => q.completed).length;
  const claimedCount = quests.filter((q) => q.claimed).length;
  const allCompleted = completedCount === quests.length;
  const chestReady = allCompleted && !cleanState.chestClaimed;
  const totalClaimableXp =
    quests.filter((q) => q.completed && !q.claimed).reduce((sum, q) => sum + q.rewardXp, 0) +
    (chestReady ? DAILY_CHEST_BONUS_XP : 0);

  return {
    dateKey,
    quests,
    completedCount,
    claimedCount,
    chestClaimed: cleanState.chestClaimed,
    chestReady,
    bonusXpAwarded: cleanState.bonusXpAwarded,
    totalClaimableXp,
  };
}
