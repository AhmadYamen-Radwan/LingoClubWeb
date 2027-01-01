import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnknownWordsFlashcardDeck,
  buildUnknownWordsQuizRound,
  getNextStatusAfterQuizResult,
  getUnknownWordsReadyCount,
} from './unknownWordsStudy';
import type { UnknownWordEntry } from '../types/tutor';

const SAMPLE_WORDS: UnknownWordEntry[] = [
  {
    id: 'resilient',
    word: 'resilient',
    arabic: 'مرن',
    phonetic: '/rɪˈzɪljənt/',
    partOfSpeech: 'adj',
    levelLabel: 'B2',
    contextSnippet: 'She stayed resilient during the interview.',
    sourceSessionTitle: 'Career Talk',
    status: 'UNKNOWN',
    savedAtMs: 100,
    updatedAtMs: 100,
  },
  {
    id: 'commute',
    word: 'commute',
    arabic: 'يتنقل يومياً',
    phonetic: '/kəˈmjuːt/',
    partOfSpeech: 'verb',
    levelLabel: 'B2',
    contextSnippet: 'I commute by train every morning.',
    sourceSessionTitle: 'Daily Life',
    status: 'LEARNING',
    savedAtMs: 200,
    updatedAtMs: 200,
  },
  {
    id: 'reliable',
    word: 'reliable',
    arabic: 'موثوق',
    phonetic: '/rɪˈlaɪəbl/',
    partOfSpeech: 'adj',
    levelLabel: 'B1',
    status: 'MASTERED',
    savedAtMs: 300,
    updatedAtMs: 300,
  },
  {
    id: 'luggage',
    word: 'luggage',
    arabic: 'أمتعة',
    phonetic: '/ˈlʌɡɪdʒ/',
    partOfSpeech: 'noun',
    levelLabel: 'B1',
    status: 'UNKNOWN',
    savedAtMs: 400,
    updatedAtMs: 400,
  },
  {
    id: 'boarding',
    word: 'boarding',
    arabic: 'صعود الطائرة',
    phonetic: '/ˈbɔːrdɪŋ/',
    partOfSpeech: 'noun',
    levelLabel: 'B1',
    status: 'UNKNOWN',
    savedAtMs: 500,
    updatedAtMs: 500,
  },
];

test('getUnknownWordsReadyCount excludes mastered entries', () => {
  assert.equal(getUnknownWordsReadyCount(SAMPLE_WORDS), 4);
  assert.equal(
    getUnknownWordsReadyCount([{ ...SAMPLE_WORDS[2] }]),
    0,
  );
});

test('getNextStatusAfterQuizResult promotes on correct and regresses safely on miss', () => {
  assert.equal(getNextStatusAfterQuizResult('UNKNOWN', true), 'LEARNING');
  assert.equal(getNextStatusAfterQuizResult('LEARNING', true), 'MASTERED');
  assert.equal(getNextStatusAfterQuizResult('MASTERED', true), 'MASTERED');
  assert.equal(getNextStatusAfterQuizResult('MASTERED', false), 'LEARNING');
  assert.equal(getNextStatusAfterQuizResult('LEARNING', false), 'UNKNOWN');
  assert.equal(getNextStatusAfterQuizResult('UNKNOWN', false), 'UNKNOWN');
});

test('buildUnknownWordsFlashcardDeck skips mastered by default and preserves IPA/context', () => {
  const deck = buildUnknownWordsFlashcardDeck(SAMPLE_WORDS, {
    includeMastered: false,
    maxCards: 10,
    isArabic: false,
  });
  assert.equal(deck.cards.length, 4);
  assert.equal(deck.cefrLevel, 'B2'); // tie broken by first seen B2
  const resilient = deck.cards.find((c) => c.term === 'resilient');
  assert.ok(resilient);
  assert.equal(resilient.translation, 'مرن');
  assert.equal(resilient.phonetic, '/rɪˈzɪljənt/');
  assert.equal(resilient.exampleSentence, 'She stayed resilient during the interview.');
  assert.equal(resilient.teachingTip, 'From session: Career Talk');

  const withMastered = buildUnknownWordsFlashcardDeck(SAMPLE_WORDS, {
    includeMastered: true,
    maxCards: 10,
    isArabic: true,
  });
  assert.equal(withMastered.cards.length, 5);
  assert.match(withMastered.title, /كلماتي غير المعروفة/);
});

test('buildUnknownWordsQuizRound builds deterministic EN_AR and AR_EN questions with unique options', () => {
  const enAr = buildUnknownWordsQuizRound(SAMPLE_WORDS, {
    direction: 'EN_AR',
    size: 4,
    seed: 'seed-123',
  });
  assert.equal(enAr.length, 4);
  for (const q of enAr) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options).size, 4);
    const source = SAMPLE_WORDS.find((w) => w.id === q.wordId);
    assert.ok(source);
    assert.equal(q.prompt, source.word);
    assert.equal(q.options[q.correctIndex], source.arabic);
  }

  const arEn = buildUnknownWordsQuizRound(SAMPLE_WORDS, {
    direction: 'AR_EN',
    size: 3,
    seed: 'seed-456',
  });
  assert.equal(arEn.length, 3);
  for (const q of arEn) {
    const source = SAMPLE_WORDS.find((w) => w.id === q.wordId);
    assert.ok(source);
    assert.equal(q.prompt, source.arabic);
    assert.equal(q.options[q.correctIndex], source.word);
  }
});

test('buildUnknownWordsQuizRound tops up distractors from fallback pool when student has few words', () => {
  const tiny = SAMPLE_WORDS.slice(0, 2);
  const round = buildUnknownWordsQuizRound(tiny, {
    direction: 'EN_AR',
    size: 2,
    seed: 'tiny-seed',
    fallbackDistractors: [
      { id: 'fb_1', word: 'window', arabic: 'نافذة' },
      { id: 'fb_2', word: 'garden', arabic: 'حديقة' },
      { id: 'fb_3', word: 'coffee', arabic: 'قهوة' },
    ],
  });
  assert.equal(round.length, 2);
  for (const q of round) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options).size, 4);
  }
});
