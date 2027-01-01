import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEARNED_WEEKLY_DECK_ID,
  MISTAKES_SRS_DECK_ID,
  SAVED_WORDS_SRS_DECK_ID,
  SMART_DUE_QUEUE_ID,
  SRS_AGAIN_DELAY_MS,
  SRS_DEFAULT_EASE_FACTOR,
  SRS_MIN_EASE_FACTOR,
  UNKNOWN_WORDS_SRS_DECK_ID,
  buildLearnedWeeklyDeck,
  buildMistakeSrsDeck,
  buildSavedDictionaryDeck,
  buildUnifiedSrsQueue,
  buildUnknownWordsSrsDeck,
  computeSrsReview,
  evaluateTypedRecall,
  formatSrsInterval,
  previewSrsIntervals,
  summarizeSrsProgress,
} from './srsFlashcards';
import { FlashcardDeck, MistakeReviewItem, WeeklyCurriculumWeek, WeeklyProgressRecord } from '../types';

test('computeSrsReview advances intervals smoothly across GOOD and EASY ratings', () => {
  const t0 = 1_700_000_000_000;
  const firstGood = computeSrsReview(undefined, 'GOOD', t0, 'deck_1::resilient');
  assert.equal(firstGood.srsBox, 1);
  assert.equal(firstGood.mastered, true);
  assert.equal(firstGood.reviewCount, 1);
  assert.equal(firstGood.easeFactor, SRS_DEFAULT_EASE_FACTOR);
  assert.equal(firstGood.nextReviewAtMs - t0, 24 * 3600000);

  const secondGood = computeSrsReview(firstGood, 'GOOD', t0 + 1000);
  assert.equal(secondGood.srsBox, 2);
  assert.equal(secondGood.nextReviewAtMs - (t0 + 1000), 72 * 3600000);

  const easyJump = computeSrsReview(secondGood, 'EASY', t0 + 2000);
  assert.equal(easyJump.srsBox, 4);
  assert.ok((easyJump.easeFactor || 0) > SRS_DEFAULT_EASE_FACTOR);
  assert.ok(easyJump.nextReviewAtMs - (t0 + 2000) > 72 * 3600000);
});

test('computeSrsReview resets AGAIN to box 1 with 10-minute re-queue and increments lapses', () => {
  const t0 = 1_700_000_000_000;
  const mastered = computeSrsReview(
    {
      cardKey: 'deck_1::clarify',
      mastered: true,
      srsBox: 4,
      nextReviewAtMs: t0,
      lastReviewedAtMs: t0 - 86400000 * 14,
      reviewCount: 4,
      easeFactor: 2.5,
      intervalHours: 336,
      lapses: 0,
    },
    'AGAIN',
    t0
  );

  assert.equal(mastered.srsBox, 1);
  assert.equal(mastered.mastered, false);
  assert.equal(mastered.lapses, 1);
  assert.equal(mastered.nextReviewAtMs - t0, SRS_AGAIN_DELAY_MS);
  assert.ok((mastered.easeFactor || 0) >= SRS_MIN_EASE_FACTOR);
  assert.ok((mastered.easeFactor || 0) < 2.5);
});

test('previewSrsIntervals and formatSrsInterval produce readable bilingual intervals', () => {
  const t0 = 1_700_000_000_000;
  const previewsEn = previewSrsIntervals(undefined, t0, 'en');
  assert.equal(previewsEn.AGAIN.intervalLabel, '10m');
  assert.equal(previewsEn.HARD.intervalLabel, '12h');
  assert.equal(previewsEn.GOOD.intervalLabel, '1d');
  assert.equal(previewsEn.EASY.intervalLabel, '4d');

  const previewsAr = previewSrsIntervals(undefined, t0, 'ar');
  assert.equal(previewsAr.AGAIN.intervalLabel, '10 د');
  assert.equal(formatSrsInterval(45 * 86400000, 'en'), '2mo');
});

test('buildLearnedWeeklyDeck & buildUnifiedSrsQueue unify learned weekly words and decks by due priority', () => {
  const nowMs = 1_700_000_000_000;
  const weekCurriculum: WeeklyCurriculumWeek[] = [
    {
      weekNumber: 1,
      title: 'Week 1',
      sessions: [],
      words: [
        {
          id: 'w1_001',
          word: 'morning',
          arabic: 'صباح',
          meaning: 'Early day',
          domain: 'EVERYDAY',
          cefrLevel: 'A1',
          sessionNumber: 1,
        },
        {
          id: 'w1_002',
          word: 'hidden_unlearned',
          arabic: 'مخفي',
          meaning: 'Not learned yet',
          domain: 'EVERYDAY',
          cefrLevel: 'A1',
          sessionNumber: 1,
        },
      ],
    },
  ];
  const weeklyProgress: Record<string, WeeklyProgressRecord> = {
    '1': {
      weekNumber: 1,
      masteredWordIds: ['w1_001'],
      completedSessions: [1],
      gamesPlayed: 1,
    },
  };
  const decks: FlashcardDeck[] = [
    {
      id: 'core',
      title: 'Core Verbs',
      cefrLevel: 'B1',
      cards: [
        { term: 'negotiate', translation: 'يتفاوض' },
        { term: 'postpone', translation: 'يؤجّل' },
      ],
    },
  ];

  const learnedDeck = buildLearnedWeeklyDeck(weeklyProgress, weekCurriculum, 'en');
  assert.ok(learnedDeck);
  assert.equal(learnedDeck?.id, LEARNED_WEEKLY_DECK_ID);
  assert.equal(learnedDeck?.cards.length, 1);
  assert.equal(learnedDeck?.cards[0].term, 'morning');

  const masteryMap = {
    core__negotiate: {
      cardKey: 'core__negotiate',
      mastered: false,
      srsBox: 1,
      nextReviewAtMs: nowMs - 7200000, // overdue by 2h
      lastReviewedAtMs: nowMs - 86400000,
      reviewCount: 2,
    },
    core__postpone: {
      cardKey: 'core__postpone',
      mastered: true,
      srsBox: 3,
      nextReviewAtMs: nowMs + 86400000, // scheduled in future
      lastReviewedAtMs: nowMs - 1000,
      reviewCount: 3,
    },
  };

  const dueQueue = buildUnifiedSrsQueue({
    decks,
    weeklyProgress,
    weekCurriculum,
    masteryMap,
    scope: SMART_DUE_QUEUE_ID,
    onlyDue: true,
    nowMs,
  });

  assert.equal(dueQueue.length, 2);
  // Overdue reviewed card comes before brand-new learned weekly word
  assert.equal(dueQueue[0].card.term, 'negotiate');
  assert.equal(dueQueue[1].card.term, 'morning');

  const allQueue = buildUnifiedSrsQueue({
    decks,
    weeklyProgress,
    weekCurriculum,
    masteryMap,
    scope: SMART_DUE_QUEUE_ID,
    onlyDue: false,
    nowMs,
  });
  assert.equal(allQueue.length, 3);

  const summary = summarizeSrsProgress(allQueue, nowMs);
  assert.equal(summary.total, 3);
  assert.equal(summary.dueNow, 2);
  assert.equal(summary.newCount, 1);
  assert.equal(summary.learning, 1);
  assert.equal(summary.mastered, 1);
  assert.equal(summary.masteryPct, 33);
  assert.equal(summary.nextUpcomingAtMs, nowMs + 86400000);
});

test('buildMistakeSrsDeck and evaluateTypedRecall sync mistakes into SRS and grade typed answers accurately', () => {
  const mistakes: MistakeReviewItem[] = [
    {
      id: 'mk_1',
      source: 'QUIZ',
      prompt: 'Choose the polite way to ask for tea',
      correctAnswer: 'I would like',
      userAnswer: 'Give me',
      cefrLevel: 'A1',
      createdAtMs: 1_700_000_000_000,
    },
  ];
  const mistakeDeck = buildMistakeSrsDeck(mistakes, 'en');
  assert.ok(mistakeDeck);
  assert.equal(mistakeDeck?.id, MISTAKES_SRS_DECK_ID);
  assert.equal(mistakeDeck?.cards[0].mistakeId, 'mk_1');

  const queue = buildUnifiedSrsQueue({
    decks: [],
    weeklyProgress: {},
    weekCurriculum: [],
    masteryMap: {},
    mistakes,
    scope: MISTAKES_SRS_DECK_ID,
    onlyDue: true,
  });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].source, 'MISTAKE_SYNC');
  assert.equal(queue[0].mistakeId, 'mk_1');

  assert.equal(evaluateTypedRecall('I would like!', 'I would like').feedbackKind, 'EXACT');
  assert.equal(evaluateTypedRecall('clarify', 'clarify (to make clear)').feedbackKind, 'CLOSE');
  assert.equal(evaluateTypedRecall('banana', 'resilient').isMatch, false);
});

test('buildSavedDictionaryDeck and buildUnknownWordsSrsDeck auto-sync into smart SRS queue and skip mastered unknown words', () => {
  const savedEntries = [
    {
      id: 'dict_1',
      english: 'Serendipity',
      arabic: 'مصادفة سعيدة',
      cefrLevel: 'C1' as const,
      exampleEn: 'Pure serendipity.',
      exampleAr: 'صدفة سعيدة خالصة.',
      phonetic: '/ˌserənˈdɪpɪti/',
      partOfSpeech: 'Noun',
      topic: 'Daily Life',
      levelLabel: 'C1',
      transliteration: '',
    },
  ];
  const unknownWords = [
    {
      id: 'uw_1',
      word: 'lantern',
      arabicMeaning: 'فانوس',
      status: 'NEW' as const,
      savedAtMs: 1000,
      updatedAtMs: 1000,
      lookupsCount: 1,
      sourceSessionTitle: 'Library Postcard',
    },
    {
      id: 'uw_2',
      word: 'already_done',
      arabicMeaning: 'متقنة',
      status: 'MASTERED' as const,
      savedAtMs: 900,
      updatedAtMs: 900,
      lookupsCount: 2,
    },
  ];

  const savedDeck = buildSavedDictionaryDeck(savedEntries, 'en');
  assert.ok(savedDeck);
  assert.equal(savedDeck?.id, SAVED_WORDS_SRS_DECK_ID);
  assert.equal(savedDeck?.cards.length, 1);

  const unknownDeck = buildUnknownWordsSrsDeck(unknownWords, 'en');
  assert.ok(unknownDeck);
  assert.equal(unknownDeck?.id, UNKNOWN_WORDS_SRS_DECK_ID);
  assert.equal(unknownDeck?.cards.length, 1);
  assert.equal(unknownDeck?.cards[0].unknownWordId, 'uw_1');

  const smartQueue = buildUnifiedSrsQueue({
    decks: [],
    weeklyProgress: {},
    weekCurriculum: [],
    masteryMap: {},
    savedEntries,
    unknownWords,
    scope: SMART_DUE_QUEUE_ID,
    onlyDue: true,
  });
  assert.equal(smartQueue.length, 2);
  assert.deepEqual(
    smartQueue.map((c) => c.source).sort(),
    ['SAVED_WORDS', 'UNKNOWN_WORDS']
  );
});
