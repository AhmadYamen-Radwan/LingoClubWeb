import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLessonPdfFilename,
  buildLessonReviewHtml,
  escapeHtml,
} from './lessonPdfExport';
import {
  MAX_LESSON_VOCAB,
  flattenLessonsVocab,
  mergeVocabIntoList,
  parseBulkVocabInput,
} from './chamberVocabs';
import type { TutorGamePack, TutorLesson, TutorPlaylistPreset, TutorQuiz, TutorRoleplay } from '../types/tutor';

const sampleLesson: TutorLesson = {
  id: 'lsn_1',
  chamberId: 'ch_1',
  authorUid: 'tutor_1',
  title: 'Ordering Coffee <script>alert(1)</script>',
  summary: 'Polite café requests & common responses.',
  bodyEn: 'Use "Could I have..." to sound polite.',
  bodyAr: 'استخدم عبارة "Could I have" للطلب بلطف.',
  vocab: [
    { term: 'espresso', meaningAr: 'إسبريسو', example: 'One double espresso, please.' },
    { term: 'receipt', meaningAr: 'إيصال', example: 'May I have the receipt?' },
  ],
  resourceUrl: 'javascript:alert(99)',
  boardSnapshotJson: '',
  status: 'PUBLISHED',
  orderIndex: 0,
};

const sampleQuiz: TutorQuiz = {
  id: 'qz_1',
  chamberId: 'ch_1',
  authorUid: 'tutor_1',
  title: 'Café Check',
  topic: 'Travel',
  cefrLevel: 'A2',
  language: 'EN',
  dueDateKey: '2027-02-01',
  maxAttempts: 2,
  linkedLessonId: 'lsn_1',
  status: 'PUBLISHED',
  questions: [
    {
      prompt: 'Which is polite?',
      options: ['Give me coffee', 'Could I have a coffee, please?'],
      correctIndex: 1,
      tip: 'Use modal verbs like could or would.',
      acceptedAnswers: ['Could I have a coffee, please?'],
    },
  ],
};

const sampleGame: TutorGamePack = {
  id: 'gm_1',
  chamberId: 'ch_1',
  authorUid: 'tutor_1',
  title: 'Café Match',
  gameKind: 'VOCAB_MATCH',
  language: 'BILINGUAL',
  linkedLessonId: 'lsn_1',
  pairs: [{ term: 'espresso', clue: 'Strong coffee shot' }],
  timeLimitSec: 60,
  status: 'PUBLISHED',
};

const sampleRoleplay: TutorRoleplay = {
  id: 'rp_1',
  chamberId: 'ch_1',
  authorUid: 'tutor_1',
  title: 'At the Counter',
  goal: 'Order a drink politely.',
  language: 'BILINGUAL',
  roles: [{ id: 'barista', name: 'Barista' }, { id: 'guest', name: 'Guest' }],
  lines: [{ roleId: 'barista', text: 'What can I get for you?' }],
  plotTwists: [],
  status: 'PUBLISHED',
};

const samplePreset: TutorPlaylistPreset = {
  id: 'pl_1',
  chamberId: 'ch_1',
  authorUid: 'tutor_1',
  title: 'Café Deck',
  linkedLessonId: 'lsn_1',
  createdAtMs: 1,
  updatedAtMs: 1,
  items: [
    {
      id: 'it_1',
      kind: 'SLIDES',
      title: 'Warm-up Slide',
      visibleToStudents: true,
      order: 0,
      createdByUid: 'tutor_1',
      createdAtMs: 1,
      updatedAtMs: 1,
      slides: [
        {
          title: 'Key Phrase',
          body: 'Could I have...',
          notes: 'SECRET_TUTOR_NOTE',
        },
      ],
      attachments: [
        { label: 'Safe PDF', url: 'https://example.com/menu.pdf', type: 'PDF' },
        { label: 'Bad JS', url: 'javascript:alert(2)', type: 'LINK' },
      ],
    },
    {
      id: 'it_hidden',
      kind: 'NOTE',
      title: 'HIDDEN_TUTOR_ONLY_ITEM',
      body: 'Do not leak to students.',
      visibleToStudents: false,
      order: 1,
      createdByUid: 'tutor_1',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  ],
};

test('escapeHtml escapes angle brackets, quotes, and ampersands', () => {
  assert.equal(
    escapeHtml(`<img src="x" onerror='alert(1)'>&`),
    '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt;&amp;',
  );
});

test('buildLessonPdfFilename produces a clean slug', () => {
  assert.equal(buildLessonPdfFilename('Lesson 1: Café / Coffee!'), 'lesson-1-café-coffee-review');
  assert.equal(buildLessonPdfFilename(''), 'lesson-review');
});

test('buildLessonReviewHtml escapes XSS, strips unsafe URLs, and hides answers for students', () => {
  const html = buildLessonReviewHtml({
    chamberTitle: 'Morning English',
    lesson: sampleLesson,
    quizzes: [sampleQuiz],
    games: [sampleGame],
    roleplays: [sampleRoleplay],
    presets: [samplePreset],
    isArabic: false,
    includeAnswers: false,
    generatedAt: new Date('2027-01-02T00:00:00Z'),
  });

  // Escaped title & no script tags
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('javascript:alert('));

  // Core lesson content & materials present
  assert.ok(html.includes('Morning English'));
  assert.ok(html.includes('espresso'));
  assert.ok(html.includes('إسبريسو'));
  assert.ok(html.includes('Café Check'));
  assert.ok(html.includes('Café Match'));
  assert.ok(html.includes('At the Counter'));
  assert.ok(html.includes('https://example.com/menu.pdf'));

  // Tutor-only content strictly hidden from students
  assert.ok(!html.includes('class="opt-correct"'));
  assert.ok(!html.includes('class="ans-tag"'));
  assert.ok(!html.includes('SECRET_TUTOR_NOTE'));
  assert.ok(!html.includes('HIDDEN_TUTOR_ONLY_ITEM'));
  assert.ok(!html.includes('Use modal verbs like could or would.'));
});

test('buildLessonReviewHtml includes answer keys and speaker notes for tutors', () => {
  const html = buildLessonReviewHtml({
    chamberTitle: 'Morning English',
    lesson: sampleLesson,
    quizzes: [sampleQuiz],
    presets: [samplePreset],
    isArabic: true,
    includeAnswers: true,
    generatedAt: new Date('2027-01-02T00:00:00Z'),
  });

  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes('class="opt-correct"'));
  assert.ok(html.includes('class="ans-tag"'));
  assert.ok(html.includes('SECRET_TUTOR_NOTE'));
  assert.ok(html.includes('HIDDEN_TUTOR_ONLY_ITEM'));
  assert.ok(html.includes('Use modal verbs like could or would.'));
});

test('parseBulkVocabInput parses pipe, tab, and dash delimited lines', () => {
  const parsed = parseBulkVocabInput([
    'serendipity | صدفة سعيدة | Pure serendipity!',
    'resilient\tمرن\tShe stayed resilient.',
    'vivid - واضح',
    '   ',
  ].join('\n'));

  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed[0], { term: 'serendipity', meaningAr: 'صدفة سعيدة', example: 'Pure serendipity!' });
  assert.deepEqual(parsed[1], { term: 'resilient', meaningAr: 'مرن', example: 'She stayed resilient.' });
  assert.deepEqual(parsed[2], { term: 'vivid', meaningAr: 'واضح', example: '' });
});

test('mergeVocabIntoList deduplicates case-insensitively and caps at MAX_LESSON_VOCAB', () => {
  const existing = Array.from({ length: MAX_LESSON_VOCAB - 1 }, (_, i) => ({
    term: `word_${i}`,
    meaningAr: `معنى ${i}`,
  }));
  const result = mergeVocabIntoList(existing, [
    { term: 'WORD_0', meaningAr: 'dup' },
    { term: 'final_word', meaningAr: 'الأخيرة' },
    { term: 'overflow_word', meaningAr: 'زيادة' },
  ]);

  assert.equal(result.merged.length, MAX_LESSON_VOCAB);
  assert.equal(result.addedCount, 1);
  assert.equal(result.skippedDuplicates, 1);
  assert.equal(result.skippedOverflow, 1);
});

test('flattenLessonsVocab returns rows tied to their owning lessons', () => {
  const rows = flattenLessonsVocab([sampleLesson]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].lessonId, 'lsn_1');
  assert.equal(rows[0].vocabIndex, 0);
  assert.equal(rows[0].item.term, 'espresso');
});
