import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRevealLeaderboardStandings,
  buildSoloBlitzStandings,
  computeAdaptiveDifficulty,
  computeAnswerDistribution,
  computeQuizPointsEarned,
  computeQuizPointsForQuestion,
  detectDepartedPlayers,
  evaluateTypeAnswer,
  getQuestionType,
  isPollQuestion,
  isSlideQuestion,
  isTypeAnswerQuestion,
  prepareDynamicQuizQuestions,
  resolveQuestionLimitSec,
  summarizeQuizComposition,
  summarizeTypeAnswerResponses,
} from './quizLogic';
import { DifficultyLevel, QuizQuestion, RoomPlayer } from '../types';

test('computeQuizPointsEarned calculates base, speed bonus, and capped streak bonus', () => {
  assert.equal(computeQuizPointsEarned(false, 20, 20, 5), 0);
  // Full speed + 0 streak => 500 + 500 + 0 = 1000
  assert.equal(computeQuizPointsEarned(true, 20, 20, 0), 1000);
  // Half time + streak 3 => 500 + 250 + 150 = 900
  assert.equal(computeQuizPointsEarned(true, 10, 20, 3), 900);
  // Streak capped at 5 => 500 + 0 + 250 = 750
  assert.equal(computeQuizPointsEarned(true, 0, 20, 12), 750);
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
  assert.deepEqual(computeQuizPointsForQuestion(tf, true, 20, 20, 2), { points: 1100, nextStreak: 3 });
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

