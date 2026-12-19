import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuizRecapCsv,
  buildQuizRecapText,
  filterVisibleSpeakingTurns,
  isSpeakingControlTurn,
  makeSpeakingKickTurn,
  makeSpeakingLockTurn,
  parseSpeakingRoomControlState,
  slugifyRecapFilename,
} from './sessionRecap';

test('buildQuizRecapText formats English and Arabic summaries with top scores', () => {
  const standings = [
    { rank: 1, name: 'Maya', score: 2450, accuracyPct: 92, bestStreak: 4 },
    { rank: 2, name: 'Omar', score: 1800, accuracyPct: 75, streak: 1 },
  ];

  const en = buildQuizRecapText({
    title: 'Vocab Showdown',
    roomCode: 'AB12CD',
    standings,
    isArabic: false,
  });
  assert.match(en, /LingoClub Session Recap — Vocab Showdown \(PIN: AB12CD\)/);
  assert.match(en, /🥇 Maya — 2,450 pts · 92% · 4x streak/);
  assert.match(en, /Total players: 2/);

  const ar = buildQuizRecapText({
    title: 'تحدي الكلمات',
    roomCode: 'XY98ZW',
    standings,
    isArabic: true,
  });
  assert.match(ar, /ملخص جلسة LingoClub — تحدي الكلمات \(PIN: XY98ZW\)/);
  assert.match(ar, /سلسلة 4/);
  assert.match(ar, /عدد المشاركين: 2/);
});

test('buildQuizRecapCsv escapes quotes, commas, and newlines safely', () => {
  const csv = buildQuizRecapCsv([
    { rank: 1, name: 'Ali, "Ace"', score: 1500, accuracyPct: 88.6, bestStreak: 3, correctCount: 8 },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Rank,Player,Score,Accuracy %,Streak,Correct');
  assert.equal(lines[1], '1,"Ali, ""Ace""",1500,89,3,8');
});

test('slugifyRecapFilename produces clean filenames for EN and AR titles', () => {
  assert.equal(slugifyRecapFilename('My Quiz: Round 1!', 'AB12CD'), 'lingoclub-my-quiz-round-1-ab12cd-recap.csv');
  assert.equal(slugifyRecapFilename('اختبار سريع', null), 'lingoclub-اختبار-سريع-recap.csv');
});

test('speaking control turns encode lock/kick and are filtered from visible turns', () => {
  const lock1 = makeSpeakingLockTurn(true, 'host-1', 'Host');
  const unlock = { ...makeSpeakingLockTurn(false, 'host-1', 'Host'), createdAtMs: lock1.createdAtMs + 10 };
  const kick = makeSpeakingKickTurn('player-2', 'host-1', 'Host');
  const kickHostAttempt = makeSpeakingKickTurn('host-1', 'host-1', 'Host');
  const realTurn = {
    id: 'turn-1',
    roundNumber: 1,
    playerUid: 'player-1',
    playerName: 'Nadia',
    challengeId: 'c1',
    challengeTitle: 'Travel Story',
    transcript: 'Hello world',
    totalScore: 84,
    clarityScore: 28,
    scenarioScore: 30,
    vocabBonusScore: 26,
    matchedTargetWords: ['journey'],
    createdAtMs: lock1.createdAtMs + 5,
  };

  assert.equal(isSpeakingControlTurn(lock1), true);
  assert.equal(isSpeakingControlTurn(kick), true);
  assert.equal(isSpeakingControlTurn(realTurn), false);

  const visible = filterVisibleSpeakingTurns([lock1, realTurn, kick, unlock]);
  assert.deepEqual(visible.map((t) => t.id), ['turn-1']);

  const lockedState = parseSpeakingRoomControlState([lock1, realTurn, kick, kickHostAttempt], 'host-1');
  assert.equal(lockedState.locked, true);
  assert.equal(lockedState.kickedUids.has('player-2'), true);
  assert.equal(lockedState.kickedUids.has('host-1'), false);

  const unlockedState = parseSpeakingRoomControlState([lock1, unlock, realTurn], 'host-1');
  assert.equal(unlockedState.locked, false);
});
