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
import {
  AGORA_PRIVILEGE_JOIN_CHANNEL,
  AGORA_PRIVILEGE_PUBLISH_AUDIO,
  buildAgoraRtcToken006,
  crc32Unsigned,
  decodeAgoraToken006,
  sanitizeAgoraChannelName,
} from './agoraToken';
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

  // Tutor unlocks student writing -> student notes broadcast to tutor
  await roomDo.webSocketMessage(tutorWs, JSON.stringify({ type: 'studentWrite:toggle', enabled: true }));
  await roomDo.webSocketMessage(studentWs, JSON.stringify({ type: 'note:patch', sharedNotes: 'Hi!' }));
  assert.ok(tutorWs.sent.some((m) => m.includes('Hi!')));

  // End broadcasts session:ended and closes sockets
  const endRes = await roomDo.fetch(new Request('https://do.internal/end', { method: 'POST' }));
  assert.equal(endRes.status, 200);
  assert.ok(studentWs.sent.some((m) => m.includes('session:ended')));
  assert.equal(studentWs.closed, true);
  assert.equal(kv.size, 0);
});


