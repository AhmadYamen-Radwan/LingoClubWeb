import test from 'node:test';
import assert from 'node:assert/strict';
import { ActivityType, CefrLevel, UserProfile } from '../types';
import { buildActivityHistorySeries, buildProficiencyMilestones } from './progressChart';
import {
  SPEAKING_COMPETITION_CHALLENGES,
  computeSpeakingStandings,
  evaluateSpeakingTurn,
  pickRandomSpeakingChallenge,
} from './speakingCompetition';

const baseProfile: UserProfile = {
  userId: 'u_test',
  displayName: 'Yamen',
  learningLevel: CefrLevel.B1,
  xp: 520,
  streak: 4,
  quizzesHosted: 1,
  quizzesPlayed: 4,
  cardsMastered: 20,
  sessionsCompleted: 9,
  audiobooksFinished: 2,
  weeklyWordsMastered: 42,
  bestLiveQuizScore: 1450,
  earnedBadges: ['first_step'],
  pinnedEvidenceIds: [],
  teamId: 'team_alpha',
  teamName: 'Alpha Squad',
  lastActiveEpochDay: 20000,
};

test('buildActivityHistorySeries sorts chronologically and normalizes metrics', () => {
  const series = buildActivityHistorySeries(
    [
      {
        id: 's2',
        activityType: ActivityType.QUIZ,
        title: 'Cafe Clash',
        cefrLevel: 'A2',
        score: 980,
        accuracyPct: 88,
        wordsPracticed: 12,
        durationMinutes: 4,
        createdAtMs: 2000,
      },
      {
        id: 's1',
        activityType: ActivityType.AUDIOBOOK,
        title: 'Sunny Morning',
        cefrLevel: 'A1',
        score: 120,
        accuracyPct: 100,
        wordsPracticed: 24,
        durationMinutes: 5,
        createdAtMs: 1000,
      },
    ],
    10
  );

  assert.equal(series.length, 2);
  assert.equal(series[0].title, 'Sunny Morning');
  assert.equal(series[1].title, 'Cafe Clash');
  assert.equal(series[1].score, 980);
});

test('buildProficiencyMilestones computes CEFR progression and 5 skill bars', () => {
  const snapshot = buildProficiencyMilestones(
    baseProfile,
    {
      week_1: {
        weekNumber: 1,
        masteredWordIds: ['w1', 'w2', 'w3'],
        completedSessions: [1],
        gamesPlayed: 2,
      },
    },
    [
      {
        activityType: ActivityType.QUIZ,
        title: 'Round 1',
        cefrLevel: 'B1',
        score: 800,
        accuracyPct: 80,
        wordsPracticed: 10,
        durationMinutes: 3,
        createdAtMs: 5000,
      },
    ]
  );

  assert.equal(snapshot.skills.length, 5);
  assert.equal(snapshot.cefrMilestones[0].level, CefrLevel.A1);
  assert.equal(snapshot.cefrMilestones[0].status, 'COMPLETED');
  assert.equal(snapshot.cefrMilestones[1].level, CefrLevel.A2);
  assert.equal(snapshot.cefrMilestones[1].status, 'ACTIVE');
  assert.equal(snapshot.xpToNextTier, 900 - 520);
  assert.equal(snapshot.bestScore, 1450);
});

test('pickRandomSpeakingChallenge respects CEFR filter and avoids excluded IDs when possible', () => {
  const b1 = SPEAKING_COMPETITION_CHALLENGES.filter((c) => c.cefrLevel === CefrLevel.B1);
  const picked = pickRandomSpeakingChallenge({
    cefrFilter: CefrLevel.B1,
    excludeIds: b1.slice(0, b1.length - 1).map((c) => c.id),
    rng: () => 0.1,
  });
  assert.equal(picked.cefrLevel, CefrLevel.B1);
  assert.equal(picked.id, b1[b1.length - 1].id);
});

test('evaluateSpeakingTurn rewards bonus target words and detailed speech', () => {
  const challenge = SPEAKING_COMPETITION_CHALLENGES[0]; // targetWords: order, taste, smile, friend, delicious
  const emptyEval = evaluateSpeakingTurn({ challenge, transcript: '', durationSec: 30 });
  assert.equal(emptyEval.totalScore, 0);

  const strongEval = evaluateSpeakingTurn({
    challenge,
    transcript:
      'Every Saturday I meet my friend at the corner cafe. Last week the waiter brought the wrong order, so I decided to taste it anyway. It was surprisingly delicious, and the owner gave us a warm smile.',
    durationSec: 40,
  });
  assert.ok(strongEval.totalScore >= 75, `expected strong score >= 75, got ${strongEval.totalScore}`);
  assert.equal(strongEval.matchedTargetWords.length, 5);
  assert.equal(strongEval.missedTargetWords.length, 0);
});

test('computeSpeakingStandings ranks competitors by total score then best turn', () => {
  const challenge = SPEAKING_COMPETITION_CHALLENGES[0];
  const competitors = [
    { id: 'p1', name: 'Sara', accentColor: '#563AE4' },
    { id: 'p2', name: 'Omar', accentColor: '#FF5A5F' },
  ];
  const turns = [
    {
      id: 't1',
      roundNumber: 1,
      playerId: 'p1',
      playerName: 'Sara',
      challengeId: challenge.id,
      challengeTitle: challenge.title,
      transcript: 'Simple order.',
      durationSec: 20,
      evaluation: evaluateSpeakingTurn({ challenge, transcript: 'Simple order.', durationSec: 20 }),
      createdAtMs: 1000,
    },
    {
      id: 't2',
      roundNumber: 1,
      playerId: 'p2',
      playerName: 'Omar',
      challengeId: challenge.id,
      challengeTitle: challenge.title,
      transcript:
        'My friend and I laughed when the wrong order arrived, because the taste was delicious and made everyone smile.',
      durationSec: 30,
      evaluation: evaluateSpeakingTurn({
        challenge,
        transcript:
          'My friend and I laughed when the wrong order arrived, because the taste was delicious and made everyone smile.',
        durationSec: 30,
      }),
      createdAtMs: 2000,
    },
  ];

  const standings = computeSpeakingStandings(competitors, turns);
  assert.equal(standings[0].playerId, 'p2');
  assert.equal(standings[0].rank, 1);
  assert.equal(standings[1].playerId, 'p1');
  assert.equal(standings[1].rank, 2);
});
