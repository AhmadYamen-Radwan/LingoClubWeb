import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENT_BADGES,
  ACHIEVEMENT_RANKS,
  computeAchievementMetrics,
  evaluateAchievementSystem,
} from './achievementSystem';
import { createDefaultProfile } from './constants';
import { ActivityType } from '../types';

test('AchievementSystem starts fresh learners at Novice rank with 0 unlocked badges', () => {
  const profile = createDefaultProfile();
  const res = evaluateAchievementSystem({ profile, lang: 'en' });

  assert.equal(res.currentRank.id, 'NOVICE');
  assert.equal(res.currentRank.title, 'Novice');
  assert.equal(res.nextRank?.id, 'APPRENTICE');
  assert.equal(res.metrics.learnedWords, 0);
  assert.equal(res.metrics.completedLessons, 0);
  assert.equal(res.unlockedCount, 0);
  assert.equal(res.badges.length, ACHIEVEMENT_BADGES.length);
});

test('AchievementSystem promotes Scholar and Expert ranks based on combined learned words and completed lessons', () => {
  const scholarProfile = {
    ...createDefaultProfile(),
    weeklyWordsMastered: 28,
    cardsMastered: 12,
    sessionsCompleted: 3,
    quizzesPlayed: 3,
  };
  const scholar = evaluateAchievementSystem({ profile: scholarProfile, lang: 'en' });
  assert.equal(scholar.metrics.learnedWords, 40);
  assert.equal(scholar.metrics.completedLessons, 6);
  assert.equal(scholar.currentRank.id, 'SCHOLAR');
  assert.equal(scholar.currentRank.title, 'Scholar');
  assert.equal(scholar.nextRank?.id, 'EXPERT');
  assert.ok(scholar.newlyEarnedIds.includes('ACH_WORDS_10'));
  assert.ok(scholar.newlyEarnedIds.includes('ACH_WORDS_25'));
  assert.ok(scholar.newlyEarnedIds.includes('ACH_LESSONS_5'));

  const expertProfile = {
    ...scholarProfile,
    weeklyWordsMastered: 85,
    cardsMastered: 30,
    sessionsCompleted: 8,
    quizzesPlayed: 4,
    audiobooksFinished: 3,
  };
  const expert = evaluateAchievementSystem({ profile: expertProfile, lang: 'en' });
  assert.equal(expert.currentRank.id, 'EXPERT');
  assert.equal(expert.currentRank.title, 'Expert');
  assert.ok(expert.newlyEarnedIds.includes('ACH_WORDS_100'));
  assert.ok(expert.newlyEarnedIds.includes('ACH_LESSONS_15'));
  assert.ok(expert.newlyEarnedIds.includes('ACH_EXPERT_DUO'));
});

test('computeAchievementMetrics deduplicates weekly/SRS map entries and respects session logs', () => {
  const profile = {
    ...createDefaultProfile(),
    weeklyWordsMastered: 5,
    cardsMastered: 2,
    sessionsCompleted: 1,
    quizzesPlayed: 1,
    completedAudiobookChapters: ['story1_ch1', 'story1_ch2'],
  };
  const metrics = computeAchievementMetrics({
    profile,
    weeklyProgress: {
      '1': {
        weekNumber: 1,
        masteredWordIds: ['w1_001', 'w1_002', 'w1_003', 'w1_004', 'w1_005', 'w1_006'],
        completedSessions: [1, 2],
        gamesPlayed: 1,
      },
    },
    cardMasteryMap: {
      a: { cardKey: 'a', mastered: true, srsBox: 2, nextReviewAtMs: 0, lastReviewedAtMs: 0, reviewCount: 2 },
      b: { cardKey: 'b', mastered: true, srsBox: 1, nextReviewAtMs: 0, lastReviewedAtMs: 0, reviewCount: 1 },
      c: { cardKey: 'c', mastered: true, srsBox: 3, nextReviewAtMs: 0, lastReviewedAtMs: 0, reviewCount: 3 },
      d: { cardKey: 'd', mastered: false, srsBox: 1, nextReviewAtMs: 0, lastReviewedAtMs: 0, reviewCount: 1 },
    },
    sessions: [
      {
        id: 's1',
        activityType: ActivityType.SPEAKING,
        title: 'Voice Drill',
        cefrLevel: 'B1',
        score: 80,
        accuracyPct: 90,
        wordsPracticed: 4,
        durationMinutes: 2,
      },
    ],
  });

  // 6 unique weekly words + 3 mastered cards = 9
  assert.equal(metrics.learnedWords, 9);
  // 2 weekly sessions + 1 quiz + 2 audiobook chapters = 5
  assert.equal(metrics.completedLessons, 5);
  assert.equal(ACHIEVEMENT_RANKS[0].title, 'Novice');
});
