import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClassroomPlaylistItem } from '../types/tutor';
import {
  sanitizeMediaUrl,
  sanitizePlaylistAttachments,
  sanitizePlaylistSlides,
} from './classroomPlaylist';
import {
  MAX_PACK_FILE_BYTES,
  TUTOR_PACK_EXTENSION,
  TUTOR_PACK_FORMAT,
  TUTOR_PACK_VERSION,
  buildStarterLessonTemplateJson,
  buildStarterPlaylistTemplateJson,
  buildStarterQuizTemplateJson,
  buildTutorPackFilename,
  formatPackSizeBytes,
  parseTutorPack,
  sanitizeLessonForPack,
  serializeLessonPack,
  serializePlaylistPack,
  serializeQuizPack,
  serializeSessionBundlePack,
  validateTutorPackJson,
} from './tutorPackFormat';

test('sanitizeMediaUrl allows https/http/relative paths and blocks unsafe schemes', () => {
  assert.equal(sanitizeMediaUrl('https://example.com/pic.png'), 'https://example.com/pic.png');
  assert.equal(sanitizeMediaUrl('http://example.com/audio.mp3'), 'http://example.com/audio.mp3');
  assert.equal(sanitizeMediaUrl('/assets/slide1.png'), '/assets/slide1.png');
  assert.equal(sanitizeMediaUrl('//evil.example/x.png'), '');
  assert.equal(sanitizeMediaUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeMediaUrl('data:text/html,<script>alert(1)</script>'), '');
});

test('sanitizePlaylistAttachments and sanitizePlaylistSlides preserve valid data and drop unsafe links', () => {
  const atts = sanitizePlaylistAttachments([
    { label: 'Deck', url: 'https://docs.google.com/presentation/1', type: 'SLIDES' },
    { label: 'Bad', url: 'javascript:alert(1)', type: 'LINK' },
    { label: 'PDF Handout', url: 'https://example.com/file.pdf', type: 'pdf' },
  ]);
  assert.equal(atts.length, 2);
  assert.equal(atts[0].type, 'SLIDES');
  assert.equal(atts[1].type, 'PDF');

  const slides = sanitizePlaylistSlides([
    {
      title: 'Slide 1',
      bullets: ['Point A', '  ', 'Point B'],
      imageUrl: 'https://example.com/hero.png',
      notes: 'Tutor hint',
      layout: 'vocab_card',
      accent: 'mint',
    },
    {
      title: '',
      body: '   ',
    },
  ]);
  assert.equal(slides.length, 1);
  assert.equal(slides[0].layout, 'VOCAB_CARD');
  assert.equal(slides[0].accent, 'MINT');
  assert.equal(slides[0].bullets?.length, 2);
  assert.equal(slides[0].notes, 'Tutor hint');
});

test('serializeLessonPack and parseTutorPack round-trip lessons cleanly', () => {
  const json = serializeLessonPack(
    [
      {
        title: 'Cafe Ordering Basics',
        summary: 'Polite phrases at a coffee shop.',
        bodyEn: 'May I have a latte, please?',
        bodyAr: 'هل يمكنني الحصول على لاتيه من فضلك؟',
        vocab: [
          { term: 'latte', meaningAr: 'قهوة بالحليب', example: 'One iced latte please.' },
          { term: '', meaningAr: 'should be dropped' },
        ],
        resourceUrl: 'https://example.com/menu',
        status: 'PUBLISHED',
      },
    ],
    'Week 1 Lessons',
  );

  const parsed = parseTutorPack(json);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.pack.kind, 'LESSON');
  assert.equal(parsed.pack.title, 'Week 1 Lessons');
  assert.equal(parsed.pack.lessons.length, 1);
  assert.equal(parsed.pack.lessons[0].title, 'Cafe Ordering Basics');
  assert.equal(parsed.pack.lessons[0].status, 'PUBLISHED');
  assert.equal(parsed.pack.lessons[0].vocab.length, 1);
  assert.equal(parsed.pack.lessons[0].resourceUrl, 'https://example.com/menu');
});

test('serializePlaylistPack and parseTutorPack preserve slides, images, attachments, and regenerate IDs', () => {
  const now = 1_700_000_000_000;
  const items: ClassroomPlaylistItem[] = [
    {
      id: 'item_slides',
      kind: 'SLIDES',
      title: 'Airport Deck',
      imageUrl: 'https://example.com/cover.jpg',
      mediaCaption: 'Check-in counter',
      slides: [
        {
          title: 'Welcome',
          bullets: ['Boarding pass', 'Passport'],
          notes: 'Ask students to repeat',
          layout: 'SPOTLIGHT',
          accent: 'INDIGO',
        },
      ],
      attachments: [
        { label: 'PDF Notes', url: 'https://example.com/notes.pdf', type: 'PDF' },
      ],
      visibleToStudents: true,
      order: 0,
      createdByUid: 'old_uid',
      createdAtMs: now,
      updatedAtMs: now,
    },
    {
      id: 'item_b',
      kind: 'SPEAKING',
      title: 'Student Turn',
      speakingAccess: 'APPROVED_ONLY',
      visibleToStudents: false,
      order: 1,
      createdByUid: 'old_uid',
      createdAtMs: now,
      updatedAtMs: now,
    },
  ];

  const json = serializePlaylistPack(items, 'Friday Speaking');
  const parsed = parseTutorPack(json, { regeneratePlaylistIds: true, authorUid: 'new_tutor' });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.pack.kind, 'PLAYLIST');
  assert.equal(parsed.pack.playlistItems.length, 2);
  assert.notEqual(parsed.pack.playlistItems[0].id, 'item_slides');
  assert.equal(parsed.pack.playlistItems[0].kind, 'SLIDES');
  assert.equal(parsed.pack.playlistItems[0].imageUrl, 'https://example.com/cover.jpg');
  assert.equal(parsed.pack.playlistItems[0].slides?.length, 1);
  assert.equal(parsed.pack.playlistItems[0].attachments?.length, 1);
  assert.equal(parsed.pack.playlistItems[1].visibleToStudents, false);
  assert.equal(parsed.pack.playlistItems[0].createdByUid, 'new_tutor');
});

test('serializeQuizPack and parseTutorPack support all 5 quiz question types and multi-select limits', () => {
  const json = serializeQuizPack(
    [
      {
        title: 'Mixed Quiz',
        topic: 'Travel',
        cefrLevel: 'B1',
        language: 'EN',
        dueDateKey: '2027-02-01',
        maxAttempts: 2,
        linkedLessonId: '',
        status: 'DRAFT',
        questions: [
          {
            type: 'SLIDE',
            prompt: 'Key Phrase',
            slideSubtitle: 'Before we start',
            slideLayout: 'QUOTE',
            slideAccent: 'AMBER',
            bullets: ['Could I have a window seat?'],
            options: [],
            correctIndex: 0,
          },
          {
            type: 'MULTIPLE_CHOICE',
            prompt: 'Pick 2 documents',
            options: ['Passport', 'Visa', 'Pencil', 'Hat'],
            correctIndex: 0,
            correctIndices: [0, 1],
            maxSelections: 2,
          },
          {
            type: 'TRUE_FALSE',
            prompt: 'Luggage goes in your pocket.',
            options: [],
            correctIndex: 1,
          },
          {
            type: 'TYPE_ANSWER',
            prompt: 'Synonym for luggage:',
            options: ['baggage'],
            acceptedAnswers: ['baggage', 'bags'],
            correctIndex: 0,
          },
          {
            type: 'POLL',
            prompt: 'Favorite destination?',
            options: ['Tokyo', 'Cairo', 'London'],
            maxSelections: 1,
            correctIndex: 0,
          },
        ],
      },
    ],
    'Unit Quiz Pack',
  );

  const parsed = parseTutorPack(json);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.pack.kind, 'QUIZ');
  assert.equal(parsed.pack.quizzes.length, 1);
  const qs = parsed.pack.quizzes[0].questions;
  assert.equal(qs.length, 5);
  assert.equal(qs[0].type, 'SLIDE');
  assert.equal(qs[1].maxSelections, 2);
  assert.deepEqual(qs[1].correctIndices, [0, 1]);
  assert.deepEqual(qs[2].options, ['True', 'False']);
  assert.equal(qs[3].type, 'TYPE_ANSWER');
  assert.equal(qs[4].type, 'POLL');
});

test('serializeSessionBundlePack round-trips lessons, quizzes, playlist items, and $schema', () => {
  const now = Date.now();
  const json = serializeSessionBundlePack({
    title: 'Complete Travel Unit',
    includeSchemaRef: true,
    lessons: [
      {
        title: 'Boarding the Plane',
        summary: 'Short summary',
        bodyEn: 'English body',
        bodyAr: 'نص عربي',
        vocab: [{ term: 'gate', meaningAr: 'بوابة' }],
        resourceUrl: '',
        status: 'DRAFT',
      },
    ],
    quizzes: [
      {
        title: 'Quick Check',
        topic: 'Travel',
        cefrLevel: 'A2',
        language: 'EN',
        dueDateKey: '',
        maxAttempts: 3,
        linkedLessonId: '',
        status: 'DRAFT',
        questions: [
          {
            type: 'TRUE_FALSE',
            prompt: 'Gate means departure door.',
            options: ['True', 'False'],
            correctIndex: 0,
          },
        ],
      },
    ],
    playlistItems: [
      {
        id: 'pl_1',
        kind: 'MEDIA',
        title: 'Airport Map',
        imageUrl: 'https://example.com/map.png',
        visibleToStudents: true,
        order: 0,
        createdByUid: 'tutor_1',
        createdAtMs: now,
        updatedAtMs: now,
      },
    ],
  });

  const parsed = parseTutorPack(json);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.pack.kind, 'BUNDLE');
  assert.equal(parsed.pack.lessons.length, 1);
  assert.equal(parsed.pack.quizzes.length, 1);
  assert.equal(parsed.pack.playlistItems.length, 1);
});

test('starter lesson, quiz, and playlist templates parse cleanly without warnings', () => {
  const lessonRes = parseTutorPack(buildStarterLessonTemplateJson());
  assert.equal(lessonRes.ok, true);
  if (lessonRes.ok) {
    assert.equal(lessonRes.warnings.length, 0);
    assert.equal(lessonRes.pack.kind, 'LESSON');
    assert.equal(lessonRes.pack.lessons.length, 1);
  }

  const quizRes = parseTutorPack(buildStarterQuizTemplateJson());
  assert.equal(quizRes.ok, true);
  if (quizRes.ok) {
    assert.equal(quizRes.warnings.length, 0);
    assert.equal(quizRes.pack.kind, 'QUIZ');
    assert.equal(quizRes.pack.quizzes[0].questions.length, 5);
  }

  const playlistRes = parseTutorPack(buildStarterPlaylistTemplateJson(), {
    regeneratePlaylistIds: true,
  });
  assert.equal(playlistRes.ok, true);
  if (playlistRes.ok) {
    assert.equal(playlistRes.warnings.length, 0);
    assert.equal(playlistRes.pack.kind, 'PLAYLIST');
    assert.equal(playlistRes.pack.playlistItems.length, 4);
    assert.equal(playlistRes.pack.playlistItems[0].slides?.length, 2);
    assert.equal(playlistRes.pack.playlistItems[0].attachments?.length, 2);
  }
});

test('parseTutorPack rejects empty, malformed, wrong format, wrong version, empty content, and oversized packs', () => {
  assert.equal(parseTutorPack('   ').ok, false);
  assert.equal(parseTutorPack('{bad json').ok, false);
  assert.equal(parseTutorPack('[]').ok, false);
  assert.equal(
    parseTutorPack(JSON.stringify({ format: 'other-format', version: TUTOR_PACK_VERSION })).ok,
    false,
  );
  assert.equal(
    parseTutorPack(JSON.stringify({ format: TUTOR_PACK_FORMAT, version: 99 })).ok,
    false,
  );
  assert.equal(
    parseTutorPack(
      JSON.stringify({
        format: TUTOR_PACK_FORMAT,
        version: TUTOR_PACK_VERSION,
        kind: 'LESSON',
        lessons: [],
      }),
    ).ok,
    false,
  );

  const oversized = 'x'.repeat(MAX_PACK_FILE_BYTES + 10);
  assert.equal(parseTutorPack(oversized).ok, false);
});

test('sanitizeLessonForPack strips unsafe URLs and caps vocab list', () => {
  const manyVocab = Array.from({ length: 80 }, (_, idx) => ({
    term: `word_${idx}`,
    meaningAr: `معنى ${idx}`,
  }));
  const clean = sanitizeLessonForPack({
    title: '  Safety Check  ',
    resourceUrl: 'javascript:alert(1)',
    vocab: manyVocab,
    status: 'UNKNOWN',
  });
  assert.ok(clean);
  assert.equal(clean.title, 'Safety Check');
  assert.equal(clean.resourceUrl, '');
  assert.equal(clean.vocab.length, 60);
  assert.equal(clean.status, 'DRAFT');
  assert.equal(sanitizeLessonForPack({ title: '   ' }), null);
});

test('buildTutorPackFilename and formatPackSizeBytes produce readable outputs', () => {
  assert.equal(
    buildTutorPackFilename('Unit 3: Travel!', 'LESSON'),
    `unit-3-travel${TUTOR_PACK_EXTENSION}`,
  );
  assert.equal(
    buildTutorPackFilename('   ', 'QUIZ'),
    `quizzes${TUTOR_PACK_EXTENSION}`,
  );
  assert.equal(
    buildTutorPackFilename('   ', 'PLAYLIST'),
    `session-playlist${TUTOR_PACK_EXTENSION}`,
  );
  assert.equal(formatPackSizeBytes(512), '512 B');
  assert.equal(formatPackSizeBytes(2048), '2.0 KB');
  assert.equal(formatPackSizeBytes(1_572_864), '1.50 MB');
});

test('validateTutorPackJson returns structured checklist, counts, and warnings', () => {
  const bundle = JSON.stringify({
    format: TUTOR_PACK_FORMAT,
    version: TUTOR_PACK_VERSION,
    kind: 'BUNDLE',
    title: 'Validation Demo',
    lessons: [
      {
        title: 'Lesson 1',
        vocab: [{ term: 'ticket', meaningAr: 'تذكرة' }],
        resourceUrl: 'javascript:alert(1)',
        status: 'DRAFT',
      },
    ],
    quizzes: [
      {
        title: 'Quiz 1',
        questions: [
          { type: 'SLIDE', prompt: 'Slide Intro', options: [] },
          { type: 'TRUE_FALSE', prompt: 'Sky is blue', options: ['True', 'False'], correctIndex: 0 },
        ],
      },
    ],
    playlistItems: [
      {
        id: 'p1',
        kind: 'SLIDES',
        title: 'Deck 1',
        imageUrl: 'javascript:void(0)',
        slides: [{ title: 'Welcome' }],
        attachments: [{ label: 'Bad', url: 'ftp://example.com/a', type: 'FILE' }],
      },
    ],
  });

  const report = validateTutorPackJson(bundle, { expectedBucket: 'BUNDLE' });
  assert.equal(report.valid, true);
  assert.equal(report.errors.length, 0);
  assert.ok(report.checks.every((c) => c.ok));
  assert.equal(report.counts.lessons, 1);
  assert.equal(report.counts.vocab, 1);
  assert.equal(report.counts.quizzes, 1);
  assert.equal(report.counts.questions, 2);
  assert.equal(report.counts.playlistItems, 1);
  assert.equal(report.counts.slides, 2);
  assert.ok(report.warnings.some((w) => w.includes('resourceUrl')));
  assert.ok(report.warnings.some((w) => w.includes('imageUrl')));
  assert.ok(report.warnings.some((w) => w.includes('attachment')));
});

test('validateTutorPackJson reports syntax errors, wrong format/version, and mismatched bucket', () => {
  const badSyntax = validateTutorPackJson('{\n  "format": "lingoclub-pack",\n  bad\n}');
  assert.equal(badSyntax.valid, false);
  assert.equal(badSyntax.checks.find((c) => c.key === 'syntax')?.ok, false);
  assert.ok(badSyntax.errors[0].includes('Invalid JSON syntax'));

  const wrongMeta = validateTutorPackJson(JSON.stringify({ format: 'wrong', version: 2 }));
  assert.equal(wrongMeta.valid, false);
  assert.equal(wrongMeta.checks.find((c) => c.key === 'format')?.ok, false);
  assert.equal(wrongMeta.checks.find((c) => c.key === 'version')?.ok, false);
  assert.equal(wrongMeta.errors.length, 2);

  const lessonOnly = buildStarterLessonTemplateJson();
  const wrongBucket = validateTutorPackJson(lessonOnly, { expectedBucket: 'QUIZZES' });
  assert.equal(wrongBucket.valid, false);
  assert.equal(wrongBucket.checks.find((c) => c.key === 'content')?.ok, false);
});

