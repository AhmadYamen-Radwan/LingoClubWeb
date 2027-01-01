import test from 'node:test';
import assert from 'node:assert/strict';
import type { TutorLesson, TutorPlaylistPreset, TutorQuiz } from '../types/tutor';
import { sanitizePlaylistItem } from './classroomPlaylist';
import {
  buildLessonLearningPath,
  buildPlaylistFromLesson,
  getMatchingPresetsForLesson,
  getPlaylistProgressSummary,
  getQuizzesForLesson,
  groupPlaylistItemsByLesson,
  inferStepTagFromKind,
} from './lessonPlaylistLinks';

function makeLesson(overrides: Partial<TutorLesson> = {}): TutorLesson {
  return {
    id: 'lesson_travel_01',
    chamberId: 'ch_1',
    authorUid: 'tutor_1',
    title: 'Airport & Boarding Essentials',
    summary: 'Master check-in phrases and boarding announcements.',
    bodyEn: 'When arriving at the airport, head to the check-in counter with your passport.\n\nListen carefully for boarding announcements near your departure gate.',
    bodyAr: 'عند الوصول إلى المطار، توجه إلى مكتب تسجيل الوصول مع جواز السفر.\n\nاستمع جيداً لإعلانات الصعود إلى الطائرة.',
    vocab: [
      { term: 'boarding pass', meaningAr: 'بطاقة الصعود', example: 'Keep your boarding pass ready.' },
      { term: 'departure gate', meaningAr: 'بوابة المغادرة', example: 'Go to departure gate B4.' },
      { term: 'carry-on', meaningAr: 'حقيبة يد', example: 'One carry-on bag is allowed.' },
      { term: 'layover', meaningAr: 'توقف مؤقت', example: 'We have a two-hour layover.' },
      { term: 'customs', meaningAr: 'الجمارك', example: 'Clear customs after landing.' },
    ],
    resourceUrl: 'https://example.com/airport-guide',
    boardSnapshotJson: '',
    status: 'PUBLISHED',
    orderIndex: 0,
    createdAtMs: 1000,
    updatedAtMs: 1000,
    ...overrides,
  };
}

function makeQuiz(overrides: Partial<TutorQuiz> = {}): TutorQuiz {
  return {
    id: 'quiz_travel_01',
    chamberId: 'ch_1',
    authorUid: 'tutor_1',
    title: 'Airport Check-in Quiz',
    topic: 'Travel',
    cefrLevel: 'B1',
    language: 'EN',
    dueDateKey: '2027-02-01',
    maxAttempts: 3,
    linkedLessonId: 'lesson_travel_01',
    status: 'PUBLISHED',
    questions: [
      { id: 'q1', prompt: 'Where do you show your passport?', options: ['Gate', 'Check-in'], correctIndex: 1 },
      { id: 'q2', prompt: 'What is a short wait between flights?', options: ['Layover', 'Luggage'], correctIndex: 0 },
    ],
    createdAtMs: 2000,
    updatedAtMs: 2000,
    ...overrides,
  };
}

test('sanitizePlaylistItem preserves valid lessonId and stepTag and strips invalid values', () => {
  const clean = sanitizePlaylistItem({
    kind: 'QUIZ',
    title: 'Linked Quiz',
    refId: 'quiz_abc',
    lessonId: 'lesson_travel 01!@#',
    stepTag: 'quiz',
    visibleToStudents: true,
  });
  assert.ok(clean);
  assert.equal(clean.lessonId, 'lesson_travel01');
  assert.equal(clean.stepTag, 'QUIZ');

  const invalidTag = sanitizePlaylistItem({
    kind: 'NOTE',
    title: 'Note',
    stepTag: 'INVALID_TAG',
  });
  assert.ok(invalidTag);
  assert.equal(invalidTag.stepTag, undefined);
});

test('buildPlaylistFromLesson creates linked slides, reading passage, speaking prompt, quizzes, and recap', () => {
  const lesson = makeLesson();
  const linkedQuiz = makeQuiz();
  const items = buildPlaylistFromLesson(lesson, [linkedQuiz], {
    authorUid: 'tutor_1',
    revealImmediately: true,
    nowMs: 5000,
  });

  // Slides + Transcript + Speaking + Quiz + Recap = 5 ordered items
  assert.equal(items.length, 5);
  assert.deepEqual(
    items.map((it) => it.kind),
    ['SLIDES', 'TRANSCRIPT', 'SPEAKING', 'QUIZ', 'NOTE'],
  );
  assert.deepEqual(
    items.map((it) => it.stepTag),
    ['LEARN', 'VOCAB', 'PRACTICE', 'QUIZ', 'RECAP'],
  );

  // Every item links back to the lesson ID
  for (const item of items) {
    assert.equal(item.lessonId, lesson.id);
  }

  // Slides include cover + explanation + 2 vocab slides (4 + 1 words)
  const slideItem = items[0];
  assert.ok(slideItem.slides && slideItem.slides.length >= 4);
  assert.equal(slideItem.slides[0].title, lesson.title);

  // Quiz item links refId cleanly to the real TutorQuiz
  const quizItem = items[3];
  assert.equal(quizItem.refId, linkedQuiz.id);
  assert.equal(quizItem.title, linkedQuiz.title);
  assert.equal(quizItem.visibleToStudents, false);

  // Recap carries the safe resource attachment
  const recapItem = items[4];
  assert.ok(recapItem.attachments && recapItem.attachments[0].url === lesson.resourceUrl);
});

test('buildPlaylistFromLesson strips unsafe resource URLs and survives sanitization round-trip', () => {
  const lesson = makeLesson({ resourceUrl: 'javascript:alert(1)' });
  const items = buildPlaylistFromLesson(lesson, [makeQuiz()]);
  const recap = items[items.length - 1];
  assert.equal(recap.attachments, undefined);

  for (const item of items) {
    const clean = sanitizePlaylistItem(item);
    assert.ok(clean, `Expected valid item for kind ${item.kind}`);
    assert.equal(clean.lessonId, lesson.id);
    assert.equal(clean.stepTag, item.stepTag);
  }
});

test('getPlaylistProgressSummary tracks active spotlight step and phases', () => {
  const items = buildPlaylistFromLesson(makeLesson(), [makeQuiz()]);
  const summaryIdle = getPlaylistProgressSummary(items, '');
  assert.equal(summaryIdle.total, 5);
  assert.equal(summaryIdle.activeIndex, -1);
  assert.equal(summaryIdle.visibleCount, 2);
  assert.equal(summaryIdle.pct, 40);

  const summaryQuiz = getPlaylistProgressSummary(items, items[3].id);
  assert.equal(summaryQuiz.activeIndex, 3);
  assert.equal(summaryQuiz.pct, 80);
  assert.equal(summaryQuiz.activePhase?.tag, 'QUIZ');
  assert.deepEqual(summaryQuiz.phasesPresent, ['LEARN', 'VOCAB', 'PRACTICE', 'QUIZ', 'RECAP']);
});

test('getQuizzesForLesson, getMatchingPresetsForLesson, and buildLessonLearningPath link assets accurately', () => {
  const lesson = makeLesson();
  const otherLesson = makeLesson({ id: 'lesson_food_02', title: 'Ordering Food', vocab: [] });
  const q1 = makeQuiz();
  const q2 = makeQuiz({ id: 'quiz_other', linkedLessonId: 'lesson_food_02', title: 'Menu Quiz' });
  const preset: TutorPlaylistPreset = {
    id: 'preset_1',
    chamberId: 'ch_1',
    authorUid: 'tutor_1',
    title: 'Travel Live Deck',
    items: buildPlaylistFromLesson(lesson, [q1]),
    createdAtMs: 1000,
    updatedAtMs: 1000,
  };

  assert.equal(getQuizzesForLesson([q1, q2], lesson.id).length, 1);
  assert.equal(getMatchingPresetsForLesson([preset], lesson.id, new Set([q1.id])).length, 1);
  assert.equal(getMatchingPresetsForLesson([preset], otherLesson.id, new Set([q2.id])).length, 0);

  const pathInfo = buildLessonLearningPath(lesson, [q1, q2], [preset]);
  assert.equal(pathInfo.readinessPct, 100);
  assert.equal(pathInfo.linkedQuizzes.length, 1);
  assert.equal(pathInfo.matchingPresets.length, 1);
  assert.equal(pathInfo.vocabCount, 5);
  assert.ok(pathInfo.estimatedMinutes >= 15);

  const grouped = groupPlaylistItemsByLesson(
    [
      ...preset.items,
      sanitizePlaylistItem({ kind: 'NOTE', title: 'General Announcement' })!,
    ],
    [lesson],
  );
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].lesson?.id, lesson.id);
  assert.equal(grouped[1].lesson, null);
  assert.equal(inferStepTagFromKind({ kind: 'ROLEPLAY' }), 'PRACTICE');
});
