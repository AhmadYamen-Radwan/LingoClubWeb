import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChapterComprehensionQuestions,
  buildDictionaryQuizRound,
  buildSpeedMatchPairs,
  extractRoomCodeFromError,
  getWordOfTheDay,
  isPermissionDeniedError,
} from './studyChallenges';
import { AudiobookChapter, DictionaryEntry, FlashcardItem } from '../types';

const SAMPLE_CHAPTER: AudiobookChapter = {
  id: 'ch_test_1',
  chapterNumber: 1,
  title: 'Table by the Window',
  durationMin: 3,
  paragraphs: [
    {
      id: 'p1',
      english: 'Sara walks to a small café near her house and orders mint tea.',
      arabic: 'تمشي سارة إلى مقهى صغير بالقرب من منزلها وتطلب شاياً بالنعناع.',
      keyVocabulary: ['small café', 'orders'],
    },
    {
      id: 'p2',
      english: 'A friendly neighbor sits beside her with a bright red notebook.',
      arabic: 'يجلس جار ودود بجانبها ومعه دفتر ملاحظات أحمر لامع.',
      keyVocabulary: ['neighbor', 'notebook'],
    },
  ],
};

const OTHER_CHAPTER: AudiobookChapter = {
  id: 'ch_test_2',
  chapterNumber: 2,
  title: 'Evening Walk',
  durationMin: 2,
  paragraphs: [
    {
      id: 'p3',
      english: 'Omar returns the umbrella near the blue gate.',
      arabic: 'يعيد عمر المظلة بالقرب من البوابة الزرقاء.',
      keyVocabulary: ['umbrella', 'blue gate'],
    },
    {
      id: 'p4',
      english: 'They smile and promise to read another chapter.',
      arabic: 'يبتسمان ويعدان بقراءة فصل آخر.',
      keyVocabulary: ['smile', 'promise'],
    },
    {
      id: 'p5',
      english: 'The lantern glows gently over the quiet alley.',
      arabic: 'يتوهج الفانوس بلطف فوق الزقاق الهادئ.',
      keyVocabulary: ['lantern', 'quiet alley'],
    },
    {
      id: 'p6',
      english: 'Everyone waves goodbye before heading home.',
      arabic: 'يلوّح الجميع وداعاً قبل التوجه إلى المنزل.',
      keyVocabulary: ['goodbye', 'heading home'],
    },
  ],
};

const SAMPLE_DICT: DictionaryEntry[] = [
  { id: 'd1', english: 'resilient', arabic: 'مرن', cefrLevel: 'B1' },
  { id: 'd2', english: 'clarify', arabic: 'يوضح', cefrLevel: 'B1' },
  { id: 'd3', english: 'notebook', arabic: 'دفتر ملاحظات', cefrLevel: 'A1' },
  { id: 'd4', english: 'neighbor', arabic: 'جار', cefrLevel: 'A1' },
  { id: 'd5', english: 'lantern', arabic: 'فانوس', cefrLevel: 'B2' },
  { id: 'd6', english: 'journey', arabic: 'رحلة', cefrLevel: 'A2' },
];

describe('studyChallenges helpers', () => {
  it('builds up to 3 valid chapter comprehension questions with accurate correctIndex', () => {
    const qs = buildChapterComprehensionQuestions(SAMPLE_CHAPTER, [SAMPLE_CHAPTER, OTHER_CHAPTER], 'seed-1');
    assert.equal(qs.length, 3);
    for (const q of qs) {
      assert.equal(q.options.length, 4);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
      assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 4);
    }
    assert.equal(qs[0].kind, 'CLOZE');
    assert.match(qs[0].prompt, /_____/);
  });

  it('selects deterministic Word of the Day per dateKey and CEFR filter', () => {
    const w1 = getWordOfTheDay(SAMPLE_DICT, '2026-12-19', 'ALL');
    const w2 = getWordOfTheDay(SAMPLE_DICT, '2026-12-19', 'ALL');
    assert.deepEqual(w1, w2);
    const b1 = getWordOfTheDay(SAMPLE_DICT, '2026-12-19', 'B1');
    assert.ok(b1 && b1.cefrLevel === 'B1');
  });

  it('builds dictionary speed quiz rounds in both EN_AR and AR_EN directions', () => {
    const enAr = buildDictionaryQuizRound(SAMPLE_DICT, { direction: 'EN_AR', size: 5, seed: 'abc' });
    assert.equal(enAr.length, 5);
    enAr.forEach((q) => {
      assert.equal(q.promptDir, 'ltr');
      assert.equal(q.optionDir, 'rtl');
      assert.equal(q.options.length, 4);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
    });

    const arEn = buildDictionaryQuizRound(SAMPLE_DICT, { direction: 'AR_EN', size: 4, seed: 'xyz' });
    assert.equal(arEn.length, 4);
    arEn.forEach((q) => {
      assert.equal(q.promptDir, 'rtl');
      assert.equal(q.optionDir, 'ltr');
      assert.equal(q.options.length, 4);
    });
  });

  it('builds shuffled speed match pairs with two tiles per pairId', () => {
    const cards: FlashcardItem[] = [
      { term: 'resilient', translation: 'مرن' },
      { term: 'clarify', translation: 'يوضح' },
      { term: 'quiet', translation: 'هادئ' },
      { term: 'warm', translation: 'دافئ' },
    ];
    const board = buildSpeedMatchPairs(cards, 4, 'm1');
    assert.equal(board.pairCount, 4);
    assert.equal(board.tiles.length, 8);
    assert.equal(board.tiles.filter((t) => t.side === 'TERM').length, 4);
    assert.equal(board.tiles.filter((t) => t.side === 'MEANING').length, 4);
  });

  it('detects Firestore permission errors and extracts room PINs', () => {
    const jsonErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        authInfo: { userId: 'abc' },
        operationType: 'create',
        path: 'quiz_rooms/GYR46C',
      })
    );
    assert.equal(isPermissionDeniedError(jsonErr), true);
    assert.equal(extractRoomCodeFromError(jsonErr), 'GYR46C');
    assert.equal(isPermissionDeniedError(new Error('Network offline')), false);
    assert.equal(isPermissionDeniedError({ code: 'permission-denied' }), true);
  });
});
