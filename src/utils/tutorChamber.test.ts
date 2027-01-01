import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_ROLEPLAY_TEMPLATES,
  advanceQuizTurn,
  advanceRoleplayTurn,
  applyStrokeAdd,
  applyStrokeRemove,
  assignRoleplaySlot,
  buildChamberInviteUrl,
  buildClassProgressRows,
  buildRaisedHandQueue,
  buildStudentRecordSummary,
  canTransitionEnrollmentStatus,
  clampTimerDurationSec,
  classifyAudioNetworkQuality,
  computeAttendanceUpdateTargets,
  computePollTally,
  enqueueQuizTurnParticipant,
  enqueueRoleplayParticipant,
  evaluateSpeakingTransition,
  extractJoinCodeFromSearch,
  extractStudentRoleAssignments,
  filterAndSortChamberLessons,
  findUndoTargetStroke,
  formatCountdownMmSs,
  formatLiveSessionRecapText,
  formatSessionDuration,
  formatStudentRecordSummaryText,
  formatTutorChamberError,
  generateJoinCode,
  getBoardStrokesForPage,
  getHandwritingStrokesBounds,
  getRemainingTimerMs,
  getStudentRoleplayStatus,
  isFatalClassroomWsErrorCode,
  isValidJoinCode,
  normalizeJoinCode,
  parseBoardSnapshot,
  parseBoardState,
  removeQuizTurnParticipant,
  removeRoleplayQueueEntry,
  reorderRoleplayQueue,
  rotateRoleplayCast,
  resolvePendingJoinCode,
  sanitizeBoardImageUrl,
  sanitizeBoardStroke,
  sanitizeBuiltInQuizDraft,
  sanitizeClassroomReaction,
  sanitizeLessonResourceUrl,
  sanitizeStarterPack,
  sanitizePollDraft,
  sanitizeRoleplayAssignments,
  sanitizeTutorRoleplayDraft,
  serializeBoardSnapshot,
  shouldAttachChamberContentListeners,
  shouldShowCefr,
  validateChamberInput,
} from './tutorChamber';
import {
  AGORA_PRIVILEGE_JOIN_CHANNEL,
  AGORA_PRIVILEGE_PUBLISH_AUDIO,
  buildAgoraRtcToken006,
  crc32Unsigned,
  decodeAgoraToken006,
  sanitizeAgoraChannelName,
} from './agoraToken';
import type {
  BoardStroke,
  ClassroomQuizState,
  ClassroomRoleplayState,
  TutorEnrollment,
  TutorLesson,
  TutorQuiz,
  TutorQuizSubmission,
} from '../types/tutor';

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
  assert.equal(resolvePendingJoinCode('?view=tutor&join=xy99ab', 'ZZ11QQ'), 'XY99AB');
  assert.equal(resolvePendingJoinCode('?view=tutor', 'zz-11qq'), 'ZZ11QQ');
  assert.equal(resolvePendingJoinCode('', 'bad'), null);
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

test('Cloudflare Worker serves /api/tutor/* with strict same-origin CORS and auth checks', async () => {
  const { handleWorkerRequest } = await import('../../worker.ts');

  const preflightEvil = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/tutor/session/start', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example', Host: 'lingoclub.example' },
    }),
    {},
  );
  assert.equal(preflightEvil.status, 204);
  assert.equal(preflightEvil.headers.get('Access-Control-Allow-Origin'), null);
  assert.match(String(preflightEvil.headers.get('Access-Control-Allow-Headers')), /Authorization/i);

  const preflightSame = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/tutor/session/start', {
      method: 'OPTIONS',
      headers: { Origin: 'https://lingoclub.example', Host: 'lingoclub.example' },
    }),
    {},
  );
  assert.equal(preflightSame.headers.get('Access-Control-Allow-Origin'), 'https://lingoclub.example');

  const statusOff = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/tutor/audio-status', { method: 'GET' }),
    {},
  );
  assert.equal(statusOff.status, 200);
  assert.deepEqual(await statusOff.json(), {
    provider: 'agora',
    configured: false,
    tokenSecured: false,
    realtimeRelay: false,
  });

  const statusOn = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/tutor/audio-status', { method: 'GET' }),
    { AGORA_APP_ID: '0123456789abcdef0123456789abcdef' },
  );
  assert.equal(statusOn.status, 200);
  assert.deepEqual(await statusOn.json(), {
    provider: 'agora',
    configured: true,
    tokenSecured: false,
    realtimeRelay: false,
  });

  const statusSecured = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/tutor/audio-status', { method: 'GET' }),
    {
      AGORA_APP_ID: '0123456789abcdef0123456789abcdef',
      AGORA_APP_CERTIFICATE: 'fedcba9876543210fedcba9876543210',
    },
  );
  assert.equal(statusSecured.status, 200);
  assert.deepEqual(await statusSecured.json(), {
    provider: 'agora',
    configured: true,
    tokenSecured: true,
    realtimeRelay: false,
  });

  const badId = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/tutor/session/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chamberId: 'bad/id', sessionId: 'ses_1' }),
    }),
    {},
  );
  assert.equal(badId.status, 400);

  const unauth = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/tutor/session/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chamberId: 'ch_123', sessionId: 'ses_123' }),
    }),
    {},
  );
  assert.equal(unauth.status, 401);
});

test('Agora AccessToken v006 builder packs valid channel CRC, UID CRC, privileges, and HMAC-SHA256 signature', async () => {
  const appId = '970CA35de60c44645bbae8a215061b33';
  const appCertificate = '5CFd2fd1755d40ecb72977518be15d3b';
  const channelName = sanitizeAgoraChannelName('ch_ABC', 'ses_123');
  assert.equal(channelName, 'lc-ch_abc-ses_123');
  assert.ok(sanitizeAgoraChannelName('a'.repeat(50), 'b'.repeat(50)).length <= 64);

  // Testing mode (no certificate) returns null so SDK joins with token=null
  assert.equal(
    await buildAgoraRtcToken006({ appId, appCertificate: '', channelName, uid: 'u1' }),
    null,
  );

  const token = await buildAgoraRtcToken006({
    appId,
    appCertificate,
    channelName,
    uid: 'user_firebase_42',
    expireSeconds: 3600,
    salt: 123456,
    nowSec: 1_700_000_000,
  });
  assert.ok(token && token.startsWith(`006${appId}`));

  const decoded = decodeAgoraToken006(token);
  const enc = new TextEncoder();
  assert.equal(decoded.version, '006');
  assert.equal(decoded.appId, appId);
  assert.equal(decoded.salt, 123456);
  assert.equal(decoded.ts, 1_700_086_400);
  assert.equal(decoded.crcChannel, crc32Unsigned(enc.encode(channelName)));
  assert.equal(decoded.crcUid, crc32Unsigned(enc.encode('user_firebase_42')));
  assert.equal(decoded.privileges[AGORA_PRIVILEGE_JOIN_CHANNEL], 1_700_003_600);
  assert.equal(decoded.privileges[AGORA_PRIVILEGE_PUBLISH_AUDIO], 1_700_003_600);

  // Verify HMAC-SHA256 signature round-trip matches Agora v006 signing order
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(appCertificate),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const appBytes = enc.encode(appId);
  const chBytes = enc.encode(channelName);
  const uidBytes = enc.encode('user_firebase_42');
  const toSign = new Uint8Array(
    appBytes.length + chBytes.length + uidBytes.length + decoded.rawMessage.length,
  );
  let off = 0;
  toSign.set(appBytes, off);
  off += appBytes.length;
  toSign.set(chBytes, off);
  off += chBytes.length;
  toSign.set(uidBytes, off);
  off += uidBytes.length;
  toSign.set(decoded.rawMessage, off);
  const sigBuf = decoded.signature.buffer.slice(
    decoded.signature.byteOffset,
    decoded.signature.byteOffset + decoded.signature.byteLength,
  ) as ArrayBuffer;
  const sigValid = await crypto.subtle.verify('HMAC', key, sigBuf, toSign);
  assert.equal(sigValid, true);
});

test('Cloudflare Worker /ws/tutor enforces upgrade/origin/ID guards and TutorRoomDO relays authorized events', async () => {
  const { handleWorkerRequest, TutorRoomDO } = await import('../../worker.ts');

  const noUpgrade = await handleWorkerRequest(
    new Request('https://lingoclub.example/ws/tutor?chamberId=ch_1&sessionId=ses_1'),
    {},
  );
  assert.equal(noUpgrade.status, 426);

  const badOrigin = await handleWorkerRequest(
    new Request('https://lingoclub.example/ws/tutor?chamberId=ch_1&sessionId=ses_1', {
      headers: { Upgrade: 'websocket', Origin: 'https://evil.example', Host: 'lingoclub.example' },
    }),
    {},
  );
  assert.equal(badOrigin.status, 403);

  const badRoom = await handleWorkerRequest(
    new Request('https://lingoclub.example/ws/tutor?chamberId=bad/id&sessionId=ses_1', {
      headers: { Upgrade: 'websocket', Origin: 'https://lingoclub.example', Host: 'lingoclub.example' },
    }),
    {},
  );
  assert.equal(badRoom.status, 400);

  const noBinding = await handleWorkerRequest(
    new Request('https://lingoclub.example/ws/tutor?chamberId=ch_1&sessionId=ses_1', {
      headers: { Upgrade: 'websocket', Origin: 'https://lingoclub.example', Host: 'lingoclub.example' },
    }),
    {},
  );
  assert.equal(noBinding.status, 503);

  // Exercise TutorRoomDO directly with in-memory storage & mock WebSockets
  const kv = new Map<string, unknown>();
  const sockets: Array<{
    sent: string[];
    closed: boolean;
    attachment: unknown;
    send: (d: string) => void;
    close: () => void;
    serializeAttachment: (v: unknown) => void;
    deserializeAttachment: () => unknown;
  }> = [];
  const makeSocket = (attachment: unknown) => {
    const s = {
      sent: [] as string[],
      closed: false,
      attachment,
      send(d: string) {
        s.sent.push(d);
      },
      close() {
        s.closed = true;
      },
      serializeAttachment(v: unknown) {
        s.attachment = v;
      },
      deserializeAttachment() {
        return s.attachment;
      },
    };
    sockets.push(s);
    return s;
  };

  const roomDo = new TutorRoomDO(
    {
      acceptWebSocket: () => {},
      getWebSockets: () => sockets,
      storage: {
        get: async <T = unknown>(k: string) => kv.get(k) as T | undefined,
        put: async (k: string, v: unknown) => {
          kv.set(k, v);
        },
        delete: async (k: string) => kv.delete(k),
      },
    },
    {},
  );

  const initRes = await roomDo.fetch(
    new Request('https://do.internal/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chamberId: 'ch_1',
        sessionId: 'ses_1',
        initialNotes: 'Welcome class!',
        studentCanWrite: false,
      }),
    }),
  );
  assert.equal(initRes.status, 200);

  const tutorWs = makeSocket({
    chamberId: 'ch_1',
    sessionId: 'ses_1',
    uid: 't1',
    displayName: 'Tutor',
    role: 'TUTOR',
    muted: false,
    speaking: false,
  });
  const studentWs = makeSocket({
    chamberId: 'ch_1',
    sessionId: 'ses_1',
    uid: 's1',
    displayName: 'Amina',
    role: 'STUDENT',
    muted: true,
    speaking: false,
  });

  // Student blocked when studentCanWrite is false
  await roomDo.webSocketMessage(
    studentWs,
    JSON.stringify({
      type: 'stroke:add',
      stroke: { id: 'st_s', tool: 'pen', color: '#563AE4', width: 4, points: [1, 2, 3, 4] },
    }),
  );
  assert.match(studentWs.sent[0], /WRITE_LOCKED/);
  assert.equal(tutorWs.sent.length, 0);

  // Tutor stroke broadcasts to student
  await roomDo.webSocketMessage(
    tutorWs,
    JSON.stringify({
      type: 'stroke:add',
      stroke: { id: 'st_t', tool: 'pen', color: '#563AE4', width: 4, points: [10, 20, 30, 40] },
    }),
  );
  assert.match(studentWs.sent[1], /st_t/);

  // Per-student whiteboard write permissions: grant s1 while s2 stays blocked
  const student2Ws = makeSocket({
    chamberId: 'ch_1',
    sessionId: 'ses_1',
    uid: 's2',
    displayName: 'Youssef',
    role: 'STUDENT',
    muted: true,
    speaking: false,
  });
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'writer:allow', targetUid: 's1' }));
  assert.ok(studentWs.sent.some((m) => m.includes('writers:update') && m.includes('s1')));

  await roomDo.webSocketMessage(
    studentWs,
    JSON.stringify({
      type: 'stroke:add',
      stroke: { id: 'st_s1_ok', tool: 'pen', color: '#0E9F6E', width: 4, points: [5, 6, 7, 8] },
    }),
  );
  assert.ok(tutorWs.sent.some((m) => m.includes('st_s1_ok')));

  await roomDo.webSocketMessage(
    student2Ws,
    JSON.stringify({
      type: 'stroke:add',
      stroke: { id: 'st_s2_blocked', tool: 'pen', color: '#0E9F6E', width: 4, points: [5, 6, 7, 8] },
    }),
  );
  assert.ok(student2Ws.sent.some((m) => m.includes('WRITE_LOCKED')));

  // Revoke s1 -> blocked again
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'writer:revoke', targetUid: 's1' }));
  const prevStudent1Count = studentWs.sent.length;
  await roomDo.webSocketMessage(
    studentWs,
    JSON.stringify({
      type: 'stroke:add',
      stroke: { id: 'st_s1_revoked', tool: 'pen', color: '#0E9F6E', width: 4, points: [9, 9, 10, 10] },
    }),
  );
  assert.ok(studentWs.sent.slice(prevStudent1Count).some((m) => m.includes('WRITE_LOCKED')));

  // Tutor unlocks student writing globally -> student notes broadcast to tutor
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'studentWrite:toggle', enabled: true }));
  await roomDo.webSocketMessage(student2Ws, JSON.stringify({ type: 'note:patch', sharedNotes: 'Hi!' }));
  assert.ok(tutorWs.sent.some((m) => m.includes('Hi!')));

  // Multi-page slides, background lesson card, scoped clear, and ephemeral laser pointer relay
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'board:page-add', pageId: 'page_2', label: 'Slide 2' }));
  assert.ok(studentWs.sent.some((m) => m.includes('board:pages') && m.includes('page_2')));

  await roomDo.webSocketMessage(
    tutorWs,
    JSON.stringify({
      type: 'board:page-update',
      pageId: 'page_2',
      lessonCard: { title: 'Unit 3 Vocab', subtitle: 'Travel', body: 'airport, passport' },
    }),
  );
  assert.ok(studentWs.sent.some((m) => m.includes('Unit 3 Vocab')));

  await roomDo.webSocketMessage(
    tutorWs,
    JSON.stringify({
      type: 'stroke:add',
      stroke: { id: 'st_p2_rect', tool: 'rect', color: '#0EA5E9', width: 3, points: [10, 10, 100, 80], pageId: 'page_2' },
    }),
  );
  assert.ok(studentWs.sent.some((m) => m.includes('st_p2_rect')));

  await roomDo.webSocketMessage(
    tutorWs,
    JSON.stringify({ type: 'board:laser', x: 250, y: 180, pageId: 'page_2', color: '#FF5A5F', active: true }),
  );
  assert.ok(studentWs.sent.some((m) => m.includes('board:laser') && m.includes('250')));

  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'board:clear', pageId: 'page_2' }));
  assert.ok(studentWs.sent.some((m) => m.includes('board:cleared') && m.includes('page_2')));

  // End broadcasts session:ended and closes sockets
  const endRes = await roomDo.fetch(new Request('https://do.internal/end', { method: 'POST' }));
  assert.equal(endRes.status, 200);
  assert.ok(studentWs.sent.some((m) => m.includes('session:ended')));
  assert.equal(studentWs.closed, true);
  assert.equal(kv.size, 0);
});

test('multi-page board state, shapes/text sanitization, image guard, and FIFO raised-hand queue work cleanly', () => {
  // Reject unsafe SVG/HTML image URLs and allow valid JPEG data URLs
  assert.equal(sanitizeBoardImageUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), '');
  assert.equal(sanitizeBoardImageUrl('https://evil.example/bg.png'), '');
  const validImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  assert.equal(sanitizeBoardImageUrl(validImg), validImg);

  // Text requires non-empty content; shapes keep tool & pageId
  assert.equal(sanitizeBoardStroke({ id: 't_empty', tool: 'text', points: [10, 20], text: '   ' }, 'u1', 'Ali'), null);
  const textStroke = sanitizeBoardStroke({ id: 't1', tool: 'text', points: [50, 80], text: 'Hello!', pageId: 'page_2' }, 'u1', 'Ali');
  assert.equal(textStroke?.tool, 'text');
  assert.equal(textStroke?.text, 'Hello!');
  assert.equal(textStroke?.pageId, 'page_2');

  const arrowStroke = sanitizeBoardStroke({ id: 'a1', tool: 'arrow', points: [10, 10, 90, 90], pageId: 'page_1' }, 'u1', 'Ali');
  assert.ok(arrowStroke && textStroke);

  // Serialize/parse v2 multi-page state round-trips pages, cards, and strokes
  const json = serializeBoardSnapshot(
    [arrowStroke, textStroke],
    [
      { id: 'page_1', label: 'Slide 1', backgroundImageUrl: validImg },
      { id: 'page_2', label: 'Slide 2', lessonCard: { title: 'Grammar', subtitle: 'Past Simple' } },
    ],
  );
  const restored = parseBoardState(json);
  assert.equal(restored.pages.length, 2);
  assert.equal(restored.pages[0].backgroundImageUrl, validImg);
  assert.equal(restored.pages[1].lessonCard?.title, 'Grammar');
  assert.equal(getBoardStrokesForPage(restored.strokes, 'page_1').length, 1);
  assert.equal(getBoardStrokesForPage(restored.strokes, 'page_2').length, 1);

  // Backward compatibility with legacy v1 snapshots (no pages key)
  const v1 = parseBoardState(JSON.stringify({ v: 1, strokes: [{ id: 'old1', tool: 'pen', points: [1, 2, 3, 4], color: '#000', width: 3 }] }));
  assert.equal(v1.pages.length, 1);
  assert.equal(v1.strokes[0].pageId, 'page_1');

  // FIFO raised-hand queue orders oldest raised hand first and excludes unraised users
  const queue = buildRaisedHandQueue([
    { uid: 'u3', displayName: 'Zaid', role: 'STUDENT', handRaised: false, handRaisedAtMs: 1, canSpeak: false, muted: true, speaking: false },
    { uid: 'u2', displayName: 'Lina', role: 'STUDENT', handRaised: true, handRaisedAtMs: 200, canSpeak: false, muted: true, speaking: false },
    { uid: 'u1', displayName: 'Omar', role: 'STUDENT', handRaised: true, handRaisedAtMs: 100, canSpeak: false, muted: true, speaking: false },
  ]);
  assert.deepEqual(queue.map((u) => u.uid), ['u1', 'u2']);
});

test('getHandwritingStrokesBounds computes padded bounds for pen/highlighter only and ignores shapes/text', () => {
  assert.equal(getHandwritingStrokesBounds([]), null);

  const nonHandwriting: BoardStroke[] = [
    { id: 'r1', authorUid: 't1', authorName: 'T', tool: 'rect', color: '#000', width: 3, points: [20, 20, 80, 80], createdAtMs: 1 },
    { id: 'tx1', authorUid: 't1', authorName: 'T', tool: 'text', color: '#000', width: 5, points: [10, 10], text: 'Hi', createdAtMs: 2 },
    { id: 'e1', authorUid: 't1', authorName: 'T', tool: 'eraser', color: '#FFF', width: 12, points: [10, 10, 40, 40], createdAtMs: 3 },
  ];
  assert.equal(getHandwritingStrokesBounds(nonHandwriting), null);

  const strokes: BoardStroke[] = [
    ...nonHandwriting,
    { id: 'p1', authorUid: 't1', authorName: 'T', tool: 'pen', color: '#1E293B', width: 4, points: [100, 120, 220, 160], createdAtMs: 4 },
    { id: 'h1', authorUid: 't1', authorName: 'T', tool: 'highlighter', color: '#563AE4', width: 10, points: [150, 140, 260, 200], createdAtMs: 5 },
  ];
  const bounds = getHandwritingStrokesBounds(strokes);
  assert.ok(bounds);
  assert.deepEqual(bounds.strokeIds, ['p1', 'h1']);
  assert.equal(bounds.color, '#563AE4');
  assert.ok(bounds.x < 100 && bounds.x >= 0);
  assert.ok(bounds.y < 120 && bounds.y >= 0);
  assert.ok(bounds.x + bounds.width > 260);
  assert.ok(bounds.y + bounds.height > 200);
});

test('Cloudflare Worker /api/ai/recognize-handwriting validates image payload and missing key honestly', async () => {
  const { handleWorkerRequest } = await import('../../worker.ts');

  const missing = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/ai/recognize-handwriting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
    {},
  );
  assert.equal(missing.status, 400);

  const badBase64 = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/ai/recognize-handwriting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'not valid base64!!!', mimeType: 'image/png' }),
    }),
    {},
  );
  assert.equal(badBase64.status, 400);

  const noKey = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/ai/recognize-handwriting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB', mimeType: 'image/png', languageHint: 'EN' }),
    }),
    {},
  );
  assert.equal(noKey.status, 503);
  const noKeyBody = (await noKey.json()) as { code?: string };
  assert.equal(noKeyBody.code, 'AI_NOT_CONFIGURED');
});

test('poll, reaction, and synchronized timer helpers validate and calculate accurately', () => {
  assert.equal(sanitizeClassroomReaction('👍'), '👍');
  assert.equal(sanitizeClassroomReaction('🚀'), null);
  assert.equal(sanitizeClassroomReaction('<script>'), null);

  assert.equal(sanitizePollDraft({ question: 'A', options: ['Yes', 'No'] }).ok, false);
  assert.equal(sanitizePollDraft({ question: 'Ready?', options: ['Yes', '  '] }).ok, false);
  const validPoll = sanitizePollDraft({
    question: 'Pick one',
    options: ['A', 'B', 'C', 'D', 'E'],
  });
  assert.equal(validPoll.ok, true);
  if (validPoll.ok) {
    assert.equal(validPoll.options.length, 4);
    const tally = computePollTally({
      id: 'p1',
      question: validPoll.question,
      options: validPoll.options,
      votes: { u1: 'opt_1', u2: 'opt_1', u3: 'opt_2', u4: 'invalid_opt' },
      closed: false,
      createdByUid: 't1',
      createdAtMs: 1,
    });
    assert.equal(tally.totalVotes, 3);
    assert.equal(tally.rows[0].count, 2);
    assert.equal(tally.rows[0].pct, 67);
    assert.equal(tally.rows[1].pct, 33);
  }

  assert.equal(clampTimerDurationSec(1), 5);
  assert.equal(clampTimerDurationSec(99999), 3600);
  assert.equal(formatCountdownMmSs(0), '00:00');
  assert.equal(formatCountdownMmSs(65_100), '01:06');
  assert.equal(
    getRemainingTimerMs(
      { id: 't1', label: '', durationSec: 60, endsAtMs: 10_000, remainingMs: 60_000, paused: false, startedByName: 'T', updatedAtMs: 0 },
      7_500,
    ),
    2_500,
  );
  assert.equal(
    getRemainingTimerMs(
      { id: 't1', label: '', durationSec: 60, endsAtMs: 0, remainingMs: 18_000, paused: true, startedByName: 'T', updatedAtMs: 0 },
      99_999,
    ),
    18_000,
  );
});

test('TutorRoomDO relays polls, timer controls, and throttled reactions with manager guards', async () => {
  const { TutorRoomDO } = await import('../../worker.ts');
  const kv = new Map<string, unknown>();
  const sockets: Array<{
    sent: string[];
    closed: boolean;
    attachment: unknown;
    send: (d: string) => void;
    close: () => void;
    serializeAttachment: (v: unknown) => void;
    deserializeAttachment: () => unknown;
  }> = [];
  const makeWs = (attachment: unknown) => {
    const s = {
      sent: [] as string[],
      closed: false,
      attachment,
      send(d: string) {
        s.sent.push(d);
      },
      close() {
        s.closed = true;
      },
      serializeAttachment(v: unknown) {
        s.attachment = v;
      },
      deserializeAttachment() {
        return s.attachment;
      },
    };
    sockets.push(s);
    return s;
  };
  const roomDo = new TutorRoomDO(
    {
      acceptWebSocket: () => {},
      getWebSockets: () => sockets,
      storage: {
        get: async <T = unknown>(k: string) => kv.get(k) as T | undefined,
        put: async (k: string, v: unknown) => {
          kv.set(k, v);
        },
        delete: async (k: string) => kv.delete(k),
      },
    },
    {},
  );
  await roomDo.fetch(
    new Request('https://do.internal/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chamberId: 'ch_p', sessionId: 'ses_p' }),
    }),
  );

  const tutorWs = makeWs({ chamberId: 'ch_p', sessionId: 'ses_p', uid: 't1', displayName: 'Tutor', role: 'TUTOR', muted: false, speaking: false });
  const studentWs = makeWs({ chamberId: 'ch_p', sessionId: 'ses_p', uid: 's1', displayName: 'Amina', role: 'STUDENT', muted: true, speaking: false });

  // Student cannot create polls or start timer
  await roomDo.webSocketMessage(studentWs, JSON.stringify({ type: 'poll:create', question: 'Hack?', options: ['A', 'B'] }));
  await roomDo.webSocketMessage(studentWs, JSON.stringify({ type: 'timer:start', durationSec: 60 }));
  assert.equal(tutorWs.sent.length, 0);

  // Tutor creates poll, student votes, tutor closes
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'poll:create', question: 'Ready?', options: ['Yes', 'No'] }));
  assert.ok(studentWs.sent.some((m) => m.includes('poll:update') && m.includes('Ready?')));
  await roomDo.webSocketMessage(studentWs, JSON.stringify({ type: 'poll:vote', optionId: 'opt_1' }));
  assert.ok(tutorWs.sent.some((m) => m.includes('"s1":"opt_1"')));
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'poll:close' }));
  assert.ok(studentWs.sent.some((m) => m.includes('"closed":true')));

  // Timer start -> pause -> clear
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'timer:start', durationSec: 120, label: 'Speaking' }));
  assert.ok(studentWs.sent.some((m) => m.includes('timer:update') && m.includes('Speaking')));
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'timer:pause' }));
  assert.ok(studentWs.sent.some((m) => m.includes('"paused":true')));
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'timer:clear' }));
  assert.ok(studentWs.sent.some((m) => m.includes('"timer":null')));

  // Reactions broadcast and reject invalid emojis
  await roomDo.webSocketMessage(studentWs, JSON.stringify({ type: 'reaction:send', emoji: '👏' }));
  assert.ok(tutorWs.sent.some((m) => m.includes('reaction:burst') && m.includes('👏')));
  const prevLen = tutorWs.sent.length;
  await roomDo.webSocketMessage(studentWs, JSON.stringify({ type: 'reaction:send', emoji: '💩' }));
  assert.equal(tutorWs.sent.length, prevLen);
});

test('shouldShowCefr suppresses CEFR levels for Arabic-only tracks and keeps EN/BILINGUAL', () => {
  assert.equal(shouldShowCefr('AR'), false);
  assert.equal(shouldShowCefr('ar'), false);
  assert.equal(shouldShowCefr('EN'), true);
  assert.equal(shouldShowCefr('BILINGUAL'), true);
  assert.equal(shouldShowCefr(''), true);
});

test('roleplay assignment, queue management, turn progression, and cast rotation work cleanly', () => {
  assert.equal(sanitizeTutorRoleplayDraft({ title: 'A', roles: [{ name: 'R1' }, { name: 'R2' }] }).ok, false);
  assert.equal(sanitizeTutorRoleplayDraft({ title: 'Solo', roles: [{ name: 'Only One' }] }).ok, false);

  const tpl = BUILT_IN_ROLEPLAY_TEMPLATES[0];
  const checked = sanitizeTutorRoleplayDraft(tpl);
  assert.equal(checked.ok, true);
  if (!checked.ok) return;

  let rp: ClassroomRoleplayState = {
    roleplayId: checked.roleplay.id,
    title: checked.roleplay.title,
    goal: checked.roleplay.goal,
    language: checked.roleplay.language,
    roles: checked.roleplay.roles,
    lines: checked.roleplay.lines,
    plotTwists: checked.roleplay.plotTwists,
    assignments: {},
    activeLineIndex: 0,
    activeTwist: '',
    turnQueue: [],
    activeTurnUid: '',
    status: 'LOBBY',
    updatedAtMs: 1,
  };

  // Assign students to roles
  rp = assignRoleplaySlot(rp, tpl.roles[0].id, 'u1');
  rp = assignRoleplaySlot(rp, tpl.roles[1].id, 'u2');
  assert.equal(rp.assignments[tpl.roles[0].id], 'u1');
  assert.equal(rp.assignments[tpl.roles[1].id], 'u2');
  assert.equal(rp.activeTurnUid, 'u1');

  // Reassigning u1 to role 2 moves u1 cleanly without duplicating
  rp = assignRoleplaySlot(rp, tpl.roles[1].id, 'u1');
  assert.equal(rp.assignments[tpl.roles[0].id], undefined);
  assert.equal(rp.assignments[tpl.roles[1].id], 'u1');

  // Put u2 back on role 1, u1 on role 2, queue u3 & u4
  rp = assignRoleplaySlot(rp, tpl.roles[0].id, 'u2');
  rp = enqueueRoleplayParticipant(rp, { uid: 'u3', displayName: 'Sara', roleId: tpl.roles[0].id });
  rp = enqueueRoleplayParticipant(rp, { uid: 'u4', displayName: 'Khaled', roleId: tpl.roles[1].id });
  rp = enqueueRoleplayParticipant(rp, { uid: 'u3', displayName: 'Sara Dup' }); // idempotent
  assert.equal(rp.turnQueue.length, 2);

  // Reorder queue
  rp = reorderRoleplayQueue(rp, 'u4', 'UP');
  assert.deepEqual(rp.turnQueue.map((q) => q.uid), ['u4', 'u3']);

  // Advance turn activates role 2 student
  rp = advanceRoleplayTurn(rp);
  assert.equal(rp.status, 'ACTIVE');
  assert.equal(rp.activeLineIndex, 1);
  assert.equal(rp.activeTurnUid, 'u1');

  const statusU1 = getStudentRoleplayStatus(rp, 'u1');
  assert.equal(statusU1.isMyTurn, true);
  assert.equal(statusU1.assignedRole?.id, tpl.roles[1].id);
  assert.equal(getStudentRoleplayStatus(rp, 'u3').queuePosition, 2);

  // Rotate cast brings queued students u4 & u3 into roles and pushes u2 & u1 to back of queue
  rp = rotateRoleplayCast(rp, { u1: 'Amina', u2: 'Omar' });
  assert.equal(rp.assignments[tpl.roles[0].id], 'u4');
  assert.equal(rp.assignments[tpl.roles[1].id], 'u3');
  assert.equal(rp.activeLineIndex, 0);
  assert.deepEqual(rp.turnQueue.map((q) => q.uid), ['u2', 'u1']);

  rp = removeRoleplayQueueEntry(rp, 'u1');
  assert.deepEqual(rp.turnQueue.map((q) => q.uid), ['u2']);
});

test('live quiz turn queue helpers enqueue, remove, and advance turns/questions safely', () => {
  let qState: ClassroomQuizState = {
    quizId: 'qz_1',
    title: 'Arabic Science Quiz',
    language: 'AR',
    questionIndex: 0,
    totalQuestions: 3,
    queue: [],
    activeTurnUid: '',
    turnStartedAtMs: 0,
    revealed: false,
    status: 'ACTIVE',
  };

  qState = enqueueQuizTurnParticipant(qState, { uid: 's1', displayName: 'Amina' });
  qState = enqueueQuizTurnParticipant(qState, { uid: 's2', displayName: 'Youssef' });
  qState = enqueueQuizTurnParticipant(qState, { uid: 's1', displayName: 'Dup' });
  assert.equal(qState.queue.length, 2);
  assert.equal(qState.activeTurnUid, 's1');

  qState = { ...qState, revealed: true };
  qState = advanceQuizTurn(qState, { advanceQuestion: true, nowMs: 500 });
  assert.equal(qState.activeTurnUid, 's2');
  assert.equal(qState.questionIndex, 1);
  assert.equal(qState.revealed, false);

  qState = removeQuizTurnParticipant(qState, 's2');
  assert.equal(qState.activeTurnUid, 's1');
  assert.equal(qState.queue.length, 1);
});

test('TutorRoomDO relays quiz turns and roleplay role assignment with strict manager guards', async () => {
  const { TutorRoomDO } = await import('../../worker.ts');
  const kv = new Map<string, unknown>();
  const sockets: Array<{
    sent: string[];
    closed: boolean;
    attachment: unknown;
    send: (d: string) => void;
    close: () => void;
    serializeAttachment: (v: unknown) => void;
    deserializeAttachment: () => unknown;
  }> = [];
  const makeWs = (attachment: unknown) => {
    const s = {
      sent: [] as string[],
      closed: false,
      attachment,
      send(d: string) {
        s.sent.push(d);
      },
      close() {
        s.closed = true;
      },
      serializeAttachment(v: unknown) {
        s.attachment = v;
      },
      deserializeAttachment() {
        return s.attachment;
      },
    };
    sockets.push(s);
    return s;
  };
  const roomDo = new TutorRoomDO(
    {
      acceptWebSocket: () => {},
      getWebSockets: () => sockets,
      storage: {
        get: async <T = unknown>(k: string) => kv.get(k) as T | undefined,
        put: async (k: string, v: unknown) => {
          kv.set(k, v);
        },
        delete: async (k: string) => kv.delete(k),
      },
    },
    {},
  );
  await roomDo.fetch(
    new Request('https://do.internal/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chamberId: 'ch_rp', sessionId: 'ses_rp' }),
    }),
  );

  const tutorWs = makeWs({ chamberId: 'ch_rp', sessionId: 'ses_rp', uid: 't1', displayName: 'Tutor', role: 'TUTOR', muted: false, speaking: false });
  const s1Ws = makeWs({ chamberId: 'ch_rp', sessionId: 'ses_rp', uid: 's1', displayName: 'Amina', role: 'STUDENT', muted: true, speaking: false });
  const s2Ws = makeWs({ chamberId: 'ch_rp', sessionId: 'ses_rp', uid: 's2', displayName: 'Omar', role: 'STUDENT', muted: true, speaking: false });

  // Student cannot start roleplay or turn quiz
  await roomDo.webSocketMessage(s1Ws, JSON.stringify({ type: 'roleplay:start', title: 'Hack', roles: [{ name: 'A' }, { name: 'B' }] }));
  await roomDo.webSocketMessage(s1Ws, JSON.stringify({ type: 'quiz:turn:start', quizId: 'q1', title: 'Hack', totalQuestions: 2 }));
  assert.equal(tutorWs.sent.length, 0);

  // Tutor launches Arabic roleplay, assigns s1, s2 joins queue, tutor advances turn
  const tpl = BUILT_IN_ROLEPLAY_TEMPLATES[0];
  await roomDo.webSocketMessage(
    tutorWs,
    JSON.stringify({
      type: 'roleplay:start',
      roleplayId: tpl.id,
      title: tpl.title,
      goal: tpl.goal,
      language: tpl.language,
      roles: tpl.roles,
      lines: tpl.lines,
      plotTwists: tpl.plotTwists,
    }),
  );
  assert.ok(s1Ws.sent.some((m) => m.includes('roleplay:update') && m.includes(tpl.title)));

  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'roleplay:assign', roleId: tpl.roles[0].id, studentUid: 's1' }));
  assert.ok(s1Ws.sent.some((m) => m.includes('allowedSpeakers') && m.includes('s1')));

  // Student s2 joins queue themselves (allowed!)
  await roomDo.webSocketMessage(s2Ws, JSON.stringify({ type: 'roleplay:queue:join' }));
  assert.ok(tutorWs.sent.some((m) => m.includes('turnQueue') && m.includes('Omar')));

  // Student cannot force-assign roles
  const beforeHack = tutorWs.sent.length;
  await roomDo.webSocketMessage(s2Ws, JSON.stringify({ type: 'roleplay:assign', roleId: tpl.roles[1].id, studentUid: 's2' }));
  assert.equal(tutorWs.sent.length, beforeHack);

  // Tutor launches live turn-based quiz and rotates
  await roomDo.webSocketMessage(
    tutorWs,
    JSON.stringify({
      type: 'quiz:turn:start',
      quizId: 'qz_ar_1',
      title: 'مسابقة العلوم',
      language: 'AR',
      totalQuestions: 5,
      queue: [{ uid: 's1', displayName: 'Amina' }],
    }),
  );
  await roomDo.webSocketMessage(s2Ws, JSON.stringify({ type: 'quiz:turn:queue', action: 'JOIN' }));
  assert.ok(tutorWs.sent.some((m) => m.includes('quiz:turn:update') && m.includes('Omar')));

  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'quiz:turn:next', advanceQuestion: true }));
  assert.ok(s2Ws.sent.some((m) => m.includes('"activeTurnUid":"s2"') && m.includes('"questionIndex":1')));

  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'roleplay:end' }));
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'quiz:turn:end' }));
  assert.ok(s1Ws.sent.some((m) => m.includes('"liveRoleplay":null')));
  assert.ok(s1Ws.sent.some((m) => m.includes('"liveQuiz":null')));
});

test('sanitizeRoleplayAssignments and extractStudentRoleAssignments keep registered roles unambiguous', () => {
  const roles = [
    { id: 'r1', name: 'Host' },
    { id: 'r2', name: 'Guest' },
  ];
  const allowed = new Set(['stu_a', 'stu_b']);
  const cleaned = sanitizeRoleplayAssignments(
    roles,
    { r1: 'stu_a', r2: 'stu_a', bogus: 'stu_b' },
    allowed,
  );
  assert.deepEqual(cleaned, { r1: 'stu_a' });

  const filteredUnknown = sanitizeRoleplayAssignments(
    roles,
    { r1: 'outsider', r2: 'stu_b' },
    allowed,
  );
  assert.deepEqual(filteredUnknown, { r2: 'stu_b' });

  const roleplays = [
    {
      id: 'rp_1',
      chamberId: 'ch_1',
      authorUid: 'tutor_1',
      title: 'Cafe Scene',
      goal: 'Order politely',
      language: 'AR' as const,
      roles,
      lines: [],
      plotTwists: [],
      assignedStudents: { r1: 'stu_a', r2: 'stu_b' },
      status: 'PUBLISHED' as const,
      updatedAtMs: 12345,
    },
  ];
  const extracted = extractStudentRoleAssignments(roleplays, 'stu_b');
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].roleName, 'Guest');
  assert.equal(extracted[0].roleplayTitle, 'Cafe Scene');
});

test('filterAndSortChamberLessons searches title/vocab and respects completion filters', () => {
  const lessons: TutorLesson[] = [
    {
      id: 'l2',
      chamberId: 'c1',
      authorUid: 't1',
      title: 'Market Phrases',
      summary: 'Bargaining politely',
      bodyEn: '',
      bodyAr: 'في السوق',
      vocab: [{ term: 'price', meaningAr: 'سعر' }],
      resourceUrl: '',
      boardSnapshotJson: '',
      status: 'PUBLISHED',
      orderIndex: 2,
    },
    {
      id: 'l1',
      chamberId: 'c1',
      authorUid: 't1',
      title: 'Greetings',
      summary: 'Warm welcome',
      bodyEn: 'Hello',
      bodyAr: 'مرحباً',
      vocab: [],
      resourceUrl: '',
      boardSnapshotJson: '',
      status: 'PUBLISHED',
      orderIndex: 1,
    },
    {
      id: 'l3',
      chamberId: 'c1',
      authorUid: 't1',
      title: 'Draft Lesson',
      summary: '',
      bodyEn: '',
      bodyAr: '',
      vocab: [],
      resourceUrl: '',
      boardSnapshotJson: '',
      status: 'DRAFT',
      orderIndex: 0,
    },
  ];

  const sortedAll = filterAndSortChamberLessons(lessons, ['l1']);
  assert.deepEqual(sortedAll.map((l) => l.id), ['l3', 'l1', 'l2']);
  assert.deepEqual(filterAndSortChamberLessons(lessons, ['l1'], { filter: 'COMPLETED' }).map((l) => l.id), ['l1']);
  assert.deepEqual(filterAndSortChamberLessons(lessons, ['l1'], { filter: 'DRAFT' }).map((l) => l.id), ['l3']);
  assert.deepEqual(filterAndSortChamberLessons(lessons, ['l1'], { search: 'سعر' }).map((l) => l.id), ['l2']);
});

test('sanitizeBuiltInQuizDraft validates MCQ, True/False, Type Answer, and hides CEFR internally for AR', () => {
  const badTitle = sanitizeBuiltInQuizDraft({ title: 'A', language: 'EN', questions: [] });
  assert.equal(badTitle.ok, false);

  const okAr = sanitizeBuiltInQuizDraft({
    title: 'اختبار المفردات',
    language: 'AR',
    cefrLevel: 'A1',
    maxAttempts: 5,
    dueDateKey: '2026-12-31',
    linkedLessonId: 'lesson_1',
    questions: [
      { questionType: 'MCQ', prompt: 'ما معنى book؟', options: ['كتاب', 'قلم', ''], correctIndex: 0, tip: 'يُقرأ' },
      { questionType: 'TRUE_FALSE', prompt: 'الشمس نجم.', options: [], correctIndex: 0 },
      { questionType: 'TYPE_ANSWER', prompt: 'اكتب كلمة سلام', options: [], correctIndex: 0, acceptedAnswers: ['سلام', 'السلام'] },
    ],
  });
  assert.equal(okAr.ok, true);
  if (!okAr.ok) return;
  assert.equal(okAr.cefrLevel, 'B1');
  assert.equal(okAr.dueDateKey, '2026-12-31');
  assert.equal(okAr.questions.length, 3);
  assert.deepEqual(okAr.questions[1].options, ['صح', 'خطأ']);
  assert.deepEqual(okAr.questions[2].acceptedAnswers, ['سلام', 'السلام']);
});

test('buildStudentRecordSummary and formatStudentRecordSummaryText merge saved records accurately', () => {
  const student: TutorEnrollment = {
    chamberId: 'ch_1',
    memberUid: 'stu_1',
    displayName: 'Salma',
    role: 'STUDENT',
    status: 'APPROVED',
    note: '',
    completedLessonIds: ['l1'],
    joinedAtMs: 1000,
  };
  const lessons: TutorLesson[] = [
    {
      id: 'l1',
      chamberId: 'ch_1',
      authorUid: 't1',
      title: 'Lesson 1',
      summary: '',
      bodyEn: '',
      bodyAr: '',
      vocab: [],
      resourceUrl: '',
      boardSnapshotJson: '',
      status: 'PUBLISHED',
      orderIndex: 0,
    },
    {
      id: 'l2',
      chamberId: 'ch_1',
      authorUid: 't1',
      title: 'Lesson 2',
      summary: '',
      bodyEn: '',
      bodyAr: '',
      vocab: [],
      resourceUrl: '',
      boardSnapshotJson: '',
      status: 'PUBLISHED',
      orderIndex: 1,
    },
  ];
  const quizzes: TutorQuiz[] = [
    {
      id: 'q1',
      chamberId: 'ch_1',
      authorUid: 't1',
      title: 'Quiz 1',
      topic: '',
      cefrLevel: 'B1',
      language: 'AR',
      dueDateKey: '',
      maxAttempts: 3,
      linkedLessonId: 'l1',
      status: 'PUBLISHED',
      questions: [],
    },
  ];
  const submissions: TutorQuizSubmission[] = [
    {
      id: 'sub1',
      chamberId: 'ch_1',
      quizId: 'q1',
      quizTitle: 'Quiz 1',
      studentUid: 'stu_1',
      studentName: 'Salma',
      attemptNumber: 1,
      score: 400,
      correctCount: 4,
      totalQuestions: 5,
      accuracyPct: 80,
      answers: [0, 1, 2, 0, 1],
      submittedAtMs: 2000,
    },
  ];
  const summary = buildStudentRecordSummary({
    student,
    lessons,
    quizzes,
    submissions,
    roleplays: [
      {
        id: 'rp_1',
        chamberId: 'ch_1',
        authorUid: 't1',
        title: 'Cafe',
        goal: '',
        language: 'AR',
        roles: [{ id: 'host', name: 'Host' }, { id: 'guest', name: 'Guest' }],
        lines: [],
        plotTwists: [],
        assignedStudents: { host: 'stu_1' },
        status: 'PUBLISHED',
      },
    ],
    savedRecord: {
      id: 'stu_1',
      chamberId: 'ch_1',
      tutorUid: 't1',
      studentUid: 'stu_1',
      studentName: 'Salma',
      tutorNotes: 'Strong pronunciation!',
      statusTag: 'STAR',
      attendanceCount: 4,
      completedLessonIds: ['l1'],
      quizAttemptsCount: 1,
      avgQuizAccuracyPct: 80,
      bestQuizAccuracyPct: 80,
      assignedRoleplayRoles: [],
      lastSessionAtMs: 3000,
    },
  });

  assert.equal(summary.statusTag, 'STAR');
  assert.equal(summary.attendanceCount, 4);
  assert.equal(summary.lessonsPct, 50);
  assert.equal(summary.avgQuizAccuracyPct, 80);
  assert.equal(summary.assignedRoleplayRoles.length, 1);
  assert.equal(summary.assignedRoleplayRoles[0].roleName, 'Host');
  const report = formatStudentRecordSummaryText('Arabic Club', summary, false);
  assert.ok(report.includes('Salma'));
  assert.ok(report.includes('Strong pronunciation!'));
  assert.ok(report.includes('Cafe: Host'));
});

test('evaluateSpeakingTransition gives instant onset, holds through short pauses, and clears on mute', () => {
  // Instant onset when crossing threshold while unmuted
  const onset = evaluateSpeakingTransition({
    muted: false,
    level: 0.14,
    wasSpeaking: false,
    lastVoiceAtMs: 0,
    nowMs: 1000,
  });
  assert.equal(onset.speaking, true);
  assert.equal(onset.changed, true);
  assert.equal(onset.lastVoiceAtMs, 1000);

  // Brief quiet gap within hold window stays speaking without flicker
  const hold = evaluateSpeakingTransition({
    muted: false,
    level: 0.01,
    wasSpeaking: true,
    lastVoiceAtMs: 1000,
    nowMs: 1250,
  });
  assert.equal(hold.speaking, true);
  assert.equal(hold.changed, false);
  assert.equal(hold.lastVoiceAtMs, 1000);

  // Quiet gap past hold window turns speaking off cleanly
  const stop = evaluateSpeakingTransition({
    muted: false,
    level: 0.01,
    wasSpeaking: true,
    lastVoiceAtMs: 1000,
    nowMs: 1500,
  });
  assert.equal(stop.speaking, false);
  assert.equal(stop.changed, true);
  assert.equal(stop.lastVoiceAtMs, 0);

  // Muting always forces speaking off immediately even with high mic level
  const muted = evaluateSpeakingTransition({
    muted: true,
    level: 0.8,
    wasSpeaking: true,
    lastVoiceAtMs: 1200,
    nowMs: 1300,
  });
  assert.equal(muted.speaking, false);
  assert.equal(muted.changed, true);
  assert.equal(muted.lastVoiceAtMs, 0);
});

test('formatTutorChamberError unwraps JSON Firestore payloads into friendly bilingual copy', () => {
  const jsonPermErr = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'write',
      path: 'tutor_chambers/ch_1/enrollments/u1',
    }),
  );
  const enPerm = formatTutorChamberError(jsonPermErr, false);
  assert.ok(!enPerm.includes('{'));
  assert.ok(enPerm.toLowerCase().includes('access'));

  const arPerm = formatTutorChamberError(jsonPermErr, true);
  assert.ok(!arPerm.includes('{'));
  assert.ok(arPerm.includes('صلاحية'));

  const netErr = formatTutorChamberError({ code: 'auth_check_failed' }, false);
  assert.ok(netErr.toLowerCase().includes('reach the server'));

  const pendingErr = formatTutorChamberError({ code: 'pending_approval' }, true);
  assert.ok(pendingErr.includes('موافقة'));

  const customErr = formatTutorChamberError(new Error('Enter a valid 6-character code.'), false);
  assert.equal(customErr, 'Enter a valid 6-character code.');

  const mgrPerm = formatTutorChamberError(jsonPermErr, false, undefined, { isManager: true });
  assert.ok(!mgrPerm.toLowerCase().includes('approve your enrollment'));
  assert.ok(mgrPerm.toLowerCase().includes('tutor role'));

  const hubPerm = formatTutorChamberError(jsonPermErr, false, undefined, { context: 'MEMBERSHIPS' });
  assert.ok(!hubPerm.toLowerCase().includes('approve your enrollment'));
  assert.ok(hubPerm.toLowerCase().includes('database permissions'));

  const lookupPerm = formatTutorChamberError(jsonPermErr, false, undefined, { context: 'JOIN_LOOKUP' });
  assert.ok(!lookupPerm.toLowerCase().includes('approve your enrollment'));
  assert.ok(lookupPerm.toLowerCase().includes('join code'));

  const reqPerm = formatTutorChamberError(jsonPermErr, false, undefined, { context: 'JOIN_REQUEST' });
  assert.ok(!reqPerm.toLowerCase().includes('approve your enrollment'));
  assert.ok(reqPerm.toLowerCase().includes('join request'));
});

test('isFatalClassroomWsErrorCode separates terminal access failures from transient errors', () => {
  assert.equal(isFatalClassroomWsErrorCode('FORBIDDEN'), true);
  assert.equal(isFatalClassroomWsErrorCode('ROOM_CLOSED'), true);
  assert.equal(isFatalClassroomWsErrorCode('INVALID_ROOM'), true);
  assert.equal(isFatalClassroomWsErrorCode('UNAUTHORIZED'), false);
  assert.equal(isFatalClassroomWsErrorCode('WRITE_LOCKED'), false);
  assert.equal(isFatalClassroomWsErrorCode('MAX_PAGES'), false);
});

test('shouldAttachChamberContentListeners gates subcollections until access is approved', () => {
  assert.equal(
    shouldAttachChamberContentListeners({
      isSignedIn: false,
      chamberId: 'ch_1',
      isOwner: true,
    }),
    false,
  );
  assert.equal(
    shouldAttachChamberContentListeners({
      isSignedIn: true,
      chamberId: 'ch_1',
      isOwner: true,
    }),
    true,
  );
  assert.equal(
    shouldAttachChamberContentListeners({
      isSignedIn: true,
      chamberId: 'ch_1',
      isOwner: false,
      pointerStatus: 'PENDING',
      enrollmentStatus: 'PENDING',
    }),
    false,
  );
  assert.equal(
    shouldAttachChamberContentListeners({
      isSignedIn: true,
      chamberId: 'ch_1',
      isOwner: false,
      pointerStatus: 'APPROVED',
      enrollmentStatus: 'REMOVED',
    }),
    false,
  );
  assert.equal(
    shouldAttachChamberContentListeners({
      isSignedIn: true,
      chamberId: 'ch_1',
      isOwner: false,
      pointerStatus: 'PENDING',
      enrollmentStatus: 'APPROVED',
    }),
    true,
  );
});

test('classifyAudioNetworkQuality classifies real Agora network tiers and RTT cleanly', () => {
  assert.equal(classifyAudioNetworkQuality(0, 0, 0), 'UNKNOWN');
  assert.equal(classifyAudioNetworkQuality(1, 2, 65), 'GOOD');
  assert.equal(classifyAudioNetworkQuality(3, 1, 80), 'FAIR');
  assert.equal(classifyAudioNetworkQuality(1, 1, 220), 'FAIR');
  assert.equal(classifyAudioNetworkQuality(4, 2, 90), 'POOR');
  assert.equal(classifyAudioNetworkQuality(1, 1, 410), 'POOR');
});

test('formatSessionDuration and formatLiveSessionRecapText format bilingual session recaps', () => {
  const base = 1_700_000_000_000;
  assert.equal(formatSessionDuration(base, base + 25_000, false), '< 1 min');
  assert.equal(formatSessionDuration(base, base + 25_000, true), 'أقل من دقيقة');
  assert.equal(formatSessionDuration(base, base + 42 * 60_000, false), '42 min');
  assert.equal(formatSessionDuration(base, base + 75 * 60_000, false), '1h 15m');
  assert.equal(formatSessionDuration(base, base + 60 * 60_000, true), '1 س');

  const enText = formatLiveSessionRecapText(
    'B1 English',
    {
      title: 'Airport Check-In',
      startedAtMs: base,
      endedAtMs: base + 30 * 60_000,
      attendeeNames: ['Tutor', 'Lina'],
      sharedNotes: 'Key word: boarding pass',
      updatedStudentCount: 1,
    },
    false,
  );
  assert.match(enText, /Airport Check-In/);
  assert.match(enText, /Duration: 30 min/);
  assert.match(enText, /Auto-updated attendance for 1 student/);
  assert.match(enText, /boarding pass/);

  const arText = formatLiveSessionRecapText(
    'محادثة',
    {
      title: 'المطار',
      startedAtMs: base,
      endedAtMs: base + 20 * 60_000,
      attendeeNames: ['أحمد', 'سارة'],
      sharedNotes: 'بطاقة الصعود',
      updatedStudentCount: 2,
    },
    true,
  );
  assert.match(arText, /ملخص الجلسة/);
  assert.match(arText, /20 دقيقة/);
  assert.match(arText, /2 طالب/);
});

test('computeAttendanceUpdateTargets only increments approved students who actually joined', () => {
  const roster: TutorEnrollment[] = [
    {
      chamberId: 'ch_1',
      memberUid: 'tutor_1',
      displayName: 'Tutor',
      role: 'TUTOR',
      status: 'APPROVED',
      note: '',
      completedLessonIds: [],
      joinedAtMs: 10,
    },
    {
      chamberId: 'ch_1',
      memberUid: 'stu_1',
      displayName: 'Lina',
      role: 'STUDENT',
      status: 'APPROVED',
      note: '',
      completedLessonIds: ['l1'],
      joinedAtMs: 20,
    },
    {
      chamberId: 'ch_1',
      memberUid: 'stu_2',
      displayName: 'Absent',
      role: 'STUDENT',
      status: 'APPROVED',
      note: '',
      completedLessonIds: [],
      joinedAtMs: 30,
    },
    {
      chamberId: 'ch_1',
      memberUid: 'stu_3',
      displayName: 'Pending',
      role: 'STUDENT',
      status: 'PENDING',
      note: '',
      completedLessonIds: [],
      joinedAtMs: 40,
    },
  ];
  const existingRecords = [
    {
      id: 'rec_1',
      chamberId: 'ch_1',
      tutorUid: 'tutor_1',
      studentUid: 'stu_1',
      studentName: 'Lina',
      tutorNotes: 'Great!',
      statusTag: 'STAR' as const,
      attendanceCount: 4,
      completedLessonIds: ['l0'],
      quizAttemptsCount: 2,
      avgQuizAccuracyPct: 85,
      bestQuizAccuracyPct: 90,
      assignedRoleplayRoles: [],
      lastSessionAtMs: 1000,
    },
  ];
  const targets = computeAttendanceUpdateTargets({
    roster,
    existingRecords,
    attendeeUids: ['tutor_1', 'stu_1', 'stu_3'],
  });
  assert.equal(targets.length, 1);
  assert.equal(targets[0].studentUid, 'stu_1');
  assert.equal(targets[0].nextAttendanceCount, 5);
  assert.deepEqual(targets[0].completedLessonIds.sort(), ['l0', 'l1']);
});

test('sanitizeStarterPack enforces QuizQuestion shape and rejects incomplete packs', () => {
  assert.equal(
    sanitizeStarterPack(null, { topic: 'Travel', languageMode: 'EN', cefrLevel: 'B1' }),
    null,
  );
  assert.equal(
    sanitizeStarterPack(
      { lesson: { title: 'Short', vocab: [{ term: 'only-one' }] }, quiz: { questions: [] } },
      { topic: 'Travel', languageMode: 'EN', cefrLevel: 'B1' },
    ),
    null,
  );

  const pack = sanitizeStarterPack(
    {
      lesson: {
        title: 'At the Airport',
        summary: 'Essential travel phrases',
        bodyEn: 'Check in early.',
        bodyAr: 'سجّل الدخول مبكراً.',
        vocab: [
          { term: 'boarding pass', meaningAr: 'بطاقة الصعود', example: 'Show your boarding pass.' },
          { term: 'luggage', meaningAr: 'أمتعة', example: 'Check your luggage.' },
        ],
      },
      quiz: {
        title: 'Airport Check',
        questions: [
          {
            type: 'MULTIPLE_CHOICE',
            prompt: 'Which item do you show at the gate?',
            options: ['Boarding pass', 'Pillow', 'Receipt'],
            correctIndex: 0,
            explanation: 'Required to board.',
          },
          {
            type: 'TRUE_FALSE',
            prompt: 'Luggage means bags.',
            options: ['True', 'False'],
            correctIndex: 0,
          },
        ],
      },
      game: {
        title: 'Airport Match',
        pairs: [],
      },
    },
    { topic: 'Airport', languageMode: 'BILINGUAL', cefrLevel: 'z9', preferredGameKind: 'WORD_SCRAMBLE' },
  );

  assert.ok(pack);
  assert.equal(pack.quiz.cefrLevel, 'B1');
  assert.equal(pack.quiz.questions.length, 2);
  assert.equal(pack.quiz.questions[0].tip, 'Required to board.');
  assert.equal('id' in pack.quiz.questions[0], false);
  assert.equal('explanation' in pack.quiz.questions[0], false);
  assert.equal(pack.game.gameKind, 'WORD_SCRAMBLE');
  assert.equal(pack.game.pairs.length, 2);
});
