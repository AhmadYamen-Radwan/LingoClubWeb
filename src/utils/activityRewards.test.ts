import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeArcadeMiniGamePoints,
  computeChallengeXp,
  computeCurriculumSessionXp,
  computePuzzleReward,
  computeQuickCheckReward,
  computeRobloxStagePoints,
  computeRoleplayXp,
  computeSpeakingDuelXp,
  computeSpeakingTurnXp,
} from './activityRewards.ts';

test('computeRoleplayXp scales fairly with accuracy and avoids flat rewards for poor runs', () => {
  assert.equal(computeRoleplayXp(10), 5);
  assert.equal(computeRoleplayXp(40), 15);
  assert.equal(computeRoleplayXp(65), 25);
  assert.equal(computeRoleplayXp(82), 35);
  assert.equal(computeRoleplayXp(95), 40);
});

test('computeQuickCheckReward scales score and XP proportionally to correct answers', () => {
  assert.deepEqual(computeQuickCheckReward(0, 5), { score: 0, xpDelta: 5, accuracyPct: 0 });
  assert.deepEqual(computeQuickCheckReward(3, 5), { score: 60, xpDelta: 25, accuracyPct: 60 });
  assert.deepEqual(computeQuickCheckReward(5, 5), { score: 100, xpDelta: 40, accuracyPct: 100 });
});

test('computeSpeakingTurnXp and computeSpeakingDuelXp reflect turn quality', () => {
  assert.equal(computeSpeakingTurnXp(20), 15);
  assert.equal(computeSpeakingTurnXp(65), 35);
  assert.equal(computeSpeakingTurnXp(92), 55);
  assert.equal(computeSpeakingDuelXp(60, 2), 25);
  assert.equal(computeSpeakingDuelXp(150, 2), 55);
  assert.equal(computeSpeakingDuelXp(180, 2), 70);
});

test('computeChallengeXp and computeCurriculumSessionXp prevent 0% inflation and repeat XP farming', () => {
  assert.equal(computeChallengeXp(0, 3), 5);
  assert.equal(computeChallengeXp(2, 3), 25);
  assert.equal(computeChallengeXp(3, 3), 40);
  assert.equal(computeCurriculumSessionXp(true), 80);
  assert.equal(computeCurriculumSessionXp(false), 15);
});

test('computeRobloxStagePoints applies difficulty multiplier consistently', () => {
  assert.equal(computeRobloxStagePoints(100, 1.0), 100);
  assert.equal(computeRobloxStagePoints(220, 1.25), 275);
  assert.equal(computeRobloxStagePoints(110, 1.5), 165);
});

test('computePuzzleReward normalizes Word Forge modes to 0-100 and scales XP by mistakes and hints', () => {
  assert.deepEqual(computePuzzleReward('CLOZE'), { score: 100, xpDelta: 25 });
  assert.deepEqual(computePuzzleReward('SENTENCE'), { score: 100, xpDelta: 30 });
  assert.deepEqual(computePuzzleReward('MATCH'), { score: 100, xpDelta: 35 });
  assert.deepEqual(computePuzzleReward('CLOZE', { usedHint: true }), { score: 85, xpDelta: 20 });
  assert.deepEqual(computePuzzleReward('SENTENCE', { mistakes: 1 }), { score: 80, xpDelta: 25 });
  assert.deepEqual(computePuzzleReward('MATCH', { mistakes: 5 }), { score: 40, xpDelta: 15 });
});

test('computeArcadeMiniGamePoints unifies payouts across tiers with capped streak bonus', () => {
  assert.equal(computeArcadeMiniGamePoints('BONUS', 1.0), 30);
  assert.equal(computeArcadeMiniGamePoints('MICRO', 1.0), 60);
  assert.equal(computeArcadeMiniGamePoints('STANDARD', 1.0), 100);
  assert.equal(computeArcadeMiniGamePoints('CHALLENGE', 1.0), 150);
  assert.equal(computeArcadeMiniGamePoints('CASE_SOLVE', 1.0), 200);
  assert.equal(computeArcadeMiniGamePoints('STANDARD', 1.5, { streak: 3 }), 180);
  assert.equal(computeArcadeMiniGamePoints('STANDARD', 1.0, { streak: 12 }), 150);
  assert.equal(computeArcadeMiniGamePoints('STANDARD', 1.0, { bonusFlat: 25 }), 125);
});
