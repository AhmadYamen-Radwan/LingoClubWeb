import test from 'node:test';
import assert from 'node:assert/strict';
import { CefrLevel } from '../types';
import {
  VOICE_TRAINING_DRILLS,
  buildPronunciationCoaching,
  buildVoiceDrillFromText,
  computeVoiceSessionStats,
  estimateSyllableCount,
  evaluateVoiceTrainingAttempt,
  filterVoiceDrills,
  getVoiceCategoryLabel,
  normalizeVoiceCoachRate,
} from './voiceTraining';

test('curated drills cover all CEFR levels and bilingual coaching fields', () => {
  assert.ok(VOICE_TRAINING_DRILLS.length >= 16);
  const levels = new Set(VOICE_TRAINING_DRILLS.map((d) => d.cefrLevel));
  assert.ok(levels.has(CefrLevel.A1));
  assert.ok(levels.has(CefrLevel.A2));
  assert.ok(levels.has(CefrLevel.B1));
  assert.ok(levels.has(CefrLevel.B2));
  assert.ok(
    VOICE_TRAINING_DRILLS.every(
      (d) => d.targetPhrase.trim().length > 8 && d.ipa.trim().length > 3 && /[\u0600-\u06FF]/.test(d.arTitle)
    )
  );
  assert.equal(getVoiceCategoryLabel('PHONICS', 'ar'), 'مخارج الحروف');
  assert.equal(getVoiceCategoryLabel('FLUENCY', 'en'), 'Fluency Flow');
});

test('filterVoiceDrills and normalizeVoiceCoachRate clamp and filter safely', () => {
  assert.equal(normalizeVoiceCoachRate('0.72'), 0.72);
  assert.equal(normalizeVoiceCoachRate(9), 1.25);
  assert.equal(normalizeVoiceCoachRate('bad'), 0.9);

  const a1Phonics = filterVoiceDrills({ cefrFilter: CefrLevel.A1, categoryFilter: 'PHONICS' });
  assert.ok(a1Phonics.length >= 2);
  assert.ok(a1Phonics.every((d) => d.cefrLevel === CefrLevel.A1 && d.category === 'PHONICS'));
});

test('evaluateVoiceTrainingAttempt scores exact, phonetic near-hits, and empty speech accurately', () => {
  const targetPhrase = 'Please pack a blue pen and paper in your bag.';

  const empty = evaluateVoiceTrainingAttempt({ targetPhrase, spokenText: '   ', isFinalCheck: true });
  assert.equal(empty.accuracyPct, 0);
  assert.equal(empty.passed, false);
  assert.equal(empty.xpEarned, 0);
  assert.ok(empty.wordResults.every((w) => w.status === 'MISSED'));

  const perfect = evaluateVoiceTrainingAttempt({
    targetPhrase,
    spokenText: 'Please pack a blue pen and paper in your bag.',
    confidenceSamples: [0.95, 0.92],
    isFinalCheck: true,
  });
  assert.equal(perfect.accuracyPct, 100);
  assert.equal(perfect.passed, true);
  assert.equal(perfect.stars, 3);
  assert.ok(perfect.xpEarned >= 44);
  assert.equal(perfect.matchedCount, perfect.totalWords);

  // Simulate p -> b confusion ("blease back a blue ben and baber in your bag")
  const phoneticNear = evaluateVoiceTrainingAttempt({
    targetPhrase,
    spokenText: 'blease back a blue ben and baber in your bag',
    lang: 'ar',
    isFinalCheck: true,
  });
  assert.ok(phoneticNear.closeCount >= 2);
  assert.ok(phoneticNear.accuracyPct >= 70);
  assert.ok(/[\u0600-\u06FF]/.test(phoneticNear.feedbackSummary));
  assert.ok(/[\u0600-\u06FF]/.test(phoneticNear.coachTip));
});

test('buildVoiceDrillFromText and computeVoiceSessionStats handle custom flashcards and session totals', () => {
  const custom = buildVoiceDrillFromText({
    term: 'resilient',
    meaning: 'مرن وقادر على التعافي',
    phonetic: '/rɪˈzɪliənt/',
    cefrLevel: CefrLevel.B2,
    exampleSentence: 'She stayed resilient through every difficult challenge.',
  });
  assert.equal(custom.isCustom, true);
  assert.equal(custom.cefrLevel, CefrLevel.B2);
  assert.equal(custom.targetPhrase, 'She stayed resilient through every difficult challenge.');

  const stats = computeVoiceSessionStats([
    { drillId: 'vt_1', accuracyPct: 76, passed: true, xpEarned: 32, wordsCount: 8 },
    { drillId: 'vt_1', accuracyPct: 94, passed: true, xpEarned: 46, wordsCount: 8 },
    { drillId: 'vt_2', accuracyPct: 52, passed: false, xpEarned: 6, wordsCount: 6 },
  ]);
  assert.equal(stats.attemptsCount, 3);
  assert.equal(stats.passedCount, 2);
  assert.equal(stats.averageAccuracyPct, 74);
  assert.equal(stats.totalXpEarned, 84);
  assert.equal(stats.bestAccuracyByDrill.vt_1, 94);
});

test('estimateSyllableCount and buildPronunciationCoaching detect sound traps and missed words cleanly', () => {
  assert.equal(estimateSyllableCount('cat'), 1);
  assert.equal(estimateSyllableCount('paper'), 2);
  assert.ok(estimateSyllableCount('serendipity') >= 4);

  const preCoach = buildPronunciationCoaching('think very carefully', null, false);
  assert.ok(preCoach.syllableBeats >= 5);
  assert.ok(preCoach.focusTips.some((t) => t.id === 'th'));
  assert.ok(preCoach.focusTips.some((t) => t.id === 'v_f'));

  const attempt = evaluateVoiceTrainingAttempt({
    targetPhrase: 'think very carefully',
    spokenText: 'sink very',
    lang: 'ar',
    isFinalCheck: true,
  });
  const postCoachAr = buildPronunciationCoaching('think very carefully', attempt, true);
  assert.ok(postCoachAr.missedWords.length >= 1);
  assert.ok(/[\u0600-\u06FF]/.test(postCoachAr.actionTip));
});
