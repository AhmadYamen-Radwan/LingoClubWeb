import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_CHEST_BONUS_XP,
  buildInteractiveDailyQuests,
  getTodayDateKey,
  mergeDailyQuestStates,
  normalizeDailyQuestState,
} from './dailyQuests';
import { createDefaultProfile } from './constants';
import { ActivityType } from '../types';

test('getTodayDateKey formats UTC YYYY-MM-DD deterministically', () => {
  const ms = Date.UTC(2026, 11, 19, 10, 30, 0);
  assert.equal(getTodayDateKey(ms), '2026-12-19');
});

test('normalizeDailyQuestState resets stale dates and deduplicates IDs', () => {
  const stale = normalizeDailyQuestState(
    { dateKey: '2026-01-01', claimedQuestIds: ['quest_daily_xp'], chestClaimed: true, bonusXpAwarded: 150 },
    '2026-12-19'
  );
  assert.deepEqual(stale.claimedQuestIds, []);
  assert.equal(stale.chestClaimed, false);
  assert.equal(stale.bonusXpAwarded, 0);

  const duped = normalizeDailyQuestState(
    {
      dateKey: '2026-12-19',
      claimedQuestIds: ['quest_daily_xp', 'quest_daily_xp', 'quest_srs_review'],
      chestClaimed: false,
      bonusXpAwarded: 90,
    },
    '2026-12-19'
  );
  assert.deepEqual(duped.claimedQuestIds, ['quest_daily_xp', 'quest_srs_review']);
});

test('mergeDailyQuestStates combines claimed quests across local and cloud cleanly', () => {
  const merged = mergeDailyQuestStates(
    { dateKey: '2026-12-19', claimedQuestIds: ['quest_daily_xp'], chestClaimed: false, bonusXpAwarded: 50 },
    { dateKey: '2026-12-19', claimedQuestIds: ['quest_srs_review'], chestClaimed: false, bonusXpAwarded: 40 },
    '2026-12-19'
  );
  assert.deepEqual(merged.claimedQuestIds.sort(), ['quest_daily_xp', 'quest_srs_review']);
  assert.equal(merged.bonusXpAwarded, 50);
});

test('buildInteractiveDailyQuests tracks all 4 quests and unlocks the Daily Chest bonus', () => {
  const nowMs = Date.UTC(2026, 11, 19, 12, 0, 0);
  const todayEpoch = Math.floor(nowMs / 86_400_000);
  const profile = {
    ...createDefaultProfile(),
    dailyXp: 300,
    dailyXpEpochDay: todayEpoch,
  };
  const sessions = [
    {
      id: 's1',
      activityType: ActivityType.SPEAKING,
      title: 'Speak 1',
      cefrLevel: 'B1',
      score: 100,
      accuracyPct: 90,
      wordsPracticed: 4,
      durationMinutes: 2,
      createdAtMs: nowMs - 1000,
    },
    {
      id: 's2',
      activityType: ActivityType.QUIZ,
      title: 'Quiz 1',
      cefrLevel: 'B1',
      score: 120,
      accuracyPct: 80,
      wordsPracticed: 5,
      durationMinutes: 3,
      createdAtMs: nowMs - 2000,
    },
    {
      id: 's3',
      activityType: ActivityType.GAME,
      title: 'Arcade 1',
      cefrLevel: 'B1',
      score: 80,
      accuracyPct: 100,
      wordsPracticed: 4,
      durationMinutes: 2,
      createdAtMs: nowMs - 3000,
    },
  ];
  const cardMasteryMap = {
    c1: { cardKey: 'c1', mastered: true, srsBox: 2, nextReviewAtMs: 0, lastReviewedAtMs: nowMs - 500, reviewCount: 1 },
    c2: { cardKey: 'c2', mastered: false, srsBox: 1, nextReviewAtMs: 0, lastReviewedAtMs: nowMs - 400, reviewCount: 1 },
    c3: { cardKey: 'c3', mastered: true, srsBox: 3, nextReviewAtMs: 0, lastReviewedAtMs: nowMs - 300, reviewCount: 2 },
  };

  const summary = buildInteractiveDailyQuests({
    profile,
    sessions,
    cardMasteryMap,
    nowMs,
    nowEpochDay: todayEpoch,
  });

  assert.equal(summary.completedCount, 4);
  assert.equal(summary.chestReady, true);
  assert.equal(summary.totalClaimableXp, 50 + 45 + 40 + 55 + DAILY_CHEST_BONUS_XP);
});
