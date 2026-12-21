import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buyPowerUp,
  claimArcadeMission,
  computeModeStars,
  consumePowerUp,
  createDefaultArcadeState,
  getArcadeAchievements,
  getArcadeRankInfo,
  getComboMultiplierInfo,
  getDailyFeaturedModeId,
  recordArcadeRunResult,
} from './arcadeGamification';

describe('arcadeGamification engine', () => {
  it('computes accurate rank tiers and progress percentage', () => {
    const rookie = getArcadeRankInfo(0);
    assert.equal(rookie.nameEn, 'Rookie');
    assert.equal(rookie.nextThreshold, 500);
    assert.equal(rookie.progressPct, 0);

    const mid = getArcadeRankInfo(250);
    assert.equal(mid.progressPct, 50);

    const champ = getArcadeRankInfo(3200);
    assert.equal(champ.nameEn, 'Champion');

    const legend = getArcadeRankInfo(15000);
    assert.equal(legend.nameEn, 'Legend');
    assert.equal(legend.nextThreshold, null);
    assert.equal(legend.progressPct, 100);
  });

  it('computes combo multiplier tiers and Fever state', () => {
    assert.equal(getComboMultiplierInfo(0).multiplier, 1);
    assert.equal(getComboMultiplierInfo(2).isFever, false);
    assert.equal(getComboMultiplierInfo(3).multiplier, 1.5);
    assert.equal(getComboMultiplierInfo(5).multiplier, 2);
    const fever = getComboMultiplierInfo(8);
    assert.equal(fever.multiplier, 3);
    assert.equal(fever.isFever, true);
    assert.equal(fever.tier, 'FEVER');
    assert.equal(fever.meterPct, 100);
  });

  it('computes 0-3 stars based on score and accuracy', () => {
    assert.equal(computeModeStars(0, 0), 0);
    assert.equal(computeModeStars(40, 50), 1);
    assert.equal(computeModeStars(85, 75), 2);
    assert.equal(computeModeStars(180, 95), 3);
  });

  it('selects a deterministic daily featured game per dateKey', () => {
    const modes = ['BALLOON', 'METEOR', 'DASH', 'CRIME', 'MEMORY'];
    const a = getDailyFeaturedModeId(modes, '2026-12-21');
    const b = getDailyFeaturedModeId(modes, '2026-12-21');
    assert.equal(a, b);
    assert.ok(modes.includes(a));
  });

  it('records runs, awards double coins on featured game, tracks missions, unlocks trophies, and updates rank', () => {
    const dateKey = '2026-12-21';
    const initial = createDefaultArcadeState(dateKey);

    const run1 = recordArcadeRunResult(initial, {
      modeId: 'DASH',
      score: 260,
      accuracyPct: 92,
      correctCount: 9,
      bestCombo: 5,
      featuredModeId: 'DASH',
      dateKey,
    });

    assert.equal(run1.rewardSummary.isNewBest, true);
    assert.ok(run1.rewardSummary.featuredBonusCoins > 0);
    assert.equal(run1.rewardSummary.starsEarned, 3);
    assert.ok(
      run1.rewardSummary.newlyUnlockedAchievements.some((a) => a.id === 'ach_first_win')
    );
    assert.ok(
      run1.rewardSummary.newlyUnlockedAchievements.some((a) => a.id === 'ach_combo_5')
    );
    assert.equal(run1.nextState.modeStats.DASH.plays, 1);
    assert.equal(run1.nextState.modeStats.DASH.bestScore, 260);
    assert.equal(run1.nextState.dailyMissions.progress.COMBO_5, 1);
    assert.equal(run1.nextState.dailyMissions.progress.HIGH_ACC, 1);
    assert.ok(run1.rewardSummary.claimableMissionsCount >= 2);

    // Second different game completes the 2-run warm-up mission and ranks up past 500 pts
    const run2 = recordArcadeRunResult(run1.nextState, {
      modeId: 'MEMORY',
      score: 300,
      accuracyPct: 100,
      correctCount: 6,
      bestCombo: 8,
      dateKey,
    });
    assert.equal(run2.rewardSummary.rankedUp, true);
    assert.equal(run2.rewardSummary.newRank.nameEn, 'Challenger');
    assert.equal(run2.nextState.dailyMissions.progress.RUNS, 2);
    assert.equal(run2.nextState.dailyMissions.progress.DISTINCT_MODES, 2);

    // Claim Warm-Up mission once, reject double claim
    const claim1 = claimArcadeMission(run2.nextState, 'm_play_2', dateKey);
    assert.equal(claim1.claimed, true);
    assert.equal(claim1.rewardCoins, 45);
    assert.equal(claim1.rewardXp, 35);

    const claim2 = claimArcadeMission(claim1.nextState, 'm_play_2', dateKey);
    assert.equal(claim2.claimed, false);
    assert.equal(claim2.rewardCoins, 0);

    const achs = getArcadeAchievements(claim1.nextState);
    assert.ok(achs.find((a) => a.id === 'ach_combo_8')?.unlocked);
  });

  it('buys and consumes power-ups safely without going negative', () => {
    const start = { ...createDefaultArcadeState('2026-12-21'), coins: 50 };
    const buyFreeze = buyPowerUp(start, 'freeze');
    assert.equal(buyFreeze.purchased, true);
    assert.equal(buyFreeze.nextState.coins, 10);
    assert.equal(buyFreeze.nextState.inventory.freeze, 2);

    const buyTooExpensive = buyPowerUp(buyFreeze.nextState, 'extraHeart');
    assert.equal(buyTooExpensive.purchased, false);
    assert.equal(buyTooExpensive.nextState.coins, 10);

    const use1 = consumePowerUp(buyFreeze.nextState, 'freeze');
    assert.equal(use1.consumed, true);
    assert.equal(use1.nextState.inventory.freeze, 1);

    const use2 = consumePowerUp(use1.nextState, 'freeze');
    assert.equal(use2.consumed, true);
    assert.equal(use2.nextState.inventory.freeze, 0);

    const useEmpty = consumePowerUp(use2.nextState, 'freeze');
    assert.equal(useEmpty.consumed, false);
    assert.equal(useEmpty.nextState.inventory.freeze, 0);
  });
});
