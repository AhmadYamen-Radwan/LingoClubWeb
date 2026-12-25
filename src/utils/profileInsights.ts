import type { MistakeReviewItem } from '../types';
import type { AudiobookBookProgress } from './audiobookBookmarks';
import type { DictQuizStats, SpeedMatchStats } from './coreLearningStats';

export interface PersonalBestsSummary {
  bestSpeedMatchSec: number | null;
  speedMatchWins: number;
  speedMatchWinStreak: number;
  speedMatchBestWinStreak: number;
  dictBestStreak: number;
  dictRoundsCompleted: number;
  storiesQuizzed: number;
  storiesPerfectQuizzes: number;
  totalStoryBookmarks: number;
}

export interface MistakeSourceCount {
  source: string;
  count: number;
}

export interface QuickReviewSuggestion {
  kind: 'MISTAKES' | 'DICT_QUIZ' | 'SPEED_MATCH' | 'STORIES';
  targetRoute: 'cards' | 'dictionary' | 'audiobooks' | 'home';
  count: number;
}

export function computePersonalBestsSummary(
  speedMatchStats: SpeedMatchStats,
  dictStats: DictQuizStats,
  audiobookMap: Record<string, AudiobookBookProgress>
): PersonalBestsSummary {
  const scopeRecords = Object.values(speedMatchStats.byScope || {});
  let bestSpeedMatchSec: number | null = null;
  let speedMatchWins = 0;

  for (const rec of scopeRecords) {
    if (!rec) continue;
    speedMatchWins += Math.max(0, rec.wins || 0);
    if (rec.bestSec > 0 && (bestSpeedMatchSec === null || rec.bestSec < bestSpeedMatchSec)) {
      bestSpeedMatchSec = rec.bestSec;
    }
  }

  let storiesQuizzed = 0;
  let storiesPerfectQuizzes = 0;
  let totalStoryBookmarks = 0;

  for (const book of Object.values(audiobookMap || {})) {
    if (!book) continue;
    totalStoryBookmarks += Array.isArray(book.bookmarkedParagraphIds)
      ? book.bookmarkedParagraphIds.length
      : 0;
    const quizEntries = Object.values(book.bestQuizScores || {});
    storiesQuizzed += quizEntries.length;
    for (const q of quizEntries) {
      if (q && q.total > 0 && q.score >= q.total) {
        storiesPerfectQuizzes += 1;
      }
    }
  }

  return {
    bestSpeedMatchSec,
    speedMatchWins,
    speedMatchWinStreak: Math.max(0, speedMatchStats.currentWinStreak || 0),
    speedMatchBestWinStreak: Math.max(0, speedMatchStats.bestWinStreak || 0),
    dictBestStreak: Math.max(0, dictStats.bestStreak || 0),
    dictRoundsCompleted: Math.max(0, dictStats.roundsCompleted || 0),
    storiesQuizzed,
    storiesPerfectQuizzes,
    totalStoryBookmarks,
  };
}

export function getMistakeSourceCounts(mistakes: readonly MistakeReviewItem[]): MistakeSourceCount[] {
  const counts = new Map<string, number>();
  for (const m of mistakes) {
    const src = String(m.source || 'OTHER').toUpperCase();
    counts.set(src, (counts.get(src) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));
}

export function filterMistakesBySource(
  mistakes: readonly MistakeReviewItem[],
  sourceFilter: string
): MistakeReviewItem[] {
  if (!sourceFilter || sourceFilter === 'ALL') return [...mistakes];
  const target = sourceFilter.toUpperCase();
  return mistakes.filter((m) => String(m.source || 'OTHER').toUpperCase() === target);
}

export function computeQuickReviewSuggestion(
  mistakesCount: number,
  summary: PersonalBestsSummary
): QuickReviewSuggestion {
  if (mistakesCount > 0) {
    return { kind: 'MISTAKES', targetRoute: 'home', count: mistakesCount };
  }
  if (summary.dictRoundsCompleted === 0) {
    return { kind: 'DICT_QUIZ', targetRoute: 'dictionary', count: 5 };
  }
  if (summary.speedMatchWins === 0) {
    return { kind: 'SPEED_MATCH', targetRoute: 'cards', count: 6 };
  }
  return { kind: 'STORIES', targetRoute: 'audiobooks', count: summary.storiesQuizzed };
}
