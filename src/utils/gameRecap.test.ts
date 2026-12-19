import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoundRecapShareText,
  computeGuessingStreakBonus,
  computeRoundRecapStats,
  filterReplayItems,
} from './gameRecap';

test('computeRoundRecapStats assigns tiers and clamps bounds', () => {
  const gold = computeRoundRecapStats({
    score: 940,
    correct: 9,
    total: 10,
    bestStreak: 6,
    xpEarned: 120,
  });
  assert.equal(gold.tier, 'GOLD');
  assert.equal(gold.accuracyPct, 90);
  assert.equal(gold.titleEn, 'Champion Round!');
  assert.equal(gold.titleAr, 'جولة بطولية!');

  const silver = computeRoundRecapStats({ score: 500, correct: 7, total: 10 });
  assert.equal(silver.tier, 'SILVER');
  assert.equal(silver.accuracyPct, 70);

  const bronze = computeRoundRecapStats({ score: 200, correct: 2, total: 5 });
  assert.equal(bronze.tier, 'BRONZE');
  assert.equal(bronze.accuracyPct, 40);

  const empty = computeRoundRecapStats({ score: -50, correct: 0, total: 0, bestStreak: -1, xpEarned: -10 });
  assert.equal(empty.tier, 'TRY_AGAIN');
  assert.equal(empty.score, 0);
  assert.equal(empty.accuracyPct, 0);
  assert.equal(empty.bestStreak, 0);
  assert.equal(empty.xpEarned, 0);
});

test('filterReplayItems keeps only missed and passed entries', () => {
  const items = [
    { id: '1', label: 'Hospital', status: 'MASTERED' as const },
    { id: '2', label: 'Luggage', status: 'PASSED' as const },
    { id: '3', label: 'Schedule', status: 'MISSED' as const },
  ];
  const replay = filterReplayItems(items);
  assert.deepEqual(
    replay.map((i) => i.id),
    ['2', '3']
  );
});

test('computeGuessingStreakBonus scales smoothly with streak length', () => {
  assert.equal(computeGuessingStreakBonus(1), 0);
  assert.equal(computeGuessingStreakBonus(2), 20);
  assert.equal(computeGuessingStreakBonus(4), 35);
  assert.equal(computeGuessingStreakBonus(7), 50);
});

test('buildRoundRecapShareText emits bilingual summaries with replay counts', () => {
  const stats = computeRoundRecapStats({
    score: 640,
    correct: 4,
    total: 5,
    bestStreak: 3,
    xpEarned: 80,
  });
  const items = [
    { id: 'a', label: 'Airport', status: 'MASTERED' as const },
    { id: 'b', label: 'Customs', status: 'PASSED' as const },
  ];

  const en = buildRoundRecapShareText({ gameTitle: 'Taboo Party', stats, items, isArabic: false });
  assert.match(en, /Taboo Party/);
  assert.match(en, /80%/);
  assert.match(en, /To Replay: 1/);

  const ar = buildRoundRecapShareText({ gameTitle: 'تحدي الكلمات', stats, items, isArabic: true });
  assert.match(ar, /تحدي الكلمات/);
  assert.match(ar, /الدقة: 80%/);
  assert.match(ar, /عناصر للمراجعة: 1/);
});
