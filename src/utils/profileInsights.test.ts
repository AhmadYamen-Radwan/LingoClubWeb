import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePersonalBestsSummary,
  computeQuickReviewSuggestion,
  filterMistakesBySource,
  getMistakeSourceCounts,
} from './profileInsights';
import type { MistakeReviewItem } from '../types';

test('computePersonalBestsSummary aggregates Speed Match, Dictionary, and Stories records', () => {
  const summary = computePersonalBestsSummary(
    {
      currentWinStreak: 2,
      bestWinStreak: 4,
      byScope: {
        smart_due: { bestSec: 19, bestMisses: 1, wins: 3 },
        deck_a: { bestSec: 12, bestMisses: 0, wins: 2 },
      },
    },
    { bestStreak: 5, roundsCompleted: 6 },
    {
      b1: {
        bookId: 'b1',
        bookmarkedParagraphIds: ['c1::p0', 'c1::p2'],
        lastChapterIdx: 0,
        lastParagraphIdx: 0,
        bestQuizScores: {
          c1: { score: 3, total: 3 },
          c2: { score: 2, total: 3 },
        },
      },
    }
  );

  assert.equal(summary.bestSpeedMatchSec, 12);
  assert.equal(summary.speedMatchWins, 5);
  assert.equal(summary.speedMatchWinStreak, 2);
  assert.equal(summary.speedMatchBestWinStreak, 4);
  assert.equal(summary.dictBestStreak, 5);
  assert.equal(summary.dictRoundsCompleted, 6);
  assert.equal(summary.storiesQuizzed, 2);
  assert.equal(summary.storiesPerfectQuizzes, 1);
  assert.equal(summary.totalStoryBookmarks, 2);
});

test('getMistakeSourceCounts and filterMistakesBySource group and filter cleanly', () => {
  const sample: MistakeReviewItem[] = [
    { id: '1', source: 'QUIZ', cefrLevel: 'A2', prompt: 'Q1', correctAnswer: 'A1', createdAtMs: 1 },
    { id: '2', source: 'PUZZLE', cefrLevel: 'B1', prompt: 'Q2', correctAnswer: 'A2', createdAtMs: 2 },
    { id: '3', source: 'QUIZ', cefrLevel: 'B1', prompt: 'Q3', correctAnswer: 'A3', createdAtMs: 3 },
  ];

  const counts = getMistakeSourceCounts(sample);
  assert.deepEqual(counts, [
    { source: 'QUIZ', count: 2 },
    { source: 'PUZZLE', count: 1 },
  ]);
  assert.equal(filterMistakesBySource(sample, 'ALL').length, 3);
  assert.equal(filterMistakesBySource(sample, 'QUIZ').length, 2);
  assert.equal(filterMistakesBySource(sample, 'PUZZLE')[0].id, '2');
});

test('computeQuickReviewSuggestion prioritizes mistakes first, then unplayed studios', () => {
  const empty = computePersonalBestsSummary(
    { currentWinStreak: 0, bestWinStreak: 0, byScope: {} },
    { bestStreak: 0, roundsCompleted: 0 },
    {}
  );
  assert.equal(computeQuickReviewSuggestion(3, empty).kind, 'MISTAKES');
  assert.equal(computeQuickReviewSuggestion(0, empty).kind, 'DICT_QUIZ');

  const withDict = { ...empty, dictRoundsCompleted: 2 };
  assert.equal(computeQuickReviewSuggestion(0, withDict).kind, 'SPEED_MATCH');

  const withMatch = { ...withDict, speedMatchWins: 1, storiesQuizzed: 2 };
  assert.equal(computeQuickReviewSuggestion(0, withMatch).kind, 'STORIES');
});
