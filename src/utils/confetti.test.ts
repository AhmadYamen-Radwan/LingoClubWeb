import assert from 'node:assert/strict';
import test from 'node:test';
import { RevealStandingEntry, RoomStatus } from '../types';
import {
  createConfettiBurst,
  shouldCelebrateLiveQuizRound,
  shouldCelebrateSoloQuizAction,
  shouldCelebrateSpeakingTurn,
  stepConfettiParticles,
} from './confetti';

test('createConfettiBurst creates rich angled cannon & crown particles for QUIZ_WIN and MILESTONE presets', () => {
  const quizBurst = createConfettiBurst(1080, 720, 'QUIZ_WIN', () => 0.42);
  const milestoneBurst = createConfettiBurst(1080, 720, 'MILESTONE', () => 0.55);
  const standardBurst = createConfettiBurst(1080, 720, 'STANDARD', () => 0.31);

  assert.equal(quizBurst.length, 76);
  assert.equal(milestoneBurst.length, 100);
  assert.equal(standardBurst.length, 64);

  // Side cannons shoot upwards (negative initial vy)
  const upwardCount = quizBurst.filter((p) => p.vy < 0).length;
  assert.ok(upwardCount >= 50);

  milestoneBurst.forEach((p) => {
    assert.ok(p.color.startsWith('#'));
    assert.ok(p.size >= 6);
    assert.equal(p.alpha, 1);
    assert.ok(p.maxLifeMs >= 1800);
  });
});

test('stepConfettiParticles advances motion, fades near expiration, and prunes expired or offscreen particles', () => {
  const initial = createConfettiBurst(800, 600, 'STANDARD', () => 0.5);
  const stepped = stepConfettiParticles(initial, 800, 600, 32);

  assert.ok(stepped.length > 0);
  assert.ok(stepped[0].ageMs > initial[0].ageMs);
  assert.notEqual(stepped[0].y, initial[0].y);

  // Advance past maxLifeMs repeatedly until all particles are pruned
  let pool = initial;
  for (let i = 0; i < 80; i++) {
    pool = stepConfettiParticles(pool, 800, 600, 48);
  }
  assert.equal(pool.length, 0);
});

test('shouldCelebrateSoloQuizAction triggers QUIZ_WIN on correct graded answers and MILESTONE on quiz completion', () => {
  assert.equal(shouldCelebrateSoloQuizAction({ isCorrect: true }), 'QUIZ_WIN');
  assert.equal(shouldCelebrateSoloQuizAction({ isCorrect: false }), null);
  assert.equal(shouldCelebrateSoloQuizAction({ isCorrect: true, isPoll: true }), null);
  assert.equal(shouldCelebrateSoloQuizAction({ isCorrect: true, isSlide: true }), null);
  assert.equal(
    shouldCelebrateSoloQuizAction({ isCorrect: false, isQuizComplete: true }),
    'MILESTONE'
  );
});

test('shouldCelebrateSpeakingTurn triggers MILESTONE when hitting target goal, high pronunciation %, or passing turn score', () => {
  assert.equal(
    shouldCelebrateSpeakingTurn({
      totalScore: 55,
      pronunciationScore: 70,
      matchedCount: 5,
      milestoneGoal: 5,
    }),
    'MILESTONE'
  );
  assert.equal(
    shouldCelebrateSpeakingTurn({
      totalScore: 62,
      pronunciationScore: 88,
      matchedCount: 2,
      milestoneGoal: 5,
    }),
    'MILESTONE'
  );
  assert.equal(
    shouldCelebrateSpeakingTurn({
      totalScore: 74,
      pronunciationScore: 68,
      matchedCount: 2,
      milestoneGoal: 5,
    }),
    'MILESTONE'
  );
  assert.equal(
    shouldCelebrateSpeakingTurn({
      totalScore: 48,
      pronunciationScore: 64,
      matchedCount: 2,
      milestoneGoal: 5,
    }),
    null
  );
});

test('shouldCelebrateLiveQuizRound celebrates winning rounds once and honors host/player roles + PODIUM', () => {
  const standings: RevealStandingEntry[] = [
    {
      playerUid: 'p1',
      nickname: 'Layla',
      avatarColor: 'MINT',
      score: 950,
      streak: 2,
      rank: 1,
      answeredThisQuestion: true,
      lastAnswerCorrect: true,
      lastPointsEarned: 950,
      isCurrentUser: true,
    },
    {
      playerUid: 'p2',
      nickname: 'Omar',
      avatarColor: 'CORAL',
      score: 300,
      streak: 0,
      rank: 2,
      answeredThisQuestion: true,
      lastAnswerCorrect: false,
      lastPointsEarned: 0,
      isCurrentUser: false,
    },
  ];

  const celebrated = new Set<string>();
  const gradedQuestion = {
    id: 'q1',
    type: 'MULTIPLE_CHOICE' as const,
    prompt: 'Pick the synonym for clue',
    options: ['Hint', 'Noise', 'Delay', 'Blank'],
    correctIndex: 0,
  };

  // Player p1 answered correctly -> QUIZ_WIN once
  assert.equal(
    shouldCelebrateLiveQuizRound({
      roomCode: 'RM2026',
      status: RoomStatus.REVEAL,
      questionIndex: 0,
      question: gradedQuestion,
      revealStandings: standings,
      isHost: false,
      amIJoinedPlayer: true,
      currentUid: 'p1',
      celebratedKeys: celebrated,
    }),
    'QUIZ_WIN'
  );
  // Deduplicated on subsequent renders
  assert.equal(
    shouldCelebrateLiveQuizRound({
      roomCode: 'RM2026',
      status: RoomStatus.REVEAL,
      questionIndex: 0,
      question: gradedQuestion,
      revealStandings: standings,
      isHost: false,
      amIJoinedPlayer: true,
      currentUid: 'p1',
      celebratedKeys: celebrated,
    }),
    null
  );

  // Player p2 missed and is not #1 -> null
  const p2Set = new Set<string>();
  assert.equal(
    shouldCelebrateLiveQuizRound({
      roomCode: 'RM2026',
      status: RoomStatus.REVEAL,
      questionIndex: 0,
      question: gradedQuestion,
      revealStandings: standings,
      isHost: false,
      amIJoinedPlayer: true,
      currentUid: 'p2',
      celebratedKeys: p2Set,
    }),
    null
  );

  // Spectating host celebrates on round reveal when a contender answered correctly
  const hostSet = new Set<string>();
  assert.equal(
    shouldCelebrateLiveQuizRound({
      roomCode: 'RM2026',
      status: RoomStatus.REVEAL,
      questionIndex: 0,
      question: gradedQuestion,
      revealStandings: standings,
      isHost: true,
      amIJoinedPlayer: false,
      currentUid: 'host1',
      celebratedKeys: hostSet,
    }),
    'QUIZ_WIN'
  );

  // PODIUM triggers MILESTONE once for any connected player or host
  assert.equal(
    shouldCelebrateLiveQuizRound({
      roomCode: 'RM2026',
      status: RoomStatus.PODIUM,
      questionIndex: 0,
      question: gradedQuestion,
      revealStandings: standings,
      isHost: false,
      amIJoinedPlayer: true,
      currentUid: 'p2',
      celebratedKeys: p2Set,
    }),
    'MILESTONE'
  );
  assert.equal(
    shouldCelebrateLiveQuizRound({
      roomCode: 'RM2026',
      status: RoomStatus.PODIUM,
      questionIndex: 0,
      question: gradedQuestion,
      revealStandings: standings,
      isHost: false,
      amIJoinedPlayer: true,
      currentUid: 'p2',
      celebratedKeys: p2Set,
    }),
    null
  );
});
