import test from 'node:test';
import assert from 'node:assert/strict';
import { DifficultyLevel, HostArcadeRoom, RoomPlayer } from '../types';
import { nearbySync, type LocalSpeakingRoom } from '../services/nearbySync';
import {
  applyArcadePlayerJoinOrTeamSwitch,
  applyArcadePlayerLeave,
  applyArcadeTaskScoreUpdate,
  applyQuizAnswerScoreDelta,
  applySpeakingTurnScoreUpdate,
  applyUserProgressUpdate,
  calculateMasterQuestionAnswerOutcome,
  computeLeaderboardSignature,
  sanitizeMasterLeaderboardEntries,
} from './gameScoreTransactions';

function createSampleArcadeRoom(): HostArcadeRoom {
  return {
    roomCode: 'ARC123',
    hostUid: 'host_1',
    hostName: 'Layla',
    gameMode: 'ROBLOX_OBBY',
    gameTitle: 'Vocabulary Obby Sprint',
    status: 'PLAYING',
    teamCount: 2,
    targetTasks: 8,
    teams: [
      { id: 'team_alpha', name: 'Alpha', accentColor: 'INDIGO', motto: 'Fast & sharp' },
      { id: 'team_beta', name: 'Beta', accentColor: 'CORAL', motto: 'Steady climb' },
    ],
    teamMetrics: {
      team_alpha: {
        teamId: 'team_alpha',
        teamName: 'Alpha',
        accentColor: 'INDIGO',
        points: 0,
        completedTasks: 0,
        targetTasks: 8,
        attemptedTasks: 0,
        correctTasks: 0,
        accuracyPct: 100,
        streak: 0,
        memberNames: ['Layla (Host)', 'Omar'],
        lastEvent: '2 ready',
      },
      team_beta: {
        teamId: 'team_beta',
        teamName: 'Beta',
        accentColor: 'CORAL',
        points: 0,
        completedTasks: 0,
        targetTasks: 8,
        attemptedTasks: 0,
        correctTasks: 0,
        accuracyPct: 100,
        streak: 0,
        memberNames: [],
        lastEvent: 'Waiting for players',
      },
    },
    players: {
      host_1: {
        playerUid: 'host_1',
        nickname: 'Layla',
        avatarColor: 'INDIGO',
        teamId: 'team_alpha',
        points: 0,
        completedTasks: 0,
        correctTasks: 0,
        attemptedTasks: 0,
      },
      player_2: {
        playerUid: 'player_2',
        nickname: 'Omar',
        avatarColor: 'MINT',
        teamId: 'team_alpha',
        points: 0,
        completedTasks: 0,
        correctTasks: 0,
        attemptedTasks: 0,
      },
    },
    updatedAtMs: 1000,
  };
}

test('applyQuizAnswerScoreDelta atomically increments score, guards duplicates, and ignores points on wrong answers', () => {
  const q0 = applyQuizAnswerScoreDelta(
    { score: 0, streak: 0, lastAnsweredQuestion: -1 },
    { questionIndex: 0, selectedIndex: 2, correct: true, pointsEarned: 880 }
  );
  assert.equal(q0.alreadyAnswered, false);
  assert.equal(q0.score, 880);
  assert.equal(q0.streak, 1);
  assert.equal(q0.lastPointsEarned, 880);

  // Duplicate/retry transaction on same question must not double-count
  const q0Retry = applyQuizAnswerScoreDelta(q0, {
    questionIndex: 0,
    selectedIndex: 2,
    correct: true,
    pointsEarned: 880,
  });
  assert.equal(q0Retry.alreadyAnswered, true);
  assert.equal(q0Retry.score, 880);
  assert.equal(q0Retry.streak, 1);

  // Next question accumulates onto server score cleanly
  const q1 = applyQuizAnswerScoreDelta(q0, {
    questionIndex: 1,
    selectedIndex: 1,
    correct: true,
    pointsEarned: 940,
  });
  assert.equal(q1.score, 1820);
  assert.equal(q1.streak, 2);

  // Wrong answer adds 0 even if non-zero points passed and resets streak
  const q2 = applyQuizAnswerScoreDelta(q1, {
    questionIndex: 2,
    selectedIndex: 0,
    correct: false,
    pointsEarned: 500,
  });
  assert.equal(q2.score, 1820);
  assert.equal(q2.streak, 0);
  assert.equal(q2.lastPointsEarned, 0);
});

test('applyArcadeTaskScoreUpdate preserves concurrent teammate scores and rebuilds team metrics accurately', () => {
  let serverRoom = createSampleArcadeRoom();

  // Player 1 scores +150 on Alpha
  const step1 = applyArcadeTaskScoreUpdate(serverRoom, {
    playerUid: 'host_1',
    nickname: 'Layla',
    correct: true,
    pointsDelta: 150,
    streak: 1,
  });
  serverRoom = { ...serverRoom, players: step1.players, teamMetrics: step1.teamMetrics };

  // Player 2 scores +200 concurrently (on latest server snapshot in Firestore transaction)
  const step2 = applyArcadeTaskScoreUpdate(serverRoom, {
    playerUid: 'player_2',
    nickname: 'Omar',
    correct: true,
    pointsDelta: 200,
    streak: 2,
  });
  serverRoom = { ...serverRoom, players: step2.players, teamMetrics: step2.teamMetrics };

  assert.equal(serverRoom.players.host_1.points, 150);
  assert.equal(serverRoom.players.player_2.points, 200);
  assert.equal(serverRoom.teamMetrics.team_alpha.points, 350);
  assert.equal(serverRoom.teamMetrics.team_alpha.completedTasks, 2);
  assert.equal(serverRoom.teamMetrics.team_alpha.accuracyPct, 100);

  // A new player joins Team Beta atomically -> Alpha points untouched
  const joined = applyArcadePlayerJoinOrTeamSwitch(serverRoom, {
    playerUid: 'player_3',
    nickname: 'Noor',
    preferredTeamId: 'team_beta',
  });
  serverRoom = { ...serverRoom, players: joined.players, teamMetrics: joined.teamMetrics };
  assert.equal(serverRoom.teamMetrics.team_alpha.points, 350);
  assert.equal(serverRoom.players.player_3.teamId, 'team_beta');

  // Player 2 leaves -> only host_1's 150 points remain on Alpha
  const afterLeave = applyArcadePlayerLeave(serverRoom, 'player_2');
  assert.equal(afterLeave.players.player_2, undefined);
  assert.equal(afterLeave.teamMetrics.team_alpha.points, 150);
  assert.equal(afterLeave.teamMetrics.team_alpha.completedTasks, 1);
});

test('applySpeakingTurnScoreUpdate merges concurrent speaker turns atomically and deduplicates retries', () => {
  let speakingRoom: LocalSpeakingRoom = {
    roomCode: 'SPK777',
    hostUid: 'host_1',
    hostName: 'Layla',
    status: 'ACTIVE',
    roundNumber: 1,
    totalRounds: 3,
    turnDurationSec: 45,
    cefrFilter: 'B1',
    categoryFilter: 'ALL',
    challengeId: 'sp_1',
    players: {
      host_1: {
        playerUid: 'host_1',
        nickname: 'Layla',
        avatarColor: 'INDIGO',
        totalScore: 0,
        turnsPlayed: 0,
        bestTurnScore: 0,
        bonusWordsMatched: 0,
      },
      player_2: {
        playerUid: 'player_2',
        nickname: 'Ziad',
        avatarColor: 'CORAL',
        totalScore: 0,
        turnsPlayed: 0,
        bestTurnScore: 0,
        bonusWordsMatched: 0,
      },
    },
    turns: [],
    updatedAtMs: 1000,
  };

  const turnA = {
    id: 'turn_a',
    roundNumber: 1,
    playerUid: 'host_1',
    playerName: 'Layla',
    challengeId: 'sp_1',
    challengeTitle: 'Debate',
    transcript: 'In my opinion...',
    totalScore: 88,
    clarityScore: 30,
    scenarioScore: 30,
    vocabBonusScore: 28,
    matchedTargetWords: ['evidence', 'consensus'],
    createdAtMs: 1100,
  };

  const resA = applySpeakingTurnScoreUpdate(speakingRoom, {
    playerUid: 'host_1',
    nickname: 'Layla',
    turn: turnA,
  });
  speakingRoom = { ...speakingRoom, players: resA.players, turns: resA.turns };

  // Duplicate retry of turnA should be ignored
  const resARetry = applySpeakingTurnScoreUpdate(speakingRoom, {
    playerUid: 'host_1',
    nickname: 'Layla',
    turn: turnA,
  });
  assert.equal(resARetry.alreadyRecorded, true);
  assert.equal(resARetry.players.host_1.totalScore, 88);

  const turnB = {
    ...turnA,
    id: 'turn_b',
    playerUid: 'player_2',
    playerName: 'Ziad',
    totalScore: 92,
    matchedTargetWords: ['hypothesis'],
  };
  const resB = applySpeakingTurnScoreUpdate(speakingRoom, {
    playerUid: 'player_2',
    nickname: 'Ziad',
    turn: turnB,
  });
  assert.equal(resB.players.host_1.totalScore, 88);
  assert.equal(resB.players.player_2.totalScore, 92);
  assert.equal(resB.turns.length, 2);
});

test('applyUserProgressUpdate atomically increments XP, high scores, and deduplicates badges', () => {
  const updated = applyUserProgressUpdate(
    {
      xp: 450,
      streak: 3,
      lastActiveEpochDay: 20500,
      dailyXp: 80,
      dailyXpEpochDay: 20500,
      quizzesHosted: 2,
      quizzesPlayed: 5,
      cardsMastered: 12,
      sessionsCompleted: 4,
      audiobooksFinished: 1,
      weeklyWordsMastered: 10,
      bestLiveQuizScore: 1400,
      pronunciationStreak: 2,
      earnedBadges: ['first_quiz', 'vocab_10'],
    },
    {
      xpDelta: 65,
      quizzesPlayedDelta: 1,
      bestLiveQuizScoreCandidate: 1850,
      pronunciationStreakCandidate: 1, // Lower than current 2 -> must preserve 2
      newEarnedBadgeIds: ['vocab_10', 'streak_3'],
    },
    20501 // Consecutive day -> streak increments from 3 to 4, dailyXp resets to 65
  );

  assert.equal(updated.xp, 515);
  assert.equal(updated.streak, 4);
  assert.equal(updated.dailyXp, 65);
  assert.equal(updated.quizzesPlayed, 6);
  assert.equal(updated.bestLiveQuizScore, 1850);
  assert.equal(updated.pronunciationStreak, 2);
  assert.deepEqual(updated.earnedBadges, ['first_quiz', 'vocab_10', 'streak_3']);
});

test('calculateMasterQuestionAnswerOutcome validates answers against master question with exact pure-speed parity', () => {
  const mcQuestion = {
    prompt: 'Which word means resilient?',
    options: ['Fragile', 'Adaptable', 'Indifferent', 'Static'],
    correctIndex: 1,
    type: 'MULTIPLE_CHOICE' as const,
    timeLimitSec: 20,
    tip: 'Adaptable means able to adjust.',
  };

  // Client claims false or 10 points, but selectedIndex=1 matches master correctIndex=1 at 4s elapsed
  const startedAt = 100_000;
  const correctRes = calculateMasterQuestionAnswerOutcome({
    question: mcQuestion,
    questionStartedAtMs: startedAt,
    answeredAtMs: startedAt + 4_000,
    prevStreak: 1,
    selectedIndex: 1,
    clientCorrect: false,
    clientPointsEarned: 10,
  });
  assert.equal(correctRes.correct, true);
  assert.equal(correctRes.nextStreak, 2);
  // 500 + Math.round(500 * (16 / 20)) = 900 exact parity with Solo/Local
  assert.equal(correctRes.pointsEarned, 900);

  // Millisecond precision: faster player (1200ms) strictly beats slower player (1800ms) even with 0 streak vs 5 streak
  const fastPlayer = calculateMasterQuestionAnswerOutcome({
    question: mcQuestion,
    questionStartedAtMs: startedAt,
    answeredAtMs: startedAt + 1_200,
    prevStreak: 0,
    selectedIndex: 1,
    clientCorrect: true,
    clientPointsEarned: 0,
  });
  const slowPlayer = calculateMasterQuestionAnswerOutcome({
    question: mcQuestion,
    questionStartedAtMs: startedAt,
    answeredAtMs: startedAt + 1_800,
    prevStreak: 5,
    selectedIndex: 1,
    clientCorrect: true,
    clientPointsEarned: 1000,
  });
  assert.ok(fastPlayer.pointsEarned > slowPlayer.pointsEarned);
  assert.equal(fastPlayer.pointsEarned, 970);
  assert.equal(slowPlayer.pointsEarned, 955);

  // Spoofed clientCorrect=true with wrong selectedIndex=0 must still fail and award 0 points
  const spoofedWrong = calculateMasterQuestionAnswerOutcome({
    question: mcQuestion,
    questionStartedAtMs: startedAt,
    answeredAtMs: startedAt + 2_000,
    prevStreak: 3,
    selectedIndex: 0,
    clientCorrect: true,
    clientPointsEarned: 1200,
  });
  assert.equal(spoofedWrong.correct, false);
  assert.equal(spoofedWrong.pointsEarned, 0);
  assert.equal(spoofedWrong.nextStreak, 0);

  // POLL returns flat 250 participation points regardless of speed
  const pollOutcome = calculateMasterQuestionAnswerOutcome({
    question: { prompt: 'Vote', options: ['Tea', 'Coffee'], correctIndex: 0, type: 'POLL', timeLimitSec: 20 },
    questionStartedAtMs: startedAt,
    answeredAtMs: startedAt + 500,
    prevStreak: 2,
    selectedIndex: 1,
    clientCorrect: false,
    clientPointsEarned: 1000,
  });
  assert.equal(pollOutcome.correct, true);
  assert.equal(pollOutcome.pointsEarned, 250);
  assert.equal(pollOutcome.nextStreak, 2);

  // SLIDE question always marks ready with 0 points and preserves streak safely
  const slideOutcome = calculateMasterQuestionAnswerOutcome({
    question: { prompt: 'Briefing', options: ['Continue'], correctIndex: 0, type: 'SLIDE' },
    answeredAtMs: startedAt + 3_000,
    prevStreak: 2,
    selectedIndex: 0,
    clientCorrect: false,
    clientPointsEarned: 500,
  });
  assert.equal(slideOutcome.correct, true);
  assert.equal(slideOutcome.pointsEarned, 0);
  assert.equal(slideOutcome.nextStreak, 2);

  // TYPE_ANSWER verifies typedAnswer when supplied and rejects wrong answers
  const typeQuestion = {
    prompt: 'Type the synonym',
    options: ['eloquent'],
    acceptedAnswers: ['eloquent'],
    correctIndex: 0,
    type: 'TYPE_ANSWER' as const,
    timeLimitSec: 20,
  };
  const wrongTyped = calculateMasterQuestionAnswerOutcome({
    question: typeQuestion,
    questionStartedAtMs: startedAt,
    answeredAtMs: startedAt + 1_000,
    prevStreak: 2,
    selectedIndex: 0,
    typedAnswer: 'clumsy',
    clientCorrect: true,
    clientPointsEarned: 9999,
  });
  assert.equal(wrongTyped.correct, false);
  assert.equal(wrongTyped.pointsEarned, 0);
  assert.equal(wrongTyped.nextStreak, 0);

  const rightTyped = calculateMasterQuestionAnswerOutcome({
    question: typeQuestion,
    questionStartedAtMs: startedAt,
    answeredAtMs: startedAt + 5_000,
    prevStreak: 0,
    selectedIndex: 0,
    typedAnswer: ' Eloquent! ',
    clientCorrect: false,
    clientPointsEarned: 9999,
  });
  assert.equal(rightTyped.correct, true);
  assert.equal(rightTyped.pointsEarned, 875);

  // Missing questionStartedAtMs falls back to capped ceiling <= 1000
  const fallbackTyped = calculateMasterQuestionAnswerOutcome({
    question: typeQuestion,
    prevStreak: 0,
    answeredAtMs: startedAt,
    selectedIndex: 0,
    clientCorrect: true,
    clientPointsEarned: 9999,
  });
  assert.equal(fallbackTyped.correct, true);
  assert.equal(fallbackTyped.pointsEarned, 1000);
});

test('sanitizeMasterLeaderboardEntries and computeLeaderboardSignature normalize standings for Firestore master state', () => {
  const players: RoomPlayer[] = Array.from({ length: 28 }, (_, i) => ({
    uid: `u_${i}`,
    playerUid: `u_${i}`,
    roomCode: 'pin999',
    hostUid: 'u_0',
    nickname: `Player ${i}`,
    avatarColor: 'INDIGO',
    teamId: i % 2 === 0 ? 'team_alpha' : 'team_beta',
    teamName: i % 2 === 0 ? 'Alpha' : 'Beta',
    score: i * 100,
    streak: i % 4,
    lastAnswerIndex: 1,
    lastAnsweredQuestion: 2,
    lastAnswerCorrect: true,
    lastPointsEarned: 750,
  }));

  const sanitized = sanitizeMasterLeaderboardEntries(players);
  assert.equal(sanitized.length, 25); // capped at 25 for firestore.rules compliance
  assert.equal(sanitized[0].playerUid, 'u_27'); // highest score first
  assert.equal(sanitized[0].score, 2700);
  assert.equal(sanitized[0].roomCode, 'PIN999');

  const sigBefore = computeLeaderboardSignature(sanitized);
  const modified = sanitized.map((p, idx) => (idx === 0 ? { ...p, score: p.score + 500 } : p));
  const sigAfter = computeLeaderboardSignature(modified);
  assert.notEqual(sigBefore, sigAfter);
});

test('nearbySync.submitLocalRoomAnswer updates player score and syncs master room.leaderboard', () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const memoryStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  (globalThis as { localStorage?: unknown }).localStorage = memoryStorage;
  (globalThis as { window?: unknown }).window = {
    localStorage: memoryStorage,
    addEventListener: () => {},
  };

  try {
    const room = nearbySync.createLocalQuizRoom({
      hostUid: 'host_local',
      hostName: 'Layla',
      quizTitle: 'Master Sync Test',
      cefrLevel: DifficultyLevel.MEDIUM,
      questions: [
        {
          prompt: 'Capital of Egypt?',
          options: ['Alexandria', 'Cairo', 'Luxor', 'Aswan'],
          correctIndex: 1,
          timeLimitSec: 20,
        },
      ],
    });
    nearbySync.joinLocalQuizRoom({
      roomCode: room.roomCode,
      playerUid: 'player_a',
      nickname: 'Tariq',
      avatarColor: 'CORAL',
    });

    const updated = nearbySync.submitLocalRoomAnswer({
      roomCode: room.roomCode,
      playerUid: 'player_a',
      questionIndex: 0,
      selectedIndex: 1,
      correct: true,
      pointsEarned: 910,
    });

    assert.ok(updated);
    assert.equal(updated.players.player_a.score, 910);
    assert.equal(updated.leaderboard.length, 1);
    assert.equal(updated.leaderboard[0].playerUid, 'player_a');
    assert.equal(updated.leaderboard[0].score, 910);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  }
});

