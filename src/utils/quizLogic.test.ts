import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRevealLeaderboardStandings,
  buildSoloBlitzStandings,
  computeAdaptiveDifficulty,
  computeQuizPointsEarned,
  detectDepartedPlayers,
  prepareDynamicQuizQuestions,
  resolveQuestionLimitSec,
} from './quizLogic';
import { DifficultyLevel, RoomPlayer } from '../types';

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

test('resolveQuestionLimitSec respects difficulty presets', () => {
  assert.equal(resolveQuestionLimitSec({ prompt: 'Q', options: ['a', 'b'], correctIndex: 0, timeLimitSec: 20 }, DifficultyLevel.HARD), 14);
  assert.equal(resolveQuestionLimitSec({ prompt: 'Q', options: ['a', 'b'], correctIndex: 0, timeLimitSec: 18 }, DifficultyLevel.EASY), 25);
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

test('multi-type quiz helpers normalize, preserve on shuffle, summarize, and evaluate all 5 types', async () => {
  const {
    normalizeQuizQuestionType,
    normalizeAnswerText,
    normalizeQuizQuestion,
    evaluateQuizQuestionAnswer,
    summarizeQuizTypes,
  } = await import('./quizLogic');

  assert.equal(normalizeAnswerText('  Break the Ice! '), 'break the ice');
  assert.equal(normalizeAnswerText('إشارةُ الْمَرورِ،'), 'اشاره المرور');

  const tfQ = normalizeQuizQuestion({
    questionType: 'TRUE_FALSE',
    prompt: '"Alibi" means proof you were somewhere else.',
    options: ['True', 'False'],
    correctIndex: 0,
  });
  assert.equal(normalizeQuizQuestionType(tfQ), 'TRUE_FALSE');
  assert.equal(evaluateQuizQuestionAnswer(tfQ, { selectedIndex: 0 }).isCorrect, true);
  assert.equal(evaluateQuizQuestionAnswer(tfQ, { selectedIndex: 1 }).isCorrect, false);

  const typeQ = normalizeQuizQuestion({
    questionType: 'TYPE_ANSWER',
    prompt: 'Type the word meaning proof at a crime scene:',
    acceptedAnswers: ['Evidence', 'clue'],
  });
  assert.equal(evaluateQuizQuestionAnswer(typeQ, { text: '  evidence! ' }).isCorrect, true);
  assert.equal(evaluateQuizQuestionAnswer(typeQ, { text: 'CLUE' }).isCorrect, true);
  assert.equal(evaluateQuizQuestionAnswer(typeQ, { text: 'wrong' }).telemetryOptionIndex, 1);

  const clozeQ = normalizeQuizQuestion({
    questionType: 'CLOZE',
    prompt: 'Complete the idiom:',
    beforeBlank: 'Do not spill the',
    afterBlank: 'before Friday.',
    options: ['beans', 'water', 'shoes', 'keys'],
    correctIndex: 0,
  });
  assert.equal(evaluateQuizQuestionAnswer(clozeQ, { selectedIndex: 0 }).isCorrect, true);

  const orderQ = normalizeQuizQuestion({
    questionType: 'ORDER_WORDS',
    prompt: 'Build the sentence:',
    tokens: ['She', 'works', 'here'],
  });
  assert.equal(
    evaluateQuizQuestionAnswer(orderQ, { orderedTokens: ['She', 'works', 'here'] }).isCorrect,
    true
  );
  assert.equal(
    evaluateQuizQuestionAnswer(orderQ, { orderedTokens: ['works', 'She', 'here'] }).isCorrect,
    false
  );

  const prepared = prepareDynamicQuizQuestions([tfQ, typeQ, clozeQ, orderQ]);
  assert.equal(prepared.length, 4);
  const summary = summarizeQuizTypes([tfQ, typeQ, clozeQ, orderQ]);
  assert.equal(summary.length, 4);
});

test('SLIDE and IMAGE_CHOICE quiz helpers sanitize media, preserve optionImages on shuffle, and exclude slides from graded counts', async () => {
  const {
    sanitizeMediaUrl,
    isSlideQuizQuestion,
    countGradedQuizQuestions,
    normalizeQuizQuestion,
    evaluateQuizQuestionAnswer,
    prepareDynamicQuizQuestions,
    summarizeQuizTypes,
  } = await import('./quizLogic');

  assert.equal(sanitizeMediaUrl('/assets/img_quiz_arena.jpg'), '/assets/img_quiz_arena.jpg');
  assert.equal(sanitizeMediaUrl('https://example.com/photo.png'), 'https://example.com/photo.png');
  assert.equal(sanitizeMediaUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeMediaUrl('data:text/html,<script>'), '');
  assert.equal(sanitizeMediaUrl('data:image/jpeg;base64,ABC123'), 'data:image/jpeg;base64,ABC123');

  const slideQ = normalizeQuizQuestion({
    questionType: 'SLIDE',
    prompt: 'Welcome Briefing',
    slideTitle: 'Studio Vocabulary Spotlight',
    slideBody: 'Study these key idioms before answering.',
    slideBullets: ['Break the ice = start a chat', 'Under the weather = sick'],
    imageUrl: '/assets/img_hero_studio.jpg',
    imageCaption: 'Hero Studio',
  });
  assert.equal(isSlideQuizQuestion(slideQ), true);
  assert.equal(slideQ.slideTitle, 'Studio Vocabulary Spotlight');
  assert.deepEqual(slideQ.slideBullets, ['Break the ice = start a chat', 'Under the weather = sick']);
  assert.equal(evaluateQuizQuestionAnswer(slideQ, { selectedIndex: 0 }).isCorrect, true);
  assert.equal(evaluateQuizQuestionAnswer(slideQ, { selectedIndex: 0 }).telemetryOptionIndex, 0);

  const imgQ = normalizeQuizQuestion({
    questionType: 'IMAGE_CHOICE',
    prompt: 'Which scene matches the live buzzer stage?',
    imageUrl: '/assets/img_quiz_arena.jpg',
    imageCaption: 'Arena Spotlight',
    options: ['Quiz Arena Stage', 'Party Cards', 'Roleplay Stage', 'Lingo Mascot'],
    optionImages: [
      '/assets/img_quiz_arena.jpg',
      '/assets/img_party_cards.jpg',
      '/assets/img_roleplay_stage.jpg',
      '/assets/img_3d_lingo_mascot.jpg',
    ],
    correctIndex: 0,
  });
  assert.equal(isSlideQuizQuestion(imgQ), false);
  assert.equal(imgQ.imageUrl, '/assets/img_quiz_arena.jpg');
  assert.equal(countGradedQuizQuestions([slideQ, imgQ]), 1);

  const prepared = prepareDynamicQuizQuestions([slideQ, imgQ]);
  assert.equal(prepared.length, 2);
  // Slide order & content remain untouched
  assert.equal(prepared[0].questionType, 'SLIDE');
  assert.equal(prepared[0].slideTitle, 'Studio Vocabulary Spotlight');
  // Synchronized optionImages follow shuffled options accurately
  const prepImg = prepared[1];
  assert.equal(prepImg.options[prepImg.correctIndex], 'Quiz Arena Stage');
  assert.equal(prepImg.optionImages?.[prepImg.correctIndex], '/assets/img_quiz_arena.jpg');
  assert.equal(summarizeQuizTypes(prepared).length, 2);
});

test('phase-aware score masking holds round points until REVEAL and reveals full score + summary on REVEAL', async () => {
  const {
    computeDisplayScoreForPhase,
    buildRoomContendersForPhase,
    computeRevealRoundSummary,
  } = await import('./quizLogic');
  const { RoomStatus } = await import('../types');

  const players: RoomPlayer[] = [
    {
      uid: 'p1',
      playerUid: 'p1',
      nickname: 'Amira',
      avatarColor: 'INDIGO',
      score: 1750,
      streak: 2,
      lastAnswerIndex: 0,
      lastAnsweredQuestion: 1,
      lastAnswerCorrect: true,
      lastPointsEarned: 950,
    },
    {
      uid: 'p2',
      playerUid: 'p2',
      nickname: 'Kareem',
      avatarColor: 'MINT',
      score: 1100,
      streak: 1,
      lastAnswerIndex: 1,
      lastAnsweredQuestion: 0,
      lastAnswerCorrect: true,
      lastPointsEarned: 550,
    },
  ];

  // During QUESTION 1: Amira answered Q1 (+950) so pre-reveal display score is 800, behind Kareem (1100)
  assert.equal(computeDisplayScoreForPhase(players[0], RoomStatus.QUESTION, 1), 800);
  assert.equal(computeDisplayScoreForPhase(players[1], RoomStatus.QUESTION, 1), 1100);
  const questionContenders = buildRoomContendersForPhase(players, RoomStatus.QUESTION, 1);
  assert.equal(questionContenders[0].player.nickname, 'Kareem');
  assert.equal(questionContenders[0].displayScore, 1100);
  assert.equal(questionContenders[1].player.nickname, 'Amira');
  assert.equal(questionContenders[1].displayScore, 800);
  assert.equal(questionContenders[1].answeredNow, true);

  // During REVEAL 1: full score 1750 is revealed and Amira jumps to rank #1
  assert.equal(computeDisplayScoreForPhase(players[0], RoomStatus.REVEAL, 1), 1750);
  const revealContenders = buildRoomContendersForPhase(players, RoomStatus.REVEAL, 1);
  assert.equal(revealContenders[0].player.nickname, 'Amira');
  assert.equal(revealContenders[0].displayScore, 1750);

  const standings = buildRevealLeaderboardStandings(players, [], 1, 'p1');
  const summary = computeRevealRoundSummary(standings);
  assert.equal(summary.answeredCount, 1);
  assert.equal(summary.correctCount, 1);
  assert.equal(summary.leader?.nickname, 'Amira');
  assert.equal(summary.leader?.score, 1750);
});

test('computeLiveQuestionRemainingSec, pause snapshot, and resumed start timestamp preserve exact remaining seconds', async () => {
  const {
    computeLiveQuestionRemainingSec,
    computePausedQuizRoomFields,
    computeResumedQuestionStartedAtMs,
  } = await import('./quizLogic');

  const t0 = 1_700_000_000_000;
  // 5s elapsed out of 20s -> 15s left
  assert.equal(
    computeLiveQuestionRemainingSec({ questionStartedAtMs: t0, limitSec: 20, nowMs: t0 + 5_000 }),
    15
  );

  // Pause at +5s -> 15s frozen even 30s later
  const pauseSnap = computePausedQuizRoomFields({
    questionStartedAtMs: t0,
    limitSec: 20,
    nowMs: t0 + 5_000,
  });
  assert.equal(pauseSnap.paused, true);
  assert.equal(pauseSnap.pausedRemainingSec, 15);
  assert.equal(
    computeLiveQuestionRemainingSec({
      questionStartedAtMs: t0,
      limitSec: 20,
      nowMs: t0 + 35_000,
      paused: pauseSnap.paused,
      pausedAtMs: pauseSnap.pausedAtMs,
      pausedRemainingSec: pauseSnap.pausedRemainingSec,
    }),
    15
  );

  // Resume at +35s -> shifted startedAt yields 15s remaining at resume time
  const resumedStart = computeResumedQuestionStartedAtMs({
    questionStartedAtMs: t0,
    pausedAtMs: pauseSnap.pausedAtMs,
    pausedRemainingSec: pauseSnap.pausedRemainingSec,
    limitSec: 20,
    nowMs: t0 + 35_000,
  });
  assert.equal(
    computeLiveQuestionRemainingSec({
      questionStartedAtMs: resumedStart,
      limitSec: 20,
      nowMs: t0 + 35_000,
      paused: false,
    }),
    15
  );
});

