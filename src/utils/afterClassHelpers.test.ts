import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_AFTER_CLASS_SUMMARY_LEN,
  MAX_HOMEWORK_ITEMS,
  formatRecapSummaryBlock,
  getAdjacentSpotlightItemId,
  getLatestSessionWithNextSteps,
  isHomeworkItemComplete,
  resolveLiveStageShortcut,
  sanitizeAfterClassSummary,
  sanitizeHomeworkItems,
  validateAiRecapResponse,
} from './afterClassHelpers.ts';
import type { ClassroomPlaylistItem, TutorLiveSession } from '../types/tutor.ts';

test('sanitizeAfterClassSummary trims and enforces rules max length', () => {
  assert.equal(sanitizeAfterClassSummary('  Hello\r\nWorld  '), 'Hello\nWorld');
  assert.equal(sanitizeAfterClassSummary('a'.repeat(2000)).length, MAX_AFTER_CLASS_SUMMARY_LEN);
});

test('sanitizeHomeworkItems caps count, validates kinds, and clears refId for non-ref kinds', () => {
  const raw = Array.from({ length: 12 }, (_, i) => ({
    id: `item_${i}`,
    kind: i === 0 ? 'QUIZ' : i === 1 ? 'UNKNOWN_WORDS' : i === 2 ? 'INVALID_KIND' : 'LESSON',
    title: `Task ${i + 1}`,
    refId: `ref_${i}`,
    instructions: 'Complete carefully',
    dueDateKey: i === 0 ? '2027-01-15' : 'bad-date',
  }));
  const cleaned = sanitizeHomeworkItems(raw);
  assert.equal(cleaned.length, MAX_HOMEWORK_ITEMS);
  assert.equal(cleaned[0].kind, 'QUIZ');
  assert.equal(cleaned[0].refId, 'ref_0');
  assert.equal(cleaned[0].dueDateKey, '2027-01-15');
  assert.equal(cleaned[1].kind, 'UNKNOWN_WORDS');
  assert.equal(cleaned[1].refId, '');
  assert.equal(cleaned[2].kind, 'PRACTICE');
  assert.equal(cleaned[2].dueDateKey, '');
});

test('validateAiRecapResponse strips hallucinated refIds while keeping real ones', () => {
  const draft = validateAiRecapResponse(
    {
      summaryEn: 'We practiced cafe ordering.',
      summaryAr: 'تدربنا على الطلب في المقهى.',
      keyTakeaways: ['Could I have...', 'Check please'],
      suggestedHomework: [
        { kind: 'LESSON', title: 'Review Cafe Lesson', refId: 'lsn_real', instructions: 'Read aloud.' },
        { kind: 'QUIZ', title: 'Cafe Quiz', refId: 'qz_fake', instructions: 'Try once.' },
        { kind: 'GAME', title: 'Vocab Match', refId: 'gm_real', instructions: 'Play 2 rounds.' },
      ],
    },
    {
      lessonIds: new Set(['lsn_real']),
      quizIds: new Set(['qz_real']),
      roleplayIds: new Set(),
      gameIds: new Set(['gm_real']),
    },
  );
  assert.equal(draft.homeworkItems[0].refId, 'lsn_real');
  assert.equal(draft.homeworkItems[1].refId, '');
  assert.equal(draft.homeworkItems[2].refId, 'gm_real');
  assert.equal(draft.keyTakeaways.length, 2);
});

test('formatRecapSummaryBlock prioritizes current language and includes takeaways', () => {
  const textEn = formatRecapSummaryBlock(
    { summaryEn: 'EN summary', summaryAr: 'ملخص عربي', keyTakeaways: ['Tip 1'] },
    false,
  );
  assert.ok(textEn.startsWith('EN summary'));
  assert.ok(textEn.includes('• Tip 1'));

  const textAr = formatRecapSummaryBlock(
    { summaryEn: 'EN summary', summaryAr: 'ملخص عربي', keyTakeaways: ['نقطة'] },
    true,
  );
  assert.ok(textAr.startsWith('ملخص عربي'));
  assert.ok(textAr.includes('• نقطة'));
});

test('isHomeworkItemComplete derives completion from lessons, quizzes, and manual ticks', () => {
  const ctx = {
    completedLessonIds: new Set(['lsn_1']),
    submittedQuizIds: new Set(['qz_1']),
    manualDoneIds: new Set(['hw_manual']),
  };
  assert.equal(
    isHomeworkItemComplete(
      { id: 'hw_a', kind: 'LESSON', title: 'L1', refId: 'lsn_1', instructions: '', dueDateKey: '' },
      ctx,
    ),
    true,
  );
  assert.equal(
    isHomeworkItemComplete(
      { id: 'hw_b', kind: 'QUIZ', title: 'Q1', refId: 'qz_2', instructions: '', dueDateKey: '' },
      ctx,
    ),
    false,
  );
  assert.equal(
    isHomeworkItemComplete(
      { id: 'hw_manual', kind: 'UNKNOWN_WORDS', title: 'Words', refId: '', instructions: '', dueDateKey: '' },
      ctx,
    ),
    true,
  );
});

test('getLatestSessionWithNextSteps prefers most recent ended session with homework or summary', () => {
  const base: TutorLiveSession = {
    id: 's1',
    chamberId: 'c1',
    hostUid: 'u1',
    hostName: 'Tutor',
    title: 'Old with HW',
    status: 'ENDED',
    sharedNotes: '',
    boardSnapshotJson: '',
    studentCanWrite: false,
    openMic: false,
    activeQuizId: '',
    attendeeNames: [],
    startedAtMs: 1000,
    endedAtMs: 2000,
    homeworkItems: [{ id: 'h1', kind: 'PRACTICE', title: 'Read', refId: '', instructions: '', dueDateKey: '' }],
  };
  const newerEmpty: TutorLiveSession = { ...base, id: 's2', title: 'New empty', endedAtMs: 5000, homeworkItems: [] };
  const active: TutorLiveSession = { ...base, id: 's3', title: 'Live', status: 'ACTIVE', endedAtMs: 0 };
  assert.equal(getLatestSessionWithNextSteps([active, newerEmpty, base])?.id, 's1');
});

test('resolveLiveStageShortcut guards typing, modals, and student role properly', () => {
  assert.equal(
    resolveLiveStageShortcut({ key: 'm', altKey: false, ctrlKey: false, metaKey: false, isTyping: true, hasOpenModal: false, isManager: true, focusMode: false }),
    null,
  );
  assert.equal(
    resolveLiveStageShortcut({ key: 'p', altKey: false, ctrlKey: false, metaKey: false, isTyping: false, hasOpenModal: false, isManager: false, focusMode: false }),
    null,
  );
  assert.equal(
    resolveLiveStageShortcut({ key: 'p', altKey: false, ctrlKey: false, metaKey: false, isTyping: false, hasOpenModal: false, isManager: true, focusMode: false }),
    'OPEN_POLL',
  );
  assert.equal(
    resolveLiveStageShortcut({ key: 'f', altKey: false, ctrlKey: false, metaKey: false, isTyping: false, hasOpenModal: false, isManager: false, focusMode: false }),
    'TOGGLE_FOCUS',
  );
  assert.equal(
    resolveLiveStageShortcut({ key: 'Escape', altKey: false, ctrlKey: false, metaKey: false, isTyping: false, hasOpenModal: false, isManager: false, focusMode: true }),
    'EXIT_FOCUS',
  );
  assert.equal(
    resolveLiveStageShortcut({ key: 'ArrowRight', altKey: true, ctrlKey: false, metaKey: false, isTyping: false, hasOpenModal: false, isManager: true, focusMode: false }),
    'SPOTLIGHT_NEXT',
  );
});

test('getAdjacentSpotlightItemId steps through ordered playlist items wrapping cleanly', () => {
  const mk = (id: string, order: number): ClassroomPlaylistItem => ({
    id,
    kind: 'NOTE',
    title: id,
    visibleToStudents: true,
    order,
    createdByUid: 't',
    createdAtMs: 0,
    updatedAtMs: 0,
  });
  const items = [mk('b', 1), mk('a', 0), mk('c', 2)];
  assert.equal(getAdjacentSpotlightItemId(items, '', 'NEXT'), 'a');
  assert.equal(getAdjacentSpotlightItemId(items, 'a', 'NEXT'), 'b');
  assert.equal(getAdjacentSpotlightItemId(items, 'c', 'NEXT'), 'a');
  assert.equal(getAdjacentSpotlightItemId(items, 'a', 'PREV'), 'c');
});
