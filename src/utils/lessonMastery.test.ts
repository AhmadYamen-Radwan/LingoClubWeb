import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  TutorGamePack,
  TutorGameScore,
  TutorLesson,
  TutorQuiz,
  TutorQuizSubmission,
} from '../types/tutor';
import {
  computeChamberMasteryOverview,
  computeLessonMasterySummary,
  normalizeVocabTermKey,
} from './lessonMastery';

const sampleLesson: TutorLesson = {
  id: 'lsn_1',
  chamberId: 'ch_1',
  authorUid: 'tutor_1',
  title: 'Coffee Shop Phrases',
  summary: 'Ordering politely.',
  bodyEn: 'May I have a latte?',
  bodyAr: 'هل يمكنني الحصول على لاتيه؟',
  vocab: [
    { term: 'Espresso', meaningAr: 'إسبريسو' },
    { term: 'Takeaway', meaningAr: 'سفري' },
    { term: 'Receipt', meaningAr: 'إيصال' },
    { term: 'Decaf', meaningAr: 'بدون كافيين' },
  ],
  resourceUrl: '',
  boardSnapshotJson: '',
  status: 'PUBLISHED',
  orderIndex: 0,
  createdAtMs: 1000,
  updatedAtMs: 1000,
};

const sampleQuiz: TutorQuiz = {
  id: 'qz_1',
  chamberId: 'ch_1',
  authorUid: 'tutor_1',
  title: 'Cafe Quiz',
  topic: 'Food',
  cefrLevel: 'A2',
  language: 'EN',
  dueDateKey: '',
  maxAttempts: 3,
  linkedLessonId: 'lsn_1',
  status: 'PUBLISHED',
  questions: [{ id: 'q1', prompt: 'To go?', options: ['Takeaway', 'Receipt'], correctIndex: 0 }],
  createdAtMs: 1000,
  updatedAtMs: 1000,
};

const sampleGame: TutorGamePack = {
  id: 'gm_1',
  chamberId: 'ch_1',
  authorUid: 'tutor_1',
  title: 'Cafe Match',
  gameKind: 'VOCAB_MATCH',
  language: 'EN',
  linkedLessonId: 'lsn_1',
  pairs: [{ term: 'Receipt', clue: 'Proof of payment' }],
  timeLimitSec: 60,
  status: 'PUBLISHED',
};

test('normalizeVocabTermKey trims, lowercases, and collapses spaces', () => {
  assert.equal(normalizeVocabTermKey('  Boarding   Pass '), 'boarding pass');
});

test('computeLessonMasterySummary auto-completes when student passes linked quiz >= 70%', () => {
  const subs: TutorQuizSubmission[] = [
    {
      id: 'sub_1',
      chamberId: 'ch_1',
      quizId: 'qz_1',
      quizTitle: 'Cafe Quiz',
      studentUid: 'stu_1',
      studentName: 'Lina',
      attemptNumber: 1,
      score: 200,
      correctCount: 1,
      totalQuestions: 1,
      accuracyPct: 80,
      answers: [0],
      submittedAtMs: 2000,
    },
  ];
  const summary = computeLessonMasterySummary({
    lesson: sampleLesson,
    quizzes: [sampleQuiz],
    submissions: subs,
    games: [sampleGame],
    gameScores: [],
    vocabMasteryMap: { lsn_1: { masteredTerms: ['espresso', 'takeaway'], updatedAtMs: 2000 } },
    completedLessonIds: [],
    currentUid: 'stu_1',
  });

  assert.equal(summary.vocabMastered, 2);
  assert.equal(summary.vocabPct, 50);
  assert.equal(summary.bestQuizPct, 80);
  assert.equal(summary.passedQuiz, true);
  assert.equal(summary.shouldAutoComplete, true);
  assert.equal(summary.tier, 'IN_PROGRESS');
});

test('computeLessonMasterySummary auto-completes when all vocab words are mastered even without quiz attempt', () => {
  const summary = computeLessonMasterySummary({
    lesson: sampleLesson,
    quizzes: [sampleQuiz],
    submissions: [],
    games: [],
    gameScores: [],
    vocabMasteryMap: {
      lsn_1: {
        masteredTerms: ['espresso', 'takeaway', 'receipt', 'decaf'],
        updatedAtMs: 3000,
      },
    },
    completedLessonIds: [],
    currentUid: 'stu_1',
  });

  assert.equal(summary.vocabPct, 100);
  assert.equal(summary.shouldAutoComplete, true);
});

test('computeLessonMasterySummary ignores other students submissions and computes overview', () => {
  const gameScores: TutorGameScore[] = [
    {
      id: 'gs_1',
      chamberId: 'ch_1',
      gameId: 'gm_1',
      gameTitle: 'Cafe Match',
      gameKind: 'VOCAB_MATCH',
      studentUid: 'stu_1',
      studentName: 'Lina',
      score: 400,
      bestStreak: 4,
      accuracyPct: 90,
      timeTakenSec: 25,
      playedAtMs: 3000,
    },
  ];
  const otherStudentSub: TutorQuizSubmission[] = [
    {
      id: 'sub_other',
      chamberId: 'ch_1',
      quizId: 'qz_1',
      quizTitle: 'Cafe Quiz',
      studentUid: 'stu_other',
      studentName: 'Omar',
      attemptNumber: 1,
      score: 200,
      correctCount: 1,
      totalQuestions: 1,
      accuracyPct: 100,
      answers: [0],
      submittedAtMs: 2000,
    },
  ];
  const s1 = computeLessonMasterySummary({
    lesson: sampleLesson,
    quizzes: [sampleQuiz],
    submissions: otherStudentSub,
    games: [sampleGame],
    gameScores,
    vocabMasteryMap: {},
    completedLessonIds: ['lsn_1'],
    currentUid: 'stu_1',
  });
  assert.equal(s1.bestQuizPct, null);
  assert.equal(s1.bestGamePct, 90);
  assert.equal(s1.isCompleted, true);
  assert.equal(s1.shouldAutoComplete, false);
  assert.equal(s1.tier, 'MASTERED');

  const overview = computeChamberMasteryOverview([s1]);
  assert.equal(overview.masteredLessons, 1);
  assert.equal(overview.avgMasteryPct, 100);
});
