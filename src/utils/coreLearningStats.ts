import type { DictionaryQuizQuestion } from './studyChallenges';

export interface SpeedMatchScopeRecord {
  bestSec: number;
  bestMisses: number;
  wins: number;
}

export interface SpeedMatchStats {
  currentWinStreak: number;
  bestWinStreak: number;
  byScope: Record<string, SpeedMatchScopeRecord>;
}

export interface DictQuizStats {
  bestStreak: number;
  roundsCompleted: number;
}

const SPEED_MATCH_STATS_KEY = 'lingoclub_v1_speed_match_stats';
const DICT_QUIZ_STATS_KEY = 'lingoclub_v1_dict_quiz_stats';

export function createEmptySpeedMatchStats(): SpeedMatchStats {
  return {
    currentWinStreak: 0,
    bestWinStreak: 0,
    byScope: {},
  };
}

export function createEmptyDictQuizStats(): DictQuizStats {
  return {
    bestStreak: 0,
    roundsCompleted: 0,
  };
}

export function loadSpeedMatchStats(): SpeedMatchStats {
  try {
    if (typeof localStorage === 'undefined') return createEmptySpeedMatchStats();
    const raw = localStorage.getItem(SPEED_MATCH_STATS_KEY);
    if (!raw) return createEmptySpeedMatchStats();
    const parsed = JSON.parse(raw) as Partial<SpeedMatchStats>;
    return {
      currentWinStreak:
        typeof parsed.currentWinStreak === 'number' && parsed.currentWinStreak >= 0
          ? Math.floor(parsed.currentWinStreak)
          : 0,
      bestWinStreak:
        typeof parsed.bestWinStreak === 'number' && parsed.bestWinStreak >= 0
          ? Math.floor(parsed.bestWinStreak)
          : 0,
      byScope:
        parsed.byScope && typeof parsed.byScope === 'object' ? parsed.byScope : {},
    };
  } catch {
    return createEmptySpeedMatchStats();
  }
}

export function saveSpeedMatchStats(stats: SpeedMatchStats): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SPEED_MATCH_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function updateSpeedMatchRecord(
  prev: SpeedMatchStats,
  scopeKey: string,
  elapsedSec: number,
  misses: number
): { next: SpeedMatchStats; isNewBest: boolean; record: SpeedMatchScopeRecord } {
  const safeSec = Math.max(1, Math.floor(elapsedSec));
  const safeMisses = Math.max(0, Math.floor(misses));
  const existing = prev.byScope[scopeKey];
  const isNewBest =
    !existing ||
    safeSec < existing.bestSec ||
    (safeSec === existing.bestSec && safeMisses < existing.bestMisses);

  const record: SpeedMatchScopeRecord = {
    bestSec: isNewBest ? safeSec : existing.bestSec,
    bestMisses: isNewBest ? safeMisses : existing.bestMisses,
    wins: (existing?.wins ?? 0) + 1,
  };

  const nextWinStreak = prev.currentWinStreak + 1;
  const next: SpeedMatchStats = {
    currentWinStreak: nextWinStreak,
    bestWinStreak: Math.max(prev.bestWinStreak, nextWinStreak),
    byScope: {
      ...prev.byScope,
      [scopeKey]: record,
    },
  };

  return { next, isNewBest, record };
}

export function computeMatchAccuracyPct(pairCount: number, misses: number): number {
  const safePairs = Math.max(1, pairCount);
  const attempts = safePairs + Math.max(0, misses);
  return Math.round((safePairs / attempts) * 100);
}

export function loadDictQuizStats(): DictQuizStats {
  try {
    if (typeof localStorage === 'undefined') return createEmptyDictQuizStats();
    const raw = localStorage.getItem(DICT_QUIZ_STATS_KEY);
    if (!raw) return createEmptyDictQuizStats();
    const parsed = JSON.parse(raw) as Partial<DictQuizStats>;
    return {
      bestStreak:
        typeof parsed.bestStreak === 'number' && parsed.bestStreak >= 0
          ? Math.floor(parsed.bestStreak)
          : 0,
      roundsCompleted:
        typeof parsed.roundsCompleted === 'number' && parsed.roundsCompleted >= 0
          ? Math.floor(parsed.roundsCompleted)
          : 0,
    };
  } catch {
    return createEmptyDictQuizStats();
  }
}

export function saveDictQuizStats(stats: DictQuizStats): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DICT_QUIZ_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage issues
  }
}

export function updateDictQuizStats(
  prev: DictQuizStats,
  roundBestStreak: number
): DictQuizStats {
  return {
    bestStreak: Math.max(prev.bestStreak, Math.max(0, Math.floor(roundBestStreak))),
    roundsCompleted: prev.roundsCompleted + 1,
  };
}

export function isStreakMilestone(streak: number): boolean {
  return streak === 3 || streak === 5 || streak === 10;
}

export function collectMissedQuizQuestions(
  questions: readonly DictionaryQuizQuestion[],
  missedIds: readonly string[]
): DictionaryQuizQuestion[] {
  const missedSet = new Set(missedIds);
  return questions.filter((q) => missedSet.has(q.id));
}
