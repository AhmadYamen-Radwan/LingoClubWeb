import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyStrokeAdd,
  applyStrokeRemove,
  buildChamberInviteUrl,
  buildClassProgressRows,
  canTransitionEnrollmentStatus,
  extractJoinCodeFromSearch,
  findUndoTargetStroke,
  generateJoinCode,
  isValidJoinCode,
  normalizeJoinCode,
  parseBoardSnapshot,
  sanitizeLessonResourceUrl,
  serializeBoardSnapshot,
  validateChamberInput,
} from './tutorChamber';
import type { BoardStroke, TutorEnrollment, TutorLesson, TutorQuiz, TutorQuizSubmission } from '../types/tutor';

test('join code generation, normalization, validation, and invite URLs work reliably', () => {
  assert.equal(normalizeJoinCode('ab-c 123!'), 'ABC123');
  assert.equal(isValidJoinCode('abc123'), true);
  assert.equal(isValidJoinCode('AB12'), false);

  const generated = generateJoinCode(() => 0.42);
  assert.equal(generated.length, 6);
  assert.equal(isValidJoinCode(generated), true);

  const url = buildChamberInviteUrl('https://lingoclub.app/', 'ab12cd');
  assert.equal(url, 'https://lingoclub.app/?view=tutor&join=AB12CD');
  assert.equal(extractJoinCodeFromSearch('?view=tutor&join=ab12cd'), 'AB12CD');
  assert.equal(extractJoinCodeFromSearch('?view=tutor&join=bad'), null);
});

test('resource URL sanitization rejects unsafe schemes', () => {
  assert.equal(sanitizeLessonResourceUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeLessonResourceUrl('data:text/html,<h1>x</h1>'), '');
  assert.equal(sanitizeLessonResourceUrl('https://example.com/lesson'), 'https://example.com/lesson');
  assert.equal(sanitizeLessonResourceUrl(''), '');
});

test('enrollment status transitions enforce role hierarchy', () => {
  assert.equal(canTransitionEnrollmentStatus('TUTOR', 'STUDENT', 'PENDING', 'APPROVED'), true);
  assert.equal(canTransitionEnrollmentStatus('TUTOR', 'STUDENT', 'PENDING', 'DECLINED'), true);
  assert.equal(canTransitionEnrollmentStatus('TUTOR', 'STUDENT', 'APPROVED', 'REMOVED'), true);
  assert.equal(canTransitionEnrollmentStatus('TUTOR', 'TUTOR', 'APPROVED', 'REMOVED'), false);
  assert.equal(canTransitionEnrollmentStatus('STUDENT', 'STUDENT', 'PENDING', 'APPROVED'), false);
  assert.equal(canTransitionEnrollmentStatus('CO_HOST', 'CO_HOST', 'APPROVED', 'REMOVED'), false);
  assert.equal(canTransitionEnrollmentStatus('CO_HOST', 'STUDENT', 'PENDING', 'APPROVED'), true);
});

test('board stroke add/undo/remove are idempotent and snapshots round-trip safely', () => {
  const s1: BoardStroke = {
    id: 'st_1',
    authorUid: 'tutor1',
    authorName: 'Tutor',
    tool: 'pen',
    color: '#563AE4',
    width: 4,
    points: [10, 20, 30, 40],
    createdAtMs: 100,
  };
  const s2: BoardStroke = {
    id: 'st_2',
    authorUid: 'stu1',
    authorName: 'Omar',
    tool: 'highlighter',
    color: '#F59E0B',
    width: 12,
    points: [50, 60, 70, 80],
    createdAtMs: 200,
  };

  let board = applyStrokeAdd([], s1);
  board = applyStrokeAdd(board, s1); // duplicate ignored
  assert.equal(board.length, 1);

  board = applyStrokeAdd(board, s2);
  assert.equal(board.length, 2);

  assert.equal(findUndoTargetStroke(board, 'tutor1', false)?.id, 'st_1');
  assert.equal(findUndoTargetStroke(board, 'tutor1', true)?.id, 'st_2');
  assert.equal(findUndoTargetStroke(board, 'other', false), null);

  board = applyStrokeRemove(board, 'st_2');
  assert.equal(board.length, 1);
  assert.equal(board[0].id, 'st_1');

  const json = serializeBoardSnapshot([s1, s2]);
  const restored = parseBoardSnapshot(json);
  assert.equal(restored.length, 2);
  assert.equal(restored[1].tool, 'highlighter');
  assert.deepEqual(parseBoardSnapshot('{bad json'), []);
});

test('class progress matrix aggregates best quiz attempt per student and published lessons only', () => {
  const roster: TutorEnrollment[] = [
    { chamberId: 'c1', memberUid: 't1', displayName: 'Tutor', role: 'TUTOR', status: 'APPROVED', note: '', completedLessonIds: [], joinedAtMs: 1 },
    { chamberId: 'c1', memberUid: 's1', displayName: 'Amina', role: 'STUDENT', status: 'APPROVED', note: '', completedLessonIds: ['l1', 'draft1'], joinedAtMs: 2 },
    { chamberId: 'c1', memberUid: 's2', displayName: 'Pending User', role: 'STUDENT', status: 'PENDING', note: '', completedLessonIds: [], joinedAtMs: 3 },
  ];
  const lessons: TutorLesson[] = [
    { id: 'l1', chamberId: 'c1', authorUid: 't1', title: 'L1', summary: '', bodyEn: '', bodyAr: '', vocab: [], resourceUrl: '', boardSnapshotJson: '', status: 'PUBLISHED', orderIndex: 0 },
    { id: 'l2', chamberId: 'c1', authorUid: 't1', title: 'L2', summary: '', bodyEn: '', bodyAr: '', vocab: [], resourceUrl: '', boardSnapshotJson: '', status: 'PUBLISHED', orderIndex: 1 },
    { id: 'draft1', chamberId: 'c1', authorUid: 't1', title: 'D1', summary: '', bodyEn: '', bodyAr: '', vocab: [], resourceUrl: '', boardSnapshotJson: '', status: 'DRAFT', orderIndex: 2 },
  ];
  const quizzes: TutorQuiz[] = [
    { id: 'q1', chamberId: 'c1', authorUid: 't1', title: 'Q1', topic: 'Vocab', cefrLevel: 'B1', language: 'EN', dueDateKey: '', maxAttempts: 3, linkedLessonId: '', status: 'PUBLISHED', questions: [] },
  ];
  const submissions: TutorQuizSubmission[] = [
    { id: 'sub1', chamberId: 'c1', quizId: 'q1', quizTitle: 'Q1', studentUid: 's1', studentName: 'Amina', attemptNumber: 1, score: 400, correctCount: 2, totalQuestions: 4, accuracyPct: 50, answers: [], submittedAtMs: 10 },
    { id: 'sub2', chamberId: 'c1', quizId: 'q1', quizTitle: 'Q1', studentUid: 's1', studentName: 'Amina', attemptNumber: 2, score: 850, correctCount: 4, totalQuestions: 4, accuracyPct: 100, answers: [], submittedAtMs: 20 },
  ];

  const rows = buildClassProgressRows(roster, lessons, quizzes, submissions);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].displayName, 'Amina');
  assert.equal(rows[0].lessonsCompleted, 1);
  assert.equal(rows[0].lessonsTotal, 2);
  assert.equal(rows[0].lessonsPct, 50);
  assert.equal(rows[0].avgAccuracyPct, 100);
  assert.equal(rows[0].totalPoints, 850);
});

test('validateChamberInput enforces minimum title length', () => {
  assert.equal(validateChamberInput({ title: 'A' }).ok, false);
  const valid = validateChamberInput({ title: '  Evening B1 Club  ', description: 'Weekly speaking' });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.title, 'Evening B1 Club');
  }
});
