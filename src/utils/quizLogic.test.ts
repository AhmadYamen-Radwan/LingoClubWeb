import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRevealLeaderboardStandings,
  buildRoomLeaderboardEntries,
  buildSoloBlitzStandings,
  computeAdaptiveDifficulty,
  computeAnswerDistribution,
  computeLiveQuestionRemainingSec,
  computeLiveQuestionRemainingSecPrecise,
  computeQuizPointsEarned,
  computeQuizPointsForQuestion,
  convertQuizToFlashcardDeck,
  detectDepartedPlayers,
  evaluateLiveRoomAutoReveal,
  evaluateStorylineSlideReadiness,
  evaluateTypeAnswer,
  getQuestionType,
  isPollQuestion,
  isSlideQuestion,
  isTypeAnswerQuestion,
  prepareDynamicQuizQuestions,
  resolveQuestionLimitSec,
  sanitizeMediaUrl,
  summarizeQuizComposition,
  summarizeTypeAnswerResponses,
} from './quizLogic';
import { applyQuizAnswerScoreDelta } from './gameScoreTransactions';
import { parseKahootCsv, quizToKahootCsv } from './gameLogic';
import { buildOfflineQuizDraft } from '../services/aiService';
import { DifficultyLevel, QuizPack, QuizQuestion, RoomPlayer, RoomStatus } from '../types';

test('computeQuizPointsEarned uses pure fair speed scoring so faster answers always win regardless of streak', () => {
  assert.equal(computeQuizPointsEarned(false, 20, 20, 5), 0);
  // Full speed + 0 streak => 500 + 500 = 1000
  assert.equal(computeQuizPointsEarned(true, 20, 20, 0), 1000);
  // Half time + streak 3 => 500 + 250 = 750 (streak never inflates points)
  assert.equal(computeQuizPointsEarned(true, 10, 20, 3), 750);
  // 0s left + streak 12 => 500 + 0 = 500
  assert.equal(computeQuizPointsEarned(true, 0, 20, 12), 500);
  // Faster player with 0 streak ALWAYS outscores slower player with 5 streak
  const fasterNoStreak = computeQuizPointsEarned(true, 16, 20, 0);
  const slowerHighStreak = computeQuizPointsEarned(true, 14, 20, 5);
  assert.ok(fasterNoStreak > slowerHighStreak);
});

test('computeLiveQuestionRemainingSecPrecise distinguishes sub-second answers so fastest player earns more points', () => {
  const start = 1_000_000;
  const remFast = computeLiveQuestionRemainingSecPrecise({
    limitSec: 20,
    questionStartedAtMs: start,
    paused: false,
    nowMs: start + 1_200,
  });
  const remSlow = computeLiveQuestionRemainingSecPrecise({
    limitSec: 20,
    questionStartedAtMs: start,
    paused: false,
    nowMs: start + 1_800,
  });
  assert.ok(remFast > remSlow);
  assert.equal(remFast, 18.8);
  assert.equal(remSlow, 18.2);
  const fastPoints = computeQuizPointsEarned(true, remFast, 20, 0);
  const slowPoints = computeQuizPointsEarned(true, remSlow, 20, 10);
  assert.ok(fastPoints > slowPoints, `Expected fast (${fastPoints}) > slow (${slowPoints})`);

  // Paused returns exact pausedRemainingSec clamped to [0, limitSec]
  assert.equal(
    computeLiveQuestionRemainingSecPrecise({
      limitSec: 20,
      questionStartedAtMs: start,
      paused: true,
      pausedRemainingSec: 12.5,
      nowMs: start + 50_000,
    }),
    12.5
  );
});

test('buildRoomLeaderboardEntries and buildRevealLeaderboardStandings share identical tie-break order', () => {
  const players: RoomPlayer[] = [
    {
      uid: 'slow_streak',
      playerUid: 'slow_streak',
      nickname: 'Alpha',
      avatarColor: 'INDIGO',
      score: 1500,
      streak: 5,
      lastAnswerIndex: 0,
      lastAnsweredQuestion: 1,
      lastAnswerCorrect: true,
      lastPointsEarned: 600,
    },
    {
      uid: 'fast_nostreak',
      playerUid: 'fast_nostreak',
      nickname: 'Zeta',
      avatarColor: 'MINT',
      score: 1500,
      streak: 1,
      lastAnswerIndex: 0,
      lastAnsweredQuestion: 1,
      lastAnswerCorrect: true,
      lastPointsEarned: 950,
    },
  ];

  const roomBoard = buildRoomLeaderboardEntries(players);
  const revealBoard = buildRevealLeaderboardStandings(players, [], 1, 'slow_streak');
  assert.equal(roomBoard[0].playerUid, 'fast_nostreak');
  assert.equal(revealBoard[0].playerUid, 'fast_nostreak');
  assert.equal(roomBoard[1].playerUid, 'slow_streak');
  assert.equal(revealBoard[1].playerUid, 'slow_streak');
});

test('computeAdaptiveDifficulty scales smoothly across Easy/Medium/Hard', () => {
  assert.equal(computeAdaptiveDifficulty(3, 85), DifficultyLevel.HARD);
  assert.equal(computeAdaptiveDifficulty(0, 40), DifficultyLevel.EASY);
  assert.equal(computeAdaptiveDifficulty(2, 70), DifficultyLevel.MEDIUM);
});

test('prepareDynamicQuizQuestions preserves correct option text after shuffling', () => {
  const input = [
    {
      prompt: 'Pick the idiom meaning very easy:',
      options: ['Piece of cake', 'Under the weather', 'Cold feet', 'Spill the beans'],
      correctIndex: 0,
      timeLimitSec: 20,
    },
  ];
  const prepared = prepareDynamicQuizQuestions(input);
  assert.equal(prepared.length, 1);
  assert.equal(prepared[0].options[prepared[0].correctIndex], 'Piece of cake');
});

test('resolveQuestionLimitSec respects difficulty presets and returns 0 for SLIDE', () => {
  assert.equal(resolveQuestionLimitSec({ prompt: 'Q', options: ['a', 'b'], correctIndex: 0, timeLimitSec: 20 }, DifficultyLevel.HARD), 14);
  assert.equal(resolveQuestionLimitSec({ prompt: 'Q', options: ['a', 'b'], correctIndex: 0, timeLimitSec: 18 }, DifficultyLevel.EASY), 25);
  assert.equal(
    resolveQuestionLimitSec({ type: 'SLIDE', prompt: 'Lesson Intro', options: [], correctIndex: 0, timeLimitSec: 20 }, DifficultyLevel.HARD),
    0
  );
});

test('quiz question type helpers identify SLIDE, POLL, TYPE_ANSWER, TRUE_FALSE, and fallback MCQ', () => {
  assert.equal(getQuestionType({ prompt: 'Default', options: ['A', 'B'] }), 'MULTIPLE_CHOICE');
  assert.equal(getQuestionType({ type: 'SLIDE', options: [] }), 'SLIDE');
  assert.equal(isSlideQuestion({ type: 'SLIDE' }), true);
  assert.equal(isPollQuestion({ type: 'POLL' }), true);
  assert.equal(isTypeAnswerQuestion({ type: 'TYPE_ANSWER' }), true);
  assert.equal(getQuestionType({ type: 'TRUE_FALSE' }), 'TRUE_FALSE');
});

test('evaluateTypeAnswer handles English case/punctuation and Arabic hamza/ta-marbuta/diacritics', () => {
  const enQ: QuizQuestion = {
    type: 'TYPE_ANSWER',
    prompt: 'Capital of France?',
    options: ['Paris'],
    acceptedAnswers: ['Paris', 'City of Light!'],
    correctIndex: 0,
    timeLimitSec: 20,
  };
  assert.equal(evaluateTypeAnswer(enQ, '  paris. '), true);
  assert.equal(evaluateTypeAnswer(enQ, 'city of light'), true);
  assert.equal(evaluateTypeAnswer(enQ, 'Lyon'), false);

  const arQ: QuizQuestion = {
    type: 'TYPE_ANSWER',
    prompt: 'عاصمة سوريا؟',
    options: ['دمشق'],
    acceptedAnswers: ['دمشق', 'الشام', 'مدينة الياسمين'],
    correctIndex: 0,
    timeLimitSec: 20,
  };
  assert.equal(evaluateTypeAnswer(arQ, 'دِمَشْق'), true);
  assert.equal(evaluateTypeAnswer(arQ, 'مدينه الياسمين؟'), true);
  assert.equal(evaluateTypeAnswer(arQ, 'حلب'), false);

  const hamzaQ: QuizQuestion = {
    type: 'TYPE_ANSWER',
    prompt: 'من أول الخلفاء؟',
    options: ['أبو بكر'],
    acceptedAnswers: ['أبو بكر'],
    correctIndex: 0,
    timeLimitSec: 20,
  };
  assert.equal(evaluateTypeAnswer(hamzaQ, 'ابو بكر'), true);
});

test('summarizeQuizComposition counts slides separately from playable questions', () => {
  const deck: QuizQuestion[] = [
    { type: 'SLIDE', prompt: 'Intro Slide', options: [], correctIndex: 0, timeLimitSec: 0 },
    { type: 'MULTIPLE_CHOICE', prompt: 'Q1', options: ['A', 'B', 'C', 'D'], correctIndex: 0, timeLimitSec: 20 },
    { type: 'TRUE_FALSE', prompt: 'Q2', options: ['True', 'False'], correctIndex: 0, timeLimitSec: 15 },
    { type: 'TYPE_ANSWER', prompt: 'Q3', options: ['damascus'], acceptedAnswers: ['damascus'], correctIndex: 0, timeLimitSec: 25 },
    { type: 'POLL', prompt: 'Vote', options: ['Tea', 'Coffee'], correctIndex: 0, timeLimitSec: 20 },
  ];
  const summary = summarizeQuizComposition(deck);
  assert.deepEqual(summary, {
    total: 5,
    playableQuestions: 4,
    slides: 1,
    mcq: 1,
    trueFalse: 1,
    typeAnswer: 1,
    poll: 1,
  });
});

test('computeQuizPointsForQuestion handles SLIDE (0 pts), POLL (250 participation), and graded questions', () => {
  const slide: QuizQuestion = { type: 'SLIDE', prompt: 'S', options: [], correctIndex: 0, timeLimitSec: 0 };
  const poll: QuizQuestion = { type: 'POLL', prompt: 'P', options: ['A', 'B'], correctIndex: 0, timeLimitSec: 20 };
  const tf: QuizQuestion = { type: 'TRUE_FALSE', prompt: 'T', options: ['True', 'False'], correctIndex: 0, timeLimitSec: 20 };

  assert.deepEqual(computeQuizPointsForQuestion(slide, true, 10, 20, 4), { points: 0, nextStreak: 4 });
  assert.deepEqual(computeQuizPointsForQuestion(poll, false, 10, 20, 0), { points: 250, nextStreak: 1 });
  assert.deepEqual(computeQuizPointsForQuestion(poll, true, 10, 20, 3), { points: 250, nextStreak: 3 });
  assert.deepEqual(computeQuizPointsForQuestion(tf, true, 20, 20, 2), { points: 1000, nextStreak: 3 });
  assert.deepEqual(computeQuizPointsForQuestion(tf, false, 20, 20, 2), { points: 0, nextStreak: 0 });
});

test('prepareDynamicQuizQuestions keeps sequence order when slides exist and only shuffles MCQ options', () => {
  const deck: QuizQuestion[] = [
    { type: 'SLIDE', prompt: 'Slide 1', options: [], correctIndex: 0, timeLimitSec: 0 },
    { type: 'TRUE_FALSE', prompt: 'TF 1', options: ['True', 'False'], correctIndex: 1, timeLimitSec: 15 },
    { type: 'MULTIPLE_CHOICE', prompt: 'MCQ 1', options: ['Red', 'Blue', 'Green', 'Yellow'], correctIndex: 2, timeLimitSec: 20 },
    { type: 'POLL', prompt: 'Poll 1', options: ['Cats', 'Dogs'], correctIndex: 0, timeLimitSec: 20 },
  ];
  const prepared = prepareDynamicQuizQuestions(deck);
  assert.deepEqual(
    prepared.map((q) => q.prompt),
    ['Slide 1', 'TF 1', 'MCQ 1', 'Poll 1']
  );
  assert.deepEqual(prepared[1].options, ['True', 'False']);
  assert.equal(prepared[1].correctIndex, 1);
  assert.equal(prepared[2].options[prepared[2].correctIndex], 'Green');
  assert.deepEqual(prepared[3].options, ['Cats', 'Dogs']);
});

test('summarizeTypeAnswerResponses aggregates normalized typed responses and computeAnswerDistribution tallies indices', () => {
  const players: RoomPlayer[] = [
    { uid: 'p1', playerUid: 'p1', nickname: 'A', avatarColor: 'INDIGO', score: 0, streak: 0, lastAnswerIndex: 0, lastAnsweredQuestion: 2, lastAnswerCorrect: true, lastPointsEarned: 800, lastAnswerText: 'Damascus' },
    { uid: 'p2', playerUid: 'p2', nickname: 'B', avatarColor: 'MINT', score: 0, streak: 0, lastAnswerIndex: 0, lastAnsweredQuestion: 2, lastAnswerCorrect: true, lastPointsEarned: 750, lastAnswerText: 'damascus!' },
    { uid: 'p3', playerUid: 'p3', nickname: 'C', avatarColor: 'CORAL', score: 0, streak: 0, lastAnswerIndex: 2, lastAnsweredQuestion: 2, lastAnswerCorrect: false, lastPointsEarned: 0, lastAnswerText: 'Cairo' },
    { uid: 'p4', playerUid: 'p4', nickname: 'D', avatarColor: 'AMBER', score: 0, streak: 0, lastAnswerIndex: 1, lastAnsweredQuestion: 1, lastAnswerCorrect: false, lastPointsEarned: 0, lastAnswerText: 'Old' },
  ];
  const responses = summarizeTypeAnswerResponses(players, 2);
  assert.equal(responses.length, 2);
  assert.equal(responses[0].count, 2);
  assert.equal(responses[0].correct, true);
  assert.equal(responses[1].text, 'Cairo');
  assert.equal(responses[1].correct, false);

  assert.deepEqual(computeAnswerDistribution(players, 2, 4), [2, 0, 1, 0]);
});

test('buildRevealLeaderboardStandings ranks players and tracks round delta & current user', () => {
  const players: RoomPlayer[] = [
    {
      uid: 'p2',
      playerUid: 'p2',
      nickname: 'Nadia',
      avatarColor: 'CORAL',
      score: 1850,
      streak: 2,
      lastAnswerIndex: 1,
      lastAnsweredQuestion: 1,
      lastAnswerCorrect: true,
      lastPointsEarned: 950,
    },
    {
      uid: 'p1',
      playerUid: 'p1',
      nickname: 'Omar',
      avatarColor: 'INDIGO',
      score: 900,
      streak: 0,
      lastAnswerIndex: 2,
      lastAnsweredQuestion: 1,
      lastAnswerCorrect: false,
      lastPointsEarned: 0,
    },
  ];

  const standings = buildRevealLeaderboardStandings(players, [], 1, 'p1');
  assert.equal(standings.length, 2);
  assert.equal(standings[0].nickname, 'Nadia');
  assert.equal(standings[0].rank, 1);
  assert.equal(standings[0].lastPointsEarned, 950);
  assert.equal(standings[0].isCurrentUser, false);
  assert.equal(standings[1].nickname, 'Omar');
  assert.equal(standings[1].rank, 2);
  assert.equal(standings[1].isCurrentUser, true);
});

test('buildSoloBlitzStandings places live solo run accurately among club best records', () => {
  const standings = buildSoloBlitzStandings({
    currentUid: 'me',
    playerName: 'Zaid',
    avatarColor: 'MINT',
    liveScore: 1450,
    lastPointsEarned: 850,
    streak: 2,
    isCorrect: true,
    recentRecords: [
      {
        userId: 'other1',
        playerName: 'Lina',
        avatarColor: 'INDIGO',
        quizTitle: 'Idioms',
        cefrLevel: 'B2',
        score: 2100,
        accuracyPct: 90,
        streak: 3,
        gameMode: 'SOLO_BLITZ',
      },
      {
        userId: 'other2',
        playerName: 'Tariq',
        avatarColor: 'AMBER',
        quizTitle: 'Idioms',
        cefrLevel: 'B1',
        score: 900,
        accuracyPct: 70,
        streak: 1,
        gameMode: 'SOLO_BLITZ',
      },
    ],
  });

  assert.equal(standings[0].nickname, 'Lina (Club Best)');
  assert.equal(standings[1].isCurrentUser, true);
  assert.equal(standings[1].rank, 2);
  assert.equal(standings[1].lastPointsEarned, 850);
  assert.equal(standings[2].nickname, 'Tariq (Club Best)');
});

test('detectDepartedPlayers notifies host ONLY and ignores non-host viewers', () => {
  const prev: RoomPlayer[] = [
    { uid: 'host1', playerUid: 'host1', nickname: 'Host', avatarColor: 'INDIGO', score: 0, streak: 0, lastAnswerIndex: -1, lastAnsweredQuestion: -1, lastAnswerCorrect: false, lastPointsEarned: 0 },
    { uid: 'p1', playerUid: 'p1', nickname: 'Maya', avatarColor: 'MINT', score: 500, streak: 1, lastAnswerIndex: 0, lastAnsweredQuestion: 0, lastAnswerCorrect: true, lastPointsEarned: 500 },
    { uid: 'p2', playerUid: 'p2', nickname: 'Sam', avatarColor: 'CORAL', score: 400, streak: 1, lastAnswerIndex: 0, lastAnsweredQuestion: 0, lastAnswerCorrect: true, lastPointsEarned: 400 },
  ];
  const next: RoomPlayer[] = [prev[0], prev[1]];

  // Non-host should receive zero departure alerts
  assert.deepEqual(detectDepartedPlayers(prev, next, false, 'host1'), []);

  // Host receives exact departed player Sam
  const departed = detectDepartedPlayers(prev, next, true, 'host1');
  assert.equal(departed.length, 1);
  assert.equal(departed[0].nickname, 'Sam');
});

test('prepareDynamicQuizQuestions strips undefined fields and preserves POLL / SLIDE order', () => {
  const dirty: QuizQuestion[] = [
    {
      type: 'SLIDE',
      prompt: 'شريحة تمهيدية',
      options: [],
      bullets: undefined,
      acceptedAnswers: undefined,
      correctIndex: 0,
      timeLimitSec: 0,
    },
    {
      type: 'POLL',
      prompt: 'ما رأيك؟',
      options: ['ممتاز', 'جيد'],
      acceptedAnswers: undefined,
      correctIndex: 0,
      timeLimitSec: 20,
    },
  ];
  const prepared = prepareDynamicQuizQuestions(dirty);
  assert.equal(prepared.length, 2);
  assert.equal(prepared[0].type, 'SLIDE');
  assert.equal(prepared[1].type, 'POLL');
  for (const item of prepared) {
    for (const val of Object.values(item)) {
      assert.notEqual(val, undefined);
    }
  }
});

test('summarizeTypeAnswerResponses groups Arabic/English variants and exposes correct boolean', () => {
  const players: RoomPlayer[] = [
    {
      uid: 'p1',
      playerUid: 'p1',
      nickname: 'Noor',
      avatarColor: 'MINT',
      score: 900,
      streak: 1,
      lastAnswerIndex: 0,
      lastAnsweredQuestion: 2,
      lastAnswerCorrect: true,
      lastAnswerText: 'دمشق',
      lastPointsEarned: 900,
    },
    {
      uid: 'p2',
      playerUid: 'p2',
      nickname: 'Omar',
      avatarColor: 'BLUE',
      score: 900,
      streak: 1,
      lastAnswerIndex: 0,
      lastAnsweredQuestion: 2,
      lastAnswerCorrect: true,
      lastAnswerText: 'دِمَشْق',
      lastPointsEarned: 850,
    },
    {
      uid: 'p3',
      playerUid: 'p3',
      nickname: 'Lama',
      avatarColor: 'CORAL',
      score: 0,
      streak: 0,
      lastAnswerIndex: -1,
      lastAnsweredQuestion: 2,
      lastAnswerCorrect: false,
      lastAnswerText: 'حمص',
      lastPointsEarned: 0,
    },
  ];
  const summary = summarizeTypeAnswerResponses(players, 2);
  assert.equal(summary.length, 2);
  assert.equal(summary[0].count, 2);
  assert.equal(summary[0].correct, true);
  assert.equal(summary[1].text, 'حمص');
  assert.equal(summary[1].correct, false);

  const pollCounts = computeAnswerDistribution(players, 2, 2);
  assert.deepEqual(pollCounts, [2, 0]);
});

test('sanitizeMediaUrl allows safe local assets, https URLs, and base64 images while blocking unsafe schemes', () => {
  assert.equal(sanitizeMediaUrl('/assets/img_quiz_arena.jpg'), '/assets/img_quiz_arena.jpg');
  assert.equal(sanitizeMediaUrl('https://example.com/pic.png'), 'https://example.com/pic.png');
  assert.equal(sanitizeMediaUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizeMediaUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeMediaUrl('data:text/html,<script>'), '');
  assert.equal(sanitizeMediaUrl('//evil.example.com/x.png'), '');
});

test('computeLiveQuestionRemainingSec freezes cleanly when paused and computes elapsed when running', () => {
  const now = 100_000;
  assert.equal(
    computeLiveQuestionRemainingSec({ limitSec: 20, questionStartedAtMs: now - 7_200, paused: false, nowMs: now }),
    13
  );
  assert.equal(
    computeLiveQuestionRemainingSec({ limitSec: 20, questionStartedAtMs: now - 15_000, paused: true, pausedRemainingSec: 12, nowMs: now }),
    12
  );
  assert.equal(
    computeLiveQuestionRemainingSec({ limitSec: 24, questionStartedAtMs: now, paused: true, pausedRemainingSec: 34, nowMs: now }),
    34
  );
  assert.equal(
    computeLiveQuestionRemainingSec({ limitSec: 20, questionStartedAtMs: now + 10_000, paused: false, nowMs: now }),
    30
  );
  assert.equal(
    computeLiveQuestionRemainingSec({ limitSec: 0, questionStartedAtMs: now - 5_000, paused: false, nowMs: now }),
    0
  );
});

test('prepareDynamicQuizQuestions preserves safe media fields and strips unsafe URLs', () => {
  const items: QuizQuestion[] = [
    {
      type: 'SLIDE',
      prompt: 'Visual Slide',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      imageUrl: '/assets/img_hero_studio.jpg',
      imageCaption: 'Studio Hero',
    },
    {
      type: 'TRUE_FALSE',
      prompt: 'Unsafe media test',
      options: ['True', 'False'],
      correctIndex: 0,
      timeLimitSec: 15,
      imageUrl: 'javascript:alert(1)',
      imageCaption: 'Should strip',
    },
  ];
  const prepared = prepareDynamicQuizQuestions(items);
  assert.equal(prepared[0].imageUrl, '/assets/img_hero_studio.jpg');
  assert.equal(prepared[0].imageCaption, 'Studio Hero');
  assert.equal('imageUrl' in prepared[1], false);
  assert.equal('imageCaption' in prepared[1], false);
});

test('convertQuizToFlashcardDeck converts slides & graded items cleanly and excludes polls', () => {
  const pack: QuizPack = {
    id: 'q1',
    title: 'Solar System Mix',
    topic: 'Astronomy',
    cefrLevel: 'EXPERT',
    language: 'EN',
    questions: [
      {
        type: 'SLIDE',
        prompt: 'Gas Giants Overview',
        slideSubtitle: 'Jupiter and Saturn lead by mass',
        bullets: ['Jupiter is largest', 'Saturn has icy rings'],
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
      },
      {
        type: 'POLL',
        prompt: 'Favorite planet?',
        options: ['Mars', 'Saturn'],
        correctIndex: 0,
        timeLimitSec: 15,
      },
      {
        type: 'TYPE_ANSWER',
        prompt: 'Planet famous for icy rings:',
        options: ['Saturn'],
        acceptedAnswers: ['Saturn'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Second largest planet.',
      },
    ],
  };
  const deck = convertQuizToFlashcardDeck(pack);
  assert.equal(deck.cefrLevel, 'B1');
  assert.equal(deck.cards.length, 2);
  assert.equal(deck.cards[0].term, 'Gas Giants Overview');
  assert.equal(deck.cards[1].translation, 'Saturn');
});

test('buildOfflineQuizDraft parses pasted study notes and supports general non-English domains and Arabic input', () => {
  const notesDeck = buildOfflineQuizDraft({
    prompt: 'Biology Cell Organelles',
    subjectDomain: 'CUSTOM_NOTES',
    questionMode: 'SLIDES_AND_QUIZ',
    questionCount: 5,
    sourceText: [
      'Mitochondria: Powerhouse organelle that generates ATP energy for the cell.',
      'Ribosome: Molecular machine that synthesizes proteins from amino acids.',
      'Nucleus: Membrane-bound control center containing chromosomal DNA.',
    ].join('\n'),
  });
  assert.equal(notesDeck.source, 'NOTES');
  assert.equal(notesDeck.questions.length, 5);
  assert.equal(notesDeck.questions[0].type, 'SLIDE');
  assert.ok(notesDeck.questions.some((q) => q.type === 'TYPE_ANSWER'));

  const codingDeck = buildOfflineQuizDraft({
    prompt: 'Binary Search & Stacks',
    subjectDomain: 'CODING_MATH',
    questionMode: 'MIXED',
    questionCount: 4,
  });
  assert.equal(codingDeck.questions.length, 4);
  assert.ok(codingDeck.questions.some((q) => /O\(log n\)|LIFO|HTTP/i.test(q.prompt + q.options.join(' '))));

  const arabicDeck = buildOfflineQuizDraft({
    prompt: 'حقائق الكواكب والفضاء',
    subjectDomain: 'LANGUAGE_AR',
    language: 'AUTO',
    questionMode: 'SLIDES_AND_QUIZ',
    questionCount: 4,
  });
  assert.equal(arabicDeck.language, 'AR');
  assert.equal(arabicDeck.questions[0].type, 'SLIDE');
});

test('evaluateLiveRoomAutoReveal triggers automatically on timeout or when everyone answers, and respects pause & slides', () => {
  const q: QuizQuestion = {
    type: 'MULTIPLE_CHOICE',
    prompt: 'What is 2 + 2?',
    options: ['3', '4', '5', '6'],
    correctIndex: 1,
    timeLimitSec: 20,
  };
  const slide: QuizQuestion = {
    type: 'SLIDE',
    prompt: 'Intro Slide',
    options: [],
    correctIndex: 0,
    timeLimitSec: 0,
  };
  const p1: RoomPlayer = {
    uid: 'p1',
    playerUid: 'p1',
    nickname: 'Noor',
    avatarColor: 'INDIGO',
    score: 0,
    streak: 0,
    lastAnswerIndex: -1,
    lastAnsweredQuestion: -1,
    lastAnswerCorrect: false,
    lastPointsEarned: 0,
  };
  const p2: RoomPlayer = {
    uid: 'p2',
    playerUid: 'p2',
    nickname: 'Zaid',
    avatarColor: 'MINT',
    score: 0,
    streak: 0,
    lastAnswerIndex: -1,
    lastAnsweredQuestion: -1,
    lastAnswerCorrect: false,
    lastPointsEarned: 0,
  };
  const now = 500_000;

  // Still running with partial answers and remaining time -> should NOT reveal
  const midRound = evaluateLiveRoomAutoReveal({
    status: RoomStatus.QUESTION,
    question: q,
    questionStartedAtMs: now - 5_000,
    paused: false,
    players: [{ ...p1, lastAnsweredQuestion: 0 }, p2],
    questionIndex: 0,
    nowMs: now,
  });
  assert.equal(midRound.shouldReveal, false);
  assert.equal(midRound.reason, null);
  assert.equal(midRound.answeredCount, 1);
  assert.equal(midRound.remainingSec, 15);

  // Everyone answered BEFORE time ran out -> auto-reveals immediately!
  const allInEarly = evaluateLiveRoomAutoReveal({
    status: RoomStatus.QUESTION,
    question: q,
    questionStartedAtMs: now - 5_000,
    paused: false,
    players: [
      { ...p1, lastAnsweredQuestion: 0 },
      { ...p2, lastAnsweredQuestion: 0 },
    ],
    questionIndex: 0,
    nowMs: now,
  });
  assert.equal(allInEarly.shouldReveal, true);
  assert.equal(allInEarly.reason, 'ALL_ANSWERED');
  assert.equal(allInEarly.remainingSec, 15);

  // Timer timed out (even with 0 or partial answers) -> auto-reveals on TIMEOUT!
  const timedOut = evaluateLiveRoomAutoReveal({
    status: RoomStatus.QUESTION,
    question: q,
    questionStartedAtMs: now - 20_500,
    paused: false,
    players: [{ ...p1, lastAnsweredQuestion: 0 }, p2],
    questionIndex: 0,
    nowMs: now,
  });
  assert.equal(timedOut.shouldReveal, true);
  assert.equal(timedOut.reason, 'TIMEOUT');
  assert.equal(timedOut.remainingSec, 0);

  // Empty room (0 contenders) should NOT falsely trigger ALL_ANSWERED while timer is still > 0,
  // but DOES auto-reveal once timer expires
  assert.equal(
    evaluateLiveRoomAutoReveal({
      status: RoomStatus.QUESTION,
      question: q,
      questionStartedAtMs: now - 4_000,
      players: [],
      questionIndex: 0,
      nowMs: now,
    }).shouldReveal,
    false
  );
  assert.equal(
    evaluateLiveRoomAutoReveal({
      status: RoomStatus.QUESTION,
      question: q,
      questionStartedAtMs: now - 21_000,
      players: [],
      questionIndex: 0,
      nowMs: now,
    }).reason,
    'TIMEOUT'
  );

  // Paused -> NEVER auto-reveals even if everyone answered or elapsed is large
  const whilePaused = evaluateLiveRoomAutoReveal({
    status: RoomStatus.QUESTION,
    question: q,
    questionStartedAtMs: now - 40_000,
    paused: true,
    pausedRemainingSec: 10,
    players: [
      { ...p1, lastAnsweredQuestion: 0 },
      { ...p2, lastAnsweredQuestion: 0 },
    ],
    questionIndex: 0,
    nowMs: now,
  });
  assert.equal(whilePaused.shouldReveal, false);
  assert.equal(whilePaused.remainingSec, 10);

  // Teaching slides & non-QUESTION phases never auto-reveal
  assert.equal(
    evaluateLiveRoomAutoReveal({
      status: RoomStatus.QUESTION,
      question: slide,
      questionStartedAtMs: now - 60_000,
      players: [{ ...p1, lastAnsweredQuestion: 0 }],
      questionIndex: 0,
      nowMs: now,
    }).shouldReveal,
    false
  );
  assert.equal(
    evaluateLiveRoomAutoReveal({
      status: RoomStatus.REVEAL,
      question: q,
      questionStartedAtMs: now - 60_000,
      players: [{ ...p1, lastAnsweredQuestion: 0 }],
      questionIndex: 0,
      nowMs: now,
    }).shouldReveal,
    false
  );
});

test('prepareDynamicQuizQuestions preserves exact question order when isStoryline is true even without slides', () => {
  const storyQuestions: QuizQuestion[] = Array.from({ length: 8 }, (_, idx) => ({
    prompt: `Chapter Clue #${idx + 1}`,
    type: 'MULTIPLE_CHOICE',
    options: ['Suspect A', 'Suspect B', 'Suspect C', 'Suspect D'],
    correctIndex: 0,
    timeLimitSec: 20,
  }));

  for (let run = 0; run < 5; run += 1) {
    const prepared = prepareDynamicQuizQuestions(storyQuestions, { isStoryline: true });
    assert.deepEqual(
      prepared.map((q) => q.prompt),
      storyQuestions.map((q) => q.prompt)
    );
    prepared.forEach((q) => {
      assert.equal(q.options[q.correctIndex], 'Suspect A');
    });
  }
});

test('evaluateStorylineSlideReadiness tracks finished readers and preserves streak/score via applyQuizAnswerScoreDelta', () => {
  const slide: QuizQuestion = {
    prompt: 'Crime Briefing Slide 1',
    type: 'SLIDE',
    options: [],
    correctIndex: 0,
    timeLimitSec: 0,
  };
  const mcq: QuizQuestion = {
    prompt: 'Who had the train alibi?',
    type: 'MULTIPLE_CHOICE',
    options: ['Butler', 'Guard', 'Chef', 'Driver'],
    correctIndex: 0,
    timeLimitSec: 20,
  };
  const p1: RoomPlayer = {
    uid: 'p1',
    playerUid: 'p1',
    nickname: 'Nadia',
    avatarColor: 'INDIGO',
    score: 920,
    streak: 3,
    lastAnswerIndex: -1,
    lastAnsweredQuestion: -1,
    lastAnswerCorrect: false,
    lastPointsEarned: 0,
  };
  const p2: RoomPlayer = {
    ...p1,
    uid: 'p2',
    playerUid: 'p2',
    nickname: 'Tariq',
    score: 850,
    streak: 2,
  };

  // Initial slide readiness: 0/2 ready
  const initial = evaluateStorylineSlideReadiness({
    status: RoomStatus.QUESTION,
    question: slide,
    players: [p1, p2],
    questionIndex: 0,
    isStoryline: true,
  });
  assert.equal(initial.isSlidePhase, true);
  assert.equal(initial.isStorylineSlide, true);
  assert.equal(initial.readyCount, 0);
  assert.equal(initial.pendingCount, 2);
  assert.equal(initial.allReady, false);

  // Player 1 confirms Finished Reading -> 0 points added, streak preserved at 3
  const p1Delta = applyQuizAnswerScoreDelta(
    {
      score: p1.score,
      streak: p1.streak,
      lastAnsweredQuestion: p1.lastAnsweredQuestion,
    },
    {
      questionIndex: 0,
      selectedIndex: 0,
      correct: true,
      pointsEarned: 0,
      preserveStreak: true,
    }
  );
  assert.equal(p1Delta.alreadyAnswered, false);
  assert.equal(p1Delta.score, 920);
  assert.equal(p1Delta.streak, 3);
  const p1Ready: RoomPlayer = {
    ...p1,
    score: p1Delta.score,
    streak: p1Delta.streak,
    lastAnsweredQuestion: 0,
    lastAnswerCorrect: true,
    lastAnswerText: 'READY',
  };

  const mid = evaluateStorylineSlideReadiness({
    status: RoomStatus.QUESTION,
    question: slide,
    players: [p1Ready, p2],
    questionIndex: 0,
    isStoryline: true,
  });
  assert.equal(mid.readyCount, 1);
  assert.equal(mid.pendingCount, 1);
  assert.equal(mid.allReady, false);
  assert.deepEqual(mid.readyPlayerUids, ['p1']);

  // Both ready -> allReady becomes true
  const p2Ready: RoomPlayer = {
    ...p2,
    lastAnsweredQuestion: 0,
    lastAnswerCorrect: true,
    lastAnswerText: 'READY',
  };
  const done = evaluateStorylineSlideReadiness({
    status: RoomStatus.QUESTION,
    question: slide,
    players: [p1Ready, p2Ready],
    questionIndex: 0,
    isStoryline: true,
  });
  assert.equal(done.readyCount, 2);
  assert.equal(done.pendingCount, 0);
  assert.equal(done.allReady, true);

  // Non-slide question returns isSlidePhase: false
  const nonSlide = evaluateStorylineSlideReadiness({
    status: RoomStatus.QUESTION,
    question: mcq,
    players: [p1Ready, p2Ready],
    questionIndex: 1,
    isStoryline: true,
  });
  assert.equal(nonSlide.isSlidePhase, false);
  assert.equal(nonSlide.allReady, false);
});

test('buildOfflineQuizDraft and CSV round-trip preserve isStoryline mode cleanly', () => {
  const storyDraft = buildOfflineQuizDraft({
    prompt: 'Blackwood Palace Case',
    questionMode: 'MIXED',
    isStoryline: true,
  });
  assert.equal(storyDraft.isStoryline, true);
  assert.equal(storyDraft.questions[0].type, 'SLIDE');

  const csv = quizToKahootCsv(storyDraft);
  const imported = parseKahootCsv(csv, { title: storyDraft.title });
  assert.equal(imported.isStoryline, true);
});

