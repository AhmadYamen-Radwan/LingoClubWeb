import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { TutorGamePair, TutorGameScore, TutorLesson } from '../types/tutor';
import {
  buildAutoLessonGamePack,
  buildBlitzQuestions,
  buildMatchBoard,
  buildMissingWordPrompts,
  buildVocabPairsFromLessons,
  clampGameTimeLimit,
  computeChamberGameLeaderboard,
  computeGameAccuracyPct,
  computeGameRoundPoints,
  computeLiveGameStandings,
  computeStreakMultiplier,
  createSeededRng,
  generateScrambleTiles,
  isMultiWordScramble,
  normalizeGameAnswer,
  sanitizeClassroomGameProgress,
  sanitizeClassroomGameStartPayload,
  sanitizeGamePairs,
} from './chamberGames';

const fixedRng = () => 0.42;

const samplePairs: TutorGamePair[] = [
  { term: 'Resilient', clue: 'Able to recover quickly', example: 'She remained resilient after the setback.' },
  { term: 'Fluent', clue: 'Speaking smoothly and easily', example: 'He became fluent in Arabic in two years.' },
  { term: 'Brief', clue: 'Short in duration', example: 'We held a brief meeting before lunch.' },
  { term: 'Curiosity', clue: 'Strong desire to learn', example: 'Her curiosity led to a new discovery.' },
];

describe('chamberGames utils', () => {
  it('sanitizes and deduplicates game pairs', () => {
    const cleaned = sanitizeGamePairs([
      { term: '  Hello ', clue: 'Greeting' },
      { term: 'hello', clue: 'Duplicate' },
      { term: '', clue: 'Missing term' },
      { term: 'World', clue: '  ' },
      { term: 'Book', clue: 'Pages to read', example: 'Open your book.' },
    ]);
    assert.equal(cleaned.length, 2);
    assert.equal(cleaned[0].term, 'Hello');
    assert.equal(cleaned[1].example, 'Open your book.');
  });

  it('extracts vocab pairs from published lessons and builds auto pack', () => {
    const lessons: TutorLesson[] = [
      {
        id: 'l1',
        chamberId: 'c1',
        authorUid: 'u1',
        title: 'Travel Basics',
        summary: '',
        bodyEn: '',
        bodyAr: '',
        vocab: [
          { term: 'Boarding pass', meaningAr: 'بطاقة صعود الطائرة', example: 'Show your boarding pass.' },
          { term: 'Luggage', meaningAr: 'أمتعة السفر' },
        ],
        resourceUrl: '',
        boardSnapshotJson: '',
        status: 'PUBLISHED',
        orderIndex: 0,
      },
      {
        id: 'l2',
        chamberId: 'c1',
        authorUid: 'u1',
        title: 'Draft Lesson',
        summary: '',
        bodyEn: '',
        bodyAr: '',
        vocab: [{ term: 'Secret', meaningAr: 'سر' }],
        resourceUrl: '',
        boardSnapshotJson: '',
        status: 'DRAFT',
        orderIndex: 1,
      },
    ];

    const pairs = buildVocabPairsFromLessons(lessons);
    assert.equal(pairs.length, 2);
    const auto = buildAutoLessonGamePack({
      chamberId: 'c1',
      gameKind: 'VOCAB_MATCH',
      language: 'BILINGUAL',
      lessons,
      title: 'Quick Match',
    });
    assert.ok(auto);
    assert.equal(auto?.pairs.length, 2);
  });

  it('builds match board with paired TERM and CLUE cards', () => {
    const board = buildMatchBoard(samplePairs, 4, fixedRng);
    assert.equal(board.length, 8);
    const terms = board.filter((c) => c.side === 'TERM').length;
    const clues = board.filter((c) => c.side === 'CLUE').length;
    assert.equal(terms, 4);
    assert.equal(clues, 4);
  });

  it('generates scrambled tiles differing from target order', () => {
    const tiles = generateScrambleTiles('Brief', fixedRng);
    assert.equal(tiles.length, 5);
    assert.notEqual(tiles.map((t) => t.char).join(''), 'Brief');
    assert.equal(isMultiWordScramble('How are you today'), true);
    assert.equal(isMultiWordScramble('Fluent'), false);
  });

  it('normalizes Arabic diacritics and spacing for fair matching', () => {
    assert.equal(normalizeGameAnswer(' مَرْحَباً  بِك '), normalizeGameAnswer('مرحبا بك'));
  });

  it('builds blitz questions with valid correct index and unique options', () => {
    const questions = buildBlitzQuestions(samplePairs, fixedRng);
    assert.equal(questions.length, 4);
    for (const q of questions) {
      assert.ok(q.correctIndex >= 0 && q.correctIndex < q.options.length);
      assert.equal(q.options[q.correctIndex], q.answer);
      assert.equal(new Set(q.options).size, q.options.length);
    }
  });

  it('builds missing word prompts blanking out target term from example', () => {
    const prompts = buildMissingWordPrompts(samplePairs, fixedRng);
    assert.equal(prompts.length, 4);
    const withEx = prompts.filter((p) => p.usedExample);
    assert.equal(withEx.length, 4);
    for (const p of withEx) {
      assert.ok(!p.before.toLowerCase().includes(p.answer.toLowerCase()));
      assert.ok(!p.after.toLowerCase().includes(p.answer.toLowerCase()));
      assert.ok(p.options.includes(p.answer));
    }
  });

  it('clamps time limits and computes streak scoring accurately', () => {
    assert.equal(clampGameTimeLimit(10), 30);
    assert.equal(clampGameTimeLimit(999), 300);
    assert.equal(computeStreakMultiplier(1), 1);
    assert.equal(computeStreakMultiplier(3), 2);
    assert.equal(computeStreakMultiplier(6), 3);
    assert.equal(computeGameRoundPoints({ streak: 3, remainingRatio: 0.5 }), 220);
    assert.equal(computeGameRoundPoints({ streak: 1, usedHint: true }), 65);
    assert.equal(computeGameAccuracyPct(3, 4), 75);
  });

  it('aggregates chamber game leaderboard sorted by total points', () => {
    const scores: TutorGameScore[] = [
      {
        id: 's1',
        chamberId: 'c1',
        gameId: 'g1',
        gameTitle: 'Unit 1',
        gameKind: 'SPEED_BLITZ',
        studentUid: 'u1',
        studentName: 'Amina',
        score: 300,
        bestStreak: 3,
        accuracyPct: 80,
        timeTakenSec: 32,
        playedAtMs: 1000,
      },
      {
        id: 's2',
        chamberId: 'c1',
        gameId: 'g2',
        gameTitle: 'Unit 2',
        gameKind: 'VOCAB_MATCH',
        studentUid: 'u1',
        studentName: 'Amina',
        score: 400,
        bestStreak: 4,
        accuracyPct: 100,
        timeTakenSec: 25,
        playedAtMs: 2000,
      },
      {
        id: 's3',
        chamberId: 'c1',
        gameId: 'g1',
        gameTitle: 'Unit 1',
        gameKind: 'SPEED_BLITZ',
        studentUid: 'u2',
        studentName: 'Omar',
        score: 500,
        bestStreak: 5,
        accuracyPct: 90,
        timeTakenSec: 28,
        playedAtMs: 1500,
      },
    ];

    const overall = computeChamberGameLeaderboard(scores);
    assert.equal(overall.length, 2);
    assert.equal(overall[0].studentUid, 'u1');
    assert.equal(overall[0].totalPoints, 700);
    assert.equal(overall[0].avgAccuracyPct, 90);
    assert.equal(overall[0].gamesPlayed, 2);

    const blitzOnly = computeChamberGameLeaderboard(scores, { gameKind: 'SPEED_BLITZ' });
    assert.equal(blitzOnly[0].studentUid, 'u2');
  });

  it('produces identical shuffled decks for the same seeded PRNG', () => {
    const boardA = buildMatchBoard(samplePairs, 4, createSeededRng(1337));
    const boardB = buildMatchBoard(samplePairs, 4, createSeededRng(1337));
    const boardC = buildMatchBoard(samplePairs, 4, createSeededRng(9999));
    assert.deepEqual(
      boardA.map((c) => c.id),
      boardB.map((c) => c.id),
    );
    assert.notDeepEqual(
      boardA.map((c) => c.id),
      boardC.map((c) => c.id),
    );
  });

  it('sanitizes live multiplayer game start payloads and progress updates', () => {
    const bad = sanitizeClassroomGameStartPayload({ gameKind: 'UNKNOWN', pairs: samplePairs });
    assert.equal(bad.ok, false);

    const tooFew = sanitizeClassroomGameStartPayload({ gameKind: 'VOCAB_MATCH', pairs: [samplePairs[0]] });
    assert.equal(tooFew.ok, false);

    const ok = sanitizeClassroomGameStartPayload({
      gameId: 'g_live_1',
      title: '  Unit 1 Match  ',
      gameKind: 'VOCAB_MATCH',
      language: 'BILINGUAL',
      pairs: samplePairs,
      timeLimitSec: 999,
      seed: 4242,
      startNow: true,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.title, 'Unit 1 Match');
      assert.equal(ok.timeLimitSec, 300);
      assert.equal(ok.seed, 4242);
      assert.equal(ok.startNow, true);
    }

    const prev = sanitizeClassroomGameProgress(
      { score: 200, streak: 2, bestStreak: 2, correctCount: 2, attemptCount: 2, progress: 2, totalSteps: 4, finished: false },
      { uid: 'u1', displayName: 'Amina', nowMs: 1000 },
    );
    const next = sanitizeClassroomGameProgress(
      { score: 500000, streak: 3, bestStreak: 1, correctCount: 99, attemptCount: 5, progress: 10, totalSteps: 4, finished: true },
      { uid: 'u1', displayName: 'Amina', nowMs: 2500 },
      prev,
    );
    assert.equal(next.score, 100_000);
    assert.equal(next.bestStreak, 3);
    assert.equal(next.correctCount, 5);
    assert.equal(next.progress, 4);
    assert.equal(next.finished, true);
    assert.equal(next.finishedAtMs, 2500);
  });

  it('sorts live game standings by score, accuracy, and completion time', () => {
    const standings = computeLiveGameStandings({
      gameId: 'g1',
      title: 'Race',
      gameKind: 'SPEED_BLITZ',
      language: 'EN',
      pairs: samplePairs,
      timeLimitSec: 60,
      seed: 10,
      status: 'ACTIVE',
      startedAtMs: 1000,
      endsAtMs: 61000,
      hostUid: 'tutor',
      updatedAtMs: 5000,
      players: {
        u1: {
          uid: 'u1',
          displayName: 'Sara',
          score: 400,
          streak: 0,
          bestStreak: 2,
          correctCount: 3,
          attemptCount: 4,
          progress: 4,
          totalSteps: 4,
          finished: true,
          finishedAtMs: 9000,
          updatedAtMs: 9000,
        },
        u2: {
          uid: 'u2',
          displayName: 'Ali',
          score: 400,
          streak: 0,
          bestStreak: 3,
          correctCount: 3,
          attemptCount: 3,
          progress: 4,
          totalSteps: 4,
          finished: true,
          finishedAtMs: 8000,
          updatedAtMs: 8000,
        },
        u3: {
          uid: 'u3',
          displayName: 'Noor',
          score: 650,
          streak: 4,
          bestStreak: 4,
          correctCount: 4,
          attemptCount: 4,
          progress: 3,
          totalSteps: 4,
          finished: false,
          updatedAtMs: 7000,
        },
      },
    });
    assert.deepEqual(
      standings.map((p) => p.uid),
      ['u3', 'u2', 'u1'],
    );
  });
});
