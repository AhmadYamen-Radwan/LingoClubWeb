import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSentenceStarters,
  buildSpeakingStreakTip,
  buildSpeakingWordHighlights,
  claimSpeakingMission,
  computeWordDiff,
  createDefaultSpeakingCoachState,
  extendTurnSeconds,
  getClaimableSpeakingMissionsCount,
  getDailySpeakingChallenge,
  getRoleplayStars,
  recordRoleplayAttempt,
  recordSpeakingDuelComplete,
  recordSpeakingTurnComplete,
} from './speakingCoaching';
import { SPEAKING_COMPETITION_CHALLENGES } from './speakingCompetition';

describe('speakingCoaching helpers', () => {
  it('tracks speaking and roleplay streaks, best scores, and daily missions safely', () => {
    const day1 = '2026-12-20';
    const day2 = '2026-12-21';
    let state = createDefaultSpeakingCoachState(day1);

    state = recordSpeakingTurnComplete(state, { score: 78, dateKey: day1 });
    assert.equal(state.streakDays, 1);
    assert.equal(state.totalDuelTurns, 1);
    assert.equal(state.bestDuelScore, 78);
    assert.equal(getClaimableSpeakingMissionsCount(state), 2); // sm_turn_1 + sm_sharp_75

    // Claiming once succeeds, second time rejected
    const firstClaim = claimSpeakingMission(state, 'sm_turn_1', day1);
    assert.equal(firstClaim.claimed, true);
    assert.equal(firstClaim.rewardXp, 35);
    const secondClaim = claimSpeakingMission(firstClaim.nextState, 'sm_turn_1', day1);
    assert.equal(secondClaim.claimed, false);
    state = firstClaim.nextState;

    // Next consecutive day increments streak and resets daily missions
    state = recordRoleplayAttempt(state, { scenarioId: 'rp_cafe', score: 65, dateKey: day2 });
    assert.equal(state.streakDays, 2);
    assert.equal(state.bestStreakDays, 2);
    assert.equal(state.roleplayBestScores.rp_cafe, 65);
    assert.equal(state.dailyMissions.dateKey, day2);
    assert.equal(state.dailyMissions.progress.ROLEPLAY_CHECKS, 1);

    state = recordRoleplayAttempt(state, { scenarioId: 'rp_cafe', score: 90, dateKey: day2 });
    assert.equal(state.roleplayBestScores.rp_cafe, 90);
    assert.equal(state.dailyMissions.progress.ROLEPLAY_CHECKS, 2);
    assert.equal(state.dailyMissions.progress.HIGH_SCORE_75, 1);
    assert.equal(getClaimableSpeakingMissionsCount(state), 2); // sm_roleplay_1 + sm_sharp_75

    state = recordSpeakingDuelComplete(state, { bestScore: 84, dateKey: day2 });
    assert.equal(state.totalDuelsFinished, 1);
    assert.equal(state.bestDuelScore, 84);
  });

  it('computes 0-3 roleplay mastery stars accurately', () => {
    assert.equal(getRoleplayStars(0), 0);
    assert.equal(getRoleplayStars(39), 0);
    assert.equal(getRoleplayStars(45), 1);
    assert.equal(getRoleplayStars(72), 2);
    assert.equal(getRoleplayStars(90), 3);
  });

  it('computes word-by-word pronunciation diff with MATCHED, CLOSE, and MISSING tokens', () => {
    const diff = computeWordDiff(
      'Excuse me, could I reserve a table?',
      'excuse me cold I table'
    );
    assert.equal(diff.length, 7);
    assert.equal(diff[0].status, 'MATCHED'); // Excuse
    assert.equal(diff[1].status, 'MATCHED'); // me
    assert.equal(diff[2].status, 'CLOSE'); // could vs cold
    assert.equal(diff[3].status, 'MATCHED'); // I
    assert.equal(diff[4].status, 'MISSING'); // reserve
    assert.equal(diff[5].status, 'MISSING'); // a
    assert.equal(diff[6].status, 'MATCHED'); // table
  });

  it('builds bilingual sentence starters incorporating challenge target words', () => {
    const starters = buildSentenceStarters({
      category: 'DEBATE',
      targetWords: ['balance', 'innovation'],
    });
    assert.equal(starters.length, 3);
    assert.ok(starters[0].insertText.includes('balance'));
    assert.ok(starters[1].insertText.includes('innovation'));
    assert.ok(starters[0].labelAr.length > 0);
  });

  it('selects a deterministic daily speaking spotlight challenge per dateKey', () => {
    const a = getDailySpeakingChallenge(SPEAKING_COMPETITION_CHALLENGES, '2026-12-21');
    const b = getDailySpeakingChallenge(SPEAKING_COMPETITION_CHALLENGES, '2026-12-21');
    assert.ok(a);
    assert.equal(a.id, b?.id);
    assert.equal(getDailySpeakingChallenge([], '2026-12-21'), null);
  });

  it('extends speaking turn timers safely within 0..180 seconds', () => {
    assert.equal(extendTurnSeconds(20, 15), 35);
    assert.equal(extendTurnSeconds(0, 15), 15);
    assert.equal(extendTurnSeconds(175, 15), 180);
    assert.equal(extendTurnSeconds(5, -20), 0);
  });

  it('highlights spoken transcript words as MATCHED, CLOSE, or NEUTRAL inline', () => {
    const tokens = buildSpeakingWordHighlights('I think balance and inovation help teams', [
      { word: 'balance', status: 'MATCHED', similarityPct: 100, matchedToken: 'balance', heardAs: 'balance' },
      { word: 'innovation', status: 'CLOSE', similarityPct: 82, matchedToken: null, heardAs: 'inovation' },
      { word: 'strategy', status: 'MISSING', similarityPct: 0, matchedToken: null, heardAs: null },
    ]);
    assert.equal(tokens.length, 7);
    assert.equal(tokens[2].status, 'MATCHED');
    assert.equal(tokens[2].expectedWord, 'balance');
    assert.equal(tokens[4].status, 'CLOSE');
    assert.equal(tokens[4].expectedWord, 'innovation');
    assert.equal(tokens[0].status, 'NEUTRAL');
  });

  it('builds concrete bilingual streak coaching tips for empty, close, fast, and hot turns', () => {
    const closeTip = buildSpeakingStreakTip({
      pronunciationStreak: 4,
      dailyStreakDays: 2,
      pronunciationAccuracyPct: 72,
      wpm: 120,
      wordCount: 12,
      wordValidations: [
        { word: 'schedule', status: 'CLOSE', similarityPct: 79, matchedToken: null, heardAs: 'skedule' },
        { word: 'budget', status: 'MISSING', similarityPct: 0, matchedToken: null, heardAs: null },
      ],
    });
    assert.equal(closeTip.tone, 'COACH');
    assert.match(closeTip.titleEn, /schedule/);
    assert.deepEqual(closeTip.retryWords, ['schedule', 'budget']);

    const fastTip = buildSpeakingStreakTip({
      pronunciationStreak: 1,
      dailyStreakDays: 1,
      pronunciationAccuracyPct: 80,
      wpm: 195,
      wordCount: 25,
      wordValidations: [],
    });
    assert.equal(fastTip.tone, 'COACH');
    assert.match(fastTip.bodyEn, /195 WPM/);

    const hotTip = buildSpeakingStreakTip({
      pronunciationStreak: 6,
      dailyStreakDays: 5,
      pronunciationAccuracyPct: 94,
      wpm: 128,
      wordCount: 20,
      wordValidations: [
        { word: 'balance', status: 'MATCHED', similarityPct: 98, matchedToken: 'balance', heardAs: 'balance' },
      ],
    });
    assert.equal(hotTip.tone, 'HOT');
    assert.match(hotTip.titleEn, /6-word streak/);
  });
});

