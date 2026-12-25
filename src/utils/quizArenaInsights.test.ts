import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMissedQuestionsQuizPack,
  computeNextArcadeModeSuggestion,
  computeSoloQuizGrade,
  pickSmartFiftyFiftyIndices,
} from './quizArenaInsights';
import type { QuizPack } from '../types';

test('pickSmartFiftyFiftyIndices eliminates exactly two wrong choices when 4 options exist', () => {
  const picks = pickSmartFiftyFiftyIndices(4, 2, () => 0.1);
  assert.equal(picks.length, 2);
  assert.ok(!picks.includes(2));
  assert.equal(new Set(picks).size, 2);
  // True/False with 2 options cannot eliminate choices
  assert.deepEqual(pickSmartFiftyFiftyIndices(2, 0), []);
});

test('computeSoloQuizGrade maps accuracy and streak to S/A/B/C tiers', () => {
  assert.equal(computeSoloQuizGrade(96, 1).grade, 'S');
  assert.equal(computeSoloQuizGrade(90, 4).grade, 'S');
  assert.equal(computeSoloQuizGrade(85, 2).grade, 'A');
  assert.equal(computeSoloQuizGrade(65, 1).grade, 'B');
  assert.equal(computeSoloQuizGrade(40, 0).grade, 'C');
});

test('buildMissedQuestionsQuizPack creates a sorted unique retry pack or null', () => {
  const base: QuizPack = {
    id: 'q1',
    title: 'Daily Vocab',
    topic: 'Vocab',
    cefrLevel: 'B1',
    createdAtMs: 1,
    questions: [
      { prompt: 'Q0', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
      { prompt: 'Q1', options: ['A', 'B', 'C', 'D'], correctIndex: 1 },
      { prompt: 'Q2', options: ['A', 'B', 'C', 'D'], correctIndex: 2 },
    ],
  };

  assert.equal(buildMissedQuestionsQuizPack(base, [], false), null);
  const retry = buildMissedQuestionsQuizPack(base, [2, 0, 2, 99], false);
  assert.ok(retry);
  assert.equal(retry.questions.length, 2);
  assert.equal(retry.questions[0].prompt, 'Q0');
  assert.equal(retry.questions[1].prompt, 'Q2');
  assert.match(retry.title, /^Retry Missed:/);
});

test('computeNextArcadeModeSuggestion prioritizes unplayed then lowest-star games', () => {
  const ids = ['DASH', 'BALLOON', 'VAULT', 'WHEEL'];
  const stats = {
    DASH: { plays: 3, bestScore: 200, bestAccuracy: 95, bestCombo: 6, stars: 3 },
    BALLOON: { plays: 1, bestScore: 80, bestAccuracy: 70, bestCombo: 2, stars: 1 },
  };
  assert.equal(computeNextArcadeModeSuggestion(ids, 'DASH', stats), 'VAULT');

  const allPlayed = {
    ...stats,
    VAULT: { plays: 2, bestScore: 150, bestAccuracy: 85, bestCombo: 4, stars: 2 },
  };
  assert.equal(computeNextArcadeModeSuggestion(ids, 'DASH', allPlayed), 'BALLOON');
  assert.equal(computeNextArcadeModeSuggestion(ids, 'BALLOON', allPlayed), 'VAULT');
});
