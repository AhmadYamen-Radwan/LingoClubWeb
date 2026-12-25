import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectMissedQuizQuestions,
  computeMatchAccuracyPct,
  createEmptyDictQuizStats,
  createEmptySpeedMatchStats,
  isStreakMilestone,
  updateDictQuizStats,
  updateSpeedMatchRecord,
} from './coreLearningStats';
import type { DictionaryQuizQuestion } from './studyChallenges';

test('updateSpeedMatchRecord sets first best time and increments win streak', () => {
  const empty = createEmptySpeedMatchStats();
  const res = updateSpeedMatchRecord(empty, 'smart_due', 18, 1);
  assert.equal(res.isNewBest, true);
  assert.equal(res.record.bestSec, 18);
  assert.equal(res.record.bestMisses, 1);
  assert.equal(res.record.wins, 1);
  assert.equal(res.next.currentWinStreak, 1);
  assert.equal(res.next.bestWinStreak, 1);
});

test('updateSpeedMatchRecord respects faster time and tie-breaks by fewer misses', () => {
  const r1 = updateSpeedMatchRecord(createEmptySpeedMatchStats(), 'deck_1', 20, 2);
  const slower = updateSpeedMatchRecord(r1.next, 'deck_1', 25, 0);
  assert.equal(slower.isNewBest, false);
  assert.equal(slower.record.bestSec, 20);
  assert.equal(slower.record.bestMisses, 2);
  assert.equal(slower.next.currentWinStreak, 2);

  const sameTimeFewerMisses = updateSpeedMatchRecord(slower.next, 'deck_1', 20, 0);
  assert.equal(sameTimeFewerMisses.isNewBest, true);
  assert.equal(sameTimeFewerMisses.record.bestMisses, 0);
  assert.equal(sameTimeFewerMisses.record.wins, 3);

  const faster = updateSpeedMatchRecord(sameTimeFewerMisses.next, 'deck_1', 14, 1);
  assert.equal(faster.isNewBest, true);
  assert.equal(faster.record.bestSec, 14);
});

test('computeMatchAccuracyPct calculates rounded accuracy from pairs and misses', () => {
  assert.equal(computeMatchAccuracyPct(6, 0), 100);
  assert.equal(computeMatchAccuracyPct(6, 2), 75);
  assert.equal(computeMatchAccuracyPct(6, 6), 50);
});

test('updateDictQuizStats tracks best streak across rounds', () => {
  const s1 = updateDictQuizStats(createEmptyDictQuizStats(), 4);
  assert.equal(s1.bestStreak, 4);
  assert.equal(s1.roundsCompleted, 1);

  const s2 = updateDictQuizStats(s1, 2);
  assert.equal(s2.bestStreak, 4);
  assert.equal(s2.roundsCompleted, 2);
});

test('isStreakMilestone triggers on 3, 5, and 10 only', () => {
  assert.equal(isStreakMilestone(2), false);
  assert.equal(isStreakMilestone(3), true);
  assert.equal(isStreakMilestone(4), false);
  assert.equal(isStreakMilestone(5), true);
  assert.equal(isStreakMilestone(10), true);
});

test('collectMissedQuizQuestions returns only missed questions in order', () => {
  const qs: DictionaryQuizQuestion[] = [
    {
      id: 'q1',
      prompt: 'book',
      promptDir: 'ltr',
      optionDir: 'rtl',
      options: ['كتاب', 'قلم', 'باب', 'شباك'],
      correctIndex: 0,
      cefrLevel: 'A1',
      audioWord: 'book',
    },
    {
      id: 'q2',
      prompt: 'river',
      promptDir: 'ltr',
      optionDir: 'rtl',
      options: ['جبل', 'نهر', 'سماء', 'بحر'],
      correctIndex: 1,
      cefrLevel: 'A2',
      audioWord: 'river',
    },
  ];
  const missed = collectMissedQuizQuestions(qs, ['q2']);
  assert.equal(missed.length, 1);
  assert.equal(missed[0].id, 'q2');
});
