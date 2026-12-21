import assert from 'node:assert/strict';
import test from 'node:test';
import { DictionaryEntry } from '../types';
import {
  buildCategoryFlashcardDeck,
  buildSynonymsIndex,
  DICTIONARY_LEVEL_FILTERS,
  entryMatchesLevel,
  getContextualExample,
  getEntryDisplayLevel,
  getRelatedSynonyms,
} from './dictionaryStudyHelpers';
import { buildDictionaryQuizRound, getWordOfTheDay } from './studyChallenges';

const SAMPLE_ENTRIES: DictionaryEntry[] = [
  {
    id: 'w1',
    english: 'Happy',
    arabic: 'سعيد، مبتهج',
    cefrLevel: 'A1',
    levelLabel: 'A1',
    category: 'people-society',
    phonetic: '/ˈhæpi/',
  },
  {
    id: 'w2',
    english: 'Joyful',
    arabic: 'مبتهج، سعيد',
    cefrLevel: 'B2',
    levelLabel: 'C1',
    category: 'people-society',
    phonetic: '/ˈdʒɔɪfəl/',
  },
  {
    id: 'w3',
    english: 'Cheerful',
    arabic: 'مرح، سعيد',
    cefrLevel: 'B2',
    levelLabel: 'C2',
    category: 'people-society',
    phonetic: '/ˈtʃɪrfəl/',
  },
  {
    id: 'w4',
    english: 'Happys',
    arabic: 'سعيد',
    cefrLevel: 'A1',
    levelLabel: 'A1',
    category: 'people-society',
    phonetic: '/ˈhæpis/',
  },
  {
    id: 'w5',
    english: 'Parsley',
    arabic: 'البقدونس',
    cefrLevel: 'A1',
    levelLabel: 'A1',
    category: 'food-drink',
    phonetic: '/ˈpɑrsəli/',
    exampleEn: 'Chop the fresh parsley before serving.',
    exampleAr: 'افرم البقدونس الطازج قبل التقديم.',
  },
  {
    id: 'w6',
    english: 'Ambiguous',
    arabic: 'غامض، مبهم',
    cefrLevel: 'B2',
    levelLabel: 'C1',
    category: 'education',
    phonetic: '/æmˈbɪɡjuəs/',
  },
  {
    id: 'w7',
    english: 'Eloquent',
    arabic: 'فصيح، بليغ',
    cefrLevel: 'B2',
    levelLabel: 'C1',
    category: 'education',
    phonetic: '/ˈɛləkwənt/',
  },
  {
    id: 'w8',
    english: 'Ubiquitous',
    arabic: 'منتشر في كل مكان',
    cefrLevel: 'B2',
    levelLabel: 'C2',
    category: 'science-tech',
    phonetic: '/juˈbɪkwɪtəs/',
  },
  {
    id: 'w9',
    english: 'Resilient',
    arabic: 'مرن، قادر على التكيف',
    cefrLevel: 'B2',
    levelLabel: 'C1',
    category: 'people-society',
    phonetic: '/rɪˈzɪljənt/',
  },
  {
    id: 'w10',
    english: 'Pragmatic',
    arabic: 'عملي، واقعي',
    cefrLevel: 'B2',
    levelLabel: 'C1',
    category: 'work-business',
    phonetic: '/præɡˈmætɪk/',
  },
];

test('DICTIONARY_LEVEL_FILTERS splits C1 and C2 explicitly', () => {
  assert.deepEqual(DICTIONARY_LEVEL_FILTERS, ['ALL', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
  assert.equal(getEntryDisplayLevel(SAMPLE_ENTRIES[1]), 'C1');
  assert.equal(getEntryDisplayLevel(SAMPLE_ENTRIES[2]), 'C2');
  assert.equal(entryMatchesLevel(SAMPLE_ENTRIES[1], 'C1'), true);
  assert.equal(entryMatchesLevel(SAMPLE_ENTRIES[1], 'C2'), false);
  assert.equal(entryMatchesLevel(SAMPLE_ENTRIES[1], 'B2'), false);
  assert.equal(entryMatchesLevel(SAMPLE_ENTRIES[1], 'ALL'), true);
});

test('getWordOfTheDay and buildDictionaryQuizRound honor C1/C2 levelLabel and categoryFilter', () => {
  const c2Wotd = getWordOfTheDay(SAMPLE_ENTRIES, '2026-12-21', 'C2');
  assert.ok(c2Wotd);
  assert.equal(getEntryDisplayLevel(c2Wotd!), 'C2');

  const c1Quiz = buildDictionaryQuizRound(SAMPLE_ENTRIES, {
    cefrFilter: 'C1',
    direction: 'EN_AR',
    size: 4,
    seed: 'c1_test',
  });
  assert.equal(c1Quiz.length, 4);
  for (const q of c1Quiz) {
    assert.equal(q.cefrLevel, 'C1');
    assert.equal(q.options.length, 4);
  }

  const catQuiz = buildDictionaryQuizRound(SAMPLE_ENTRIES, {
    categoryFilter: 'people-society',
    direction: 'AR_EN',
    size: 3,
    seed: 'cat_test',
  });
  assert.equal(catQuiz.length, 3);
  const societyWords = new Set(['Happy', 'Joyful', 'Cheerful', 'Happys', 'Resilient']);
  for (const q of catQuiz) {
    assert.equal(societyWords.has(q.audioWord), true);
  }
});

test('buildSynonymsIndex and getRelatedSynonyms deduplicate and exclude self/plural', () => {
  const index = buildSynonymsIndex(SAMPLE_ENTRIES);
  const syns = getRelatedSynonyms(SAMPLE_ENTRIES[0], index, 4);
  const words = syns.map((s) => s.english);
  assert.equal(words.includes('Happy'), false);
  assert.equal(words.includes('Happys'), false);
  assert.equal(words.includes('Joyful'), true);
  assert.equal(words.includes('Cheerful'), true);
});

test('getContextualExample returns curated examples when present and contextual fallback otherwise', () => {
  const curated = getContextualExample(SAMPLE_ENTRIES[4]);
  assert.equal(curated.isCurated, true);
  assert.equal(curated.en, 'Chop the fresh parsley before serving.');
  assert.equal(curated.ar, 'افرم البقدونس الطازج قبل التقديم.');

  const fallback = getContextualExample(SAMPLE_ENTRIES[5]);
  assert.equal(fallback.isCurated, false);
  assert.equal(fallback.en.toLowerCase().includes('ambiguous'), true);
  assert.equal(fallback.ar.includes('غامض'), true);

  const gerund = getContextualExample({
    id: 'w_ing',
    english: 'Necessitating',
    arabic: 'يستلزم',
    cefrLevel: 'B2',
    levelLabel: 'C1',
    category: 'education',
  });
  assert.equal(gerund.en.toLowerCase().includes('key necessitating'), false);
  assert.equal(gerund.en.toLowerCase().includes('necessitating'), true);
});

test('buildCategoryFlashcardDeck creates deck with US IPA and examples for active filter', () => {
  const deck = buildCategoryFlashcardDeck(SAMPLE_ENTRIES, {
    levelFilter: 'C1',
    categoryFilter: 'education',
    size: 10,
    isArabic: false,
  });
  assert.equal(deck.cards.length, 2);
  assert.equal(deck.title, 'Education & Study (C1)');
  assert.equal(deck.cefrLevel, 'B2');
  assert.equal(deck.cards[0].phonetic?.startsWith('US /'), true);
  assert.ok(deck.cards[0].exampleSentence);
});
