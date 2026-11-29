import test from 'node:test';
import assert from 'node:assert/strict';
import { ActivityType, CefrLevel, UserProfile } from '../types';
import { buildActivityHistorySeries, buildProficiencyMilestones } from './progressChart';
import {
  SPEAKING_COMPETITION_CHALLENGES,
  SPEAKING_GOAL_OPTIONS,
  SPEAKING_MILESTONE_TARGET,
  analyzeLiveVoicePronunciation,
  buildSpeakingMilestoneSummary,
  computeSpeakingStandings,
  evaluateSpeakingTurn,
  getSpeakingMilestoneTier,
  pickRandomSpeakingChallenge,
  shouldTriggerSpeakingMilestone,
} from './speakingCompetition';
import {
  DAILY_XP_TARGET,
  buildDailyQuests,
  computeSrsCardUpdate,
  updateStreakAndDailyXp,
} from './constants';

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
  dailyXp: 100,
  dailyXpEpochDay: 20000,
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

test('shouldTriggerSpeakingMilestone supports default 5 and custom goal thresholds', () => {
  assert.equal(
    shouldTriggerSpeakingMilestone({ matchedCount: 4, alreadyCelebrated: false }),
    false
  );
  assert.equal(
    shouldTriggerSpeakingMilestone({ matchedCount: SPEAKING_MILESTONE_TARGET, alreadyCelebrated: false }),
    true
  );
  assert.equal(
    shouldTriggerSpeakingMilestone({ matchedCount: 5, alreadyCelebrated: true }),
    false
  );
  assert.deepEqual([...SPEAKING_GOAL_OPTIONS], [3, 5, 8]);
  assert.equal(
    shouldTriggerSpeakingMilestone({ matchedCount: 3, alreadyCelebrated: false, targetThreshold: 3 }),
    true
  );
  assert.equal(
    shouldTriggerSpeakingMilestone({ matchedCount: 6, alreadyCelebrated: false, targetThreshold: 8 }),
    false
  );
});

test('getSpeakingMilestoneTier and buildSpeakingMilestoneSummary compute Bronze/Silver/Gold tiers', () => {
  assert.equal(getSpeakingMilestoneTier(3, 80), 'BRONZE');
  assert.equal(getSpeakingMilestoneTier(5, 85), 'SILVER');
  assert.equal(getSpeakingMilestoneTier(5, 95), 'GOLD');
  assert.equal(getSpeakingMilestoneTier(8, 70), 'GOLD');

  const challenge = SPEAKING_COMPETITION_CHALLENGES[0];
  const live = analyzeLiveVoicePronunciation({
    challenge,
    transcript: 'My friend and I got the wrong order, yet its taste was delicious and brought a big smile.',
    durationSec: 30,
  });
  const summary = buildSpeakingMilestoneSummary(live, 'Lina', 3);
  assert.equal(summary.speakerName, 'Lina');
  assert.equal(summary.targetGoal, 3);
  assert.equal(summary.matchedCount, 5);
  assert.equal(summary.matchedWords.length, 5);
  assert.ok(['BRONZE', 'SILVER', 'GOLD'].includes(summary.tier));
  assert.ok(summary.pronunciationAccuracyPct >= 80);
  assert.ok(summary.projectedScore > 0);
});

test('updateStreakAndDailyXp increments streak on consecutive day, resets on gap, and rolls over dailyXp', () => {
  const sameDay = updateStreakAndDailyXp(baseProfile, 65, 20000);
  assert.equal(sameDay.streak, 4);
  assert.equal(sameDay.dailyXp, 165);
  assert.equal(sameDay.dailyXpEpochDay, 20000);

  const nextDay = updateStreakAndDailyXp(baseProfile, 80, 20001);
  assert.equal(nextDay.streak, 5);
  assert.equal(nextDay.dailyXp, 80);
  assert.equal(nextDay.lastActiveEpochDay, 20001);

  const gapDay = updateStreakAndDailyXp(baseProfile, 40, 20004);
  assert.equal(gapDay.streak, 1);
  assert.equal(gapDay.dailyXp, 40);
  assert.equal(gapDay.lastActiveEpochDay, 20004);
});

test('computeSrsCardUpdate advances SRS boxes up to 5 and resets unknown cards to box 1', () => {
  const now = 1_700_000_000_000;
  const b1 = computeSrsCardUpdate(undefined, true, now, 'word_1');
  assert.equal(b1.srsBox, 1);
  assert.equal(b1.mastered, true);
  assert.equal(b1.nextReviewAtMs, now + 1 * 86400000);

  const b2 = computeSrsCardUpdate(b1, true, now, 'word_1');
  assert.equal(b2.srsBox, 2);
  assert.equal(b2.nextReviewAtMs, now + 3 * 86400000);

  const b3 = computeSrsCardUpdate(b2, true, now, 'word_1');
  const b4 = computeSrsCardUpdate(b3, true, now, 'word_1');
  const b5 = computeSrsCardUpdate(b4, true, now, 'word_1');
  const b5Cap = computeSrsCardUpdate(b5, true, now, 'word_1');
  assert.equal(b5.srsBox, 5);
  assert.equal(b5Cap.srsBox, 5);
  assert.equal(b5Cap.nextReviewAtMs, now + 30 * 86400000);

  const reset = computeSrsCardUpdate(b4, false, now, 'word_1');
  assert.equal(reset.srsBox, 1);
  assert.equal(reset.mastered, false);
  assert.equal(reset.nextReviewAtMs, now + 6 * 3600000);
});

test('buildDailyQuests evaluates today XP sprint, speaking turn, and quiz/arcade progress', () => {
  const epochDay = 20000;
  const dayStart = epochDay * 86400000;
  const quests = buildDailyQuests({
    profile: { ...baseProfile, dailyXp: DAILY_XP_TARGET, dailyXpEpochDay: epochDay },
    nowEpochDay: epochDay,
    sessions: [
      {
        activityType: ActivityType.SPEAKING,
        title: 'Voice Duel',
        cefrLevel: 'B1',
        score: 90,
        accuracyPct: 92,
        wordsPracticed: 5,
        durationMinutes: 2,
        createdAtMs: dayStart + 1000,
      },
      {
        activityType: ActivityType.QUIZ,
        title: 'Blitz',
        cefrLevel: 'B1',
        score: 700,
        accuracyPct: 80,
        wordsPracticed: 10,
        durationMinutes: 3,
        createdAtMs: dayStart + 2000,
      },
      {
        activityType: ActivityType.GAME,
        title: 'Vault',
        cefrLevel: 'B1',
        score: 300,
        accuracyPct: 100,
        wordsPracticed: 4,
        durationMinutes: 2,
        createdAtMs: dayStart - 5000, // yesterday — should not count!
      },
    ],
  });

  assert.equal(quests.length, 3);
  assert.equal(quests[0].completed, true);
  assert.equal(quests[1].completed, true);
  assert.equal(quests[2].current, 1);
  assert.equal(quests[2].completed, false);
});

